const mockPrisma = {};
const mockGetProcessingStats = jest.fn();
const mockGetUsersForProcessing = jest.fn();
const mockFetchIncrementalTransactions = jest.fn();
const mockUpdateCheckpoint = jest.fn();
const mockHasBalanceChanged = jest.fn();
const mockProcessUserWithClassification = jest.fn();
const mockProcessIncrementalFIFO = jest.fn();
const mockSaveFIFOQueue = jest.fn();
const mockWithUserLock = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('../../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../incrementalHoldingDateProcessor', () => ({
    fetchIncrementalTransactions: mockFetchIncrementalTransactions,
    getUsersForProcessing: mockGetUsersForProcessing,
    updateCheckpoint: mockUpdateCheckpoint,
    getProcessingStats: mockGetProcessingStats,
    hasBalanceChanged: mockHasBalanceChanged
}));

jest.mock('../enhancedHoldingDateProcessor', () => ({
    processUserWithClassification: mockProcessUserWithClassification
}));

jest.mock('../incrementalFIFOProcessor', () => ({
    processIncrementalFIFO: mockProcessIncrementalFIFO,
    saveFIFOQueue: mockSaveFIFOQueue
}));

jest.mock('../userProcessingLock', () => ({
    withUserLock: mockWithUserLock
}));

jest.mock('../../config/env', () => ({
    TOKEN_CONTRACT_ADDRESS: '0xtoken'
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

import { checkingHoldingDateFromOnChain } from '../optimizedHoldingDateChecker';

describe('checkingHoldingDateFromOnChain batch failure reporting', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockGetProcessingStats.mockResolvedValue({});
        mockGetUsersForProcessing.mockResolvedValue([
            { id: 1, wallet_address: '0xfailed', checkpoint: null },
            { id: 2, wallet_address: '0xskipped', checkpoint: null }
        ]);
        mockWithUserLock.mockImplementation(
            async (_userId: number, callback: () => Promise<unknown>) =>
                callback()
        );
        mockFetchIncrementalTransactions
            .mockRejectedValueOnce(new Error('raw upstream failure'))
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);
    });

    it('rejects after processing the remaining users when one user fails', async () => {
        await expect(checkingHoldingDateFromOnChain()).rejects.toThrow(
            'holding_date_partial_failure:1'
        );

        expect(mockWithUserLock).toHaveBeenCalledTimes(2);
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'checking_holding_date_from_on_chain',
            expect.any(Error)
        );
    });
});
