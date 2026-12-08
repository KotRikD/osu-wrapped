import { type NodePgClient, drizzle } from 'drizzle-orm/node-postgres';
import type { GameMode, UpgradeScoreEntry, WrappedReview } from '@osu-wrapped/contracts';
import { type DrizzleDb, schema } from '@osu-wrapped/db';

export interface StoredBeatmapsetRow {
    beatmapset_id: number;
    status: string;
    ranked_date: string | null;
    tags_payload: unknown;
    fetched_at: string;
    expires_at: string;
}

export interface StoredOwnersRow {
    beatmap_id: number;
    owners: unknown;
    fetched_at: string;
    expires_at: string;
}

export interface StoredAttributeRow {
    beatmap_id: number;
    mode: GameMode;
    mods_key: string;
    cache_version: string;
    unsupported: boolean;
    attributes: unknown;
    fetched_at: string;
    expires_at: string;
}

export interface StoredWrappedReviewRow {
    year: number;
    user_id: number;
    mode: GameMode;
    schema_version: string;
    essentials_only: boolean;
    payload: WrappedReview;
    upgrade_scores: UpgradeScoreEntry[] | null;
    generated_at: string;
    expires_at: string;
    updated_at: string;
}

export interface StoredSnapshotRow {
    kind: string;
    year: number;
    mode: string;
    payload: unknown;
    updated_at: string;
}

function parseJsonParam(val: unknown): unknown {
    if (typeof val === 'string') {
        try {
            return JSON.parse(val);
        } catch {
            return val;
        }
    }
    return val;
}

function toIso(val: unknown): string {
    if (val instanceof Date) {
        return val.toISOString();
    }
    return typeof val === 'string' ? val : new Date().toISOString();
}

function toNullableIso(val: unknown): string | null {
    if (val === null || val === undefined) {
        return null;
    }
    return toIso(val);
}

function extractSelectColumns(sqlText: string): string[] {
    const lower = sqlText.toLowerCase();
    const fromIdx = lower.indexOf(' from ');
    const selectClause = sqlText.slice(7, fromIdx);
    return [...selectClause.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
}

function parseInsertTuples(
    sqlText: string,
    params: unknown[]
): { cols: string[]; rows: Array<Record<string, unknown>> } {
    const colMatch = sqlText.match(/insert into "[^"]+"\s*\(([^)]+)\)/i);
    if (!colMatch) {
        throw new Error(`Cannot parse INSERT columns: ${sqlText}`);
    }
    const cols = [...colMatch[1]!.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
    const valuesStart = sqlText.toLowerCase().indexOf(' values ');
    const rest = sqlText.slice(valuesStart + 8);
    const conflictIdx = rest.toLowerCase().indexOf(' on conflict');
    const valuesPart = conflictIdx === -1 ? rest : rest.slice(0, conflictIdx);
    const tupleMatches = [...valuesPart.matchAll(/\(([^()]+)\)/g)];
    const rows: Array<Record<string, unknown>> = [];
    for (const tuple of tupleMatches) {
        const items = tuple[1]!.split(',').map((s) => s.trim());
        const record: Record<string, unknown> = {};
        cols.forEach((col, i) => {
            const token = items[i] ?? 'default';
            if (token.startsWith('$')) {
                record[col] = params[Number(token.slice(1)) - 1];
            } else if (token.toLowerCase() === 'default') {
                record[col] = undefined;
            } else {
                record[col] = token;
            }
        });
        rows.push(record);
    }
    return { cols, rows };
}

function parseInOrEqIds(sqlText: string, colName: string, params: unknown[]): number[] {
    const inMatch = sqlText.match(new RegExp(`"${colName}"\\s+in\\s*\\(([^)]+)\\)`, 'i'));
    if (inMatch) {
        return [...inMatch[1]!.matchAll(/\$(\d+)/g)].map((m) => Number(params[Number(m[1]) - 1]));
    }
    const eqMatch = sqlText.match(new RegExp(`"${colName}"\\s*=\\s*\\$(\\d+)`, 'i'));
    if (eqMatch) {
        return [Number(params[Number(eqMatch[1]) - 1])];
    }
    return [];
}

function parseExpiresThreshold(sqlText: string, params: unknown[]): number | null {
    const match = sqlText.match(/"expires_at"\s*>\s*\$(\d+)/i);
    if (!match) {
        return null;
    }
    const raw = params[Number(match[1]) - 1];
    return raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
}

export function createInMemoryWrappedDb() {
    const beatmapsets = new Map<number, StoredBeatmapsetRow>();
    const owners = new Map<number, StoredOwnersRow>();
    const attributes = new Map<string, StoredAttributeRow>();
    const reviews = new Map<string, StoredWrappedReviewRow>();
    const snapshots = new Map<string, StoredSnapshotRow>();
    const clubRows = new Map<
        string,
        {
            participant_hash: string;
            year: number;
            mode: GameMode;
            club_id: string;
            rules_version: string;
            updated_at: string;
        }
    >();
    const mappingRows = new Map<
        string,
        {
            participant_hash: string;
            year: number;
            club_id: string;
            rules_version: string;
            updated_at: string;
        }
    >();
    const genEvents = new Map<string, { year: number; participant_hash: string; mode: GameMode }>();
    const queries: Array<{ text: string; params: unknown[] }> = [];
    let shouldFail = false;

    const handleBeatmapsets = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const { rows } = parseInsertTuples(sqlText, params);
            for (const r of rows) {
                const id = Number(r.beatmapset_id);
                beatmapsets.set(id, {
                    beatmapset_id: id,
                    status: String(r.status),
                    ranked_date: toNullableIso(r.ranked_date),
                    tags_payload: parseJsonParam(r.tags_payload),
                    fetched_at: toIso(r.fetched_at),
                    expires_at: toIso(r.expires_at)
                });
            }
            return { rows: [], rowCount: rows.length };
        }
        const ids = new Set(parseInOrEqIds(sqlText, 'beatmapset_id', params));
        const threshold = parseExpiresThreshold(sqlText, params);
        const cols = extractSelectColumns(sqlText);
        const matched = [...beatmapsets.values()].filter(
            (row) =>
                (ids.size === 0 || ids.has(row.beatmapset_id)) &&
                (threshold === null || Date.parse(row.expires_at) > threshold)
        );
        return {
            rows: matched.map((row) => cols.map((c) => row[c as keyof StoredBeatmapsetRow])),
            rowCount: matched.length
        };
    };

    const handleOwners = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const { rows } = parseInsertTuples(sqlText, params);
            for (const r of rows) {
                const id = Number(r.beatmap_id);
                owners.set(id, {
                    beatmap_id: id,
                    owners: parseJsonParam(r.owners),
                    fetched_at: toIso(r.fetched_at),
                    expires_at: toIso(r.expires_at)
                });
            }
            return { rows: [], rowCount: rows.length };
        }
        const ids = new Set(parseInOrEqIds(sqlText, 'beatmap_id', params));
        const threshold = parseExpiresThreshold(sqlText, params);
        const cols = extractSelectColumns(sqlText);
        const matched = [...owners.values()].filter(
            (row) =>
                (ids.size === 0 || ids.has(row.beatmap_id)) &&
                (threshold === null || Date.parse(row.expires_at) > threshold)
        );
        return {
            rows: matched.map((row) => cols.map((c) => row[c as keyof StoredOwnersRow])),
            rowCount: matched.length
        };
    };

    const handleAttributes = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const { rows } = parseInsertTuples(sqlText, params);
            for (const r of rows) {
                const beatmapId = Number(r.beatmap_id);
                const mode = r.mode as GameMode;
                const modsKey = String(r.mods_key);
                const cacheVersion = String(r.cache_version);
                const pk = `${beatmapId}:${mode}:${modsKey}:${cacheVersion}`;
                attributes.set(pk, {
                    beatmap_id: beatmapId,
                    mode,
                    mods_key: modsKey,
                    cache_version: cacheVersion,
                    unsupported: Boolean(r.unsupported ?? false),
                    attributes:
                        r.attributes === null || r.attributes === undefined
                            ? null
                            : parseJsonParam(r.attributes),
                    fetched_at: toIso(r.fetched_at),
                    expires_at: toIso(r.expires_at)
                });
            }
            return { rows: [], rowCount: rows.length };
        }
        const ids = new Set(parseInOrEqIds(sqlText, 'beatmap_id', params));
        const versionMatch = sqlText.match(/"cache_version"\s*=\s*\$(\d+)/i);
        const version = versionMatch ? String(params[Number(versionMatch[1]) - 1]) : null;
        const threshold = parseExpiresThreshold(sqlText, params);
        const cols = extractSelectColumns(sqlText);
        const matched = [...attributes.values()].filter(
            (row) =>
                (ids.size === 0 || ids.has(row.beatmap_id)) &&
                (version === null || row.cache_version === version) &&
                (threshold === null || Date.parse(row.expires_at) > threshold)
        );
        return {
            rows: matched.map((row) => cols.map((c) => row[c as keyof StoredAttributeRow])),
            rowCount: matched.length
        };
    };

    const handleReviews = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const { rows } = parseInsertTuples(sqlText, params);
            for (const r of rows) {
                const pk = `${r.year}:${r.user_id}:${r.mode}`;
                reviews.set(pk, {
                    year: Number(r.year),
                    user_id: Number(r.user_id),
                    mode: r.mode as GameMode,
                    schema_version: String(r.schema_version),
                    essentials_only: Boolean(r.essentials_only ?? false),
                    payload: parseJsonParam(r.payload) as WrappedReview,
                    upgrade_scores:
                        r.upgrade_scores === null || r.upgrade_scores === undefined
                            ? null
                            : (parseJsonParam(r.upgrade_scores) as UpgradeScoreEntry[]),
                    generated_at: toIso(r.generated_at),
                    expires_at: toIso(r.expires_at),
                    updated_at: toIso(r.updated_at)
                });
            }
            return { rows: [], rowCount: rows.length };
        }
        if (lower.startsWith('delete')) {
            const [year, userId, mode] = params as [number, number, GameMode];
            reviews.delete(`${year}:${userId}:${mode}`);
            return { rows: [], rowCount: 1 };
        }
        const [year, userId, mode] = params as [number, number, GameMode];
        const threshold = parseExpiresThreshold(sqlText, params);
        const cols = extractSelectColumns(sqlText);
        const row = reviews.get(`${year}:${userId}:${mode}`);
        if (!row || (threshold !== null && Date.parse(row.expires_at) <= threshold)) {
            return { rows: [], rowCount: 0 };
        }
        return {
            rows: [cols.map((c) => row[c as keyof StoredWrappedReviewRow])],
            rowCount: 1
        };
    };

    const handleSnapshots = (sqlText: string, params: unknown[]) => {
        const cols = extractSelectColumns(sqlText);
        const kindMatch = sqlText.match(/"kind"\s*=\s*\$(\d+)/i);
        const yearMatch = sqlText.match(/"year"\s*=\s*\$(\d+)/i);
        const modeMatch = sqlText.match(/"mode"\s*=\s*\$(\d+)/i);
        const kind = kindMatch ? String(params[Number(kindMatch[1]) - 1]) : null;
        const year = yearMatch ? Number(params[Number(yearMatch[1]) - 1]) : null;
        const mode = modeMatch ? String(params[Number(modeMatch[1]) - 1]) : null;
        const matched = [...snapshots.values()]
            .filter(
                (row) =>
                    (kind === null || row.kind === kind) &&
                    (year === null || row.year === year) &&
                    (mode === null || row.mode === mode)
            )
            .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
        return {
            rows: matched.map((row) => cols.map((c) => row[c as keyof StoredSnapshotRow])),
            rowCount: matched.length
        };
    };

    const handleClubAssignments = (lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const [participantHash, year, mode, clubId, rulesVersion, updatedAt] = params as [
                string,
                number,
                GameMode,
                string,
                string,
                string
            ];
            clubRows.set(`${participantHash}:${year}:${mode}`, {
                participant_hash: participantHash,
                year,
                mode,
                club_id: clubId,
                rules_version: rulesVersion,
                updated_at: toIso(updatedAt)
            });
            return { rows: [], rowCount: 1 };
        }
        const [year, mode, rulesVersion] = params as [number, GameMode, string];
        const counts = new Map<string, number>();
        for (const row of clubRows.values()) {
            if (row.year === year && row.mode === mode && row.rules_version === rulesVersion) {
                counts.set(row.club_id, (counts.get(row.club_id) ?? 0) + 1);
            }
        }
        return { rows: [...counts.entries()], rowCount: counts.size };
    };

    const handleMappingAssignments = (lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const [participantHash, year, clubId, rulesVersion, updatedAt] = params as [
                string,
                number,
                string,
                string,
                string
            ];
            mappingRows.set(`${participantHash}:${year}`, {
                participant_hash: participantHash,
                year,
                club_id: clubId,
                rules_version: rulesVersion,
                updated_at: toIso(updatedAt)
            });
            return { rows: [], rowCount: 1 };
        }
        const [year, rulesVersion] = params as [number, string];
        const counts = new Map<string, number>();
        for (const row of mappingRows.values()) {
            if (row.year === year && row.rules_version === rulesVersion) {
                counts.set(row.club_id, (counts.get(row.club_id) ?? 0) + 1);
            }
        }
        return { rows: [...counts.entries()], rowCount: counts.size };
    };

    const handleCommunity = (lower: string, params: unknown[]) => {
        if (lower.includes('"club_assignments"')) {
            return handleClubAssignments(lower, params);
        }
        if (lower.includes('"mapping_club_assignments"')) {
            return handleMappingAssignments(lower, params);
        }
        if (lower.startsWith('insert')) {
            const [year, participantHash, mode] = params as [number, string, GameMode];
            const pk = `${year}:${participantHash}:${mode}`;
            if (!genEvents.has(pk)) {
                genEvents.set(pk, { year, participant_hash: participantHash, mode });
            }
            return { rows: [], rowCount: 1 };
        }
        const [year] = params as [number];
        let count = 0;
        for (const row of genEvents.values()) {
            if (row.year === year) count++;
        }
        return { rows: [[count]], rowCount: 1 };
    };

    const pool = {
        async query(queryConfig: { text: string }, params: unknown[] = []) {
            const sqlText = queryConfig.text;
            queries.push({ text: sqlText, params });
            if (shouldFail) {
                throw new Error('PG offline');
            }
            const lower = sqlText.toLowerCase();
            if (lower.includes('"osu_beatmapset_cache"')) {
                return handleBeatmapsets(sqlText, lower, params);
            }
            if (lower.includes('"osu_beatmap_owners_cache"')) {
                return handleOwners(sqlText, lower, params);
            }
            if (lower.includes('"osu_beatmap_attributes_cache"')) {
                return handleAttributes(sqlText, lower, params);
            }
            if (lower.includes('"wrapped_reviews"')) {
                return handleReviews(sqlText, lower, params);
            }
            if (lower.includes('"global_snapshots"')) {
                return handleSnapshots(sqlText, params);
            }
            if (
                lower.includes('"club_assignments"') ||
                lower.includes('"mapping_club_assignments"') ||
                lower.includes('"wrapped_generation_events"')
            ) {
                return handleCommunity(lower, params);
            }
            throw new Error(`Unexpected SQL in wrapped test DB: ${sqlText}`);
        }
    } as unknown as NodePgClient;

    const db: DrizzleDb = drizzle(pool, { schema });
    return {
        db,
        beatmapsets,
        owners,
        attributes,
        reviews,
        snapshots,
        clubRows,
        mappingRows,
        genEvents,
        queries,
        setSnapshot: (row: StoredSnapshotRow) => {
            snapshots.set(`${row.kind}:${row.year}:${row.mode}`, row);
        },
        setFail: (fail: boolean) => {
            shouldFail = fail;
        }
    };
}
