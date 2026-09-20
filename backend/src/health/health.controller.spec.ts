import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;
  let healthService: { live: jest.Mock; ready: jest.Mock };

  beforeEach(async () => {
    healthService = {
      live: jest.fn().mockReturnValue({ status: 'ok' }),
      ready: jest.fn().mockResolvedValue({
        status: 'ok',
        checks: { database: 'ok', redis: 'ok' },
      }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: healthService }],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  it('live() delegates to HealthService', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(healthService.live).toHaveBeenCalled();
  });

  it('ready() delegates to HealthService', async () => {
    await expect(controller.ready()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'ok', redis: 'ok' },
    });
  });
});
