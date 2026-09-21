import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class LiveStartDto {
  @ApiProperty()
  @IsString()
  modelId!: string;

  @ApiProperty({ minimum: 0, maximum: 100, default: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  strength!: number;

  @ApiProperty({ enum: [16000] })
  @Type(() => Number)
  @IsIn([16000])
  sampleRate!: number;

  @ApiPropertyOptional({
    description: 'Not implemented in this release (FR-LIVE-4, deferred)',
  })
  @IsOptional()
  @IsBoolean()
  captions?: boolean;
}
