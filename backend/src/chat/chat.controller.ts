import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AiService } from '../ai/ai.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { ChatService } from './chat.service';
import { AssistantChatDto } from './dto/assistant-chat.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { OptimizeMessageDto } from './dto/optimize-message.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { TranslateMessageDto } from './dto/translate-message.dto';

@ApiTags('chat')
@ApiBearerAuth()
@Controller()
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly aiService: AiService,
  ) {}

  @Get('conversations')
  getConversations(@CurrentUser() user: RequestUser) {
    return this.chatService.getConversations(user.id);
  }

  @Post('conversations')
  createConversation(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateConversationDto,
  ) {
    return this.chatService.createConversation(user.id, dto);
  }

  @Get('conversations/:id/messages')
  getMessages(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query('before') before?: string,
    @Query('limit') limit = '30',
  ) {
    return this.chatService.getMessages(
      user.id,
      id,
      before,
      parseInt(limit, 10) || 30,
    );
  }

  @Post('conversations/:id/messages')
  createMessage(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.createMessage(user.id, id, dto);
  }

  @Post('conversations/:id/read')
  @HttpCode(HttpStatus.OK)
  markRead(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body('messageId') messageId?: string,
  ) {
    return this.chatService.markRead(user.id, id, messageId);
  }

  @Get('users/search')
  searchUsers(@CurrentUser() user: RequestUser, @Query('q') query: string) {
    return this.chatService.searchUsers(user.id, query || '');
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('chat/ai/optimize-message')
  async optimizeMessage(
    @CurrentUser() user: RequestUser,
    @Body() dto: OptimizeMessageDto,
  ) {
    const text = await this.aiService.optimizeMessage(dto.text, user.id);
    return { text };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('chat/ai/translate-message')
  async translateMessage(
    @CurrentUser() user: RequestUser,
    @Body() dto: TranslateMessageDto,
  ) {
    const text = await this.aiService.translateMessageToEnglish(
      dto.text,
      user.id,
    );
    return { text };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('assistant/chat')
  assistantChat(
    @CurrentUser() user: RequestUser,
    @Body() dto: AssistantChatDto,
  ) {
    return this.chatService.assistantChat(user.id, dto);
  }
}
