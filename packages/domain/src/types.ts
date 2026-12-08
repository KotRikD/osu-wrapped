import type {
    GameMode,
    OsuBeatmapCovers,
    OsuBeatmapOwner,
    OsuMod,
    OsuTopTagRef,
    OsuUserMonthlyCount,
    OsuWrappedAttributes,
    OsuWrappedSkillsets
} from '@osu-wrapped/contracts';

export interface DomainBeatmapInput {
    id?: number | null;
    beatmapset_id?: number | null;
    mode?: string | null;
    version?: string | null;
    difficulty_rating?: number | null;
    ar?: number | null;
    drain?: number | null;
    bpm?: number | null;
    accuracy?: number | null;
    total_length?: number | null;
    cs?: number | null;
    convert?: boolean | null;
    playcount?: number | null;
    owners?: ReadonlyArray<Partial<OsuBeatmapOwner>> | null;
    top_tag_ids?: ReadonlyArray<OsuTopTagRef> | null;
}

export interface DomainBeatmapsetInput {
    id?: number | null;
    user_id?: number | null;
    title?: string | null;
    artist?: string | null;
    creator?: string | null;
    bpm?: number | null;
    preview_url?: string | null;
    ranked_date?: string | null;
    submitted_date?: string | null;
    status?: string | null;
    play_count?: number | null;
    genre_id?: number | null;
    genre?: { id?: number | null } | null;
    covers?: Partial<OsuBeatmapCovers> | null;
    beatmaps?: ReadonlyArray<DomainBeatmapInput> | null;
    converts?: ReadonlyArray<DomainBeatmapInput> | null;
}

export interface DomainScoreInput {
    id?: number | string;
    user_id?: number | null;
    beatmap_id?: number | null;
    ruleset_id?: number | null;
    pp?: number | null;
    accuracy?: number | null;
    max_combo?: number | null;
    combo?: number | null;
    rank?: string | null;
    passed?: boolean | null;
    has_replay?: boolean | null;
    is_lazer?: boolean | null;
    legacy_score_id?: number | null;
    build_id?: number | null;
    type?: string | null;
    is_perfect_combo?: boolean | null;
    perfect?: boolean | null;
    fullCombo?: boolean | null;
    ended_at?: string | null;
    created_at?: string | null;
    mods?: ReadonlyArray<OsuMod> | string | null;
    statistics?: Record<string, unknown> | null;
    user?: { username?: string | null } | null;
    beatmap?: DomainBeatmapInput | null;
    beatmapset?: DomainBeatmapsetInput | null;
    wrappedAttributes?: Partial<OsuWrappedAttributes> | null;
    wrappedSkillsets?:
        | Partial<OsuWrappedSkillsets>
        | { status?: string; mode?: GameMode | string; names?: readonly string[]; final?: boolean }
        | null;
}

export interface DomainUserAchievementInput {
    achievement_id?: number;
    achieved_at?: string | null;
}

export interface DomainUserInput {
    id?: number;
    username?: string;
    avatar_url?: string;
    country_code?: string;
    playmode?: string;
    statistics?: {
        pp?: number | null;
        global_rank?: number | null;
    } | null;
    monthly_playcounts?: ReadonlyArray<Partial<OsuUserMonthlyCount>> | null;
    replays_watched_counts?: ReadonlyArray<Partial<OsuUserMonthlyCount>> | null;
    user_achievements?: ReadonlyArray<DomainUserAchievementInput> | null;
}
