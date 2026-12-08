import { Global, Module, forwardRef } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService, SIGN_OUT_CLEANUP_HOOK, type SignOutCleanupHook } from './auth.service.js';
import { OwnerGuard } from './owner.guard.js';
import { SessionCrypto } from './session-crypto.js';
import { SessionGuard } from './session.guard.js';

export { SIGN_OUT_CLEANUP_HOOK, type SignOutCleanupHook };

@Global()
@Module({
    imports: [forwardRef(() => AdminModule)],
    controllers: [AuthController],
    providers: [SessionCrypto, SessionGuard, OwnerGuard, AuthService],
    exports: [SessionCrypto, SessionGuard, OwnerGuard, AuthService]
})
export class AuthModule {}
