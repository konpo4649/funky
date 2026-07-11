const mockFetchJsonWithTimeout = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('../../db/prisma_client', () => ({
  __esModule: true,
  default: {}
}));

jest.mock('../../utils/externalCallTimeout', () => ({
  fetchJsonWithTimeout: mockFetchJsonWithTimeout
}));

jest.mock('../../utils/safeLogger', () => ({
  safeLogError: mockSafeLogError
}));

jest.mock('../../config/env', () => ({
  ETHERSCAN_API_URL: 'https://explorer.example.invalid/api?chainid=56',
  ETHERSCAN_API_KEY: 'test-api-key',
  TOKEN_CONTRACT_ADDRESS: '0xtoken'
}));

import { fetchIncrementalTransactions } from '../incrementalHoldingDateProcessor';

describe('fetchIncrementalTransactions failure boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('propagates explorer failures instead of returning an empty transaction set', async () => {
    const error = new Error('explorer_request_failed');
    mockFetchJsonWithTimeout.mockRejectedValueOnce(error);

    await expect(
      fetchIncrementalTransactions('0xwallet', '0xtoken', 12)
    ).rejects.toBe(error);

    expect(mockSafeLogError).toHaveBeenCalledWith(
      'fetch_incremental_transactions',
      error,
      {
        walletAddressPrefix: '0xwallet',
        tokenAddressPrefix: '0xtoken',
        startBlock: 12,
        page: 1
      }
    );
  });
});
