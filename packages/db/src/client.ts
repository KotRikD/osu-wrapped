import { type NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

export type DrizzleDb = NodePgDatabase<typeof schema>;

export function createDb(connectionString: string): {
    db: DrizzleDb;
    pool: Pool;
} {
    const pool = new Pool({ connectionString });
    const db = drizzle(pool, { schema });
    return { db, pool };
}
