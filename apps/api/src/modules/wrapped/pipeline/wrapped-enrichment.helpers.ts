import {
    GAME_MODES,
    GAME_MODE_IDS,
    type GameMode,
    type OsuBeatmap,
    type OsuBeatmapset,
    type OsuBeatmapsetTag,
    type OsuModObject,
    type UpgradeScoreEntry
} from '@osu-wrapped/contracts';
import { type DomainScoreInput, type OsekaiMedalRow, inYear } from '@osu-wrapped/domain';
import {
    type AttributeCacheKey,
    type CachedBeatmapset,
    NON_DIFFICULTY_MODS,
    OSEKAI_MEDALS_URL,
    isPositiveInt
} from '../wrapped.constants.js';

const VALID_SKILLSET_TAG_RE = /^skillset\/[a-z][a-z0-9_-]{0,50}$/;
const OSEKAI_TIMEOUT_MS = 5000;
const OSEKAI_MAX_BYTES = 2 * 1024 * 1024;

function canonicalizeSettings(settings: Record<string, unknown>): Record<string, unknown> {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(settings).sort((a, b) => a.localeCompare(b))) {
        const val = settings[key];
        sorted[key] =
            val && typeof val === 'object' && !Array.isArray(val)
                ? canonicalizeSettings(val as Record<string, unknown>)
                : val;
    }
    return sorted;
}

function normalizeSingleMod(mod: unknown): OsuModObject | null {
    if (typeof mod === 'string') return { acronym: mod };
    if (mod && typeof mod === 'object' && typeof (mod as OsuModObject).acronym === 'string') {
        const obj = mod as OsuModObject;
        return obj.settings
            ? { acronym: obj.acronym, settings: canonicalizeSettings(obj.settings) }
            : { acronym: obj.acronym };
    }
    return null;
}

export function normalizeAttributeMods(mods: DomainScoreInput['mods']): OsuModObject[] {
    if (!Array.isArray(mods)) return [];
    const byAcronym = new Map<string, OsuModObject>();
    for (const mod of mods) {
        const normalized = normalizeSingleMod(mod);
        if (!normalized) continue;
        const hasSettings =
            normalized.settings !== undefined && Object.keys(normalized.settings).length > 0;
        if (NON_DIFFICULTY_MODS.has(normalized.acronym) && !hasSettings) continue;
        const acronym = normalized.acronym === 'NC' ? 'DT' : normalized.acronym;
        byAcronym.set(
            acronym,
            normalized.settings ? { acronym, settings: normalized.settings } : { acronym }
        );
    }
    return [...byAcronym.values()].sort((a, b) => a.acronym.localeCompare(b.acronym));
}

export function buildAttributeRequest(
    score: DomainScoreInput,
    mode: GameMode
): { key: AttributeCacheKey; mods: OsuModObject[] } | null {
    const beatmapId = score.beatmap?.id ?? score.beatmap_id;
    if (!isPositiveInt(beatmapId)) return null;
    const mods = normalizeAttributeMods(score.mods);
    if (!mods.length && (!score.beatmap?.mode || score.beatmap.mode === mode)) return null;
    return { key: { beatmapId, mode, modsKey: JSON.stringify(mods) }, mods };
}

function resolveTopTags(
    refs: ReadonlyArray<{ tag_id?: number; count?: number }>,
    catalogue: Map<number, OsuBeatmapsetTag>
): OsuBeatmapsetTag[] | null {
    const resolved: OsuBeatmapsetTag[] = [];
    for (const ref of refs) {
        const validRef =
            ref &&
            Number.isSafeInteger(ref.tag_id) &&
            typeof ref.count === 'number' &&
            Number.isFinite(ref.count) &&
            ref.count > 0;
        if (!validRef) continue;
        const found = catalogue.get(ref.tag_id as number);
        if (!found) return null;
        resolved.push(found);
    }
    return resolved;
}

function extractMapTagsForNativeMode(
    map: OsuBeatmap,
    catalogue: Map<number, OsuBeatmapsetTag>,
    out: Record<string, string[]>
): void {
    if (!Number.isSafeInteger(map.id) || !Array.isArray(map.top_tag_ids)) return;
    const resolved = resolveTopTags(map.top_tag_ids, catalogue);
    if (!resolved) return;
    for (const modeName of GAME_MODES) {
        if (map.mode !== modeName) continue;
        const ruleId = GAME_MODE_IDS[modeName];
        out[`${map.id}:${modeName}`] = [
            ...new Set(
                resolved
                    .filter(
                        (tag) =>
                            (tag.ruleset_id === null || tag.ruleset_id === ruleId) &&
                            VALID_SKILLSET_TAG_RE.test(tag.name)
                    )
                    .map((tag) => tag.name)
            )
        ];
    }
}

function extractBeatmapTagsByDifficulty(data: OsuBeatmapset): Record<string, string[]> {
    if (!Array.isArray(data.related_tags) || !Array.isArray(data.beatmaps)) return {};
    const catalogue = new Map<number, OsuBeatmapsetTag>();
    for (const tag of data.related_tags) {
        if (tag && Number.isSafeInteger(tag.id) && typeof tag.name === 'string') {
            catalogue.set(tag.id, tag);
        }
    }
    const tagsByDifficulty: Record<string, string[]> = {};
    const maps = [...data.beatmaps, ...(Array.isArray(data.converts) ? data.converts : [])];
    for (const map of maps) {
        if (map) extractMapTagsForNativeMode(map, catalogue, tagsByDifficulty);
    }
    return tagsByDifficulty;
}

export function parseBeatmapsetCacheEntry(
    beatmapsetId: number,
    status: number,
    data: OsuBeatmapset | null
): CachedBeatmapset | null {
    if (status === 404 || status === 400) {
        return { beatmapsetId, status: 'not_found', rankedDate: null, tagsByDifficulty: {} };
    }
    if (status < 200 || status >= 300 || !data || data.id !== beatmapsetId) return null;
    const rankedDate =
        typeof data.ranked_date === 'string' && Number.isFinite(Date.parse(data.ranked_date))
            ? new Date(data.ranked_date).toISOString()
            : null;
    return {
        beatmapsetId,
        status: 'ok',
        rankedDate,
        tagsByDifficulty: extractBeatmapTagsByDifficulty(data)
    };
}

export function applyBeatmapsetToScore(opts: {
    score: DomainScoreInput;
    cached?: CachedBeatmapset;
    mode: GameMode;
    includeSkillsets: boolean;
}): DomainScoreInput {
    const { score, cached, mode, includeSkillsets } = opts;
    if (!cached) return score;
    const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
    const beatmapId = score.beatmap?.id ?? score.beatmap_id;
    const needsDate = !Object.hasOwn(score.beatmapset ?? {}, 'ranked_date');
    const nextBeatmapset = needsDate
        ? {
              ...score.beatmapset,
              ...(isPositiveInt(setId) && !score.beatmapset?.id ? { id: setId } : {}),
              ranked_date: cached.rankedDate
          }
        : score.beatmapset;
    if (!includeSkillsets) {
        return needsDate ? { ...score, beatmapset: nextBeatmapset } : score;
    }

    const diffKey = isPositiveInt(beatmapId) ? `${beatmapId}:${mode}` : '';
    let wrappedSkillsets: DomainScoreInput['wrappedSkillsets'];
    if (cached.status === 'not_found') {
        wrappedSkillsets = { status: 'ready', mode, names: [] };
    } else if (diffKey && Object.hasOwn(cached.tagsByDifficulty, diffKey)) {
        wrappedSkillsets = { status: 'ready', mode, names: cached.tagsByDifficulty[diffKey]! };
    } else {
        wrappedSkillsets = { status: 'unavailable', mode, names: [], final: true };
    }
    return { ...score, ...(needsDate ? { beatmapset: nextBeatmapset } : {}), wrappedSkillsets };
}

export function toCompactUpgradeScores(
    scores: ReadonlyArray<DomainScoreInput>,
    year: number
): UpgradeScoreEntry[] {
    const selected = new Map<string, DomainScoreInput>();
    for (const score of scores) {
        if (inYear(score.ended_at || score.created_at, year)) {
            selected.set(String(score.id), score);
        }
    }
    return [...selected.values()].map((s) => ({
        id: s.id as number | string,
        ended_at: s.ended_at ?? undefined,
        created_at: s.created_at ?? undefined,
        mods: Array.isArray(s.mods) ? s.mods : undefined,
        beatmap_id: isPositiveInt(s.beatmap_id) ? s.beatmap_id : undefined,
        beatmap: s.beatmap ? (s.beatmap as UpgradeScoreEntry['beatmap']) : undefined,
        beatmapset: s.beatmapset
            ? {
                  id: isPositiveInt(s.beatmapset.id) ? s.beatmapset.id : undefined,
                  title: s.beatmapset.title ?? undefined,
                  artist: s.beatmapset.artist ?? undefined,
                  creator: s.beatmapset.creator ?? undefined,
                  covers: s.beatmapset.covers as NonNullable<
                      UpgradeScoreEntry['beatmapset']
                  >['covers']
              }
            : undefined
    }));
}

async function readBoundedJsonBytes(response: Response, maxBytes: number): Promise<Buffer> {
    const declared = response.headers.get('content-length');
    if (declared && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error('Response exceeds size limit');
    }
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
                await reader.cancel().catch(() => undefined);
                throw new Error('Response exceeds size limit');
            }
            chunks.push(Buffer.from(value));
        }
    } finally {
        reader.releaseLock();
    }
    return Buffer.concat(chunks, size);
}

export async function fetchOsekaiMedalsDirect(signal?: AbortSignal): Promise<OsekaiMedalRow[]> {
    const timeout = AbortSignal.timeout(OSEKAI_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await fetch(OSEKAI_MEDALS_URL, { redirect: 'error', signal: combined });
    if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`Osekai medals unavailable (${response.status})`);
    }
    const bytes = await readBoundedJsonBytes(response, OSEKAI_MAX_BYTES);
    const parsed = JSON.parse(bytes.toString('utf8')) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('Invalid Osekai medal payload');
    }
    return parsed as OsekaiMedalRow[];
}
