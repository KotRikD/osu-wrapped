import { ServiceUnavailableException } from '@nestjs/common';
import { GAME_MODES, type GameMode } from '@osu-wrapped/contracts';

export const LOCAL_CALLBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
export const OAUTH_STATE_TTL_SECONDS = 600;
export const MAX_SESSION_AGE_SECONDS = 86_400;
export const MAX_AUTH_CODE_LENGTH = 4096;
export const TOKEN_CHAR_PATTERN = /^[\x21-\x7e]{1,2048}$/;

export const ERROR_LOGIN_PATH = '/?error=login';
export const ERROR_BUSY_PATH = '/?error=busy';
export const ERROR_ADMIN_PATH = '/?error=admin';
export const CONNECTED_PATH = '/?connected=1';

export interface OAuthTokenResponse {
    access_token?: unknown;
    expires_in?: unknown;
}

export interface OsuMeResponse {
    id?: unknown;
    username?: unknown;
    playmode?: unknown;
}

export type AuthExchangeResult =
    { ok: true; token: string; expiresIn: number } | { ok: false; redirectTo: string };

export type UserLookupResult =
    | { ok: true; user: { id: number; username?: string; playmode?: GameMode } }
    | { ok: false; redirectTo: string };

export function validateCallbackUrl(rawValue: string): URL {
    let url: URL;
    try {
        url = new URL(rawValue);
    } catch {
        throw new ServiceUnavailableException('Invalid OAuth callback configuration.');
    }
    if (url.username || url.password || url.search || url.hash) {
        throw new ServiceUnavailableException('Invalid OAuth callback configuration.');
    }
    const isLocalHttp = url.protocol === 'http:' && LOCAL_CALLBACK_HOSTS.has(url.hostname);
    if (url.protocol !== 'https:' && !isLocalHttp) {
        throw new ServiceUnavailableException('OAuth requires HTTPS outside localhost.');
    }
    return url;
}

export function normalizeGameMode(raw: unknown): GameMode | undefined {
    return typeof raw === 'string' && (GAME_MODES as readonly string[]).includes(raw)
        ? (raw as GameMode)
        : undefined;
}
