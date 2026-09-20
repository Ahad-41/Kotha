import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let usersService: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock; delete: jest.Mock };
  };

  const activeUser = {
    id: 'user-1',
    email: 'ahad@example.com',
    name: 'Ahad',
    language: 'bn',
    avatarKey: null,
    createdAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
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
});
