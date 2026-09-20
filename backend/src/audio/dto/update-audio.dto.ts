import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class UpdateAudioDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  title!: string;
}
