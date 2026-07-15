import { NextFunction, Request, Response, } from 'express';

//Вместо авторизации данные о пользователе передаются через заголовки
export interface AuthRequest extends Request {
    user?: {
        id: string;
        workspaceId: string;
        permissions: string[];
    };
}

export const authMiddleware = (requiredPermission?: string) => {
    return (req: AuthRequest, res: Response, next: NextFunction): void => {
        const userId = req.header("X-User-Id");
        const workspaceId = req.header("X-Workspace-Id");
        const permissionsHeader = req.header("X-Permissions");

        if (!userId || !workspaceId || !permissionsHeader) {
            res.status(401)
            res.json({ error: 'Unauthorized. Missing mock auth headers (X-User-Id, X-Workspace-Id, X-Permissions)' });
            return;
        }

        const permissions = permissionsHeader.split(',').map(p => p.trim());

        const urlWorkspaceId = req.params.workspace_id;
        if (urlWorkspaceId !== workspaceId) {
            res.status(403).json({ error: 'Forbidden. You do not have access to this workspace' });
            return;
        }

        if (requiredPermission && !permissions.includes(requiredPermission)) {
            res.status(403).json({ error: `Forbidden. Missing permission: ${requiredPermission}` });
            return;
        }

        req.user = { id: userId, workspaceId, permissions };
        next();
    };
};