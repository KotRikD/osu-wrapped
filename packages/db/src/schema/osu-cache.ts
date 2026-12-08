import {
    bigint,
    boolean,
    index,
    jsonb,
    pgTable,
    primaryKey,
    text,
    timestamp
} from 'drizzle-orm/pg-core';
import type { GameMode, OsuBeatmapOwner, OsuWrappedAttributes } from '@osu-wrapped/contracts';

export type OsuBeatmapsetCacheStatus = 'ok' | 'not_found';

export const osuBeatmapsetCache = pgTable(
    'osu_beatmapset_cache',
    {
        beatmapsetId: bigint('beatmapset_id', { mode: 'number' }).primaryKey(),
        status: text('status').$type<OsuBeatmapsetCacheStatus>().notNull(),
        rankedDate: timestamp('ranked_date', { withTimezone: true }),
        tagsPayload: jsonb('tags_payload').notNull(),
        fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
    },
    (t) => [index('osu_beatmapset_cache_expires_at_idx').on(t.expiresAt)]
);

export const osuBeatmapOwnersCache = pgTable(
    'osu_beatmap_owners_cache',
    {
        beatmapId: bigint('beatmap_id', { mode: 'number' }).primaryKey(),
        owners: jsonb('owners').$type<OsuBeatmapOwner[]>().notNull(),
        fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
    },
    (t) => [index('osu_beatmap_owners_cache_expires_at_idx').on(t.expiresAt)]
);

export const osuBeatmapAttributesCache = pgTable(
    'osu_beatmap_attributes_cache',
    {
        beatmapId: bigint('beatmap_id', { mode: 'number' }).notNull(),
        mode: text('mode').$type<GameMode>().notNull(),
        modsKey: text('mods_key').notNull(),
        cacheVersion: text('cache_version').notNull(),
        unsupported: boolean('unsupported').notNull().default(false),
        attributes: jsonb('attributes').$type<OsuWrappedAttributes | null>(),
        fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
    },
    (t) => [
        primaryKey({ columns: [t.beatmapId, t.mode, t.modsKey, t.cacheVersion] }),
        index('osu_beatmap_attributes_cache_expires_at_idx').on(t.expiresAt)
    ]
);
