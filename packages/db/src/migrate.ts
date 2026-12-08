import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const MIGRATION_ADVISORY_LOCK_KEY = 718_294_602;

export function resolveMigrationsFolder(): string {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return resolve(currentDir, '../drizzle');
}

export async function runMigrations(
    connectionString: string,
    migrationsFolder: string = resolveMigrationsFolder()
): Promise<void> {
    const pool = new Pool({ connectionString, max: 1 });
    try {
        const client = await pool.connect();
        try {
            await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_ADVISORY_LOCK_KEY]);
            try {
                const db = drizzle(client);
                await migrate(db, { migrationsFolder });
            } finally {
                await client
                    .query('SELECT pg_advisory_unlock($1)', [MIGRATION_ADVISORY_LOCK_KEY])
                    .catch(() => undefined);
            }
        } finally {
            client.release();
        }
    } finally {
        await pool.end();
    }
}
