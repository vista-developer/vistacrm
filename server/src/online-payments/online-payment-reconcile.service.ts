import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  ONLINE_PAYMENT_PROCESSING_MAX_DAYS,
  ONLINE_PAYMENT_RECHECK_OPEN_MS,
  ONLINE_PAYMENT_RECHECK_PROCESSING_MS,
  ONLINE_PAYMENT_RECONCILE_BATCH,
  ONLINE_PAYMENT_RECONCILE_FIRST_RUN_MS,
  ONLINE_PAYMENT_RECONCILE_INTERVAL_MS,
} from '../common/constants';
import { describeError } from '../common/errors/describe-error';
import { PrismaService } from '../prisma/prisma.service';
import { PAYMENT_ROW, OnlinePaymentsService } from './online-payments.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from './payment-gateway';

const DAY_MS = 86_400_000;

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * Finds payments whose webhook never came (plan 19b, 5.7): a plain timer that
 * is not awaited and does not keep the process alive, one run at a time.
 * Safe on two servers, because settling is repeatable. It asks only about the
 * current mode, never runs without keys, and logs ids and counts only.
 */
@Injectable()
export class OnlinePaymentReconcileService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(OnlinePaymentReconcileService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: OnlinePaymentsService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  onModuleInit(): void {
    if (isTestRun() || this.gateway.mode === 'OFF') return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(
        () => void this.tick(),
        ONLINE_PAYMENT_RECONCILE_INTERVAL_MS,
      );
      this.every.unref();
    }, ONLINE_PAYMENT_RECONCILE_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** One run at a time; never throws. Returns how many rows were looked at. */
  async tick(now: Date = new Date()): Promise<number> {
    if (this.running || this.gateway.mode === 'OFF') return 0;
    this.running = true;
    let looked = 0;
    try {
      const livemode = this.gateway.mode === 'LIVE';
      const openBefore = new Date(
        now.getTime() - ONLINE_PAYMENT_RECHECK_OPEN_MS,
      );
      const processingBefore = new Date(
        now.getTime() - ONLINE_PAYMENT_RECHECK_PROCESSING_MS,
      );
      const rows = await this.prisma.onlinePayment.findMany({
        where: {
          livemode,
          OR: [
            {
              status: 'OPEN',
              createdAt: { lt: openBefore },
              OR: [{ checkedAt: null }, { checkedAt: { lt: openBefore } }],
            },
            {
              status: 'PROCESSING',
              OR: [
                { checkedAt: null },
                { checkedAt: { lt: processingBefore } },
              ],
            },
          ],
        },
        orderBy: [
          { checkedAt: { sort: 'asc', nulls: 'first' } },
          { id: 'asc' },
        ],
        take: ONLINE_PAYMENT_RECONCILE_BATCH,
        select: PAYMENT_ROW,
      });
      const giveUpBefore =
        now.getTime() - ONLINE_PAYMENT_PROCESSING_MAX_DAYS * DAY_MS;
      for (const row of rows) {
        looked += 1;
        try {
          // Ask first. A throw (anything but "no such session") skips the
          // give-up on this tick; only a row that is still PROCESSING after a
          // successful answer is given up.
          await this.payments.reconcileRow(row);
          if (
            row.status === 'PROCESSING' &&
            row.createdAt.getTime() < giveUpBefore
          ) {
            await this.giveUp(row.id);
          }
        } catch (error) {
          this.logger.error(
            `[online-payments:reconcile] payment=${row.id} ${describeError(error)}`,
          );
          await this.touch(row.id);
        }
      }
      if (looked > 0) {
        this.logger.log(`[online-payments:reconcile] looked=${looked}`);
      }
    } catch (error) {
      this.logger.error(`[online-payments:reconcile] ${describeError(error)}`);
    } finally {
      this.running = false;
    }
    return looked;
  }

  /** A delayed method that never confirmed: the attempt ends. */
  private async giveUp(paymentId: string): Promise<void> {
    await this.prisma.onlinePayment.updateMany({
      where: { id: paymentId, status: 'PROCESSING' },
      data: { status: 'FAILED', checkedAt: new Date() },
    });
    this.logger.warn(
      `[online-payments:reconcile] payment=${paymentId} gave up`,
    );
  }

  /** So a row the provider cannot answer for is not asked again at once. */
  private async touch(paymentId: string): Promise<void> {
    try {
      await this.prisma.onlinePayment.updateMany({
        where: { id: paymentId },
        data: { checkedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(
        `[online-payments:reconcile] payment=${paymentId} ${describeError(error)}`,
      );
    }
  }
}
