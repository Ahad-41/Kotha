import { Test } from '@nestjs/testing';
import { RequestUser } from '../common/types/request-user.type';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

describe('JobsController', () => {
  let controller: JobsController;
  let jobsService: { findOne: jest.Mock };
  const currentUser: RequestUser = {
    id: 'user-1',
    email: 'a@b.com',
    role: 'user',
  };

  beforeEach(async () => {
    jobsService = { findOne: jest.fn().mockResolvedValue({ id: 'job-1' }) };

    const moduleRef = await Test.createTestingModule({
      controllers: [JobsController],
      providers: [{ provide: JobsService, useValue: jobsService }],
    }).compile();

    controller = moduleRef.get(JobsController);
  });

  it('delegates to JobsService with the current user id', async () => {
    const result = await controller.findOne(currentUser, 'job-1');

    expect(jobsService.findOne).toHaveBeenCalledWith('user-1', 'job-1');
    expect(result).toEqual({ id: 'job-1' });
  });
});
