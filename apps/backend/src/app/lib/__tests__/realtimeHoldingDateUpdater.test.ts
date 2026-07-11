const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    update: jest.fn()
  }
};
const mockBuildUrl = jest.fn();
const mockFetchJsonWithTimeout = jest.fn();
const mockProcessIncrementalFIFO = jest.fn();
const mockSaveFIFOQueue = jest.fn();
const mockUpdateCheckpoint = jest.fn();
const mockScheduleTierUpdate = jest.fn();
const mockUpdateUserContractTier = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('../../db/prisma_client', () => ({
  __esModule: true,
  default: mockPrisma
}));

jest.mock('../dualApiKeyManager', () => ({
  __esModule: true,
  default: {
    buildUrl: mockBuildUrl
  }
}));

jest.mock('../../utils/externalCallTimeout', () => ({
  fetchJsonWithTimeout: mockFetchJsonWithTimeout
}));

jest.mock('../incrementalFIFOProcessor', () => ({
  processIncrementalFIFO: mockProcessIncrementalFIFO,
  saveFIFOQueue: mockSaveFIFOQueue
}));

jest.mock('../enhancedHoldingDateProcessor', () => ({
  processUserWithClassification: jest.fn()
}));

jest.mock('../incrementalHoldingDateProcessor', () => ({
  updateCheckpoint: mockUpdateCheckpoint
}));

jest.mock('../tierScheduler', () => ({
  scheduleTierUpdate: mockScheduleTierUpdate,
  updateUserContractTier: mockUpdateUserContractTier,
  getMilestoneTier: jest.fn(() => 0)
}));

jest.mock('../quicknodeRpcService', () => ({
  tokenBalanceService: {}
}));

jest.mock('../userProcessingLock', () => ({
  withUserLock: jest.fn(async (_userId: number, callback: () => Promise<void>) => callback())
}));

jest.mock('../../config/env', () => ({
  ETHERSCAN_API_URL: 'https://explorer.example.invalid/api?chainid=56',
  TOKEN_CONTRACT_ADDRESS: '0xtoken'
}));

jest.mock('../../utils/safeLogger', () => ({
  safeLogError: mockSafeLogError
}));

jest.mock('../../index', () => ({
  io: {
    emit: jest.fn()
  }
}));

import { processUserRealtime } from '../realtimeHoldingDateUpdater';

describe('realtime holding date history failure boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockPrisma.user.findUnique.mockResolvedValue({
      holdingDate: 0,
      TransactionCheckpoint: {
        lastProcessedBlock: 100,
        lastTransactionHash: null,
        transactionCount: 0,
        lastActivityDate: new Date('2026-07-01T00:00:00.000Z')
      }
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockBuildUrl.mockResolvedValue('https://explorer.example.invalid/api');
    mockProcessIncrementalFIFO.mockResolvedValue({
      averageDays: 0,
      updatedFIFOQueue: []
    });
    mockSaveFIFOQueue.mockResolvedValue(undefined);
    mockUpdateCheckpoint.mockResolvedValue(undefined);
    mockScheduleTierUpdate.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('propagates fallback history failures instead of updating from an empty set', async () => {
    const error = new Error('realtime_history_fetch_failed');
    mockFetchJsonWithTimeout.mockRejectedValue(error);

    const processing = processUserRealtime(7, '0xUserWallet');
    for (const delay of [10000, 30000, 60000, 120000]) {
      jest.advanceTimersByTime(delay);
      await Promise.resolve();
      await Promise.resolve();
    }

    await expect(processing).rejects.toBe(error);
    expect(mockProcessIncrementalFIFO).not.toHaveBeenCalled();
    expect(mockSafeLogError).toHaveBeenCalledWith(
      'fetch_user_transactions',
      error,
      {
        walletAddressPrefix: '0xUserWall',
        startBlock: 100,
        page: 1
      }
    );
  });
});
