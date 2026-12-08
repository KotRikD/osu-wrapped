import {
    type CanActivate,
    type ExecutionContext,
    Inject,
    Injectable,
    UnauthorizedException
} from '@nestjs/common';
import { type AuthenticatedRequest, SessionCrypto } from './session-crypto.js';

@Injectable()
export class SessionGuard implements CanActivate {
    constructor(@Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const session = this.sessionCrypto.readSessionFromCookieHeader(cookieHeader);

        if (!session) {
            throw new UnauthorizedException('Sign in with osu! first.');
        }

        req.session = session;
        return true;
    }
}
