import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { InternalApiGuard } from './internal-api.guard.js';
import { OriginGuard } from './origin.guard.js';
import { RateLimitGuard } from './rate-limit.guard.js';

@Module({
    providers: [
        InternalApiGuard,
        OriginGuard,
        RateLimitGuard,
        { provide: APP_GUARD, useExisting: InternalApiGuard },
        { provide: APP_GUARD, useExisting: RateLimitGuard }
    ],
    exports: [InternalApiGuard, OriginGuard, RateLimitGuard]
})
export class SecurityModule {}
