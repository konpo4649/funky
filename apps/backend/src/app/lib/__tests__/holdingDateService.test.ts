const mockPrisma = {
    user: {
        findMany: jest.fn()
    }
};
const mockJsonRpcProvider = jest.fn();
const mockWallet = jest.fn();
const mockContract = jest.fn();
const mockHoldingDate = jest.fn();
const mockEstimateTierSyncGas = jest.fn();
const mockSendTierSyncTransaction = jest.fn();
const mockSafeLogError = jest.fn();

jest.mock('../../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../../config/env', () => ({
    QUICKNODE_HTTP_RPC_URL: 'https://quicknode.example',
    TIER_RELAYER_PRIVATE_KEY: 'test-relayer-key',
    TIER_UPDATER_CONTRACT_ADDRESS: '0xcontract'
}));

jest.mock('ethers', () => ({
    ethers: {
        JsonRpcProvider: mockJsonRpcProvider,
        Wallet: mockWallet,
        Contract: mockContract
    }
}));

jest.mock('../tierSync', () => ({
    createTierBatchId: jest.fn(() => 'batch-id'),
    estimateTierSyncGas: mockEstimateTierSyncGas,
    getMilestoneTier: jest.fn(() => 31),
    sendTierSyncTransaction: mockSendTierSyncTransaction,
    TIER_UPDATER_ABI: []
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

import { updateHoldingDateMilestones } from '../holdingDateService';

describe('updateHoldingDateMilestones failure reporting', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrisma.user.findMany.mockResolvedValue([
            {
                id: 1,
                wallet_address: '0xfailed',
                holdingDate: 31,
                disco_balance: 10,
                held_amount: 10
            },
            {
                id: 2,
                wallet_address: '0xprocessed',
                holdingDate: 31,
                disco_balance: 10,
                held_amount: 10
            }
        ]);
        mockJsonRpcProvider.mockImplementation(() => ({
            getFeeData: jest.fn().mockResolvedValue({ gasPrice: BigInt(1) })
        }));
        mockWallet.mockImplementation(() => ({}));
        mockContract.mockImplementation(() => ({
            holdingDate: mockHoldingDate
        }));
        mockHoldingDate
            .mockRejectedValueOnce(new Error('contract read failed'))
            .mockResolvedValueOnce(BigInt(0));
        mockEstimateTierSyncGas.mockResolvedValue(BigInt(1));
        mockSendTierSyncTransaction.mockResolvedValue({
            wait: jest.fn().mockResolvedValue({ status: 1 })
        });
    });

    it('rejects after processing remaining users when one sync fails', async () => {
        await expect(updateHoldingDateMilestones()).rejects.toThrow(
            'holding_date_sync_partial_failure:1'
        );

        expect(mockHoldingDate).toHaveBeenCalledTimes(2);
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'update_holding_date_milestones',
            expect.any(Error)
        );
    });
});
