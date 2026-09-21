import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { AudioService } from './audio.service';
import { ListAudioQueryDto } from './dto/list-audio-query.dto';
import { TranscribeAudioDto } from './dto/transcribe-audio.dto';
import { UpdateAudioDto } from './dto/update-audio.dto';
import { UploadAudioDto } from './dto/upload-audio.dto';

const MAX_UPLOAD_BYTES_CEILING = 50 * 1024 * 1024; // coarse safety net; AudioService enforces MAX_UPLOAD_MB precisely

@ApiTags('audio')
@ApiBearerAuth()
@Controller('audio')
export class AudioController {
  constructor(private readonly audioService: AudioService) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES_CEILING } }),
  )
  @HttpCode(HttpStatus.ACCEPTED)
  create(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadAudioDto,
  ) {
    if (!file) {
      throw new BadRequestException('file is required');
    }
    return this.audioService.create(user.id, file, dto);
  }

  @Get()
  findAll(@CurrentUser() user: RequestUser, @Query() query: ListAudioQueryDto) {
    return this.audioService.findAll(user.id, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.audioService.findOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateAudioDto,
  ) {
    return this.audioService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.audioService.remove(user.id, id);
  }

  @Get(':id/original')
  async streamOriginal(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mime } = await this.audioService.getOriginalStream(
      user.id,
      id,
    );
    res.set({ 'Content-Type': mime });
    return new StreamableFile(stream);
  }

  @Get(':id/enhanced')
  async streamEnhanced(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query('format') format: 'wav' | 'mp3' = 'wav',
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mime } = await this.audioService.getEnhancedStream(
      user.id,
      id,
      format,
    );
    res.set({ 'Content-Type': mime });
    return new StreamableFile(stream);
  }

  @Post(':id/transcribe')
  @HttpCode(HttpStatus.ACCEPTED)
  transcribe(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: TranscribeAudioDto,
  ) {
    return this.audioService.transcribe(user.id, id, dto);
  }

  @Get(':id/transcript')
  getTranscript(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.audioService.getTranscript(user.id, id);
  }

  @Post(':id/summarize')
  @HttpCode(HttpStatus.ACCEPTED)
  summarize(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.audioService.summarize(user.id, id);
  }

  @Get(':id/quality')
  getQuality(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.audioService.getQuality(user.id, id);
  }
}
