import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Inject,
    Injectable
} from '@nestjs/common';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../env/config.js';

export function timingSafeEqualsString(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) {
        return false;
    }
    return timingSafeEqual(bufA, bufB);
}

function normalizeRequestPath(req: Request): string {
    const raw = req.path || req.originalUrl || req.url || '';
    return raw.split('?')[0] ?? '';
}

@Injectable()
export class InternalApiGuard implements CanActivate {
    constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

    canActivate(context: ExecutionContext): boolean {
        if (!this.config.requireInternalSecret) {
            return true;
        }

        const req = context.switchToHttp().getRequest<Request>();
        if (normalizeRequestPath(req) === '/api/v1/health') {
            return true;
        }

        const expected = this.config.internalApiSecret;
        if (!expected) {
            throw new ForbiddenException('Internal API secret is not configured');
        }

        const header = req.headers['x-internal-secret'];
        const provided = typeof header === 'string' ? header.trim() : '';
        if (!provided || !timingSafeEqualsString(provided, expected)) {
            throw new ForbiddenException('Direct API access is restricted');
        }

        return true;
    }
}
