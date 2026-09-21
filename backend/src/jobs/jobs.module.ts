import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { EnhanceProcessor } from './enhance.processor';
import { JobsController } from './jobs.controller';
import { JobsGateway } from './jobs.gateway';
import { JobsService } from './jobs.service';
import { TranscribeProcessor } from './transcribe.processor';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'enhance' }, { name: 'transcribe' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      }),
    }),
  ],
  controllers: [JobsController],
  providers: [JobsService, EnhanceProcessor, TranscribeProcessor, JobsGateway],
  exports: [JobsGateway, JobsService],
})
export class JobsModule {}
