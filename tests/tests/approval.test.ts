import request from 'supertest';
import { app } from './../../src/app';
import dotenv from "dotenv";
dotenv.config({ path: ".env.test" });
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const connectionString = `${process.env.DATABASE_URL}`;

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

describe('GET /health', () => {

    it('should successfully return the status - ok', async () => {
        const response = await request(app).get('/health');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: "ok",
        });
    });
});

describe('GET /ready', () => {

    it('should successfully return the status - ok', async () => {
        const response = await request(app).get('/ready');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: "ready",
        });
    });
});

describe('POST /api/v1/workspaces/:workspace_id/approval-requests', () => {

    it('should successfully create an approval request in the database', async () => {
        const payload = {
            sourceType: "publication",
            sourceId: "pub_123",
            title: "Test reel",
            description: "Needs review",
            reviewerUserIds: ["usr_1"],
        };


        const response = await request(app)
            .post('/api/v1/workspaces/2/approval-requests')
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:create')
            .send(payload);


        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Test reel");


        const dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });

        expect(dbRecord).toBeTruthy();
        expect(dbRecord?.workspaceId).toBe("2");
    });
});

describe('POST /api/v1/workspaces/:workspace_id/approval-requests:id', () => {

    it('should successfully create a request and return it by ID.', async () => {
        const payload = {
            sourceType: "publication",
            sourceId: "pub_123",
            title: "Test reel",
            description: "Needs review",
            reviewerUserIds: ["usr_1"],
        };


        const response = await request(app)
            .post('/api/v1/workspaces/2/approval-requests')
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:create')
            .send(payload);


        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Test reel");


        const dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });

        const findResponse = await request(app).get(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:read')

        expect(findResponse.status).toBe(200);
        expect(findResponse.body.id).toBe(dbRecord?.id);
    });
});

describe('POST /api/v1/workspaces/:workspace_id/approval-requests:id/approve', () => {

    it('should Must successfully approve the request.', async () => {
        const payload = {
            sourceType: "publication",
            sourceId: "pub_123",
            title: "Test reel",
            description: "Needs review",
            reviewerUserIds: ["usr_1"],
        };


        const response = await request(app)
            .post('/api/v1/workspaces/2/approval-requests')
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:create')
            .send(payload);


        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Test reel");


        let dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });

        const approve = await request(app).post(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}/approve`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:decide')

        const findResponse = await request(app).get(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:read')

        expect(findResponse.status).toBe(200);
        expect(findResponse.body.status).toBe("APPROVED");
    });
});

describe('POST /api/v1/workspaces/:workspace_id/approval-requests:id/reject', () => {

    it('should Must successfully reject the request.', async () => {
        const payload = {
            sourceType: "publication",
            sourceId: "pub_123",
            title: "Test reel",
            description: "Needs review",
            reviewerUserIds: ["usr_1"],
        };


        const response = await request(app)
            .post('/api/v1/workspaces/2/approval-requests')
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:create')
            .send(payload);


        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Test reel");


        let dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });

        const reject = await request(app).post(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}/reject`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:decide').send({reason: "Doesn't fit the theme"})

        dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",
            }
        });
        const findResponse = await request(app).get(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:read')

        expect(findResponse.status).toBe(200);
        expect(findResponse.body.status).toBe("REJECTED");
    });
});

describe('POST /api/v1/workspaces/:workspace_id/approval-requests:id/cancel', () => {

    it('should must successfully cancel the request.', async () => {
        const payload = {
            sourceType: "publication",
            sourceId: "pub_123",
            title: "Test reel",
            description: "Needs review",
            reviewerUserIds: ["usr_1"],
        };


        const response = await request(app)
            .post('/api/v1/workspaces/2/approval-requests')
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:create')
            .send(payload);


        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Test reel");


        let dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });

        const reject = await request(app).post(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}/cancel`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:cancel')

        dbRecord = await prisma.approvalRequest.findFirst({
            where: {
                sourceType: "publication",
                sourceId: "pub_123",
                title: "Test reel",
                description: "Needs review",

            }
        });
        const findResponse = await request(app).get(`/api/v1/workspaces/2/approval-requests/${dbRecord?.id}`)
            .set('X-User-Id', 'usr_1')
            .set('X-Workspace-Id', '2')
            .set('X-Permissions', 'approval:read')
        expect(findResponse.status).toBe(200);
        expect(findResponse.body.status).toBe("CANCELLED");
    });
});