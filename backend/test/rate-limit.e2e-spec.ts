import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// The default e2e run sets NODE_ENV=test (see package.json's test:e2e script)
// so the other e2e specs aren't tripped by rate limiting they don't care
// about — UserAwareThrottlerGuard/LoginThrottlerGuard both bypass under
// NODE_ENV=test. This spec needs throttling actually enabled, so it flips
// NODE_ENV for the duration of the file and restores it afterwards (guards
// read process.env.NODE_ENV per-request, not at import time).
describe('Login rate limiting (e2e)', () => {
  let app: INestApplication;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    process.env.NODE_ENV = 'development';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('blocks login after 5 rapid attempts for the same IP+email', async () => {
    const email = `ratelimit-${Date.now()}@example.com`;
    await request(app.getHttpServer()).post('/api/v1/auth/signup').send({
      email,
      password: 'correct-horse-battery-staple',
    });

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'wrong-password' });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 5)).not.toContain(429);
    expect(statuses[5]).toBe(429);
  });
});
