import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import 'reflect-metadata';
import { loadOptionalEnv } from './common/env/config.js';
import { WorkerModule } from './worker.module.js';

async function bootstrap(): Promise<void> {
    loadOptionalEnv();
    const app = await NestFactory.createApplicationContext(WorkerModule);
    app.enableShutdownHooks();
    Logger.log('osu! Wrapped BullMQ worker started', 'WorkerBootstrap');
}

bootstrap().catch((err: unknown) => {
    Logger.error('Failed to bootstrap osu! Wrapped worker', err);
    process.exit(1);
});
