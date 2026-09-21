import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { STORAGE_SERVICE, StorageService } from '../storage/storage.service';
import {
  detectImageMime,
  extensionForImageMime,
  isAcceptedImageMime,
} from './avatar-mime.util';
import { UpdateUserDto } from './dto/update-user.dto';
import { PublicUser, toPublicUser } from './user.mapper';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async me(userId: string): Promise<PublicUser> {
    const user = await this.findActiveOrThrow(userId);
    return toPublicUser(user);
  }

  async update(userId: string, dto: UpdateUserDto): Promise<PublicUser> {
    await this.findActiveOrThrow(userId);
    try {
      const user = await this.prisma.user.update({
        where: { id: userId },
        data: dto,
      });
      return toPublicUser(user);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'PHONE_TAKEN',
          message: 'This phone number is already registered to another account',
        });
      }
      throw err;
    }
  }

  async remove(userId: string): Promise<void> {
    await this.findActiveOrThrow(userId);
    await this.prisma.user.delete({ where: { id: userId } });
  }

  async updateAvatar(
    userId: string,
    file: Express.Multer.File,
  ): Promise<PublicUser> {
    const existing = await this.findActiveOrThrow(userId);

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new PayloadTooLargeException('Avatar image exceeds the 5 MB limit');
    }

    const detectedMime = detectImageMime(file.buffer);
    if (!detectedMime || !isAcceptedImageMime(detectedMime)) {
      throw new UnsupportedMediaTypeException(
        'Avatar must be a PNG, JPEG, or WebP image',
      );
    }

    const ext = extensionForImageMime(detectedMime);
    const avatarKey = `users/${userId}/avatar/${randomUUID()}.${ext}`;
    await this.storage.put(avatarKey, file.buffer);

    if (existing.avatarKey) {
      await this.storage.delete(existing.avatarKey).catch(() => undefined);
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarKey },
    });
    return toPublicUser(user);
  }

  async getAvatarStream(userId: string) {
    const user = await this.findActiveOrThrow(userId);
    if (!user.avatarKey) {
      throw new NotFoundException('This user has no avatar');
    }
    return {
      stream: this.storage.getStream(user.avatarKey),
      mime: detectMimeFromKey(user.avatarKey),
    };
  }

  private async findActiveOrThrow(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}

function detectMimeFromKey(key: string): string {
  if (key.endsWith('.png')) return 'image/png';
  if (key.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}
