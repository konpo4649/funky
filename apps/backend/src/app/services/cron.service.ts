import cron from 'node-cron';
import { SnapshotService } from './snapshot.service';
import { safeLogError } from '../utils/safeLogger';

export class CronService {
  private static isRunning = false;
  private static dailySnapshotStarted = false;

  /**
   * Start the daily snapshot cron job
   * Runs every day at UTC 00:00
   */
  static startDailySnapshot(): void {
    if (this.dailySnapshotStarted) {
      return;
    }

    // Run every day at 00:00 UTC
    cron.schedule('0 0 * * *', async () => {
      if (this.isRunning) {
        return;
      }

      this.isRunning = true;

      try {
        const result = await SnapshotService.runDailyProcess();
        if (result.verificationFailedCount > 0) {
          safeLogError('cron_daily_snapshot_partial_failure', new Error('snapshot_verification_partial_failure'), {
            failedCount: result.verificationFailedCount,
            totalChecked: result.totalChecked
          });
        }
        if (result.distributionFailedCount > 0) {
          safeLogError('cron_daily_snapshot_distribution_partial_failure', new Error('snapshot_distribution_partial_failure'), {
            failedCount: result.distributionFailedCount
          });
        }
      } catch (error) {
        safeLogError('cron_daily_snapshot', error);
        throw error;
      } finally {
        this.isRunning = false;
      }
    }, {
      scheduled: true,
      timezone: 'UTC'
    });

    this.dailySnapshotStarted = true;

  }

  /**
   * Start all cron jobs
   */
  static startAllCronJobs(): void {
    this.startDailySnapshot();
  }

  /**
   * Stop all cron jobs
   */
  static stopAllCronJobs(): void {
    cron.getTasks().forEach(task => {
      task.stop();
    });
    this.dailySnapshotStarted = false;
  }
}
