import { BadGatewayException, BadRequestException, NotFoundException } from '@nestjs/common';
import type { MediaDiskEntry } from './media-disk-cache.js';

export const COVER_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const AVATAR_MIME_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/avif'
]);
export const MEDAL_MIME_TYPES = new Set(['image/png']);
export const ARTIST_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const MAX_COVER_BYTES = 2 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const MAX_MEDAL_BYTES = 512 * 1024;
export const MAX_ARTIST_BYTES = 512 * 1024;
export const ARTIST_SEARCH_RL_KEY = 'ext:audiodb:rl';
export const ARTIST_SEARCH_MAX_RPM = 25;

const COVER_PATH_RE = /^\/beatmaps\/\d+\/covers\/cover(?:@2x)?\.(?:jpg|jpeg|png)$/;
const MEDAL_FILE_RE = /^[a-zA-Z0-9_-]+(?:@2x)?\.png$/;
const POSITIVE_INT_15_RE = /^[1-9]\d{0,14}$/;
const POSITIVE_INT_16_RE = /^[1-9]\d{0,15}$/;
const AUDIODB_THUMB_HOSTS = new Set(['r2.theaudiodb.com', 'www.theaudiodb.com']);
const AUDIODB_THUMB_PATH_RE =
    /^\/images\/media\/artist\/thumb\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;

function hasAsciiControlChars(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if (code < 0x20 || code === 0x7f) {
            return true;
        }
    }
    return false;
}

export function normalizeContentType(header: string | null): string {
    return (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

export async function readBoundedBytes(
    response: Response,
    maxBytes: number,
    label: string
): Promise<Buffer> {
    const declared = response.headers.get('content-length');
    if (declared && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
        await response.body?.cancel().catch(() => undefined);
        throw new BadGatewayException(`${label} exceeds size limit`);
    }
    if (!response.body) {
        return Buffer.alloc(0);
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) {
                break;
            }
            size += value.byteLength;
            if (size > maxBytes) {
                await reader.cancel().catch(() => undefined);
                throw new BadGatewayException(`${label} exceeds size limit`);
            }
            chunks.push(Buffer.from(value));
        }
    } finally {
        reader.releaseLock();
    }

    return Buffer.concat(chunks, size);
}

export function validateScoreId(rawId: unknown): number {
    if (typeof rawId !== 'string' || !POSITIVE_INT_16_RE.test(rawId)) {
        throw new BadRequestException('Invalid score ID');
    }
    const parsed = Number(rawId);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw new BadRequestException('Invalid score ID');
    }
    return parsed;
}

export function validateAvatarId(rawId: unknown): number {
    if (typeof rawId !== 'string' || !POSITIVE_INT_15_RE.test(rawId)) {
        throw new BadRequestException('Invalid user ID');
    }
    const parsed = Number(rawId);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw new BadRequestException('Invalid user ID');
    }
    return parsed;
}

export function validateCoverUrl(rawUrl: unknown): string {
    if (typeof rawUrl !== 'string' || !rawUrl || rawUrl.length > 2048) {
        throw new BadRequestException('Invalid cover URL');
    }
    let url: URL;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new BadRequestException('Invalid cover URL');
    }
    if (
        url.origin !== 'https://assets.ppy.sh' ||
        url.username ||
        url.password ||
        !COVER_PATH_RE.test(url.pathname)
    ) {
        throw new BadRequestException('Invalid cover URL');
    }
    url.search = '';
    url.hash = '';
    return url.href;
}

export function validateMedalFile(rawFile: unknown): string {
    if (
        typeof rawFile !== 'string' ||
        rawFile.length === 0 ||
        rawFile.length > 150 ||
        !MEDAL_FILE_RE.test(rawFile)
    ) {
        throw new BadRequestException('Invalid medal image');
    }
    return rawFile;
}

export function normalizeArtistKey(value: string): string {
    return value.normalize('NFKC').trim().toLocaleLowerCase('en-US').replace(/\s+/g, ' ');
}

export function validateArtistName(rawName: unknown): { trimmed: string; normalizedKey: string } {
    if (typeof rawName !== 'string' || rawName.length > 150 || hasAsciiControlChars(rawName)) {
        throw new BadRequestException('Invalid artist name');
    }
    const trimmed = rawName.trim();
    if (!trimmed) {
        throw new BadRequestException('Invalid artist name');
    }
    return { trimmed, normalizedKey: normalizeArtistKey(trimmed) };
}

export function validateTheAudioDbThumbUrl(rawUrl: unknown): string | null {
    if (typeof rawUrl !== 'string' || !rawUrl) {
        return null;
    }
    let url: URL;
    try {
        url = new URL(rawUrl);
    } catch {
        return null;
    }
    if (
        url.protocol !== 'https:' ||
        !AUDIODB_THUMB_HOSTS.has(url.hostname) ||
        url.username ||
        url.password ||
        url.port ||
        !AUDIODB_THUMB_PATH_RE.test(url.pathname)
    ) {
        return null;
    }
    return `${url.origin}${url.pathname}/small`;
}

export interface ImageFetchPolicy {
    cacheKey: string;
    upstreamUrl: string;
    timeoutMs: number;
    maxBytes: number;
    allowedMime: Set<string>;
    label: string;
    map404ToNotFound?: boolean;
}

interface AudioDbSearchResponse {
    artists?: Array<{ strArtist?: unknown; strArtistThumb?: unknown }> | null;
}

export async function fetchBoundedUpstreamImage(policy: ImageFetchPolicy): Promise<MediaDiskEntry> {
    let response: Response;
    try {
        response = await fetch(policy.upstreamUrl, {
            redirect: 'error',
            signal: AbortSignal.timeout(policy.timeoutMs)
        });
    } catch {
        throw new BadGatewayException(`${policy.label} unavailable`);
    }
    if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (policy.map404ToNotFound && response.status === 404) {
            throw new NotFoundException(`${policy.label} unavailable`);
        }
        throw new BadGatewayException(`${policy.label} unavailable`);
    }

    const contentType = normalizeContentType(response.headers.get('content-type'));
    if (!policy.allowedMime.has(contentType)) {
        await response.body?.cancel().catch(() => undefined);
        throw new BadGatewayException(`Unsupported ${policy.label.toLowerCase()} image`);
    }

    const body = await readBoundedBytes(response, policy.maxBytes, policy.label);
    if (body.length === 0) {
        throw new BadGatewayException(`${policy.label} unavailable`);
    }
    return { contentType, body };
}

export async function lookupAudioDbThumbUrl(
    trimmed: string,
    normalizedKey: string
): Promise<string | null> {
    const searchUrl = new URL('https://www.theaudiodb.com/api/v1/json/123/search.php');
    searchUrl.searchParams.set('s', trimmed);

    let response: Response;
    try {
        response = await fetch(searchUrl.href, {
            redirect: 'error',
            signal: AbortSignal.timeout(5_000)
        });
    } catch {
        throw new BadGatewayException('Artist image lookup failed');
    }
    if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new BadGatewayException('Artist image lookup failed');
    }

    const bytes = await readBoundedBytes(response, MAX_ARTIST_BYTES, 'Artist metadata');
    let parsed: AudioDbSearchResponse;
    try {
        parsed = JSON.parse(bytes.toString('utf8')) as AudioDbSearchResponse;
    } catch {
        throw new BadGatewayException('Artist metadata invalid');
    }
    const match = Array.isArray(parsed.artists)
        ? parsed.artists.find(
              (row) =>
                  typeof row?.strArtist === 'string' &&
                  normalizeArtistKey(row.strArtist) === normalizedKey
          )
        : undefined;
    return validateTheAudioDbThumbUrl(match?.strArtistThumb);
}
