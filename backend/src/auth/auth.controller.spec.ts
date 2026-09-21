import { ThrottlerModule } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    signup: jest.Mock;
    login: jest.Mock;
    refresh: jest.Mock;
    logout: jest.Mock;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- minimal Request stub, not a full Express Request
  const fakeRequest = { headers: { 'user-agent': 'jest-test-agent' } } as any;

  beforeEach(async () => {
    authService = {
      signup: jest
        .fn()
        .mockResolvedValue({ user: {}, accessToken: 'a', refreshToken: 'r' }),
      login: jest
        .fn()
        .mockResolvedValue({ user: {}, accessToken: 'a', refreshToken: 'r' }),
      refresh: jest
        .fn()
        .mockResolvedValue({ accessToken: 'a2', refreshToken: 'r2' }),
      logout: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      // ThrottlerModule is needed because AuthController's login route
      // carries @UseGuards(LoginThrottlerGuard), which extends ThrottlerGuard
      // and needs its DI deps satisfied even though this unit test calls
      // controller methods directly and never actually triggers the guard.
      imports: [
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 60 }]),
      ],
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = moduleRef.get(AuthController);
  });

  it('signup delegates to AuthService with the user-agent header', async () => {
    const dto = { email: 'a@b.com', password: 'password123', name: 'Ahad' };
    await controller.signup(dto, fakeRequest);
    expect(authService.signup).toHaveBeenCalledWith(dto, 'jest-test-agent');
  });

  it('login delegates to AuthService', async () => {
    const dto = { email: 'a@b.com', password: 'password123' };
    await controller.login(dto, fakeRequest);
    expect(authService.login).toHaveBeenCalledWith(dto, 'jest-test-agent');
  });

  it('refresh delegates to AuthService', async () => {
    await controller.refresh({ refreshToken: 'rt' }, fakeRequest);
    expect(authService.refresh).toHaveBeenCalledWith('rt', 'jest-test-agent');
  });

  it('logout delegates to AuthService', async () => {
    await controller.logout({ refreshToken: 'rt' });
    expect(authService.logout).toHaveBeenCalledWith('rt');
  });
});
