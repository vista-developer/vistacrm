import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      // The adapter sends dates without an offset, so the session must be UTC whatever the
      // database default is (a local Postgres defaults to the machine time zone).
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        options: '-c TimeZone=UTC',
      }),
      transactionOptions: { ...DEFAULT_TX_OPTIONS },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    try {
      const [row] = await this.$queryRaw<{ TimeZone: string }[]>`SHOW TimeZone`;
      if (row?.TimeZone !== 'UTC') {
        this.logger.error(
          `[prisma:onModuleInit] session time zone is ${row?.TimeZone ?? 'unknown'}, not UTC; timestamps may shift`,
        );
      }
    } catch (error) {
      this.logger.error(
        `[prisma:onModuleInit] time zone check failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
    } catch (error) {
      this.logger.error(
        `[prisma:onModuleDestroy] disconnect failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
