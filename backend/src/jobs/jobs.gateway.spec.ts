import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { JobsGateway } from './jobs.gateway';

describe('JobsGateway', () => {
  let gateway: JobsGateway;
  let jwtService: { verify: jest.Mock };
  let configService: { getOrThrow: jest.Mock };

  const makeClient = (token?: string): Socket => {
    return {
      handshake: { auth: token !== undefined ? { token } : {} },
      join: jest.fn(),
      disconnect: jest.fn(),
    } as unknown as Socket;
  };

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    configService = { getOrThrow: jest.fn().mockReturnValue('secret') };
    gateway = new JobsGateway(
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
    );
  });

  describe('handleConnection', () => {
    it('joins the per-user room when the token is valid', () => {
      jwtService.verify.mockReturnValue({
        sub: 'user-1',
        email: 'a@b.com',
        role: 'user',
      });
      const client = makeClient('valid-token');

      gateway.handleConnection(client);

      expect(client.join).toHaveBeenCalledWith('user:user-1');
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('disconnects when no token is provided', () => {
      const client = makeClient();

      gateway.handleConnection(client);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
    });

    it('disconnects when the token is invalid', () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('invalid signature');
      });
      const client = makeClient('bad-token');

      gateway.handleConnection(client);

      expect(client.disconnect).toHaveBeenCalledWith(true);
    });
  });

  describe('emitJobUpdated', () => {
    it('emits job.updated to the user room', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      // @ts-expect-error -- private field, set directly for the test
      gateway.server = { to };

      gateway.emitJobUpdated('user-1', {
        jobId: 'j1',
        audioId: 'a1',
        status: 'done',
        error: null,
      });

      expect(to).toHaveBeenCalledWith('user:user-1');
      expect(emit).toHaveBeenCalledWith('job.updated', {
        jobId: 'j1',
        audioId: 'a1',
        status: 'done',
        error: null,
      });
    });
  });
});
