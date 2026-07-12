type MockScheduledTask = {
    callback: () => Promise<void>;
    stop: jest.Mock;
};

const mockCreatedTasks: MockScheduledTask[] = [];
const mockProcessDailyNFTHolderBonus = jest.fn();
const mockWithPostgresAdvisoryJobLock = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('node-cron', () => ({
    __esModule: true,
    default: {
        schedule: jest.fn((
            _expression: string,
            callback: () => Promise<void>
        ) => {
            const task = {
                callback,
                stop: jest.fn()
            };
            mockCreatedTasks.push(task);
            return task;
        })
    }
}));

jest.mock('../trialNftService', () => ({
    expireOldTrialNFTs: jest.fn(),
    processDailyNFTHolderBonus: mockProcessDailyNFTHolderBonus
}));

jest.mock('../distributedJobLock', () => ({
    withPostgresAdvisoryJobLock: mockWithPostgresAdvisoryJobLock
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

import {
    startDailyNFTBonusScheduler,
    startTrialNFTExpirationScheduler,
    stopDailyNFTBonusScheduler,
    stopTrialNFTExpirationScheduler
} from '../trialNftScheduler';

const successfulDailyBonusResult = {
    processedUsers: 1,
    totalRealNFTBonus: 1,
    totalTrialNFTBonus: 0,
    skippedAlreadyAwarded: 0,
    errors: 0
};

describe('trial NFT daily bonus scheduler failure boundary', () => {
    beforeEach(() => {
        stopDailyNFTBonusScheduler();
        stopTrialNFTExpirationScheduler();
        mockCreatedTasks.length = 0;
        jest.clearAllMocks();
    });

    it('logs a partial processing failure instead of resolving it as success', async () => {
        mockProcessDailyNFTHolderBonus.mockResolvedValue({
            ...successfulDailyBonusResult,
            errors: 1
        });

        startDailyNFTBonusScheduler();
        await expect(mockCreatedTasks[0].callback()).rejects.toThrow(
            'trial_nft_daily_bonus_partial_failure:1'
        );

        expect(mockSafeLogError).toHaveBeenCalledTimes(1);
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'trial_nft_daily_bonus_scheduler',
            expect.any(Error)
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'trial_nft_daily_bonus_scheduler',
            expect.objectContaining({
                message: 'trial_nft_daily_bonus_partial_failure:1'
            })
        );
    });

    it('propagates daily bonus failures after logging them', async () => {
        const error = new Error('daily_bonus_failed');
        mockProcessDailyNFTHolderBonus.mockRejectedValue(error);

        startDailyNFTBonusScheduler();

        await expect(mockCreatedTasks[0].callback()).rejects.toThrow('daily_bonus_failed');
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'trial_nft_daily_bonus_scheduler',
            error
        );
    });

    it('does not log an error when all users are processed successfully', async () => {
        mockProcessDailyNFTHolderBonus.mockResolvedValue(successfulDailyBonusResult);

        startDailyNFTBonusScheduler();
        await mockCreatedTasks[0].callback();

        expect(mockSafeLogError).not.toHaveBeenCalled();
    });

    it('propagates expiration failures after logging them', async () => {
        const error = new Error('trial_nft_expiration_failed');
        mockWithPostgresAdvisoryJobLock.mockRejectedValue(error);

        startTrialNFTExpirationScheduler();

        await expect(mockCreatedTasks[0].callback()).rejects.toThrow(
            'trial_nft_expiration_failed'
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'trial_nft_expiration_scheduler',
            error
        );
    });
});
