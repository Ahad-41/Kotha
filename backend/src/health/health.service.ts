import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  async ready(): Promise<{
    status: 'ok';
    checks: { database: 'ok'; redis: 'ok' };
  }> {
    await this.checkDatabase();
    await this.checkRedis();
    return { status: 'ok', checks: { database: 'ok', redis: 'ok' } };
  }

  private async checkDatabase(): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database is not reachable');
    }
  }

  private async checkRedis(): Promise<void> {
    const url = this.configService.getOrThrow<string>('REDIS_URL');
    const client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
    try {
      await client.connect();
      await client.ping();
    } catch {
      throw new ServiceUnavailableException('Redis is not reachable');
    } finally {
      client.disconnect();
    }
  }
}
