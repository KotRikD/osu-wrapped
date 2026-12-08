import { BadGatewayException } from '@nestjs/common';

export interface CachedTokenRecord {
    accessToken: string;
    expiresAtMs: number;
}

export interface RedisTokenEntry {
    raw: string;
    record: CachedTokenRecord;
}

export interface OAuthTokenResponse {
    access_token?: unknown;
    expires_in?: unknown;
}

export const PROACTIVE_REFRESH_MARGIN_MS = 5 * 60 * 1000;

export function parseTokenRecord(raw: string | null): CachedTokenRecord | null {
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as Partial<CachedTokenRecord>;
        if (typeof parsed.accessToken === 'string' && typeof parsed.expiresAtMs === 'number') {
            return { accessToken: parsed.accessToken, expiresAtMs: parsed.expiresAtMs };
        }
        return null;
    } catch {
        return null;
    }
}

export function isTokenUsable(
    record: CachedTokenRecord | null,
    now: number = Date.now()
): record is CachedTokenRecord {
    return Boolean(
        record &&
        typeof record.accessToken === 'string' &&
        record.accessToken.length > 0 &&
        Number.isFinite(record.expiresAtMs) &&
        now < record.expiresAtMs - PROACTIVE_REFRESH_MARGIN_MS
    );
}

export function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw signal.reason instanceof Error
            ? signal.reason
            : new DOMException('Aborted', 'AbortError');
    }
}

export function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) {
        return promise;
    }
    throwIfAborted(signal);
    return new Promise<T>((resolve, reject) => {
        const onAbort = (): void => {
            reject(
                signal.reason instanceof Error
                    ? signal.reason
                    : new DOMException('Aborted', 'AbortError')
            );
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            (val) => {
                signal.removeEventListener('abort', onAbort);
                resolve(val);
            },
            (err) => {
                signal.removeEventListener('abort', onAbort);
                reject(err);
            }
        );
    });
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

export function normalizeContentType(header: string | null): string {
    return (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}
