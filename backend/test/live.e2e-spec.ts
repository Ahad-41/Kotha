import { AddressInfo } from 'net';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import {
  MlStreamClientFactory,
  MlStreamConnection,
  MlStreamHandlers,
} from '../src/live/ml-stream.client';
import { MlServiceClient } from '../src/ml-service/ml-service.client';

/** Stands in for a real ml-service `/v1/stream` connection: echoes every
 * sent frame back as "enhanced" audio on the next tick, so the gateway's
 * relay/persistence logic can be exercised without a running ml-service. */
class FakeMlStreamConnection {
  bufferedAmount = 0;
  constructor(private readonly handlers: MlStreamHandlers) {}

  sendAudio(frame: Buffer): void {
    setImmediate(() => {
      this.handlers.onAudio(frame);
      this.handlers.onStats({ latencyMs: 1, rtf: 0.01 });
    });
  }

  close(): void {}
}

describe('Live enhancement (e2e, fake ml-service)', () => {
  let app: INestApplication;
  let baseUrl: string;

  const fakeMlServiceClient = {
    getModels: jest.fn().mockResolvedValue([
      {
        id: 'dpdfnet2',
        label: 'Balanced',
        supportsStreaming: true,
        avgRtf: 0.08,
        params: 2_490_000,
        license: 'Apache-2.0',
        isDefault: true,
      },
    ]),
  };

  const fakeMlStreamFactory = {
    connect: jest.fn(
      (_model: string, _strength: number, handlers: MlStreamHandlers) =>
        new FakeMlStreamConnection(handlers) as unknown as MlStreamConnection,
    ),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MlServiceClient)
      .useValue(fakeMlServiceClient)
      .overrideProvider(MlStreamClientFactory)
      .useValue(fakeMlStreamFactory)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  function connectSocket(token: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const socket = io(`${baseUrl}/ws`, {
        auth: { token },
        transports: ['websocket'],
      });
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  }

  it('live.start -> live.audio -> live.stop(save:true) creates a live AudioFile', async () => {
    const email = `e2e-live-${Date.now()}@example.com`;
    const http = app.getHttpServer();

    await request(http)
      .post('/api/v1/auth/signup')
      .send({ email, password: 'password123', name: 'Live E2E User' })
      .expect(201);
    const loginRes = await request(http)
      .post('/api/v1/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);
    const accessToken = loginRes.body.accessToken as string;

    const socket = await connectSocket(accessToken);
    try {
      const startAck = await new Promise<{ sessionId: string }>((resolve) => {
        socket.emit(
          'live.start',
          { modelId: 'dpdfnet2', strength: 100, sampleRate: 16000 },
          resolve,
        );
      });
      expect(startAck.sessionId).toEqual(expect.any(String));

      const receivedAudio: Buffer[] = [];
      socket.on('live.audio', (frame: Buffer) => receivedAudio.push(frame));

      const frame = Buffer.alloc(320 * 2, 1); // 20 ms of 16 kHz mono PCM16
      for (let i = 0; i < 5; i++) {
        socket.emit('live.audio', frame);
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(receivedAudio.length).toBeGreaterThan(0);

      const stopAck = await new Promise<{ audioId?: string }>((resolve) => {
        socket.emit('live.stop', { save: true }, resolve);
      });
      expect(stopAck.audioId).toEqual(expect.any(String));

      const audioRes = await request(http)
        .get(`/api/v1/audio/${stopAck.audioId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(audioRes.body.source).toBe('live');
    } finally {
      socket.disconnect();
    }
  }, 20000);

  it("two-user call: each side hears the OTHER side's enhanced audio (not an echo), and call.offer/call.ice-candidate relay verbatim", async () => {
    const http = app.getHttpServer();
    const stamp = Date.now();

    async function signupAndLogin(
      label: string,
    ): Promise<{ userId: string; accessToken: string }> {
      const email = `e2e-call-${label}-${stamp}@example.com`;
      const res = await request(http)
        .post('/api/v1/auth/signup')
        .send({ email, password: 'password123', name: `Call ${label}` })
        .expect(201);
      return {
        userId: res.body.user.id as string,
        accessToken: res.body.accessToken as string,
      };
    }

    const a = await signupAndLogin('a');
    const b = await signupAndLogin('b');

    const conversation = await request(http)
      .post('/api/v1/conversations')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ type: 'direct', memberIds: [b.userId] })
      .expect(201);
    const roomId = conversation.body.id as string;

    const socketA = await connectSocket(a.accessToken);
    const socketB = await connectSocket(b.accessToken);
    try {
      const joinAckA = await new Promise((resolve) =>
        socketA.emit('call.join', { roomId }, resolve),
      );
      const joinAckB = await new Promise((resolve) =>
        socketB.emit('call.join', { roomId }, resolve),
      );
      expect(joinAckA).not.toHaveProperty('error');
      expect(joinAckB).not.toHaveProperty('error');

      const startA = await new Promise<{ sessionId: string }>((resolve) => {
        socketA.emit(
          'live.start',
          { modelId: 'dpdfnet2', strength: 100, sampleRate: 16000 },
          resolve,
        );
      });
      expect(startA.sessionId).toEqual(expect.any(String));

      const audioReceivedByB: Buffer[] = [];
      const audioReceivedByA: Buffer[] = [];
      socketB.on('live.audio', (frame: Buffer) => audioReceivedByB.push(frame));
      socketA.on('live.audio', (frame: Buffer) => audioReceivedByA.push(frame));

      const frame = Buffer.alloc(320 * 2, 2); // 20 ms of 16 kHz mono PCM16
      socketA.emit('live.audio', frame);
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(audioReceivedByB.length).toBeGreaterThan(0);
      expect(audioReceivedByA.length).toBe(0);

      const offerReceived = new Promise((resolve) =>
        socketB.once('call.offer', resolve),
      );
      const offerPayload = { roomId, sdp: { type: 'offer', sdp: 'fake-sdp' } };
      socketA.emit('call.offer', offerPayload);
      await expect(offerReceived).resolves.toEqual(offerPayload);

      const iceReceived = new Promise((resolve) =>
        socketA.once('call.ice-candidate', resolve),
      );
      const icePayload = { roomId, candidate: { candidate: 'fake-candidate' } };
      socketB.emit('call.ice-candidate', icePayload);
      await expect(iceReceived).resolves.toEqual(icePayload);
    } finally {
      socketA.disconnect();
      socketB.disconnect();
    }
  }, 20000);

  it('rejects a live.start for a socket with no valid token', async () => {
    const socket = io(`${baseUrl}/ws`, {
      auth: { token: 'not-a-real-token' },
      transports: ['websocket'],
    });
    const disconnectReason = await new Promise<string>((resolve) => {
      socket.on('disconnect', (reason: string) => resolve(reason));
      socket.on('connect_error', () => resolve('connect_error'));
    });
    expect(disconnectReason).toBeTruthy();
    socket.close();
  });
});
