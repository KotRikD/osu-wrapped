import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig, loadAppConfig } from './config.js';

@Global()
@Module({
    providers: [
        {
            provide: APP_CONFIG,
            useFactory: (): AppConfig => loadAppConfig()
        }
    ],
    exports: [APP_CONFIG]
})
export class EnvModule {}
