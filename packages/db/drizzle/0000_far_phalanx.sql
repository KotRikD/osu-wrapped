CREATE TABLE "release_admins" (
	"user_id" bigint PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"added_by" bigint NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"id" smallint PRIMARY KEY NOT NULL,
	"generation_paused" boolean DEFAULT false NOT NULL,
	"maintenance" boolean DEFAULT false NOT NULL,
	"season_closed" boolean DEFAULT false NOT NULL,
	"notice_enabled" boolean DEFAULT false NOT NULL,
	"message" text NOT NULL,
	"public_access_override" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_settings_singleton" CHECK ("site_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "club_assignments" (
	"participant_hash" text NOT NULL,
	"year" smallint NOT NULL,
	"mode" text NOT NULL,
	"club_id" text NOT NULL,
	"rules_version" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_assignments_participant_hash_year_mode_pk" PRIMARY KEY("participant_hash","year","mode")
);
--> statement-breakpoint
CREATE TABLE "global_snapshots" (
	"kind" text NOT NULL,
	"year" smallint NOT NULL,
	"mode" text NOT NULL,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "global_snapshots_kind_year_mode_pk" PRIMARY KEY("kind","year","mode")
);
--> statement-breakpoint
CREATE TABLE "mapping_club_assignments" (
	"participant_hash" text NOT NULL,
	"year" smallint NOT NULL,
	"club_id" text NOT NULL,
	"rules_version" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mapping_club_assignments_participant_hash_year_pk" PRIMARY KEY("participant_hash","year")
);
--> statement-breakpoint
CREATE TABLE "osu_beatmap_attributes_cache" (
	"beatmap_id" bigint NOT NULL,
	"mode" text NOT NULL,
	"mods_key" text NOT NULL,
	"cache_version" text NOT NULL,
	"unsupported" boolean DEFAULT false NOT NULL,
	"attributes" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "osu_beatmap_attributes_cache_beatmap_id_mode_mods_key_cache_version_pk" PRIMARY KEY("beatmap_id","mode","mods_key","cache_version")
);
--> statement-breakpoint
CREATE TABLE "osu_beatmap_owners_cache" (
	"beatmap_id" bigint PRIMARY KEY NOT NULL,
	"owners" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "osu_beatmapset_cache" (
	"beatmapset_id" bigint PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"ranked_date" timestamp with time zone,
	"tags_payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wrapped_generation_events" (
	"year" smallint NOT NULL,
	"participant_hash" text NOT NULL,
	"mode" text NOT NULL,
	"counted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wrapped_generation_events_year_participant_hash_mode_pk" PRIMARY KEY("year","participant_hash","mode")
);
--> statement-breakpoint
CREATE TABLE "wrapped_reviews" (
	"year" smallint NOT NULL,
	"user_id" bigint NOT NULL,
	"mode" text NOT NULL,
	"schema_version" text NOT NULL,
	"essentials_only" boolean DEFAULT false NOT NULL,
	"payload" jsonb NOT NULL,
	"upgrade_scores" jsonb,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wrapped_reviews_year_user_id_mode_pk" PRIMARY KEY("year","user_id","mode")
);
--> statement-breakpoint
CREATE INDEX "club_assignments_year_mode_rules_idx" ON "club_assignments" USING btree ("year","mode","rules_version");--> statement-breakpoint
CREATE INDEX "mapping_club_assignments_year_rules_idx" ON "mapping_club_assignments" USING btree ("year","rules_version");--> statement-breakpoint
CREATE INDEX "osu_beatmap_attributes_cache_expires_at_idx" ON "osu_beatmap_attributes_cache" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "osu_beatmap_owners_cache_expires_at_idx" ON "osu_beatmap_owners_cache" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "osu_beatmapset_cache_expires_at_idx" ON "osu_beatmapset_cache" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "wrapped_reviews_expires_at_idx" ON "wrapped_reviews" USING btree ("expires_at");