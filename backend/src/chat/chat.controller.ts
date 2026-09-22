import {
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AiService } from '../ai/ai.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { ChatGateway } from './chat.gateway';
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
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get('conversations')
  getConversations(
    @CurrentUser() user: RequestUser,
    @Query('filter') filter?: 'human' | 'assistant',
  ) {
    return this.chatService.getConversations(user.id, filter);
  }

  @Delete('conversations/:id')
  deleteConversation(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ) {
    return this.chatService.deleteConversation(user.id, id);
  }

  @Patch('conversations/:id')
  renameConversation(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body('title') title: string,
  ) {
    return this.chatService.renameConversation(user.id, id, title);
  }

  @Post('conversations/:id/suggest-title')
  suggestTitle(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ) {
    return this.chatService.suggestTitle(user.id, id);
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
  async createMessage(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    const message = await this.chatService.createMessage(user.id, id, dto);
    await this.chatGateway.broadcastNewMessage(id, message);
    return message;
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

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('assistant/chat/stream')
  async assistantChatStream(
    @CurrentUser() user: RequestUser,
    @Body() dto: AssistantChatDto,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      const result = await this.chatService.assistantChatStream(
        user.id,
        dto,
        (token) => {
          res.write(`data: ${JSON.stringify({ token })}\n\n`);
        },
      );
      res.write(
        `data: ${JSON.stringify({
          done: true,
          conversationId: result.conversationId,
          messageId: result.messageId,
          reply: result.reply,
        })}\n\n`,
      );
    } catch (err) {
      res.write(
        `data: ${JSON.stringify({
          error: (err as Error).message || 'Streaming failed',
        })}\n\n`,
      );
    } finally {
      res.end();
    }
  }
}
