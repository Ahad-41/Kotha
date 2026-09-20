import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: ['bn', 'en'] })
  @IsOptional()
  @IsIn(['bn', 'en'])
  language?: 'bn' | 'en';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultModelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoTranscribe?: boolean;
}
