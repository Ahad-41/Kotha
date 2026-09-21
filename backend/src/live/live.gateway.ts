import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { ChatService } from '../chat/chat.service';
import { resolveSocketUser } from '../common/ws/resolve-socket-user';
import { CallIceCandidateDto, CallSdpDto } from './dto/call-signal.dto';
import { CallJoinDto } from './dto/call-join.dto';
import { CallLeaveDto } from './dto/call-leave.dto';
import { LiveStartDto } from './dto/live-start.dto';
import { LiveStopDto } from './dto/live-stop.dto';
import { LiveSessionState } from './live-session-state';
import { LiveService } from './live.service';
import { MlStreamClientFactory } from './ml-stream.client';

/** 500 ms of 16 kHz mono PCM16 audio (16000 samples/s * 2 bytes / 1000 ms *
 * 500 ms). Past this much unsent data queued on the ml-service connection,
 * new frames are dropped rather than piling up further delay. */
const BACKPRESSURE_THRESHOLD_BYTES = 16000;
const BYTES_PER_MS = 32;
const DROPPED_WARNING_THROTTLE_MS = 1000;
const SLOW_SERVER_STRIKE_LIMIT = 3;

interface AckError {
  error: { code: string; message: string };
}

/** Socket.IO room name for a call's signaling + relayed audio, namespaced apart
 * from chat's `conv:${id}` room even though `roomId` is the same conversation id. */
function callRoom(roomId: string): string {
  return `call:${roomId}`;
}

@Injectable()
@WebSocketGateway({ namespace: '/ws', cors: { origin: '*' } })
export class LiveGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(LiveGateway.name);
  private readonly sessions = new Map<string, LiveSessionState>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly liveService: LiveService,
    private readonly mlStreamFactory: MlStreamClientFactory,
    private readonly chatService: ChatService,
  ) {}

  handleConnection(client: Socket): void {
    const payload = resolveSocketUser(client, this.jwtService);
    if (!payload) {
      client.disconnect(true);
      return;
    }
    client.data.userId = payload.sub;
  }

  handleDisconnect(client: Socket): void {
    const roomId = client.data.roomId as string | undefined;
    if (roomId) {
      client.to(callRoom(roomId)).emit('call.ended', {
        roomId,
        reason: 'peer-disconnected',
      });
    }

    const state = this.sessions.get(client.id);
    if (!state) return;
    this.sessions.delete(client.id);
    state.mlConn.close();
    // No explicit live.stop was received, so default to not saving.
    void this.liveService.finalizeSession(state, false).catch((err: Error) => {
      this.logger.warn(`Cleanup after disconnect failed: ${err.message}`);
    });
  }

  @SubscribeMessage('call.join')
  async handleCallJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CallJoinDto,
  ): Promise<Record<string, never> | AckError> {
    const userId = client.data.userId as string;
    try {
      await this.chatService.ensureMember(userId, dto.roomId);
    } catch {
      return {
        error: {
          code: 'NOT_A_MEMBER',
          message: 'You are not a member of this conversation',
        },
      };
    }

    client.data.roomId = dto.roomId;
    await client.join(callRoom(dto.roomId));
    // Tells whoever is already in the room (if anyone) that it can now start
    // WebRTC negotiation with an offer.
    client.to(callRoom(dto.roomId)).emit('call.peer-joined', {
      roomId: dto.roomId,
      userId,
    });
    return {};
  }

  @SubscribeMessage('call.leave')
  handleCallLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CallLeaveDto,
  ): void {
    client.to(callRoom(dto.roomId)).emit('call.ended', {
      roomId: dto.roomId,
      reason: 'peer-left',
    });
    void client.leave(callRoom(dto.roomId));
    if (client.data.roomId === dto.roomId) {
      client.data.roomId = undefined;
    }
  }

  @SubscribeMessage('call.offer')
  handleCallOffer(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CallSdpDto,
  ): void {
    this.relayToRoom(client, dto.roomId, 'call.offer', dto);
  }

  @SubscribeMessage('call.answer')
  handleCallAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CallSdpDto,
  ): void {
    this.relayToRoom(client, dto.roomId, 'call.answer', dto);
  }

  @SubscribeMessage('call.ice-candidate')
  handleCallIceCandidate(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CallIceCandidateDto,
  ): void {
    this.relayToRoom(client, dto.roomId, 'call.ice-candidate', dto);
  }

  /** Video/SDP signaling is opaque, thin relay only (02-DESIGN.md §6.2.1) — the
   * backend never parses `sdp`/`candidate`, it just forwards them to the other
   * participant. Only relays for a room the sender actually joined via
   * `call.join`. */
  private relayToRoom(
    client: Socket,
    roomId: string,
    event: string,
    payload: unknown,
  ): void {
    if (client.data.roomId !== roomId) return;
    client.to(callRoom(roomId)).emit(event, payload);
  }

  @SubscribeMessage('live.start')
  async handleStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: LiveStartDto,
  ): Promise<{ sessionId: string } | AckError> {
    const userId = client.data.userId as string;
    if (this.sessions.has(client.id)) {
      return {
        error: {
          code: 'ALREADY_STARTED',
          message: 'A live session is already active on this connection',
        },
      };
    }

    const model = await this.liveService.getLiveModel(dto.modelId);
    if (!model) {
      return {
        error: {
          code: 'MODEL_NOT_FOUND',
          message: `Unknown or non-streaming model: ${dto.modelId}`,
        },
      };
    }

    const roomId = client.data.roomId as string | undefined;
    const { id: sessionId } = await this.liveService.createSession(
      userId,
      dto.modelId,
      roomId,
    );
    const { tmpDir, originalStream, enhancedStream } =
      await this.liveService.openSessionFiles(sessionId);

    const state = new LiveSessionState(sessionId, userId, dto.modelId, tmpDir);
    state.originalStream = originalStream;
    state.enhancedStream = enhancedStream;

    state.mlConn = this.mlStreamFactory.connect(
      dto.modelId,
      dto.strength / 100,
      {
        onAudio: (frame) => {
          state.recvSamples += frame.length / 2;
          state.enhancedStream.write(frame);
          // In a two-user call (FR-LIVE-5), each side hears the *other*
          // side's enhanced voice, not an echo of its own. Solo live mode
          // (no roomId) is unchanged: the sender hears itself.
          const activeRoomId = client.data.roomId as string | undefined;
          if (activeRoomId) {
            client.to(callRoom(activeRoomId)).emit('live.audio', frame);
          } else {
            client.emit('live.audio', frame);
          }
        },
        onStats: (stats) => {
          state.recordStats(stats.latencyMs, stats.rtf);
          const queueMs = state.mlConn.bufferedAmount / BYTES_PER_MS;
          client.emit('live.stats', {
            latencyMs: stats.latencyMs,
            rtf: stats.rtf,
            queueMs,
          });
          this.checkSlowServer(client, state);
        },
        onError: (error) => {
          // live.warning's `code` is a closed enum (SLOW_SERVER|DROPPED_FRAMES,
          // docs/03-API.md); ml-service-side errors here are effectively all
          // "can't keep enhancing this stream", so they map to SLOW_SERVER —
          // the original code/message is kept in the log for diagnosis.
          this.logger.warn(
            `ml-service stream error (session ${sessionId}, code=${error.code}): ${error.message}`,
          );
          client.emit('live.warning', {
            code: 'SLOW_SERVER',
            message: error.message,
          });
        },
        onClose: () => {
          // Normal close after live.stop already removed the session; nothing
          // to do for an unexpected close, handleDisconnect covers cleanup.
        },
      },
    );

    this.sessions.set(client.id, state);
    return { sessionId };
  }

  @SubscribeMessage('live.audio')
  handleAudio(
    @ConnectedSocket() client: Socket,
    @MessageBody() frame: Buffer,
  ): void {
    const state = this.sessions.get(client.id);
    if (!state || !state.accepting) return;

    const frameDurationSamples = frame.length / 2;
    if (state.mlConn.bufferedAmount > BACKPRESSURE_THRESHOLD_BYTES) {
      state.originalStream.write(frame);
      state.enhancedStream.write(Buffer.alloc(frame.length));
      state.droppedFrames += 1;
      const now = Date.now();
      if (now - state.lastDroppedWarningAt >= DROPPED_WARNING_THROTTLE_MS) {
        state.lastDroppedWarningAt = now;
        client.emit('live.warning', {
          code: 'DROPPED_FRAMES',
          message: 'Server is falling behind; some frames were dropped',
        });
      }
      return;
    }

    state.sentSamples += frameDurationSamples;
    state.originalStream.write(frame);
    state.mlConn.sendAudio(frame);
  }

  @SubscribeMessage('live.stop')
  async handleStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: LiveStopDto,
  ): Promise<{ audioId?: string }> {
    const state = this.sessions.get(client.id);
    if (!state) return {};
    this.sessions.delete(client.id);

    state.mlConn.close();
    const audioId = await this.liveService.finalizeSession(state, dto.save);
    const { avgLatencyMs, avgRtf } = state.averages();
    await this.liveService.endSession(state.id, {
      avgLatencyMs,
      avgRtf,
      droppedFrames: state.droppedFrames,
      audioId,
    });

    return { audioId };
  }

  private checkSlowServer(client: Socket, state: LiveSessionState): void {
    if (state.warnedSlowServer) return;

    const lastRtf = state.rtfSamples[state.rtfSamples.length - 1] ?? 0;
    const isSlow =
      lastRtf > 1.0 ||
      state.mlConn.bufferedAmount > BACKPRESSURE_THRESHOLD_BYTES;
    state.slowServerStrikes = isSlow ? state.slowServerStrikes + 1 : 0;

    if (state.slowServerStrikes >= SLOW_SERVER_STRIKE_LIMIT) {
      state.warnedSlowServer = true;
      state.accepting = false;
      client.emit('live.warning', {
        code: 'SLOW_SERVER',
        message: 'Server is too slow for live mode; switching to file mode',
      });
      state.mlConn.close();
    }
  }
}
