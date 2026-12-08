import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Inject,
    Injectable,
    UnauthorizedException
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import type { AuthenticatedRequest } from './session-crypto.js';

@Injectable()
export class OwnerGuard implements CanActivate {
    constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const session = req.session;
        if (!session) {
            throw new UnauthorizedException('Sign in with osu! first.');
        }
        if (
            !Number.isSafeInteger(session.userId) ||
            session.userId !== this.config.ownerOsuUserId
        ) {
            throw new ForbiddenException('Only the site owner can perform this action.');
        }
        return true;
    }
}
