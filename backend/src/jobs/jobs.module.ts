import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { EnhanceProcessor } from './enhance.processor';
import { JobsController } from './jobs.controller';
import { JobsGateway } from './jobs.gateway';
import { JobsService } from './jobs.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'enhance' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      }),
    }),
  ],
  controllers: [JobsController],
  providers: [JobsService, EnhanceProcessor, JobsGateway],
  exports: [JobsGateway],
})
export class JobsModule {}
