import express, { NextFunction, Request, Response, } from 'express';
import { prisma } from './lib/prisma'
import { authMiddleware, AuthRequest } from './middleware'
import { createRequest, findRequests, findRequestById, approve, reject, cancelled } from './controllers/approval.controllers';



export const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

app.get('/ready', async (req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        res.status(200).json({ status: 'ready' });
    } catch (error) {
        res.status(500).json({ status: 'not_ready', details: 'Database connection failed' });
    }
});

// Создать заявку на согласование
app.post(
    '/api/v1/workspaces/:workspace_id/approval-requests',
    authMiddleware('approval:create'),
    createRequest
);

// Получить список заявок в workspace
app.get(
    '/api/v1/workspaces/:workspace_id/approval-requests',
    authMiddleware('approval:read'),
    findRequests
);

// Получить одну конкретную заявку
app.get(
    '/api/v1/workspaces/:workspace_id/approval-requests/:request_id',
    authMiddleware('approval:read'),
    findRequestById
);


//Согласовать
app.post(
    '/api/v1/workspaces/:workspace_id/approval-requests/:request_id/approve',
    authMiddleware('approval:decide'),
    approve
);

//Отклонить
app.post(
    '/api/v1/workspaces/:workspace_id/approval-requests/:request_id/reject',
    authMiddleware('approval:decide'),
    reject
);

//Отменить
app.post(
    '/api/v1/workspaces/:workspace_id/approval-requests/:request_id/cancel',
    authMiddleware('approval:cancel'),
    cancelled
);

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error('INTERNAL ERROR:', err);

    res.status(500).json({
        error: 'Internal server error',
        message: 'Something went wrong on our side. Please try again later.'
    });
});

