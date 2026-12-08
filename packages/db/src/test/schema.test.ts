import { drizzle } from 'drizzle-orm/node-postgres';
import { PgDialect, type PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import {
    createDb,
    ensureDefaultSiteSettings,
    resolveMigrationsFolder,
    runMigrations,
    schema,
    siteSettings
} from '../index.js';
import * as schemaSubpath from '../schema/index.js';

function getColumn(table: PgTable, columnName: string) {
    const col = getTableConfig(table).columns.find((c) => c.name === columnName);
    if (!col) {
        throw new Error(`Missing column "${columnName}" on table "${getTableConfig(table).name}"`);
    }
    return col;
}

function getIndexedColumnSets(table: PgTable): string[][] {
    return getTableConfig(table).indexes.map((idx) =>
        idx.config.columns.map((c) => ('name' in c && typeof c.name === 'string' ? c.name : ''))
    );
}

describe('@osu-wrapped/db schema & client', () => {
    it('exports all 10 required PostgreSQL tables from both root and ./schema subpath', () => {
        const expectedNames = [
            'wrapped_reviews',
            'wrapped_generation_events',
            'club_assignments',
            'mapping_club_assignments',
            'osu_beatmapset_cache',
            'osu_beatmap_owners_cache',
            'osu_beatmap_attributes_cache',
            'global_snapshots',
            'site_settings',
            'release_admins'
        ];

        const tables = [
            schema.wrappedReviews,
            schema.wrappedGenerationEvents,
            schema.clubAssignments,
            schema.mappingClubAssignments,
            schema.osuBeatmapsetCache,
            schema.osuBeatmapOwnersCache,
            schema.osuBeatmapAttributesCache,
            schema.globalSnapshots,
            schema.siteSettings,
            schema.releaseAdmins
        ];

        expect(tables.map((t) => getTableConfig(t).name)).toEqual(expectedNames);
        expect(schemaSubpath.siteSettings).toBe(siteSettings);
    });

    it('defines expected primary keys, bigint number mode, nullability, defaults, and indexes', () => {
        expect(
            getTableConfig(schema.wrappedReviews).primaryKeys[0]?.columns.map((c) => c.name)
        ).toEqual(['year', 'user_id', 'mode']);
        expect(getColumn(schema.wrappedReviews, 'user_id').columnType).toBe('PgBigInt53');
        expect(getColumn(schema.wrappedReviews, 'essentials_only').notNull).toBe(true);
        expect(getColumn(schema.wrappedReviews, 'essentials_only').default).toBe(false);
        expect(getColumn(schema.wrappedReviews, 'upgrade_scores').notNull).toBe(false);
        expect(getColumn(schema.wrappedReviews, 'expires_at').notNull).toBe(true);
        expect(getIndexedColumnSets(schema.wrappedReviews)).toContainEqual(['expires_at']);

        expect(
            getTableConfig(schema.wrappedGenerationEvents).primaryKeys[0]?.columns.map(
                (c) => c.name
            )
        ).toEqual(['year', 'participant_hash', 'mode']);
        expect(getColumn(schema.wrappedGenerationEvents, 'counted_at').hasDefault).toBe(true);

        expect(
            getTableConfig(schema.clubAssignments).primaryKeys[0]?.columns.map((c) => c.name)
        ).toEqual(['participant_hash', 'year', 'mode']);
        expect(getIndexedColumnSets(schema.clubAssignments)).toContainEqual([
            'year',
            'mode',
            'rules_version'
        ]);

        expect(
            getTableConfig(schema.mappingClubAssignments).primaryKeys[0]?.columns.map((c) => c.name)
        ).toEqual(['participant_hash', 'year']);
        expect(getIndexedColumnSets(schema.mappingClubAssignments)).toContainEqual([
            'year',
            'rules_version'
        ]);

        expect(getColumn(schema.osuBeatmapsetCache, 'beatmapset_id').primary).toBe(true);
        expect(getColumn(schema.osuBeatmapsetCache, 'beatmapset_id').columnType).toBe('PgBigInt53');
        expect(getColumn(schema.osuBeatmapsetCache, 'ranked_date').notNull).toBe(false);
        expect(getColumn(schema.osuBeatmapsetCache, 'tags_payload').notNull).toBe(true);
        expect(getIndexedColumnSets(schema.osuBeatmapsetCache)).toContainEqual(['expires_at']);

        expect(getColumn(schema.osuBeatmapOwnersCache, 'beatmap_id').primary).toBe(true);
        expect(getColumn(schema.osuBeatmapOwnersCache, 'beatmap_id').columnType).toBe('PgBigInt53');
        expect(getColumn(schema.osuBeatmapOwnersCache, 'owners').notNull).toBe(true);
        expect(getIndexedColumnSets(schema.osuBeatmapOwnersCache)).toContainEqual(['expires_at']);

        expect(
            getTableConfig(schema.osuBeatmapAttributesCache).primaryKeys[0]?.columns.map(
                (c) => c.name
            )
        ).toEqual(['beatmap_id', 'mode', 'mods_key', 'cache_version']);
        expect(getColumn(schema.osuBeatmapAttributesCache, 'beatmap_id').columnType).toBe(
            'PgBigInt53'
        );
        expect(getColumn(schema.osuBeatmapAttributesCache, 'unsupported').notNull).toBe(true);
        expect(getColumn(schema.osuBeatmapAttributesCache, 'unsupported').default).toBe(false);
        expect(getColumn(schema.osuBeatmapAttributesCache, 'attributes').notNull).toBe(false);
        expect(getIndexedColumnSets(schema.osuBeatmapAttributesCache)).toContainEqual([
            'expires_at'
        ]);

        expect(
            getTableConfig(schema.globalSnapshots).primaryKeys[0]?.columns.map((c) => c.name)
        ).toEqual(['kind', 'year', 'mode']);
        expect(getColumn(schema.globalSnapshots, 'payload').notNull).toBe(true);

        expect(getColumn(schema.releaseAdmins, 'user_id').primary).toBe(true);
        expect(getColumn(schema.releaseAdmins, 'user_id').columnType).toBe('PgBigInt53');
        expect(getColumn(schema.releaseAdmins, 'added_by').columnType).toBe('PgBigInt53');
        expect(getColumn(schema.releaseAdmins, 'username').notNull).toBe(true);
    });

    it('enforces site_settings singleton check constraint (id = 1) and defaults', () => {
        const config = getTableConfig(schema.siteSettings);
        expect(getColumn(schema.siteSettings, 'id').primary).toBe(true);
        expect(getColumn(schema.siteSettings, 'id').columnType).toBe('PgSmallInt');
        expect(getColumn(schema.siteSettings, 'message').notNull).toBe(true);

        for (const flagCol of [
            'generation_paused',
            'maintenance',
            'season_closed',
            'notice_enabled',
            'public_access_override'
        ]) {
            const col = getColumn(schema.siteSettings, flagCol);
            expect(col.notNull).toBe(true);
            expect(col.default).toBe(false);
        }

        const checkConstraint = config.checks.find((c) => c.name === 'site_settings_singleton');
        expect(checkConstraint).toBeDefined();
        const compiled = new PgDialect().sqlToQuery(checkConstraint!.value);
        expect(compiled.sql).toContain('1');
        expect(compiled.sql).toContain('"id"');
    });

    it('ensureDefaultSiteSettings issues an idempotent ON CONFLICT (id) DO NOTHING insert with the default message', async () => {
        const executedQueries: Array<{ text: string; params: unknown[] }> = [];
        const fakePool = {
            async query(queryConfig: { text: string }, params: unknown[] = []) {
                executedQueries.push({ text: queryConfig.text, params });
                return { rows: [], rowCount: 1, command: 'INSERT', oid: 0, fields: [] };
            }
        } as unknown as Pool;

        const db = drizzle(fakePool, { schema });
        await ensureDefaultSiteSettings(db);

        expect(executedQueries).toHaveLength(1);
        const query = executedQueries[0]!;
        expect(query.text).toMatch(/insert into "site_settings"/i);
        expect(query.text).toMatch(/on conflict \("id"\) do nothing/i);
        expect(query.params).toEqual([
            1,
            false,
            false,
            false,
            false,
            'osu! Wrapped will be briefly unavailable for scheduled maintenance. Please check back soon.',
            false
        ]);
    });

    it('createDb returns a DrizzleDb and pg Pool, and resolveMigrationsFolder points to drizzle migrations', async () => {
        const { db, pool } = createDb(
            'postgresql://osu_wrapped:osu_wrapped_dev@127.0.0.1:5432/osu_wrapped'
        );
        try {
            expect(pool).toBeInstanceOf(Pool);
            expect(typeof db.select).toBe('function');
            expect(typeof runMigrations).toBe('function');
            const migrationsFolder = resolveMigrationsFolder();
            const journalPath = join(migrationsFolder, 'meta', '_journal.json');
            expect(existsSync(journalPath)).toBe(true);
            const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
                entries: Array<{ tag: string }>;
            };
            expect(journal.entries.length).toBeGreaterThanOrEqual(1);
            expect(existsSync(join(migrationsFolder, `${journal.entries[0]!.tag}.sql`))).toBe(true);
        } finally {
            await pool.end();
        }
    });
});
