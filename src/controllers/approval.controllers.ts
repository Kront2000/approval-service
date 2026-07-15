import { NextFunction, Response, } from 'express';
import { prisma } from './../lib/prisma'
import { AuthRequest } from './../middleware'

import crypto from 'crypto';

type RequestStatus =
    "PENDING" |
    "APPROVED" |
    "REJECTED" |
    "CANCELLED"

function validateString(value: unknown): string {
    if (typeof value !== 'string' || value.trim() === '') {
        const error = new Error("The parameter must be a valid string.");
        (error as any).status = 400;
        throw error;
    }
    return value;
}

export async function createRequest(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        const workspace_id = validateString(req.params.workspace_id);
        const { sourceType, sourceId, title, description, reviewerUserIds } = req.body;
        if (!sourceType || !sourceId || !title || !reviewerUserIds) {
            res.status(400).json({ error: 'Missing required fields' });
            return;
        }
        const sortedBody = JSON.stringify(req.body, Object.keys(req.body).sort());
        const requestHash = crypto
            .createHash('sha256')
            .update(`${workspace_id}:${sortedBody}`)
            .digest('hex');

        const tenSecondsAgo = new Date(Date.now() - 10000);

        const duplicate = await prisma.approvalRequest.findFirst({
            where: {
                workspaceId: workspace_id,
                idempotencyKey: requestHash,
                createdAt: { gte: tenSecondsAgo }
            }
        });
        if (duplicate) {
            res.status(200).json(duplicate);
            return;
        }

        const result = await prisma.$transaction(async (tx) => {
            const request = await tx.approvalRequest.create({
                data: {
                    workspaceId: workspace_id,
                    sourceType,
                    sourceId,
                    title,
                    description,
                    reviewerUserIds,
                    idempotencyKey: requestHash
                }
            });

            await tx.approvalEvent.create({
                data: {
                    requestId: request.id,
                    workspaceId: workspace_id,
                    actorUserId: req.user!.id,
                    action: 'CREATE',
                    payload: { title, sourceType, sourceId }
                }
            });

            return request;
        });

        res.status(201).json(result);
    } catch (error) {
        next(error);
    }
}

export async function findRequests(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        const workspace_id = validateString(req.params.workspace_id);

        const requests = await prisma.approvalRequest.findMany({
            where: { workspaceId: workspace_id },
            orderBy: { createdAt: 'desc' }
        });

        res.status(200).json(requests);
    } catch (error) {
        next(error);
    }
}

export async function findRequestById(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        const request_id = validateString(req.params.request_id);
        const workspace_id = validateString(req.params.workspace_id);

        const request = await prisma.approvalRequest.findFirst({
            where: {
                id: request_id,
                workspaceId: workspace_id
            },
            include: {
                events: true
            }
        });

        if (!request) {
            res.status(404).json({ error: 'Approval request not found in this workspace' });
            return;
        }

        res.status(200).json(request);
    } catch (error) {
        next(error);
    }
}

async function updateRequestStatus(
    req: AuthRequest,
    res: Response,
    next: NextFunction,
    targetStatus: RequestStatus,
    actionName: string,
    eventPayload: any
): Promise<void> {
    try {
        const request_id = validateString(req.params.request_id);
        const workspace_id = validateString(req.params.workspace_id);
        const request = await prisma.approvalRequest.findFirst({
            where: { id: request_id, workspaceId: workspace_id }
        });

        if (!request) {
            res.status(404).json({ error: 'Approval request not found' });
            return;
        }
        if (request.status !== "PENDING") {
            res.status(400).json({
                error: `Cannot change status. Request is already in terminal state: ${request.status}`
            });
            return;
        }

        const updatedRequest = await prisma.$transaction(async (tx) => {
            const updated = await tx.approvalRequest.update({
                where: { id: request_id },
                data: { status: targetStatus }
            });

            await tx.approvalEvent.create({
                data: {
                    requestId: request_id,
                    workspaceId: workspace_id,
                    actorUserId: req.user!.id,
                    action: actionName,
                    payload: eventPayload
                }
            });

            return updated;
        });

        res.status(200).json(updatedRequest);
    } catch (error) {
        next(error);
    }
}

export async function approve(req: AuthRequest, res: Response, next: NextFunction) {
    await updateRequestStatus(req, res, next, "APPROVED", 'APPROVED', req.body ? req.body.comment:'Approved');
}

export async function reject(req: AuthRequest, res: Response, next: NextFunction) {
    if (!req.body || !req.body.reason) {
        res.status(400).json({ error: 'Reason is required for rejection' });
        return;
    }
    await updateRequestStatus(req, res, next, "REJECTED", 'REJECTED', req.body ? req.body.reason:'Rejected');
}

export async function cancelled(req: AuthRequest, res: Response, next: NextFunction) {
    await updateRequestStatus(req, res, next, "CANCELLED", 'CANCELLED',  req.body ? req.body.reason : 'Cancelled by creator');
}