import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ResilientRedisCache } from '../wrapped/wrapped.constants.js';
import { ARTIST_SEARCH_MAX_RPM, ARTIST_SEARCH_RL_KEY } from './media-hardening.js';

export const MEDIA_DISK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MEDIA_REDIS_HIT_TTL_SEC = 24 * 60 * 60;
export const MEDIA_REDIS_MISS_TTL_SEC = 60 * 60;
const STALE_TMP_TTL_MS = 60 * 60 * 1000;

export interface MediaRedisMeta {
    status: 'hit' | 'not_found';
    contentType?: string;
}

export interface MediaDiskEntry {
    contentType: string;
    body: Buffer;
}

interface MediaDiskMeta {
    contentType?: unknown;
    cachedAt?: unknown;
}

export function mediaCacheHash(cacheKey: string): string {
    return createHash('sha256').update(cacheKey).digest('hex');
}

export function mediaRedisMetaKey(cacheKey: string): string {
    return `ext:media_meta:${mediaCacheHash(cacheKey)}`;
}

export async function readMediaDiskCache(
    cacheDir: string,
    cacheKey: string,
    ttlMs: number = MEDIA_DISK_TTL_MS
): Promise<MediaDiskEntry | null> {
    if (!cacheDir) {
        return null;
    }
    const base = path.join(cacheDir, mediaCacheHash(cacheKey));
    try {
        const [stat, rawMeta] = await Promise.all([
            fs.stat(`${base}.bin`),
            fs.readFile(`${base}.meta.json`, 'utf8')
        ]);
        const meta = JSON.parse(rawMeta) as MediaDiskMeta;
        if (typeof meta.contentType !== 'string' || !meta.contentType) {
            return null;
        }
        const now = Date.now();
        const expiredByMtime = now - stat.mtimeMs >= ttlMs;
        const expiredByMeta = typeof meta.cachedAt === 'number' && now - meta.cachedAt >= ttlMs;
        if (expiredByMtime || expiredByMeta) {
            return null;
        }
        const body = await fs.readFile(`${base}.bin`);
        if (body.length === 0) {
            return null;
        }
        return { contentType: meta.contentType, body };
    } catch {
        return null;
    }
}

export async function writeMediaDiskCache(opts: {
    cacheDir: string;
    cacheKey: string;
    contentType: string;
    body: Buffer;
}): Promise<void> {
    if (!opts.cacheDir || opts.body.length === 0) {
        return;
    }
    const base = path.join(opts.cacheDir, mediaCacheHash(opts.cacheKey));
    const suffix = `${process.pid}.${randomUUID()}.tmp`;
    const binTmp = `${base}.bin.${suffix}`;
    const metaTmp = `${base}.meta.${suffix}`;
    try {
        const now = new Date();
        await fs.mkdir(opts.cacheDir, { recursive: true });
        await Promise.all([
            fs.writeFile(binTmp, opts.body),
            fs.writeFile(
                metaTmp,
                JSON.stringify({ contentType: opts.contentType, cachedAt: now.getTime() })
            )
        ]);
        await Promise.all([fs.utimes(binTmp, now, now), fs.utimes(metaTmp, now, now)]);
        await Promise.all([
            fs.rename(binTmp, `${base}.bin`),
            fs.rename(metaTmp, `${base}.meta.json`)
        ]);
    } catch {
        await Promise.all([
            fs.unlink(binTmp).catch(() => undefined),
            fs.unlink(metaTmp).catch(() => undefined)
        ]);
    }
}

export async function pruneMediaDiskCache(
    cacheDir: string,
    ttlMs: number = MEDIA_DISK_TTL_MS
): Promise<number> {
    if (!cacheDir) {
        return 0;
    }
    let entries;
    try {
        entries = await fs.readdir(cacheDir, { withFileTypes: true });
    } catch {
        return 0;
    }
    const now = Date.now();
    let pruned = 0;
    for (const entry of entries) {
        if (!entry.isFile()) {
            continue;
        }
        const fullPath = path.join(cacheDir, entry.name);
        try {
            const stat = await fs.stat(fullPath);
            const limit = entry.name.endsWith('.tmp') ? STALE_TMP_TTL_MS : ttlMs;
            if (now - stat.mtimeMs > limit) {
                await fs.unlink(fullPath);
                pruned++;
            }
        } catch {
            // Ignore race if file was concurrently removed
        }
    }
    return pruned;
}

export async function persistMediaEntry(opts: {
    cacheDir: string;
    cache: ResilientRedisCache;
    cacheKey: string;
    entry: MediaDiskEntry;
}): Promise<void> {
    await writeMediaDiskCache({
        cacheDir: opts.cacheDir,
        cacheKey: opts.cacheKey,
        contentType: opts.entry.contentType,
        body: opts.entry.body
    });
    await opts.cache.setJson(
        mediaRedisMetaKey(opts.cacheKey),
        { status: 'hit', contentType: opts.entry.contentType } satisfies MediaRedisMeta,
        MEDIA_REDIS_HIT_TTL_SEC
    );
}

export async function cacheArtistNotFound(
    cache: ResilientRedisCache,
    cacheKey: string
): Promise<never> {
    await cache.setJson(
        mediaRedisMetaKey(cacheKey),
        { status: 'not_found' } satisfies MediaRedisMeta,
        MEDIA_REDIS_MISS_TTL_SEC
    );
    throw new NotFoundException('Artist image not found');
}

export async function acquireArtistLookupQuota(queueRedis: Redis): Promise<void> {
    if (queueRedis.status === 'wait') {
        await queueRedis.connect();
    }
    const count = await queueRedis.incr(ARTIST_SEARCH_RL_KEY);
    if (count === 1) {
        await queueRedis.expire(ARTIST_SEARCH_RL_KEY, 60);
    }
    if (count > ARTIST_SEARCH_MAX_RPM) {
        throw new HttpException(
            'Artist image rate limit exceeded. Please try again shortly.',
            HttpStatus.TOO_MANY_REQUESTS
        );
    }
}
