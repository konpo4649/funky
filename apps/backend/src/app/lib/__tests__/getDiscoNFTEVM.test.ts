jest.mock('ethers', () => ({
    ethers: {
        JsonRpcProvider: jest.fn(),
        Contract: jest.fn()
    }
}));

jest.mock('../../config/env', () => ({
    QUICKNODE_HTTP_RPC_URL: 'https://rpc.example.invalid',
    NFT_CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000001'
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: jest.fn()
}));

jest.mock('../../utils/externalCallTimeout', () => ({
    withRpcReadTimeout: jest.fn()
}));

import { ethers } from 'ethers';
import getDiscoNFTEVM from '../getDiscoNFTEVM';
import { safeLogError } from '../../utils/safeLogger';
import { withRpcReadTimeout } from '../../utils/externalCallTimeout';

const mockJsonRpcProvider = ethers.JsonRpcProvider as jest.Mock;
const mockContract = ethers.Contract as jest.Mock;
const mockSafeLogError = safeLogError as jest.Mock;
const mockWithRpcReadTimeout = withRpcReadTimeout as jest.Mock;

describe('getDiscoNFTEVM RPC failure boundary', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockJsonRpcProvider.mockReturnValue({});
        mockContract.mockReturnValue({
            balanceOf: jest.fn().mockResolvedValue(2n)
        });
        mockWithRpcReadTimeout.mockResolvedValue(2n);
    });

    it('returns the NFT balance on a successful RPC read', async () => {
        await expect(getDiscoNFTEVM('0xuser')).resolves.toBe(2);
    });

    it('propagates RPC failures instead of treating them as zero NFTs', async () => {
        const error = new Error('rpc_balance_read_failed');
        mockWithRpcReadTimeout.mockRejectedValueOnce(error);

        await expect(getDiscoNFTEVM('0xuser')).rejects.toBe(error);
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'fetch_disco_nft_balance',
            error,
            { walletAddressPrefix: '0xuser' }
        );
    });
});
