import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type DrizzleDb, createDb } from '@osu-wrapped/db';
import { APP_CONFIG, type AppConfig, DEFAULT_DATABASE_URL } from '../env/config.js';

type DbConnection = ReturnType<typeof createDb>;

export const DRIZZLE_DB = Symbol('DRIZZLE_DB');
export const DRIZZLE_POOL = Symbol('DRIZZLE_POOL');

export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
    return env.DATABASE_URL?.trim() || DEFAULT_DATABASE_URL;
}

@Global()
@Module({
    providers: [
        {
            provide: DRIZZLE_POOL,
            useFactory: (config: AppConfig): DbConnection => createDb(config.databaseUrl),
            inject: [APP_CONFIG]
        },
        {
            provide: DRIZZLE_DB,
            useFactory: (conn: DbConnection): DrizzleDb => conn.db,
            inject: [DRIZZLE_POOL]
        }
    ],
    exports: [DRIZZLE_DB, DRIZZLE_POOL]
})
export class DrizzleModule implements OnApplicationShutdown {
    constructor(
        @Inject(DRIZZLE_POOL)
        private readonly connection: DbConnection
    ) {}

    async onApplicationShutdown(): Promise<void> {
        await this.connection.pool.end();
    }
}
