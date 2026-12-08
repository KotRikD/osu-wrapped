import {
    bigint,
    boolean,
    index,
    jsonb,
    pgTable,
    primaryKey,
    smallint,
    text,
    timestamp
} from 'drizzle-orm/pg-core';
import type { GameMode, UpgradeScoreEntry, WrappedReview } from '@osu-wrapped/contracts';

export const wrappedReviews = pgTable(
    'wrapped_reviews',
    {
        year: smallint('year').notNull(),
        userId: bigint('user_id', { mode: 'number' }).notNull(),
        mode: text('mode').$type<GameMode>().notNull(),
        schemaVersion: text('schema_version').notNull(),
        essentialsOnly: boolean('essentials_only').notNull().default(false),
        payload: jsonb('payload').$type<WrappedReview>().notNull(),
        upgradeScores: jsonb('upgrade_scores').$type<UpgradeScoreEntry[] | null>(),
        generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [
        primaryKey({ columns: [t.year, t.userId, t.mode] }),
        index('wrapped_reviews_expires_at_idx').on(t.expiresAt)
    ]
);

export const wrappedGenerationEvents = pgTable(
    'wrapped_generation_events',
    {
        year: smallint('year').notNull(),
        participantHash: text('participant_hash').notNull(),
        mode: text('mode').$type<GameMode>().notNull(),
        countedAt: timestamp('counted_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [primaryKey({ columns: [t.year, t.participantHash, t.mode] })]
);
