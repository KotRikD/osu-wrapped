import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { GlobalModule } from '../global/global.module.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

@Module({
    imports: [AdminModule, AuthModule, GlobalModule],
    controllers: [MediaController],
    providers: [MediaService],
    exports: [MediaService]
})
export class MediaModule {}
