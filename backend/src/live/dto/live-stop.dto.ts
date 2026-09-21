import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class LiveStopDto {
  @ApiProperty()
  @IsBoolean()
  save!: boolean;
}
