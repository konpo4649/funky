const mockPrisma = {
    user: {
        findMany: jest.fn(),
        update: jest.fn()
    },
    holdDateHistory: {
        findMany: jest.fn()
    }
};

const mockSafeLogError = jest.fn();
const mockIoEmit = jest.fn();

jest.mock('../../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: mockSafeLogError
}));

jest.mock('../../index', () => ({
    io: {
        emit: mockIoEmit
    }
}));

import { updateAllUsersHoldingDuration } from '../hourlyHoldingDurationUpdater';

describe('updateAllUsersHoldingDuration', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('does not overwrite holding duration with zero when history loading fails', async () => {
        const historyError = new Error('history_read_failed');
        const userId = 42;

        mockPrisma.user.findMany.mockResolvedValue([
            { id: userId, wallet_address: '0xuser' }
        ]);
        mockPrisma.holdDateHistory.findMany.mockRejectedValue(historyError);

        await expect(updateAllUsersHoldingDuration()).rejects.toThrow(
            'hourly_holding_duration_update_partial_failure:1'
        );

        expect(mockPrisma.user.update).not.toHaveBeenCalled();
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'calculate_average_holding_duration',
            historyError,
            { userId }
        );
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'update_user_holding_duration',
            historyError,
            { userId }
        );
    });

    it('propagates job-wide user discovery failures to the scheduler', async () => {
        const discoveryError = new Error('user_discovery_failed');
        mockPrisma.user.findMany.mockRejectedValue(discoveryError);

        await expect(updateAllUsersHoldingDuration()).rejects.toThrow(
            discoveryError
        );

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'update_all_users_holding_duration',
            discoveryError,
            { errorTime: expect.any(String) }
        );
    });

    it('reports partial user update failures instead of announcing completion', async () => {
        const updateError = new Error('user_update_failed');
        const userId = 7;

        mockPrisma.user.findMany.mockResolvedValue([
            { id: userId, wallet_address: '0xuser' }
        ]);
        mockPrisma.holdDateHistory.findMany.mockResolvedValue([]);
        mockPrisma.user.update.mockRejectedValue(updateError);

        await expect(updateAllUsersHoldingDuration()).rejects.toThrow(
            'hourly_holding_duration_update_partial_failure:1'
        );

        expect(mockIoEmit).not.toHaveBeenCalled();
        expect(mockSafeLogError).toHaveBeenCalledWith(
            'update_user_holding_duration',
            updateError,
            { userId }
        );
    });

    it('logs websocket notification failures without failing completed data updates', async () => {
        const notificationError = new Error('websocket_emit_failed');
        mockPrisma.user.findMany.mockResolvedValue([]);
        mockIoEmit.mockImplementationOnce(() => {
            throw notificationError;
        });

        await expect(updateAllUsersHoldingDuration()).resolves.toBeUndefined();

        expect(mockSafeLogError).toHaveBeenCalledWith(
            'hourly_holding_duration_websocket_notification',
            notificationError,
            { event: 'hourly-holding-duration-updated' }
        );
    });
});
