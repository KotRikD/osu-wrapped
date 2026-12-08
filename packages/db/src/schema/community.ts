import { index, jsonb, pgTable, primaryKey, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import type { GameMode } from '@osu-wrapped/contracts';

export const GLOBAL_SNAPSHOT_KINDS = [
    'top_plays',
    'popular_mapsets',
    'ranked_mappers',
    'osekai_medals'
] as const;

export type GlobalSnapshotKind = (typeof GLOBAL_SNAPSHOT_KINDS)[number];

export const clubAssignments = pgTable(
    'club_assignments',
    {
        participantHash: text('participant_hash').notNull(),
        year: smallint('year').notNull(),
        mode: text('mode').$type<GameMode>().notNull(),
        clubId: text('club_id').notNull(),
        rulesVersion: text('rules_version').notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [
        primaryKey({ columns: [t.participantHash, t.year, t.mode] }),
        index('club_assignments_year_mode_rules_idx').on(t.year, t.mode, t.rulesVersion)
    ]
);

export const mappingClubAssignments = pgTable(
    'mapping_club_assignments',
    {
        participantHash: text('participant_hash').notNull(),
        year: smallint('year').notNull(),
        clubId: text('club_id').notNull(),
        rulesVersion: text('rules_version').notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [
        primaryKey({ columns: [t.participantHash, t.year] }),
        index('mapping_club_assignments_year_rules_idx').on(t.year, t.rulesVersion)
    ]
);

export const globalSnapshots = pgTable(
    'global_snapshots',
    {
        kind: text('kind').$type<GlobalSnapshotKind>().notNull(),
        year: smallint('year').notNull(),
        mode: text('mode').notNull(),
        payload: jsonb('payload').notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [primaryKey({ columns: [t.kind, t.year, t.mode] })]
);
