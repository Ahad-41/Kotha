import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class SendConnectionDto {
  @ApiProperty({
    description: 'Target user UUID to send connection request to',
  })
  @IsUUID('4')
  @IsNotEmpty()
  receiverId!: string;
}
