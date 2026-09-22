import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { ChatMessage } from '../ai/llm-provider.interface';
import { PrismaService } from '../common/prisma/prisma.service';
import { AssistantChatDto } from './dto/assistant-chat.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  async getConversations(userId: string, filter?: 'human' | 'assistant') {
    const where: Prisma.ConversationMemberWhereInput = { userId };
    if (filter === 'assistant') {
      where.conversation = { type: 'assistant' };
    } else {
      where.conversation = { type: { not: 'assistant' } };
    }

    const memberships = await this.prisma.conversationMember.findMany({
      where,
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    avatarKey: true,
                    isAi: true,
                  },
                },
              },
            },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                sender: { select: { id: true, name: true, isAi: true } },
              },
            },
          },
        },
      },
      orderBy: { conversation: { createdAt: 'desc' } },
    });

    const results = await Promise.all(
      memberships.map(async (m) => {
        const conv = m.conversation;
        const lastMsg = conv.messages[0] || null;

        let unreadCount = 0;
        if (m.lastReadMessageId) {
          const lastRead = await this.prisma.message.findUnique({
            where: { id: m.lastReadMessageId },
            select: { createdAt: true },
          });
          if (lastRead) {
            unreadCount = await this.prisma.message.count({
              where: {
                conversationId: conv.id,
                createdAt: { gt: lastRead.createdAt },
                senderId: { not: userId },
              },
            });
          }
        } else {
          unreadCount = await this.prisma.message.count({
            where: {
              conversationId: conv.id,
              senderId: { not: userId },
            },
          });
        }

        return {
          id: conv.id,
          type: conv.type,
          title: conv.title,
          createdAt: conv.createdAt,
          members: conv.members.map((cm) => cm.user),
          lastMessage: lastMsg
            ? {
                id: lastMsg.id,
                body: lastMsg.body,
                type: lastMsg.type,
                status: lastMsg.status,
                createdAt: lastMsg.createdAt,
                sender: lastMsg.sender,
              }
            : null,
          unreadCount,
        };
      }),
    );

    return results;
  }

  async createConversation(userId: string, dto: CreateConversationDto) {
    const allMemberIds = Array.from(new Set([userId, ...dto.memberIds]));

    if (dto.type === 'direct' && allMemberIds.length === 2) {
      const otherId = dto.memberIds[0];
      const existing = await this.findExistingDirectConversation(
        userId,
        otherId,
      );

      if (existing) {
        return {
          id: existing.id,
          type: existing.type,
          title: existing.title,
          createdAt: existing.createdAt,
          members: existing.members.map((m) => m.user),
        };
      }

      // For direct conversations between human users, they must be connected friends.
      const other = await this.prisma.user.findUnique({
        where: { id: otherId },
        select: { messagePermission: true, isAi: true },
      });

      if (!other?.isAi) {
        const isConnected = await this.prisma.connection.findFirst({
          where: {
            OR: [
              { requesterId: userId, receiverId: otherId },
              { requesterId: otherId, receiverId: userId },
            ],
            status: 'accepted',
          },
        });

        if (!isConnected) {
          throw new ForbiddenException({
            code: 'CONNECTION_REQUIRED',
            message:
              'You can only message users you are connected with. Please send a connection request first.',
          });
        }
      }

      if (other?.messagePermission === 'nobody') {
        throw new ForbiddenException({
          code: 'RECIPIENT_RESTRICTED',
          message:
            'This user is not accepting messages or calls from new contacts',
        });
      }
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        type: dto.type,
        title: dto.title,
        createdBy: userId,
        members: {
          create: allMemberIds.map((memberId) => ({
            userId: memberId,
          })),
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarKey: true,
                isAi: true,
              },
            },
          },
        },
      },
    });

    return {
      id: conversation.id,
      type: conversation.type,
      title: conversation.title,
      createdAt: conversation.createdAt,
      members: conversation.members.map((m) => m.user),
    };
  }

  async getMessages(
    userId: string,
    conversationId: string,
    before?: string,
    limit = 30,
  ) {
    await this.ensureMember(userId, conversationId);

    let cursorDate: Date | undefined;
    if (before) {
      const beforeMsg = await this.prisma.message.findUnique({
        where: { id: before },
        select: { createdAt: true },
      });
      if (beforeMsg) {
        cursorDate = beforeMsg.createdAt;
      }
    }

    const messages = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
      include: {
        sender: {
          select: { id: true, name: true, email: true, isAi: true },
        },
        audio: {
          select: {
            id: true,
            title: true,
            durationSec: true,
            originalMime: true,
            enhancedWavKey: true,
            enhancedMp3Key: true,
          },
        },
      },
    });

    return messages.reverse().map((msg) => ({
      id: msg.id,
      conversationId: msg.conversationId,
      sender: msg.sender,
      type: msg.type,
      body: msg.body,
      audio: msg.audio,
      status: msg.status,
      createdAt: msg.createdAt,
    }));
  }

  async createMessage(
    userId: string,
    conversationId: string,
    dto: SendMessageDto,
  ) {
    await this.ensureMember(userId, conversationId);

    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, isAi: true },
            },
          },
        },
      },
    });

    if (conv?.type === 'direct') {
      const otherMember = conv.members.find((m) => m.userId !== userId);
      if (otherMember && !otherMember.user.isAi) {
        const isConnected = await this.prisma.connection.findFirst({
          where: {
            OR: [
              { requesterId: userId, receiverId: otherMember.userId },
              { requesterId: otherMember.userId, receiverId: userId },
            ],
            status: 'accepted',
          },
        });
        if (!isConnected) {
          throw new ForbiddenException({
            code: 'NOT_CONNECTED',
            message: 'You can only message users you are connected with',
          });
        }
      }
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        type: dto.type,
        body: dto.body,
        audioId: dto.audioId,
        status: 'sent',
        replyToId: dto.replyToId,
      },
      include: {
        sender: {
          select: { id: true, name: true, email: true, isAi: true },
        },
        audio: {
          select: {
            id: true,
            title: true,
            durationSec: true,
            originalMime: true,
            enhancedWavKey: true,
            enhancedMp3Key: true,
          },
        },
      },
    });

    // Auto update sender's lastReadMessageId
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadMessageId: message.id },
    });

    return {
      id: message.id,
      conversationId: message.conversationId,
      sender: message.sender,
      type: message.type,
      body: message.body,
      audio: message.audio,
      status: message.status,
      createdAt: message.createdAt,
    };
  }

  async markRead(userId: string, conversationId: string, messageId?: string) {
    await this.ensureMember(userId, conversationId);

    let targetMessageId = messageId;
    if (!targetMessageId) {
      const latest = await this.prisma.message.findFirst({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      targetMessageId = latest?.id;
    }

    if (targetMessageId) {
      await this.prisma.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadMessageId: targetMessageId },
      });
    }

    return { success: true };
  }

  async searchUsers(currentUserId: string, query: string) {
    const q = query.trim();
    if (!q) return [];

    // Name matches by partial contains (as before). Email/phone require an
    // exact match, otherwise this endpoint would let anyone enumerate other
    // users' contact details by brute-forcing partial digits (ADR-024).
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { equals: q, mode: 'insensitive' } },
          { phone: { equals: q } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatarKey: true,
        isAi: true,
        messagePermission: true,
      },
      take: 20,
    });

    const userIds = users.map((u) => u.id);
    const connections = await this.prisma.connection.findMany({
      where: {
        OR: [
          { requesterId: currentUserId, receiverId: { in: userIds } },
          { requesterId: { in: userIds }, receiverId: currentUserId },
        ],
      },
    });

    const connectionMap = new Map<
      string,
      {
        status: 'none' | 'pending_sent' | 'pending_received' | 'connected';
        requestId: string | null;
      }
    >();

    for (const conn of connections) {
      const otherId =
        conn.requesterId === currentUserId ? conn.receiverId : conn.requesterId;
      if (conn.status === 'accepted') {
        connectionMap.set(otherId, {
          status: 'connected',
          requestId: conn.id,
        });
      } else if (conn.status === 'pending') {
        if (conn.requesterId === currentUserId) {
          connectionMap.set(otherId, {
            status: 'pending_sent',
            requestId: conn.id,
          });
        } else {
          connectionMap.set(otherId, {
            status: 'pending_received',
            requestId: conn.id,
          });
        }
      }
    }

    return Promise.all(
      users.map(async ({ messagePermission, ...user }) => {
        const connInfo = connectionMap.get(user.id) || {
          status: 'none',
          requestId: null,
        };
        const isConnected = connInfo.status === 'connected';
        const hasExistingConv = Boolean(
          await this.findExistingDirectConversation(currentUserId, user.id),
        );
        const canMessage =
          user.isAi ||
          ((isConnected || hasExistingConv) && messagePermission !== 'nobody');

        return {
          ...user,
          canMessage,
          connectionStatus: user.isAi ? 'connected' : connInfo.status,
          connectionRequestId: connInfo.requestId,
        };
      }),
    );
  }

  private async findExistingDirectConversation(
    userId: string,
    otherId: string,
  ) {
    return this.prisma.conversation.findFirst({
      where: {
        type: 'direct',
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: otherId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarKey: true,
                isAi: true,
              },
            },
          },
        },
      },
    });
  }

  async ensureMember(userId: string, conversationId: string) {
    const member = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!member) {
      throw new ForbiddenException('You are not a member of this conversation');
    }
    return member;
  }

  async handleAiMessageStream(
    conversationId: string,
    prompt: string,
    userId: string,
    onToken: (token: string) => void,
  ): Promise<{ id: string; body: string }> {
    const aiUser = await this.aiService.getAiUser();

    // Fetch recent 10 messages for context
    const recent = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const history = recent.reverse();

    const chatMessages: ChatMessage[] = history
      .filter((m) => Boolean(m.body))
      .map((m) => ({
        role: m.senderId === aiUser.id ? 'assistant' : 'user',
        content: m.body as string,
      }));

    if (!chatMessages.some((m) => m.content === prompt)) {
      chatMessages.push({ role: 'user', content: prompt });
    }

    let fullResponse = '';
    for await (const token of this.aiService.chatStream(chatMessages, userId)) {
      fullResponse += token;
      onToken(token);
    }

    const aiMessage = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: aiUser.id,
        type: 'text',
        body: fullResponse.trim(),
        status: 'sent',
      },
      include: {
        sender: {
          select: { id: true, name: true, email: true, isAi: true },
        },
      },
    });

    return {
      id: aiMessage.id,
      body: aiMessage.body as string,
    };
  }

  async assistantChatStream(
    userId: string,
    dto: AssistantChatDto,
    onToken: (token: string) => void,
  ): Promise<{ conversationId: string; reply: string; messageId: string }> {
    let convId = dto.conversationId;
    const aiUser = await this.aiService.getAiUser();

    if (!convId) {
      const title = dto.message.slice(0, 40).trim() || 'New Chat';
      const created = await this.createConversation(userId, {
        type: 'assistant',
        title,
        memberIds: [aiUser.id],
      });
      convId = created.id;

      // Asynchronously generate a smart AI title like ChatGPT/Claude
      const createdId = created.id;
      const initialTitle = title;
      this.aiService
        .generateConversationTitle(dto.message, userId)
        .then(async (smartTitle) => {
          if (smartTitle) {
            const current = await this.prisma.conversation.findUnique({
              where: { id: createdId },
              select: { title: true },
            });
            // Only update if not already manually fixed or changed
            if (current && current.title === initialTitle) {
              return this.prisma.conversation.update({
                where: { id: createdId },
                data: { title: smartTitle },
              });
            }
          }
        })
        .catch(() => undefined);
    }

    // Include audio transcripts if audioIds are passed
    let promptWithContext = dto.message;
    if (dto.audioIds && dto.audioIds.length > 0) {
      const transcripts = await this.prisma.transcript.findMany({
        where: { audioId: { in: dto.audioIds } },
        include: { audio: true },
      });

      if (transcripts.length > 0) {
        const contextStr = transcripts
          .map(
            (t) =>
              `[Audio Title: ${t.audio.title || 'Untitled'}]\nTranscript: ${t.text}`,
          )
          .join('\n\n');
        promptWithContext = `The user has attached the following audio transcript(s):\n"""\n${contextStr}\n"""\n\nUser Question:\n${dto.message}`;
      }
    }

    // Save user's question as a message
    await this.createMessage(userId, convId, {
      type: 'text',
      body: dto.message,
    });

    const aiMessage = await this.handleAiMessageStream(
      convId,
      promptWithContext,
      userId,
      onToken,
    );

    return {
      conversationId: convId,
      reply: aiMessage.body,
      messageId: aiMessage.id,
    };
  }

  async assistantChat(userId: string, dto: AssistantChatDto) {
    return this.assistantChatStream(userId, dto, () => undefined);
  }

  async getConversationMembers(conversationId: string) {
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarKey: true,
            isAi: true,
          },
        },
      },
    });
    return members.map((m) => m.user);
  }

  async deleteConversation(userId: string, conversationId: string) {
    await this.ensureMember(userId, conversationId);
    await this.prisma.conversation.delete({
      where: { id: conversationId },
    });
    return { ok: true };
  }

  async renameConversation(
    userId: string,
    conversationId: string,
    title: string,
  ) {
    await this.ensureMember(userId, conversationId);
    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: { title: title.trim() || 'New Chat' },
    });
  }

  async suggestTitle(userId: string, conversationId: string) {
    await this.ensureMember(userId, conversationId);
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { title: true },
    });

    // If a conversation's title is already fixed, do not re-enhance with AI
    if (conv?.title && conv.title !== 'New Chat' && conv.title !== 'Untitled') {
      return { title: conv.title };
    }

    const firstMsg = await this.prisma.message.findFirst({
      where: { conversationId, sender: { isAi: false } },
      orderBy: { createdAt: 'asc' },
    });
    const prompt = firstMsg?.body || 'General Chat';
    const smartTitle = await this.aiService.generateConversationTitle(
      prompt,
      userId,
    );
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { title: smartTitle },
    });
    return { title: smartTitle };
  }
}
