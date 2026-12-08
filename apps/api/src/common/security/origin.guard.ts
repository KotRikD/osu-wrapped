import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Inject,
    Injectable
} from '@nestjs/common';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../env/config.js';

@Injectable()
export class OriginGuard implements CanActivate {
    constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<Request>();
        const header = req.headers.origin;
        const provided = typeof header === 'string' ? header.trim() : '';
        const expected = new URL(this.config.siteUrl).origin;

        if (!provided || provided !== expected) {
            throw new ForbiddenException('Invalid origin');
        }

        return true;
    }
}
