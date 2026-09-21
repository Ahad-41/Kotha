import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class TranscribeAudioDto {
  @ApiPropertyOptional({ enum: ['bn', 'en', 'auto'], default: 'auto' })
  @IsOptional()
  @IsString()
  @IsIn(['bn', 'en', 'auto'])
  language?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  useEnhanced?: boolean;
}
