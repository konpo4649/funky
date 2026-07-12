type MockScheduledTask = {
    expression: string;
    callback: () => Promise<void> | void;
    start: jest.Mock;
    stop: jest.Mock;
    now: jest.Mock;
    destroy: jest.Mock;
};

let mockCreatedTasks: MockScheduledTask[] = [];

const mockSchedule = jest.fn((expression: string, callback: () => Promise<void> | void) => {
    const task = {
        expression,
        callback,
        start: jest.fn(),
        stop: jest.fn(),
        now: jest.fn(),
        destroy: jest.fn()
    };
    mockCreatedTasks.push(task);
    return task;
});

export {};

const mockStartRealtimeEventListener = jest.fn();
const mockStopRealtimeEventListener = jest.fn().mockResolvedValue(undefined);
const mockProcessSixHourTokenBalance = jest.fn();
const mockProcessWeeklyBonus = jest.fn().mockResolvedValue({
    processedUserCount: 0,
    failedUserCount: 0
});
const mockSetProbability = jest.fn();
const mockRegisterAllEthereumTokens = jest.fn();
type MockJobLockResult =
    | { status: 'acquired'; result: unknown }
    | { status: 'skipped' };
const mockWithPostgresAdvisoryJobLock = jest.fn<
    Promise<MockJobLockResult>,
    [string, () => Promise<unknown>]
>(
    async (_jobName: string, run: () => Promise<unknown>) => ({
        status: 'acquired' as const,
        result: await run()
    })
);
const mockSafeLogError = jest.fn();
const mockProcessScheduledTierUpdates = jest.fn();
const mockCleanupOldScheduledUpdates = jest.fn();
const mockUpdateAllUsersHoldingDuration = jest.fn();
const mockPerformDailyBalanceCheck = jest.fn();

const mockPrisma = {
    user: {
        count: jest.fn()
    },
    ticketCode: {
        updateMany: jest.fn()
    }
};

jest.mock('node-cron', () => ({
    __esModule: true,
    default: {
        schedule: mockSchedule
    },
    schedule: mockSchedule
}));

jest.mock('../routes/routes', () => {
    const express = require('express');
    return {
        Router: express.Router()
    };
});

jest.mock('../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../lib/trackingTokenBalanceEthereum', () => ({
    processSixHourTokenBalance: mockProcessSixHourTokenBalance,
    processWeeklyBonus: mockProcessWeeklyBonus
}));

jest.mock('../lib/trackingTokensEthereum', () => ({
    setProbability: mockSetProbability,
    registerAllEthereumTokens: mockRegisterAllEthereumTokens
}));

jest.mock('../lib/distributedJobLock', () => ({
    withPostgresAdvisoryJobLock: mockWithPostgresAdvisoryJobLock
}));

jest.mock('../lib/holdingDateService', () => ({
    updateHoldingDateMilestones: jest.fn()
}));

jest.mock('../lib/optimizedHoldingDateChecker', () => ({
    checkingHoldingDateFromOnChain: jest.fn()
}));

jest.mock('../lib/realtimeEventListener', () => ({
    startRealtimeEventListener: mockStartRealtimeEventListener,
    stopRealtimeEventListener: mockStopRealtimeEventListener
}));

jest.mock('../lib/tierScheduler', () => ({
    processScheduledTierUpdates: mockProcessScheduledTierUpdates,
    cleanupOldScheduledUpdates: mockCleanupOldScheduledUpdates
}));

jest.mock('../lib/hourlyHoldingDurationUpdater', () => ({
    updateAllUsersHoldingDuration: mockUpdateAllUsersHoldingDuration
}));

jest.mock('../lib/walletBalanceMonitor', () => ({
    walletBalanceMonitor: {
        performDailyBalanceCheck: mockPerformDailyBalanceCheck
    }
}));

jest.mock('../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError,
    safeLogWarn: jest.fn(),
    sanitizeLogText: jest.fn((value: string) => value)
}));

describe('tracking service startup boundary', () => {
    const originalSessionSecret = process.env.SESSION_SECRET;

    beforeEach(() => {
        jest.resetModules();
        jest.clearAllMocks();
        mockCreatedTasks = [];
        process.env.SESSION_SECRET = 'codex-test-session-secret';
    });

    afterEach(() => {
        if (originalSessionSecret === undefined) {
            delete process.env.SESSION_SECRET;
        } else {
            process.env.SESSION_SECRET = originalSessionSecret;
        }
    });

    it('does not start tracking schedulers when the HTTP app is imported', async () => {
        await import('../index');

        expect(mockSchedule).not.toHaveBeenCalled();
        expect(mockStartRealtimeEventListener).not.toHaveBeenCalled();
    });

    it('keeps trackingService import safe until explicit startup', async () => {
        await import('../services/trackingService');

        expect(mockSchedule).not.toHaveBeenCalled();
        expect(mockStartRealtimeEventListener).not.toHaveBeenCalled();
    });

    it('starts tracking cron tasks and realtime listener once', async () => {
        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();

        expect(mockSchedule).toHaveBeenCalledTimes(10);
        expect(mockStartRealtimeEventListener).toHaveBeenCalledTimes(1);

        startTrackingSchedulers();

        expect(mockSchedule).toHaveBeenCalledTimes(10);
        expect(mockStartRealtimeEventListener).toHaveBeenCalledTimes(1);

        await stopTrackingSchedulers();
    });

    it('logs six-hour token balance scheduler failures', async () => {
        const error = new Error('six_hour_token_balance_failed');
        mockProcessSixHourTokenBalance.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const sixHourTask = mockCreatedTasks.find(
            (task) => task.expression === '0 */6 * * *'
        );

        if (!sixHourTask) {
            throw new Error('six-hour scheduler task was not registered');
        }

        expect(sixHourTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_six_hour_token_balance',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 */6 * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips six-hour token balance processing when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const sixHourTask = mockCreatedTasks.find(
            (task) => task.expression === '0 */6 * * *'
        );

        if (!sixHourTask) {
            throw new Error('six-hour scheduler task was not registered');
        }

        expect(sixHourTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'six_hour_token_balance_update',
            expect.any(Function)
        );
        expect(mockProcessSixHourTokenBalance).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('registers and runs the weekly bonus schedule on Monday at midnight UTC', async () => {
        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const weeklyBonusTask = mockCreatedTasks.find(
            (task) => task.expression === '0 0 * * 1'
        );

        if (!weeklyBonusTask) {
            throw new Error('weekly bonus scheduler task was not registered');
        }

        expect(weeklyBonusTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(mockProcessWeeklyBonus).toHaveBeenCalledTimes(1);

        await stopTrackingSchedulers();
    });

    it('skips weekly bonus processing when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const weeklyBonusTask = mockCreatedTasks.find(
            (task) => task.expression === '0 0 * * 1'
        );

        if (!weeklyBonusTask) {
            throw new Error('weekly bonus scheduler task was not registered');
        }

        expect(weeklyBonusTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'weekly_bonus_monday',
            expect.any(Function)
        );
        expect(mockProcessWeeklyBonus).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('logs weekly bonus partial failures at the scheduler boundary', async () => {
        mockProcessWeeklyBonus.mockResolvedValue({
            processedUserCount: 1,
            failedUserCount: 1
        });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const weeklyBonusTask = mockCreatedTasks.find(
            (task) => task.expression === '0 0 * * 1'
        );

        if (!weeklyBonusTask) {
            throw new Error('weekly bonus scheduler task was not registered');
        }

        expect(weeklyBonusTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_weekly_bonus_partial_failure',
            expect.any(Error),
            { failedUserCount: 1, processedUserCount: 1 }
        );

        await stopTrackingSchedulers();
    });

    it('records probability update failures without rejecting the cron callback', async () => {
        const error = new Error('probability_update_failed');
        mockSetProbability.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const probabilityTask = mockCreatedTasks.find(
            (task) => task.expression === '0 */8 * * *'
        );

        if (!probabilityTask) {
            throw new Error('probability scheduler task was not registered');
        }

        expect(probabilityTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_set_probability',
            error
        );

        await stopTrackingSchedulers();
    });

    it('skips probability updates when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const probabilityTask = mockCreatedTasks.find(
            (task) => task.expression === '0 */8 * * *'
        );

        if (!probabilityTask) {
            throw new Error('probability scheduler task was not registered');
        }

        expect(probabilityTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'set_probability_eight_hourly',
            expect.any(Function)
        );
        expect(mockSetProbability).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('records token registration failures without rejecting the cron callback', async () => {
        const error = new Error('token_registration_failed');
        mockRegisterAllEthereumTokens.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tokenRegistrationTask = mockCreatedTasks.find(
            (task) => task.expression === '0 1-23/8 * * *'
        );

        if (!tokenRegistrationTask) {
            throw new Error('token registration scheduler task was not registered');
        }

        expect(tokenRegistrationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_register_all_ethereum_tokens',
            error
        );

        await stopTrackingSchedulers();
    });

    it('runs token registration under a distributed job lock', async () => {
        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tokenRegistrationTask = mockCreatedTasks.find(
            (task) => task.expression === '0 1-23/8 * * *'
        );

        if (!tokenRegistrationTask) {
            throw new Error('token registration scheduler task was not registered');
        }

        expect(tokenRegistrationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'ethereum_token_registration_eight_hourly',
            expect.any(Function)
        );
        expect(mockRegisterAllEthereumTokens).toHaveBeenCalledTimes(1);

        await stopTrackingSchedulers();
    });

    it('skips token registration when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tokenRegistrationTask = mockCreatedTasks.find(
            (task) => task.expression === '0 1-23/8 * * *'
        );

        if (!tokenRegistrationTask) {
            throw new Error('token registration scheduler task was not registered');
        }

        expect(tokenRegistrationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'ethereum_token_registration_eight_hourly',
            expect.any(Function)
        );
        expect(mockRegisterAllEthereumTokens).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates scheduled tier update failures to the common scheduler boundary', async () => {
        const error = new Error('scheduled_tier_update_failed');
        mockProcessScheduledTierUpdates.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tierUpdateTask = mockCreatedTasks.find(
            (task) => task.expression === '0 * * * *'
        );

        if (!tierUpdateTask) {
            throw new Error('scheduled tier update task was not registered');
        }

        expect(tierUpdateTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_process_scheduled_tier_updates',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 * * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips scheduled tier updates when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tierUpdateTask = mockCreatedTasks.find(
            (task) => task.expression === '0 * * * *'
        );

        if (!tierUpdateTask) {
            throw new Error('scheduled tier update task was not registered');
        }

        expect(tierUpdateTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'scheduled_tier_updates_hourly',
            expect.any(Function)
        );
        expect(mockProcessScheduledTierUpdates).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates scheduled tier cleanup failures to the common scheduler boundary', async () => {
        const error = new Error('scheduled_tier_cleanup_failed');
        mockCleanupOldScheduledUpdates.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tierCleanupTask = mockCreatedTasks.find(
            (task) => task.expression === '0 2 * * *'
        );

        if (!tierCleanupTask) {
            throw new Error('scheduled tier cleanup task was not registered');
        }

        expect(tierCleanupTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_cleanup_old_scheduled_updates',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 2 * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips scheduled tier cleanup when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const tierCleanupTask = mockCreatedTasks.find(
            (task) => task.expression === '0 2 * * *'
        );

        if (!tierCleanupTask) {
            throw new Error('scheduled tier cleanup task was not registered');
        }

        expect(tierCleanupTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'scheduled_tier_cleanup_daily',
            expect.any(Function)
        );
        expect(mockCleanupOldScheduledUpdates).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates hourly holding duration failures to the common scheduler boundary', async () => {
        const error = new Error('hourly_holding_duration_failed');
        mockUpdateAllUsersHoldingDuration.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const hourlyTasks = mockCreatedTasks.filter(
            (task) => task.expression === '0 * * * *'
        );
        const holdingDurationTask = hourlyTasks[1];

        if (!holdingDurationTask) {
            throw new Error('hourly holding duration task was not registered');
        }

        expect(holdingDurationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_update_hourly_holding_duration',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 * * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips hourly holding duration updates when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const hourlyTasks = mockCreatedTasks.filter(
            (task) => task.expression === '0 * * * *'
        );
        const holdingDurationTask = hourlyTasks[1];

        if (!holdingDurationTask) {
            throw new Error('hourly holding duration task was not registered');
        }

        expect(holdingDurationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'hourly_holding_duration_update',
            expect.any(Function)
        );
        expect(mockUpdateAllUsersHoldingDuration).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates admin wallet balance check failures to the common scheduler boundary', async () => {
        const error = new Error('admin_wallet_balance_check_failed');
        mockPerformDailyBalanceCheck.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const walletBalanceTask = mockCreatedTasks.find(
            (task) => task.expression === '0 3 * * *'
        );

        if (!walletBalanceTask) {
            throw new Error('admin wallet balance check task was not registered');
        }

        expect(walletBalanceTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_admin_wallet_balance_check',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 3 * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips admin wallet balance checks when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const walletBalanceTask = mockCreatedTasks.find(
            (task) => task.expression === '0 3 * * *'
        );

        if (!walletBalanceTask) {
            throw new Error('admin wallet balance check task was not registered');
        }

        expect(walletBalanceTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'admin_wallet_balance_daily_check',
            expect.any(Function)
        );
        expect(mockPerformDailyBalanceCheck).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates ticket code expiration failures to the common scheduler boundary', async () => {
        const error = new Error('ticket_code_expiration_failed');
        mockPrisma.ticketCode.updateMany.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const ticketExpirationTask = mockCreatedTasks.find(
            (task) => task.expression === '0 0 * * *'
        );

        if (!ticketExpirationTask) {
            throw new Error('ticket code expiration task was not registered');
        }

        expect(ticketExpirationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_expire_old_ticket_codes',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 0 * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips ticket code expiration when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const ticketExpirationTask = mockCreatedTasks.find(
            (task) => task.expression === '0 0 * * *'
        );

        if (!ticketExpirationTask) {
            throw new Error('ticket code expiration task was not registered');
        }

        expect(ticketExpirationTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'ticket_code_expiration_daily',
            expect.any(Function)
        );
        expect(mockPrisma.ticketCode.updateMany).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('propagates daily batch failures to the common scheduler boundary', async () => {
        const error = new Error('daily_batch_failed');
        mockPrisma.user.count.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const dailyBatchTask = mockCreatedTasks.find(
            (task) => task.expression === '0 22 * * *'
        );

        if (!dailyBatchTask) {
            throw new Error('daily batch scheduler task was not registered');
        }

        expect(dailyBatchTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_daily_batch_fallback',
            error
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_scheduled_task',
            error,
            { expression: '0 22 * * *' }
        );

        await stopTrackingSchedulers();
    });

    it('skips the daily batch fallback when another scheduler holds the lock', async () => {
        mockWithPostgresAdvisoryJobLock.mockResolvedValueOnce({ status: 'skipped' });

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const dailyBatchTask = mockCreatedTasks.find(
            (task) => task.expression === '0 22 * * *'
        );

        if (!dailyBatchTask) {
            throw new Error('daily batch scheduler task was not registered');
        }

        expect(dailyBatchTask.callback()).toBeUndefined();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(mockWithPostgresAdvisoryJobLock).toHaveBeenCalledWith(
            'daily_holding_date_fallback',
            expect.any(Function)
        );
        expect(mockPrisma.user.count).not.toHaveBeenCalled();

        await stopTrackingSchedulers();
    });

    it('stops registered tracking cron tasks and realtime listener', async () => {
        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();
        const registeredTasks = [...mockCreatedTasks];

        await stopTrackingSchedulers();

        for (const task of registeredTasks) {
            expect(task.stop).toHaveBeenCalledTimes(1);
            expect(task.destroy).toHaveBeenCalledTimes(1);
        }
        expect(mockStopRealtimeEventListener).toHaveBeenCalledTimes(1);
    });

    it('propagates realtime listener shutdown failures', async () => {
        const error = new Error('realtime_listener_shutdown_failed');
        mockStopRealtimeEventListener.mockRejectedValue(error);

        const { startTrackingSchedulers, stopTrackingSchedulers } =
            await import('../services/trackingService');

        startTrackingSchedulers();

        await expect(stopTrackingSchedulers()).rejects.toThrow(
            'realtime_listener_shutdown_failed'
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'tracking_stop_realtime_event_listener',
            error
        );
    });
});
