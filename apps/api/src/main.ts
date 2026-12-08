import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import 'reflect-metadata';
import { type DrizzleDb, ensureDefaultSiteSettings, runMigrations } from '@osu-wrapped/db';
import { AppModule } from './app.module.js';
import { DRIZZLE_DB } from './common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig, loadAppConfig, loadOptionalEnv } from './common/env/config.js';

async function bootstrap(): Promise<void> {
    loadOptionalEnv();
    const startupConfig = loadAppConfig();

    if (startupConfig.runMigrationsOnStartup) {
        Logger.log('Applying database migrations...', 'Bootstrap');
        await runMigrations(startupConfig.databaseUrl);
        Logger.log('Database migrations up to date', 'Bootstrap');
    }

    const app = await NestFactory.create(AppModule);
    const config = app.get<AppConfig>(APP_CONFIG);

    const db = app.get<DrizzleDb>(DRIZZLE_DB);
    await ensureDefaultSiteSettings(db);

    const httpInstance = app.getHttpAdapter().getInstance() as express.Express;
    httpInstance.set('query parser', 'extended');
    httpInstance.disable('x-powered-by');
    if (config.trustProxy) {
        httpInstance.set('trust proxy', 1);
    }

    app.setGlobalPrefix('api/v1');
    app.enableShutdownHooks();

    await app.listen(config.apiPort, config.apiHost);
    Logger.log(
        `osu! Wrapped API listening on http://${config.apiHost}:${config.apiPort}`,
        'Bootstrap'
    );
}

bootstrap().catch((err: unknown) => {
    Logger.error('Failed to bootstrap osu! Wrapped API', err);
    process.exit(1);
});
