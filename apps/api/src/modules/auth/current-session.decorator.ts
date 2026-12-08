import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { AuthSession, AuthenticatedRequest } from './session-crypto.js';

export const CurrentSession = createParamDecorator(
    (_data: unknown, context: ExecutionContext): AuthSession | undefined => {
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        return req.session;
    }
);
