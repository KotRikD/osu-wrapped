import { Global, Module } from '@nestjs/common';
import { OsuAppTokenService } from './osu-app-token.service.js';
import { OsuClientService } from './osu-client.service.js';
import { OsuRateLimiterService } from './osu-rate-limiter.service.js';

@Global()
@Module({
    providers: [OsuRateLimiterService, OsuAppTokenService, OsuClientService],
    exports: [OsuRateLimiterService, OsuAppTokenService, OsuClientService]
})
export class OsuApiModule {}
