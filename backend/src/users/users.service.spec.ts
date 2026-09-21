import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { STORAGE_SERVICE } from '../storage/storage.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let usersService: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock; delete: jest.Mock };
  };
  let storage: {
    put: jest.Mock;
    getStream: jest.Mock;
    delete: jest.Mock;
    exists: jest.Mock;
  };

  const activeUser = {
    id: 'user-1',
    email: 'ahad@example.com',
    name: 'Ahad',
    language: 'bn',
    avatarKey: null,
    phone: null,
    messagePermission: 'everyone' as const,
    defaultModelId: null,
    createdAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    };
    storage = {
      put: jest.fn().mockResolvedValue(undefined),
      getStream: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
      exists: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: STORAGE_SERVICE, useValue: storage },
      ],
    }).compile();

    usersService = moduleRef.get(UsersService);
  });

  describe('me', () => {
    it('returns the public profile for an active user', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);

      const result = await usersService.me('user-1');

      expect(result).toMatchObject({
        id: 'user-1',
        email: activeUser.email,
        avatarUrl: null,
        phone: null,
        messagePermission: 'everyone',
      });
    });

    it('throws NotFoundException for a soft-deleted or missing user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(usersService.me('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates and returns the public profile', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.update.mockResolvedValue({ ...activeUser, name: 'New Name' });

      const result = await usersService.update('user-1', { name: 'New Name' });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { name: 'New Name' },
      });
      expect(result.name).toBe('New Name');
    });

    it('round-trips defaultModelId so a chosen model can be shown back to the user', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.update.mockResolvedValue({
        ...activeUser,
        defaultModelId: 'dpdfnet4',
      });

      const result = await usersService.update('user-1', {
        defaultModelId: 'dpdfnet4',
      });

      expect(result.defaultModelId).toBe('dpdfnet4');
    });

    it('round-trips phone and messagePermission', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.update.mockResolvedValue({
        ...activeUser,
        phone: '+8801700000000',
        messagePermission: 'nobody',
      });

      const result = await usersService.update('user-1', {
        phone: '+8801700000000',
        messagePermission: 'nobody',
      });

      expect(result.phone).toBe('+8801700000000');
      expect(result.messagePermission).toBe('nobody');
    });

    it('maps a duplicate phone number to a PHONE_TAKEN conflict', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: '5.22.0',
        }),
      );

      await expect(
        usersService.update('user-1', { phone: '+8801700000000' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('remove', () => {
    it('deletes the user', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.delete.mockResolvedValue(activeUser);

      await usersService.remove('user-1');

      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: 'user-1' },
      });
    });

    it('throws NotFoundException when the user is already gone', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(usersService.remove('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateAvatar', () => {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);

    it('stores the image and updates avatarKey', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      prisma.user.update.mockResolvedValue({
        ...activeUser,
        avatarKey: 'users/user-1/avatar/new.png',
      });

      const result = await usersService.updateAvatar('user-1', {
        buffer: pngHeader,
        size: pngHeader.length,
      } as Express.Multer.File);

      expect(storage.put).toHaveBeenCalled();
      expect(result.avatarUrl).toBe('/users/user-1/avatar');
    });

    it('deletes the previous avatar file when replacing it', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        avatarKey: 'users/user-1/avatar/old.png',
      });
      prisma.user.update.mockResolvedValue({
        ...activeUser,
        avatarKey: 'users/user-1/avatar/new.png',
      });

      await usersService.updateAvatar('user-1', {
        buffer: pngHeader,
        size: pngHeader.length,
      } as Express.Multer.File);

      expect(storage.delete).toHaveBeenCalledWith(
        'users/user-1/avatar/old.png',
      );
    });

    it('rejects a file that is not a recognized image', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);

      await expect(
        usersService.updateAvatar('user-1', {
          buffer: Buffer.from('not an image'),
          size: 12,
        } as Express.Multer.File),
      ).rejects.toThrow();
    });
  });

  describe('getAvatarStream', () => {
    it('throws NotFoundException when the user has no avatar', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);

      await expect(
        usersService.getAvatarStream('user-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('streams the stored avatar', async () => {
      const fakeStream = {} as NodeJS.ReadableStream;
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        avatarKey: 'users/user-1/avatar/pic.png',
      });
      storage.getStream.mockReturnValue(fakeStream);

      const result = await usersService.getAvatarStream('user-1');

      expect(storage.getStream).toHaveBeenCalledWith(
        'users/user-1/avatar/pic.png',
      );
      expect(result.mime).toBe('image/png');
    });
  });
});
