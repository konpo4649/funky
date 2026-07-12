import cron from 'node-cron';
import moment from 'moment';
import prisma from '../db/prisma_client';
// import WebSocket from 'ws';
import {
    processSixHourTokenBalance,
    processWeeklyBonus
} from '../lib/trackingTokenBalanceEthereum';
import {
    setProbability,
    registerAllEthereumTokens
} from '../lib/trackingTokensEthereum';
import { updateHoldingDateMilestones } from '../lib/holdingDateService';
import { checkingHoldingDateFromOnChain } from '../lib/optimizedHoldingDateChecker';
import {
    startRealtimeEventListener,
    stopRealtimeEventListener
} from '../lib/realtimeEventListener';
import {
    processScheduledTierUpdates,
    cleanupOldScheduledUpdates
} from '../lib/tierScheduler';
import { updateAllUsersHoldingDuration } from '../lib/hourlyHoldingDurationUpdater';
import { walletBalanceMonitor } from '../lib/walletBalanceMonitor';
import { withPostgresAdvisoryJobLock } from '../lib/distributedJobLock';
import { safeLogError } from '../utils/safeLogger';

// const wss = new WebSocket.Server({ port: 5001 });

type TrackingScheduledTask = cron.ScheduledTask & {
    destroy?: () => void;
};
type TrackingTask = () => void | Promise<void>;

let trackingSchedulersStarted = false;
let trackingSchedulerTasks: TrackingScheduledTask[] = [];

const scheduleTrackingTask = (
    expression: string,
    task: TrackingTask
): TrackingScheduledTask => {
    const guardedTask = () => {
        try {
            const result = task();
            if (result instanceof Promise) {
                void result.catch(error => {
                    safeLogError('tracking_scheduled_task', error, { expression });
                });
            }
        } catch (error) {
            safeLogError('tracking_scheduled_task', error, { expression });
        }
    };
    const scheduledTask = cron.schedule(expression, guardedTask, {
        timezone: 'UTC'
    }) as TrackingScheduledTask;
    trackingSchedulerTasks.push(scheduledTask);
    return scheduledTask;
};

export const startTrackingSchedulers = (): void => {
    if (trackingSchedulersStarted) {
        return;
    }

    trackingSchedulersStarted = true;

    // Six-hour token balance update - runs every 6 hours
    scheduleTrackingTask('0 */6 * * *', async () => {
        const currentTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'six_hour_token_balance_update',
                () => processSixHourTokenBalance()
            );
        } catch (error) {
            safeLogError('tracking_six_hour_token_balance', error);
            throw error;
        }
    });
    // ============================================================================
    // DAILY BATCH FALLBACK SYSTEM (Safety Net at 22:00 UTC)
    // ============================================================================
    // NOTE: With the real-time event-driven system now active, this daily batch
    // serves as a SAFETY NET to catch any users that were missed by real-time
    // processing due to:
    // - WebSocket connection issues
    // - Transactions before real-time system deployment
    // - Any edge cases or bugs
    //
    // The real-time system handles 99%+ of updates instantly. This batch only
    // processes users whose database hasn't been updated recently (> 24 hours).
    //
    // IMPORTANT: You can disable this cron job entirely if you trust the real-time
    // system. To disable, comment out the entire cron.schedule block below.
    // ============================================================================

    // RE-ENABLED: Safety net for WebSocket/Etherscan misses (catches missed transactions)
    scheduleTrackingTask('0 22 * * *', async () => {
        const startTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'daily_holding_date_fallback',
                async () => {
                    // STEP 1: Calculate holding dates for users NOT recently updated by real-time
                    const calcStartTime = Date.now();

                    // Only process users whose updatedAt is older than 24 hours
                    // (Real-time system updates this field immediately)
                    const oneDayAgo = moment.utc().subtract(24, 'hours').toDate();
                    const staleUsers = await prisma.user.count({
                        where: {
                            updatedAt: {
                                lt: oneDayAgo
                            },
                            holdingDate: {
                                gt: 0
                            }
                        }
                    });

                    if (staleUsers > 0) {
                        await checkingHoldingDateFromOnChain();
                        const calcDuration = (
                            (Date.now() - calcStartTime) /
                            1000
                        ).toFixed(2);

                        // STEP 2: Update smart contract with fee tiers for fallback users
                        const contractStartTime = Date.now();
                        await updateHoldingDateMilestones();
                        const contractDuration = (
                            (Date.now() - contractStartTime) /
                            1000
                        ).toFixed(2);
                    } else {
                    }

                    const totalDuration = (
                        (Date.now() - Date.parse(startTime)) /
                        1000
                    ).toFixed(2);
                    const endTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');
                }
            );
        } catch (error) {
            const errorTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');
            void errorTime;
            safeLogError('tracking_daily_batch_fallback', error);
            throw error;
        }
    });
    // Weekly bonus schedule - runs every Monday at midnight UTC
    scheduleTrackingTask('0 0 * * 1', async () => {
        const lockResult = await withPostgresAdvisoryJobLock(
            'weekly_bonus_monday',
            () => processWeeklyBonus()
        );
        if (lockResult.status !== 'acquired') {
            return;
        }

        const result = lockResult.result;
        if (result.failedUserCount > 0) {
            safeLogError('tracking_weekly_bonus_partial_failure', new Error('weekly_bonus_partial_failure'), {
                failedUserCount: result.failedUserCount,
                processedUserCount: result.processedUserCount
            });
        }
    });

    // Set probability of prize every custom interval
    scheduleTrackingTask('0 */8 * * *', async () => {
        try {
            await withPostgresAdvisoryJobLock(
                'set_probability_eight_hourly',
                () => setProbability()
            );
        } catch (error) {
            safeLogError('tracking_set_probability', error);
        }
    });

    // Start to track all token that hold admin wallet address every custom interval
    scheduleTrackingTask('0 1-23/8 * * *', async () => {
        try {
            await withPostgresAdvisoryJobLock(
                'ethereum_token_registration_eight_hourly',
                () => registerAllEthereumTokens()
            );
        } catch (error) {
            safeLogError('tracking_register_all_ethereum_tokens', error);
        }
    });

    // Expire old ticket codes daily at midnight UTC
    scheduleTrackingTask('0 0 * * *', async () => {
        try {
            const thirtyDaysAgo = moment.utc().subtract(30, 'days').toDate();

            await withPostgresAdvisoryJobLock(
                'ticket_code_expiration_daily',
                () =>
                    prisma.ticketCode.updateMany({
                        where: {
                            status: 'PENDING',
                            created_at: {
                                lt: thirtyDaysAgo
                            }
                        },
                        data: {
                            status: 'EXPIRED'
                        }
                    }
                )
            );
        } catch (error) {
            safeLogError('tracking_expire_old_ticket_codes', error);
            throw error;
        }
    });

    // ============================================================================
    // REAL-TIME HOLDING DATE SYSTEM (Event-Driven + Scheduled Updates)
    // ============================================================================
    // This provides near-instant fee tier updates by:
    // 1. Real-Time Event Listener: Detects Transfer events via WebSocket
    // 2. Scheduled Tier Updates: Processes tier boundary crossings hourly
    // 3. Cleanup: Removes old scheduled updates daily
    // ============================================================================

    // Start real-time event listener for Transfer events
    startRealtimeEventListener();

    // Process scheduled tier updates every hour
    scheduleTrackingTask('0 * * * *', async () => {
        const currentTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'scheduled_tier_updates_hourly',
                () => processScheduledTierUpdates()
            );
        } catch (error) {
            safeLogError('tracking_process_scheduled_tier_updates', error);
            throw error;
        }
    });

    // Cleanup old scheduled updates daily at 2 AM UTC
    scheduleTrackingTask('0 2 * * *', async () => {
        const currentTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'scheduled_tier_cleanup_daily',
                () => cleanupOldScheduledUpdates()
            );
        } catch (error) {
            safeLogError('tracking_cleanup_old_scheduled_updates', error);
            throw error;
        }
    });

    // ============================================================================
    // HOURLY HOLDING DURATION UPDATE
    // ============================================================================
    // Calculates average holding duration for all users every hour
    // Updates user.updatedAt timestamp for "Last updated" display on frontend
    // Emits WebSocket event to refresh frontend my-wallet page in real-time
    // ============================================================================

    // Update average holding duration for all users every hour
    scheduleTrackingTask('0 * * * *', async () => {
        const currentTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'hourly_holding_duration_update',
                () => updateAllUsersHoldingDuration()
            );
        } catch (error) {
            safeLogError('tracking_update_hourly_holding_duration', error);
            throw error;
        }
    });

    // ============================================================================
    // DAILY ADMIN WALLET BALANCE CHECK (3 AM UTC)
    // ============================================================================
    // Monitors admin wallet balance and predicts when gas fees will be insufficient
    // Sends Discord alerts proactively before running out of funds
    // ============================================================================

    // Check admin wallet balance daily at 3 AM UTC
    scheduleTrackingTask('0 3 * * *', async () => {
        const currentTime = moment.utc().format('YYYY-MM-DD HH:mm:ss');

        try {
            await withPostgresAdvisoryJobLock(
                'admin_wallet_balance_daily_check',
                () => walletBalanceMonitor.performDailyBalanceCheck()
            );
        } catch (error) {
            safeLogError('tracking_admin_wallet_balance_check', error);
            throw error;
        }
    });
};

export const stopTrackingSchedulers = async (): Promise<void> => {
    for (const task of trackingSchedulerTasks) {
        task.stop();
        task.destroy?.();
    }

    trackingSchedulerTasks = [];
    trackingSchedulersStarted = false;

    try {
        await stopRealtimeEventListener();
    } catch (error) {
        safeLogError('tracking_stop_realtime_event_listener', error);
        throw error;
    }
};
