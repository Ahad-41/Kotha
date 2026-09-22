import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RequestUser } from '../common/types/request-user.type';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: {
    me: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    updateAvatar: jest.Mock;
    getAvatarStream: jest.Mock;
  };

  const currentUser: RequestUser = {
    id: 'user-1',
    email: 'ahad@example.com',
    role: 'user',
  };

  beforeEach(async () => {
    usersService = {
      me: jest.fn().mockResolvedValue({ id: 'user-1' }),
      update: jest.fn().mockResolvedValue({ id: 'user-1', name: 'New Name' }),
      remove: jest.fn().mockResolvedValue(undefined),
      updateAvatar: jest
        .fn()
        .mockResolvedValue({ id: 'user-1', avatarUrl: '/users/user-1/avatar' }),
      getAvatarStream: jest
        .fn()
        .mockResolvedValue({ stream: {}, mime: 'image/png' }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: usersService }],
    }).compile();

    controller = moduleRef.get(UsersController);
  });

  it('me returns the current user profile', async () => {
    const result = await controller.me(currentUser);
    expect(usersService.me).toHaveBeenCalledWith('user-1');
    expect(result).toEqual({ id: 'user-1' });
  });

  it('update delegates to UsersService with the current user id', async () => {
    await controller.update(currentUser, { name: 'New Name' });
    expect(usersService.update).toHaveBeenCalledWith('user-1', {
      name: 'New Name',
    });
  });

  it('remove delegates to UsersService with the current user id', async () => {
    await controller.remove(currentUser);
    expect(usersService.remove).toHaveBeenCalledWith('user-1');
  });

  it('uploadAvatar delegates to UsersService with the uploaded file', async () => {
    const file = { buffer: Buffer.from(''), size: 0 } as Express.Multer.File;
    await controller.uploadAvatar(currentUser, file);
    expect(usersService.updateAvatar).toHaveBeenCalledWith('user-1', file);
  });

  it('uploadAvatar rejects when no file is provided', () => {
    expect(() =>
      controller.uploadAvatar(
        currentUser,
        undefined as unknown as Express.Multer.File,
      ),
    ).toThrow(BadRequestException);
  });

  it('streamAvatar delegates to UsersService and sets the content type', async () => {
    const res = { set: jest.fn() } as unknown as import('express').Response;
    await controller.streamAvatar('user-1', res);
    expect(usersService.getAvatarStream).toHaveBeenCalledWith('user-1');
    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'image/png',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=60',
    });
  });
});
