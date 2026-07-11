const mockPrisma = {
    prize: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn()
    },
    tokenDetail: {
        upsert: jest.fn()
    }
};
const mockAxiosGetWithTimeout = jest.fn();
const mockWithRpcReadTimeout = jest.fn();
const mockGetTokenMarketData = jest.fn();
const mockCalculateScarcityScore = jest.fn();
const mockSafeLogError = jest.fn();
const mockJsonRpcProvider = jest.fn();
const mockContract = jest.fn();

jest.mock('../../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../../config/env', () => ({
    adminWalletAddress: '0xadmin',
    QUICKNODE_HTTP_RPC_URL: 'https://quicknode.example',
    ETHERSCAN_API_KEY: 'test-api-key',
    ETHERSCAN_API_URL: 'https://etherscan.example/api?'
}));

jest.mock('ethers', () => ({
    ethers: {
        JsonRpcProvider: mockJsonRpcProvider,
        Contract: mockContract
    },
    getAddress: jest.fn((address: string) => address)
}));

jest.mock('../getTokenPrice', () => ({
    __esModule: true,
    default: jest.fn(),
    getTokenMarketData: mockGetTokenMarketData,
    calculateScarcityScore: mockCalculateScarcityScore
}));

jest.mock('../../config/coin-icons', () => ({
    coinIcons: {}
}));

jest.mock('../../utils/externalCallTimeout', () => ({
    axiosGetWithTimeout: mockAxiosGetWithTimeout,
    withRpcReadTimeout: mockWithRpcReadTimeout
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

import { registerAllEthereumTokens } from '../trackingTokensEthereum';

describe('registerAllEthereumTokens batch failure reporting', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAxiosGetWithTimeout.mockResolvedValue({
            data: {
                status: '1',
                result: [{ contractAddress: '0xtoken' }]
            }
        });
        mockJsonRpcProvider.mockImplementation(() => ({}));
        mockContract.mockImplementation(() => ({
            name: jest.fn(),
            symbol: jest.fn(),
            decimals: jest.fn(),
            totalSupply: jest.fn(),
            balanceOf: jest.fn()
        }));
        mockWithRpcReadTimeout.mockRejectedValue(new Error('rpc metadata failure'));
    });

    it('rejects when token metadata fails instead of resolving as a successful batch', async () => {
        await expect(registerAllEthereumTokens()).rejects.toThrow(
            'register_ethereum_tokens_partial_failure:1'
        );

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'register_all_ethereum_tokens',
            expect.any(Error)
        );
    });
});
