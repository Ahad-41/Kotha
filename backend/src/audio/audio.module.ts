import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AudioController } from './audio.controller';
import { AudioService } from './audio.service';

@Module({
  imports: [BullModule.registerQueue({ name: 'enhance' })],
  controllers: [AudioController],
  providers: [AudioService],
})
export class AudioModule {}
