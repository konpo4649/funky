const mockPrisma = {
    setTicketDistribute: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn()
    }
};

jest.mock('../../db/prisma_client', () => ({
    __esModule: true,
    default: mockPrisma
}));

jest.mock('../../utils/safeLogger', () => ({
    safeLogError: jest.fn()
}));

import type { Request, Response } from 'express';
import { SetTicketDistributeController } from '../setTicketDistribute.controller';

type MockResponse = {
    status: jest.Mock<MockResponse, [number]>;
    json: jest.Mock<MockResponse, [unknown]>;
};

const createResponse = (): MockResponse => {
    const res = {} as MockResponse;
    res.status = jest.fn<MockResponse, [number]>().mockReturnValue(res);
    res.json = jest.fn<MockResponse, [unknown]>().mockReturnValue(res);
    return res;
};

const createRequest = (id: string, body: Record<string, unknown> = {}): Request => ({
    params: { id },
    body
} as unknown as Request);

describe('SetTicketDistributeController id boundary', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('rejects a malformed id before querying a setting', async () => {
        const res = createResponse();

        await SetTicketDistributeController.getById(
            createRequest('1abc'),
            res as unknown as Response
        );

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            message: 'Invalid ticket distribution setting id'
        });
        expect(mockPrisma.setTicketDistribute.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a non-numeric id before updating a setting', async () => {
        const res = createResponse();

        await SetTicketDistributeController.update(
            createRequest('not-a-number'),
            res as unknown as Response
        );

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            message: 'Invalid ticket distribution setting id'
        });
        expect(mockPrisma.setTicketDistribute.update).not.toHaveBeenCalled();
    });

    it('rejects an unsafe integer id before deleting a setting', async () => {
        const res = createResponse();

        await SetTicketDistributeController.delete(
            createRequest('9007199254740992'),
            res as unknown as Response
        );

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            message: 'Invalid ticket distribution setting id'
        });
        expect(mockPrisma.setTicketDistribute.delete).not.toHaveBeenCalled();
    });

    it('treats a string false weekly value as false when creating a setting', async () => {
        const res = createResponse();
        const createdSetting = { id: 1, day: null, hour: null, minutes: null, weekly: false };
        mockPrisma.setTicketDistribute.create.mockResolvedValue(createdSetting);

        await SetTicketDistributeController.create(
            createRequest('', { weekly: 'false' }),
            res as unknown as Response
        );

        expect(mockPrisma.setTicketDistribute.create).toHaveBeenCalledWith({
            data: {
                day: null,
                hour: null,
                minutes: null,
                weekly: false
            }
        });
        expect(res.status).toHaveBeenCalledWith(201);
    });

    it('treats a string false weekly value as false when updating a setting', async () => {
        const res = createResponse();
        const updatedSetting = { id: 1, day: null, hour: null, minutes: null, weekly: false };
        mockPrisma.setTicketDistribute.update.mockResolvedValue(updatedSetting);

        await SetTicketDistributeController.update(
            createRequest('1', { weekly: 'false' }),
            res as unknown as Response
        );

        expect(mockPrisma.setTicketDistribute.update).toHaveBeenCalledWith({
            where: { id: 1 },
            data: {
                day: undefined,
                hour: undefined,
                minutes: undefined,
                weekly: false
            }
        });
        expect(res.status).toHaveBeenCalledWith(200);
    });

    it('normalizes numeric string scheduling fields when updating a setting', async () => {
        const res = createResponse();
        const updatedSetting = { id: 1, day: 2, hour: 7, minutes: 30, weekly: true };
        mockPrisma.setTicketDistribute.update.mockResolvedValue(updatedSetting);

        await SetTicketDistributeController.update(
            createRequest('1', { day: '2', hour: '7', minutes: '30', weekly: true }),
            res as unknown as Response
        );

        expect(mockPrisma.setTicketDistribute.update).toHaveBeenCalledWith({
            where: { id: 1 },
            data: {
                day: 2,
                hour: 7,
                minutes: 30,
                weekly: true
            }
        });
    });
});
