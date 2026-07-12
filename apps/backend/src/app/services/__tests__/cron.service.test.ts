const mockSchedule = jest.fn();
const mockRunDailyProcess = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('node-cron', () => ({
    __esModule: true,
    default: {
        schedule: mockSchedule,
        getTasks: jest.fn(() => [])
    }
}));

jest.mock('../snapshot.service', () => ({
    SnapshotService: {
        runDailyProcess: mockRunDailyProcess
    }
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

import { CronService } from '../cron.service';

type ScheduledCallback = () => Promise<void>;
type ScheduleCall = [
    string,
    ScheduledCallback,
    { scheduled: boolean; timezone: string }
];

describe('CronService daily snapshot failure reporting', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSchedule.mockImplementation(
            (_expression: string, callback: ScheduledCallback) => ({
                callback,
                stop: jest.fn()
            })
        );
    });

    afterEach(() => {
        CronService.stopAllCronJobs();
    });

    it('registers the daily snapshot cron only once when startup repeats', () => {
        CronService.startDailySnapshot();
        CronService.startDailySnapshot();

        expect(mockSchedule).toHaveBeenCalledTimes(1);

        CronService.stopAllCronJobs();
        CronService.startDailySnapshot();

        expect(mockSchedule).toHaveBeenCalledTimes(2);
    });

    it('logs partial verification failures instead of discarding the daily result', async () => {
        mockRunDailyProcess.mockResolvedValue({
            cleanedCount: 2,
            verifiedCount: 1,
            totalChecked: 2,
            verificationFailedCount: 1,
            distributedCount: 1,
            alreadyProcessedCount: 0,
            distributionFailedCount: 0
        });

        CronService.startDailySnapshot();
        const scheduleCalls = mockSchedule.mock
            .calls as unknown as ScheduleCall[];
        const callback = scheduleCalls[0][1];
        await callback();

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'cron_daily_snapshot_partial_failure',
            expect.any(Error),
            { failedCount: 1, totalChecked: 2 }
        );
    });

    it('does not log a partial failure when all referrals are processed', async () => {
        mockRunDailyProcess.mockResolvedValue({
            cleanedCount: 2,
            verifiedCount: 2,
            totalChecked: 2,
            verificationFailedCount: 0,
            distributedCount: 2,
            alreadyProcessedCount: 0,
            distributionFailedCount: 0
        });

        CronService.startDailySnapshot();
        const scheduleCalls = mockSchedule.mock
            .calls as unknown as ScheduleCall[];
        const callback = scheduleCalls[0][1];
        await callback();

        expect(mockSafeLogError).not.toHaveBeenCalled();
    });

    it('logs partial distribution failures separately', async () => {
        mockRunDailyProcess.mockResolvedValue({
            cleanedCount: 2,
            verifiedCount: 2,
            totalChecked: 2,
            verificationFailedCount: 0,
            distributedCount: 1,
            alreadyProcessedCount: 0,
            distributionFailedCount: 1
        });

        CronService.startDailySnapshot();
        const scheduleCalls = mockSchedule.mock.calls as unknown as ScheduleCall[];
        const callback = scheduleCalls[0][1];
        await callback();

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'cron_daily_snapshot_distribution_partial_failure',
            expect.any(Error),
            { failedCount: 1 }
        );
    });

    it('propagates daily snapshot failures after logging them', async () => {
        const error = new Error('daily_snapshot_failed');
        mockRunDailyProcess.mockRejectedValue(error);

        CronService.startDailySnapshot();
        const scheduleCalls = mockSchedule.mock.calls as unknown as ScheduleCall[];
        const callback = scheduleCalls[0][1];

        await expect(callback()).rejects.toThrow('daily_snapshot_failed');
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'cron_daily_snapshot',
            error
        );
    });
});
