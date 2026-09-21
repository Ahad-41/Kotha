import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ChatModule } from '../chat/chat.module';
import { PrismaModule } from '../common/prisma/prisma.module';
import { LiveGateway } from './live.gateway';
import { LiveService } from './live.service';
import { MlStreamClientFactory } from './ml-stream.client';

@Module({
  imports: [
    PrismaModule,
    ChatModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      }),
    }),
  ],
  providers: [LiveService, LiveGateway, MlStreamClientFactory],
  exports: [LiveGateway, LiveService],
})
export class LiveModule {}
