import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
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

  @ApiPropertyOptional({
    description:
      'E.164-ish phone number, digits only (optionally with a leading +)',
  })
  @IsOptional()
  @Matches(/^\+?[0-9]{7,15}$/, {
    message: 'phone must be 7-15 digits, optionally starting with +',
  })
  phone?: string;

  @ApiPropertyOptional({ enum: ['everyone', 'nobody'] })
  @IsOptional()
  @IsIn(['everyone', 'nobody'])
  messagePermission?: 'everyone' | 'nobody';
}
