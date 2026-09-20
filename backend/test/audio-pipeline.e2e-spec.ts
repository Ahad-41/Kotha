import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MlServiceClient } from '../src/ml-service/ml-service.client';

// Builds a short, real, playable WAV so the real ffmpeg mp3-encoding step in
// EnhanceProcessor has something valid to work with; only the ml-service HTTP
// call itself is faked here.
function makeWav(durationSec = 1, sampleRate = 16000): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    buffer.writeInt16LE(Math.round(Math.sin(i / 20) * 10000), 44 + i * 2);
  }
  return buffer;
}

describe('Audio pipeline (e2e, fake ml-service)', () => {
  let app: INestApplication;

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
    enhance: jest.fn().mockResolvedValue({
      buffer: makeWav(1),
      processingMs: 123,
      audioSeconds: 1,
      rtf: 0.1,
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MlServiceClient)
      .useValue(fakeMlServiceClient)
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
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('signup -> login -> upload -> poll job -> download enhanced audio', async () => {
    const email = `e2e-${Date.now()}@example.com`;
    const http = app.getHttpServer();

    await request(http)
      .post('/api/v1/auth/signup')
      .send({ email, password: 'password123', name: 'E2E User' })
      .expect(201);

    const loginRes = await request(http)
      .post('/api/v1/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);
    const accessToken = loginRes.body.accessToken as string;

    const uploadRes = await request(http)
      .post('/api/v1/audio')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('modelId', 'dpdfnet2')
      .field('title', 'E2E clip')
      .attach('file', makeWav(1), 'clip.wav')
      .expect(202);

    const { audio, job } = uploadRes.body;
    expect(job.status).toBe('queued');

    let status = job.status;
    for (
      let attempt = 0;
      attempt < 20 && status !== 'done' && status !== 'failed';
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const jobRes = await request(http)
        .get(`/api/v1/jobs/${job.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      status = jobRes.body.status;
    }
    expect(status).toBe('done');

    const downloadRes = await request(http)
      .get(`/api/v1/audio/${audio.id}/enhanced?format=wav`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect((downloadRes.body as Buffer).length).toBeGreaterThan(0);

    await request(http)
      .delete(`/api/v1/audio/${audio.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    await request(http)
      .get(`/api/v1/audio/${audio.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  }, 20000);

  it('rejects an unauthenticated upload', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/audio')
      .attach('file', makeWav(1), 'clip.wav')
      .expect(401);
  });
});
