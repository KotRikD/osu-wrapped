import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { GlobalController } from './global.controller.js';
import { GlobalService } from './global.service.js';

@Module({
    imports: [AdminModule, AuthModule],
    controllers: [GlobalController],
    providers: [GlobalService],
    exports: [GlobalService]
})
export class GlobalModule {}
