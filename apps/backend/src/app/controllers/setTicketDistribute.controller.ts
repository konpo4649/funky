import { Request, Response } from 'express';
import prisma from '../db/prisma_client';
import { safeLogError } from '../utils/safeLogger';
// import { setupDynamicCron } from '../services/trackingService';

type TicketDistributionPayload = {
    day?: unknown;
    hour?: unknown;
    minutes?: unknown;
    weekly?: unknown;
};

const parseTicketDistributionId = (value: string): number | null => {
    if (!/^\d+$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) ? id : null;
};

const parseOptionalInteger = (value: unknown): number | null | undefined => {
    if (value === undefined) {
        return undefined;
    }
    if (value === null || value === '') {
        return null;
    }

    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
};

const parseWeeklyValue = (value: unknown): boolean | undefined => {
    if (value === undefined) {
        return undefined;
    }

    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === 'true') {
            return true;
        }
        if (normalized === 'false') {
            return false;
        }
    }

    return Boolean(value);
};

export class SetTicketDistributeController {
    // Create new ticket distribution setting
    static async create(req: Request, res: Response) {
        try {
            const { day, hour, minutes, weekly } = req.body as TicketDistributionPayload;
            const ticketDistribute = await prisma.setTicketDistribute.create({
                data: {
                    day: parseOptionalInteger(day) ?? null,
                    hour: parseOptionalInteger(hour) ?? null,
                    minutes: parseOptionalInteger(minutes) ?? null,
                    weekly: parseWeeklyValue(weekly) ?? false
                }
            });
            // setupDynamicCron();
            return res.status(201).json({
                success: true,
                data: ticketDistribute
            });
        } catch (error) {
            safeLogError('ticket_distribution_setting_create', error);
            return res.status(500).json({
                success: false,
                message: 'Error creating ticket distribution setting'
            });
        }
    }

    // Get all ticket distribution settings
    static async getAll(req: Request, res: Response) {
        try {
            const ticketDistributes = await prisma.setTicketDistribute.findMany();
            return res.status(200).json({
                success: true,
                data: ticketDistributes
            });
        } catch (error) {
            safeLogError('ticket_distribution_setting_get_all', error);
            return res.status(500).json({
                success: false,
                message: 'Error fetching ticket distribution settings'
            });
        }
    }

    // Get single ticket distribution setting by ID
    static async getById(req: Request, res: Response) {
        const id = parseTicketDistributionId(req.params.id);
        if (id === null) {
            return res.status(400).json({
                success: false,
                message: 'Invalid ticket distribution setting id'
            });
        }

        try {
            const ticketDistribute = await prisma.setTicketDistribute.findUnique({
                where: { id }
            });

            if (!ticketDistribute) {
                return res.status(404).json({
                    success: false,
                    message: 'Ticket distribution setting not found'
                });
            }

            return res.status(200).json({
                success: true,
                data: ticketDistribute
            });
        } catch (error) {
            safeLogError('ticket_distribution_setting_get_by_id', error, { settingId: req.params.id });
            return res.status(500).json({
                success: false,
                message: 'Error fetching ticket distribution setting'
            });
        }
    }

    // Update ticket distribution setting
    static async update(req: Request, res: Response) {
        const id = parseTicketDistributionId(req.params.id);
        if (id === null) {
            return res.status(400).json({
                success: false,
                message: 'Invalid ticket distribution setting id'
            });
        }

        try {
            const { day, hour, minutes, weekly } = req.body as TicketDistributionPayload;

            const ticketDistribute = await prisma.setTicketDistribute.update({
                where: { id },
                data: {
                    day: parseOptionalInteger(day),
                    hour: parseOptionalInteger(hour),
                    minutes: parseOptionalInteger(minutes),
                    weekly: parseWeeklyValue(weekly)
                }
            });

            // setupDynamicCron();

            return res.status(200).json({
                success: true,
                data: ticketDistribute
            });
        } catch (error) {
            safeLogError('ticket_distribution_setting_update', error, { settingId: req.params.id });
            return res.status(500).json({
                success: false,
                message: 'Error updating ticket distribution setting'
            });
        }
    }

    // Delete ticket distribution setting
    static async delete(req: Request, res: Response) {
        const id = parseTicketDistributionId(req.params.id);
        if (id === null) {
            return res.status(400).json({
                success: false,
                message: 'Invalid ticket distribution setting id'
            });
        }

        try {
            await prisma.setTicketDistribute.delete({
                where: { id }
            });

            // setupDynamicCron();

            return res.status(200).json({
                success: true,
                message: 'Ticket distribution setting deleted successfully'
            });
        } catch (error) {
            safeLogError('ticket_distribution_setting_delete', error, { settingId: req.params.id });
            return res.status(500).json({
                success: false,
                message: 'Error deleting ticket distribution setting'
            });
        }
    }
}
