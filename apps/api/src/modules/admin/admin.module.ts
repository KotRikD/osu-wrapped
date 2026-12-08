import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { ReleaseGateService } from './release-gate.service.js';
import { SiteSettingsService } from './site-settings.service.js';

@Module({
    imports: [forwardRef(() => AuthModule)],
    controllers: [AdminController],
    providers: [SiteSettingsService, ReleaseGateService, AdminService],
    exports: [SiteSettingsService, ReleaseGateService, AdminService]
})
export class AdminModule {}
