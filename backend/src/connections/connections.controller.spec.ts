import { Test } from '@nestjs/testing';
import { RequestUser } from '../common/types/request-user.type';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService } from './connections.service';

describe('ConnectionsController', () => {
  let controller: ConnectionsController;
  let service: {
    sendRequest: jest.Mock;
    getRequests: jest.Mock;
    acceptRequest: jest.Mock;
    rejectRequest: jest.Mock;
    cancelRequest: jest.Mock;
    getFriends: jest.Mock;
    removeFriend: jest.Mock;
  };

  const currentUser: RequestUser = {
    id: 'u1',
    email: 'user1@example.com',
    role: 'user',
  };

  beforeEach(async () => {
    service = {
      sendRequest: jest
        .fn()
        .mockResolvedValue({ id: 'conn-1', status: 'pending' }),
      getRequests: jest.fn().mockResolvedValue({ incoming: [], outgoing: [] }),
      acceptRequest: jest
        .fn()
        .mockResolvedValue({ id: 'conn-1', status: 'accepted' }),
      rejectRequest: jest.fn().mockResolvedValue({ success: true }),
      cancelRequest: jest.fn().mockResolvedValue({ success: true }),
      getFriends: jest.fn().mockResolvedValue([]),
      removeFriend: jest.fn().mockResolvedValue({ success: true }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [ConnectionsController],
      providers: [{ provide: ConnectionsService, useValue: service }],
    }).compile();

    controller = moduleRef.get(ConnectionsController);
  });

  it('sendRequest delegates to ConnectionsService', async () => {
    const res = await controller.sendRequest(currentUser, { receiverId: 'u2' });
    expect(service.sendRequest).toHaveBeenCalledWith('u1', 'u2');
    expect(res).toEqual({ id: 'conn-1', status: 'pending' });
  });

  it('getRequests delegates to ConnectionsService', async () => {
    const res = await controller.getRequests(currentUser);
    expect(service.getRequests).toHaveBeenCalledWith('u1');
    expect(res).toEqual({ incoming: [], outgoing: [] });
  });

  it('acceptRequest delegates to ConnectionsService', async () => {
    const res = await controller.acceptRequest(currentUser, 'req-1');
    expect(service.acceptRequest).toHaveBeenCalledWith('u1', 'req-1');
    expect(res).toEqual({ id: 'conn-1', status: 'accepted' });
  });

  it('rejectRequest delegates to ConnectionsService', async () => {
    const res = await controller.rejectRequest(currentUser, 'req-1');
    expect(service.rejectRequest).toHaveBeenCalledWith('u1', 'req-1');
    expect(res).toEqual({ success: true });
  });

  it('cancelRequest delegates to ConnectionsService', async () => {
    const res = await controller.cancelRequest(currentUser, 'req-1');
    expect(service.cancelRequest).toHaveBeenCalledWith('u1', 'req-1');
    expect(res).toEqual({ success: true });
  });

  it('getFriends delegates to ConnectionsService', async () => {
    const res = await controller.getFriends(currentUser);
    expect(service.getFriends).toHaveBeenCalledWith('u1');
    expect(res).toEqual([]);
  });

  it('removeFriend delegates to ConnectionsService', async () => {
    const res = await controller.removeFriend(currentUser, 'u2');
    expect(service.removeFriend).toHaveBeenCalledWith('u1', 'u2');
    expect(res).toEqual({ success: true });
  });
});
