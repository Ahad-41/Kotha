import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { ChatService } from '../chat/chat.service';
import { LiveStartDto } from './dto/live-start.dto';
import { LiveGateway } from './live.gateway';
import { LiveService } from './live.service';
import { MlStreamClientFactory, MlStreamHandlers } from './ml-stream.client';

describe('LiveGateway', () => {
  let gateway: LiveGateway;
  let jwtService: { verify: jest.Mock };
  let liveService: {
    getLiveModel: jest.Mock;
    createSession: jest.Mock;
    openSessionFiles: jest.Mock;
    finalizeSession: jest.Mock;
    endSession: jest.Mock;
  };
  let mlStreamFactory: { connect: jest.Mock };
  let chatService: { ensureMember: jest.Mock };
  let fakeMlConn: {
    sendAudio: jest.Mock;
    close: jest.Mock;
    bufferedAmount: number;
  };
  let capturedHandlers: MlStreamHandlers;

  const makeClient = (): Socket => {
    return {
      id: 'socket-1',
      data: { userId: 'user-1' },
      emit: jest.fn(),
    } as unknown as Socket;
  };

  const startDto = (overrides: Partial<LiveStartDto> = {}): LiveStartDto => ({
    modelId: 'dpdfnet2',
    strength: 80,
    sampleRate: 16000,
    ...overrides,
  });

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    liveService = {
      getLiveModel: jest.fn().mockResolvedValue({
        id: 'dpdfnet2',
        isActive: true,
        supportsStreaming: true,
      }),
      createSession: jest.fn().mockResolvedValue({ id: 'session-1' }),
      openSessionFiles: jest.fn().mockResolvedValue({
        tmpDir: '/tmp/kotha-live-session-1',
        originalStream: { write: jest.fn() },
        enhancedStream: { write: jest.fn() },
      }),
      finalizeSession: jest.fn().mockResolvedValue('audio-1'),
      endSession: jest.fn().mockResolvedValue(undefined),
    };
    fakeMlConn = { sendAudio: jest.fn(), close: jest.fn(), bufferedAmount: 0 };
    mlStreamFactory = {
      connect: jest.fn(
        (_model: string, _strength: number, handlers: MlStreamHandlers) => {
          capturedHandlers = handlers;
          return fakeMlConn;
        },
      ),
    };

    chatService = { ensureMember: jest.fn().mockResolvedValue({}) };

    gateway = new LiveGateway(
      jwtService as unknown as JwtService,
      liveService as unknown as LiveService,
      mlStreamFactory as unknown as MlStreamClientFactory,
      chatService as unknown as ChatService,
    );
  });

  describe('live.start', () => {
    it('creates a session and connects to ml-service with strength/100', async () => {
      const client = makeClient();

      const result = await gateway.handleStart(
        client,
        startDto({ strength: 80 }),
      );

      expect(result).toEqual({ sessionId: 'session-1' });
      expect(liveService.createSession).toHaveBeenCalledWith(
        'user-1',
        'dpdfnet2',
        undefined,
      );
      expect(mlStreamFactory.connect).toHaveBeenCalledWith(
        'dpdfnet2',
        0.8,
        expect.any(Object),
      );
    });

    it('returns an ack error for an unknown or non-streaming model', async () => {
      liveService.getLiveModel.mockResolvedValue(null);
      const client = makeClient();

      const result = await gateway.handleStart(client, startDto());

      expect(result).toEqual({
        error: { code: 'MODEL_NOT_FOUND', message: expect.any(String) },
      });
      expect(liveService.createSession).not.toHaveBeenCalled();
    });

    it('rejects a second live.start on the same connection', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());

      const result = await gateway.handleStart(client, startDto());

      expect(result).toEqual({
        error: { code: 'ALREADY_STARTED', message: expect.any(String) },
      });
      expect(liveService.createSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('live.audio', () => {
    it('forwards frames to ml-service when not backpressured', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());
      const frame = Buffer.from([1, 2, 3, 4]);

      gateway.handleAudio(client, frame);

      expect(fakeMlConn.sendAudio).toHaveBeenCalledWith(frame);
    });

    it('drops frames and warns (throttled) once bufferedAmount exceeds the threshold', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());
      fakeMlConn.bufferedAmount = 20000; // over the 16000-byte threshold
      const frame = Buffer.from([1, 2, 3, 4]);

      gateway.handleAudio(client, frame);
      gateway.handleAudio(client, frame);

      expect(fakeMlConn.sendAudio).not.toHaveBeenCalled();
      const warnings = (client.emit as jest.Mock).mock.calls.filter(
        ([event]) => event === 'live.warning',
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0][1]).toEqual({
        code: 'DROPPED_FRAMES',
        message: expect.any(String),
      });
    });

    it('ignores frames for a socket with no active session', () => {
      const client = makeClient();

      expect(() =>
        gateway.handleAudio(client, Buffer.from([1, 2])),
      ).not.toThrow();
    });
  });

  describe('sustained slow server (FR-LIVE-6)', () => {
    it('warns once and stops accepting audio after 3 consecutive slow stats cycles', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());

      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });
      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });
      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });

      const slowWarnings = (client.emit as jest.Mock).mock.calls.filter(
        ([event, payload]) =>
          event === 'live.warning' && payload.code === 'SLOW_SERVER',
      );
      expect(slowWarnings).toHaveLength(1);
      expect(fakeMlConn.close).toHaveBeenCalled();

      (client.emit as jest.Mock).mockClear();
      gateway.handleAudio(client, Buffer.from([1, 2]));
      expect(fakeMlConn.sendAudio).not.toHaveBeenCalled();
    });

    it('resets the strike count after a healthy stats cycle', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());

      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });
      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });
      capturedHandlers.onStats({ latencyMs: 3, rtf: 0.01 }); // healthy, resets strikes
      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });
      capturedHandlers.onStats({ latencyMs: 20, rtf: 1.5 });

      const slowWarnings = (client.emit as jest.Mock).mock.calls.filter(
        ([event, payload]) =>
          event === 'live.warning' && payload.code === 'SLOW_SERVER',
      );
      expect(slowWarnings).toHaveLength(0);
    });
  });

  describe('live.stop', () => {
    it('finalizes and ends the session, returning audioId when save is true', async () => {
      const client = makeClient();
      await gateway.handleStart(client, startDto());

      const result = await gateway.handleStop(client, { save: true });

      expect(liveService.finalizeSession).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'session-1' }),
        true,
      );
      expect(liveService.endSession).toHaveBeenCalledWith(
        'session-1',
        expect.objectContaining({ audioId: 'audio-1' }),
      );
      expect(fakeMlConn.close).toHaveBeenCalled();
      expect(result).toEqual({ audioId: 'audio-1' });
    });

    it('does not save when save is false', async () => {
      liveService.finalizeSession.mockResolvedValue(undefined);
      const client = makeClient();
      await gateway.handleStart(client, startDto());

      const result = await gateway.handleStop(client, { save: false });

      expect(liveService.finalizeSession).toHaveBeenCalledWith(
        expect.any(Object),
        false,
      );
      expect(result).toEqual({ audioId: undefined });
    });

    it('is a no-op for a socket with no active session', async () => {
      const client = makeClient();

      const result = await gateway.handleStop(client, { save: true });

      expect(result).toEqual({});
      expect(liveService.finalizeSession).not.toHaveBeenCalled();
    });
  });
});
