import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class SendMessageDto {
  @ApiProperty({ enum: ['text', 'voice'], default: 'text' })
  @IsIn(['text', 'voice'])
  type!: 'text' | 'voice';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000, { message: 'Message text cannot exceed 5000 characters' })
  body?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  audioId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  autoClean?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  replyToId?: string;
}
