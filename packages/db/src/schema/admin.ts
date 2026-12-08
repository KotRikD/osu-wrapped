import { sql } from 'drizzle-orm';
import { bigint, boolean, check, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';

export const siteSettings = pgTable(
    'site_settings',
    {
        id: smallint('id').primaryKey(),
        generationPaused: boolean('generation_paused').notNull().default(false),
        maintenance: boolean('maintenance').notNull().default(false),
        seasonClosed: boolean('season_closed').notNull().default(false),
        noticeEnabled: boolean('notice_enabled').notNull().default(false),
        message: text('message').notNull(),
        publicAccessOverride: boolean('public_access_override').notNull().default(false),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
    },
    (t) => [check('site_settings_singleton', sql`${t.id} = 1`)]
);

export const releaseAdmins = pgTable('release_admins', {
    userId: bigint('user_id', { mode: 'number' }).primaryKey(),
    username: text('username').notNull(),
    addedBy: bigint('added_by', { mode: 'number' }).notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow()
});
