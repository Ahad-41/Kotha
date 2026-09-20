import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.service';
import { HealthService } from './health.service';

const connect = jest.fn();
const ping = jest.fn();
const disconnect = jest.fn();

jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({ connect, ping, disconnect }));
});

describe('HealthService', () => {
  let healthService: HealthService;
  let prisma: { $queryRaw: jest.Mock };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma = { $queryRaw: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: jest.fn().mockReturnValue('redis://localhost:6379'),
          },
        },
      ],
    }).compile();

    healthService = moduleRef.get(HealthService);
  });

  it('live() reports ok without touching any dependency', () => {
    expect(healthService.live()).toEqual({ status: 'ok' });
  });

  describe('ready()', () => {
    it('reports ok when the database and redis both respond', async () => {
      prisma.$queryRaw.mockImplementation(() =>
        Promise.resolve([{ '?column?': 1 }]),
      );
      connect.mockResolvedValue(undefined);
      ping.mockResolvedValue('PONG');

      await expect(healthService.ready()).resolves.toEqual({
        status: 'ok',
        checks: { database: 'ok', redis: 'ok' },
      });
    });

    it('throws ServiceUnavailableException when the database is unreachable', async () => {
      prisma.$queryRaw.mockImplementation(() =>
        Promise.reject(new Error('connection refused')),
      );

      await expect(healthService.ready()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('throws ServiceUnavailableException when redis is unreachable', async () => {
      prisma.$queryRaw.mockImplementation(() =>
        Promise.resolve([{ '?column?': 1 }]),
      );
      connect.mockRejectedValue(new Error('connection refused'));

      await expect(healthService.ready()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });
});
