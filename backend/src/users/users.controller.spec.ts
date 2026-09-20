import { Test } from '@nestjs/testing';
import { RequestUser } from '../common/types/request-user.type';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: { me: jest.Mock; update: jest.Mock; remove: jest.Mock };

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
});
