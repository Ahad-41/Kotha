import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { ModelsService } from './models.service';

describe('ModelsService', () => {
  let service: ModelsService;
  let prisma: { model: { upsert: jest.Mock; findMany: jest.Mock } };
  let mlServiceClient: { getModels: jest.Mock };

  beforeEach(async () => {
    prisma = { model: { upsert: jest.fn(), findMany: jest.fn() } };
    mlServiceClient = { getModels: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ModelsService,
        { provide: PrismaService, useValue: prisma },
        { provide: MlServiceClient, useValue: mlServiceClient },
      ],
    }).compile();

    service = moduleRef.get(ModelsService);
  });

  describe('syncFromMlService', () => {
    it('upserts every model returned by ml-service', async () => {
      mlServiceClient.getModels.mockResolvedValue([
        {
          id: 'dpdfnet2',
          label: 'Balanced',
          supportsStreaming: true,
          avgRtf: 0.08,
          params: 2_490_000,
          license: 'Apache-2.0',
          isDefault: true,
        },
        {
          id: 'baseline',
          label: 'Fastest',
          supportsStreaming: true,
          avgRtf: 0.03,
          params: 2_310_000,
          license: 'Apache-2.0',
          isDefault: false,
        },
      ]);

      await service.syncFromMlService();

      expect(prisma.model.upsert).toHaveBeenCalledTimes(2);
      expect(prisma.model.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dpdfnet2' },
          create: expect.objectContaining({
            id: 'dpdfnet2',
            params: 2_490_000n,
            isDefault: true,
          }),
        }),
      );
    });
  });

  describe('onModuleInit', () => {
    it('does not throw when ml-service is unreachable at startup', async () => {
      mlServiceClient.getModels.mockRejectedValue(
        new Error('connection refused'),
      );

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });
  });

  describe('findAllActive', () => {
    it('converts Decimal/BigInt DB fields to plain numbers', async () => {
      prisma.model.findMany.mockResolvedValue([
        {
          id: 'dpdfnet2',
          label: 'Balanced',
          supportsStreaming: true,
          avgRtf: { toString: () => '0.08' } as unknown,
          params: 2_490_000n,
          license: 'Apache-2.0',
          isDefault: true,
        },
      ]);

      const result = await service.findAllActive();

      expect(result[0]).toEqual({
        id: 'dpdfnet2',
        label: 'Balanced',
        supportsStreaming: true,
        avgRtf: 0.08,
        params: 2_490_000,
        license: 'Apache-2.0',
        isDefault: true,
      });
    });
  });
});
