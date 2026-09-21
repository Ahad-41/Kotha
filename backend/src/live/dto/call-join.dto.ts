import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CallJoinDto {
  @ApiProperty({ description: 'The conversation this call happens in' })
  @IsUUID()
  roomId!: string;
}
