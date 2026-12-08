import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { CommunityController } from './community.controller.js';
import { CommunityService } from './community.service.js';

@Module({
    imports: [AdminModule],
    controllers: [CommunityController],
    providers: [CommunityService],
    exports: [CommunityService]
})
export class CommunityModule {}
