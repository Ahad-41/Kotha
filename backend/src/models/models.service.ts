import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MlServiceClient } from '../ml-service/ml-service.client';

export interface PublicModel {
  id: string;
  label: string;
  supportsStreaming: boolean;
  avgRtf: number | null;
  params: number | null;
  license: string | null;
  isDefault: boolean;
}

@Injectable()
export class ModelsService implements OnModuleInit {
  private readonly logger = new Logger(ModelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mlServiceClient: MlServiceClient,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.syncFromMlService();
    } catch (error) {
      this.logger.warn(
        `Could not sync models from ml-service at startup: ${(error as Error).message}`,
      );
    }
  }

  async syncFromMlService(): Promise<void> {
    const models = await this.mlServiceClient.getModels();
    for (const model of models) {
      await this.prisma.model.upsert({
        where: { id: model.id },
        create: {
          id: model.id,
          label: model.label,
          supportsStreaming: model.supportsStreaming,
          params: model.params !== null ? BigInt(model.params) : null,
          license: model.license,
          avgRtf: model.avgRtf,
          isDefault: model.isDefault,
          isActive: true,
        },
        update: {
          label: model.label,
          supportsStreaming: model.supportsStreaming,
          params: model.params !== null ? BigInt(model.params) : null,
          license: model.license,
          avgRtf: model.avgRtf,
          isDefault: model.isDefault,
          isActive: true,
        },
      });
    }
    this.logger.log(`Synced ${models.length} model(s) from ml-service`);
  }

  async findAllActive(): Promise<PublicModel[]> {
    let models = await this.prisma.model.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
    });
    if (models.length === 0) {
      try {
        await this.syncFromMlService();
        models = await this.prisma.model.findMany({
          where: { isActive: true },
          orderBy: { id: 'asc' },
        });
      } catch (error) {
        this.logger.warn(
          `Could not sync models on demand: ${(error as Error).message}`,
        );
      }
    }
    return models.map((model) => ({
      id: model.id,
      label: model.label,
      supportsStreaming: model.supportsStreaming,
      avgRtf: model.avgRtf !== null ? Number(model.avgRtf) : null,
      params: model.params !== null ? Number(model.params) : null,
      license: model.license,
      isDefault: model.isDefault,
    }));
  }
}
