import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { PublicUser } from '../auth/auth.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async me(userId: string): Promise<PublicUser> {
    const user = await this.findActiveOrThrow(userId);
    return this.toPublicUser(user);
  }

  async update(userId: string, dto: UpdateUserDto): Promise<PublicUser> {
    await this.findActiveOrThrow(userId);
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: dto,
    });
    return this.toPublicUser(user);
  }

  async remove(userId: string): Promise<void> {
    await this.findActiveOrThrow(userId);
    await this.prisma.user.delete({ where: { id: userId } });
  }

  private async findActiveOrThrow(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private toPublicUser(user: {
    id: string;
    email: string;
    name: string;
    language: string;
    avatarKey: string | null;
    createdAt: Date;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      language: user.language,
      avatarUrl: user.avatarKey ?? null,
      createdAt: user.createdAt,
    };
  }
}
