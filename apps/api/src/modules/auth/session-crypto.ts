import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { GAME_MODES, type GameMode } from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { timingSafeEqualsString } from '../../common/security/internal-api.guard.js';

export const SESSION_COOKIE_NAME = 'ow_session';
export const OAUTH_STATE_COOKIE_NAME = 'ow_state';

const MIN_SECRET_LENGTH = 32;
const MAX_SEALED_LENGTH = 4096;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const OAUTH_STATE_PATTERN = /^[a-f0-9]{48}$/;
const TOKEN_CHAR_PATTERN = /^[\x21-\x7e]{1,2048}$/;

export interface AuthSession {
    kind: 'session';
    userId: number;
    username?: string;
    playmode?: GameMode;
    token: string;
    exp: number;
}

export interface OAuthStatePayload {
    kind: 'oauth-state';
    state: string;
    exp: number;
}

export interface AuthenticatedRequest extends Request {
    session?: AuthSession;
}

function isValidGameMode(value: unknown): value is GameMode {
    return typeof value === 'string' && (GAME_MODES as readonly string[]).includes(value);
}

function isValidSessionPayload(value: unknown, now: number): value is AuthSession {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const candidate = value as Partial<AuthSession>;
    return (
        candidate.kind === 'session' &&
        typeof candidate.userId === 'number' &&
        Number.isSafeInteger(candidate.userId) &&
        candidate.userId > 0 &&
        typeof candidate.token === 'string' &&
        TOKEN_CHAR_PATTERN.test(candidate.token) &&
        typeof candidate.exp === 'number' &&
        Number.isFinite(candidate.exp) &&
        candidate.exp > now &&
        (candidate.username === undefined || typeof candidate.username === 'string') &&
        (candidate.playmode === undefined || isValidGameMode(candidate.playmode))
    );
}

function isValidOAuthStatePayload(value: unknown, now: number): value is OAuthStatePayload {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const candidate = value as Partial<OAuthStatePayload>;
    return (
        candidate.kind === 'oauth-state' &&
        typeof candidate.state === 'string' &&
        OAUTH_STATE_PATTERN.test(candidate.state) &&
        typeof candidate.exp === 'number' &&
        Number.isFinite(candidate.exp) &&
        candidate.exp > now
    );
}

@Injectable()
export class SessionCrypto {
    constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

    private deriveKey(): Buffer {
        const secret = this.config.sessionSecret;
        if (!secret || secret.length < MIN_SECRET_LENGTH) {
            throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
        }
        return createHash('sha256').update(secret).digest();
    }

    private isHttpsSite(): boolean {
        try {
            return new URL(this.config.siteUrl).protocol === 'https:';
        } catch {
            return false;
        }
    }

    seal(value: unknown): string {
        const key = this.deriveKey();
        const iv = randomBytes(IV_BYTES);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        const encrypted = Buffer.concat([
            cipher.update(JSON.stringify(value), 'utf8'),
            cipher.final()
        ]);
        const authTag = cipher.getAuthTag();
        return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
    }

    unseal<T extends { exp: number } = { exp: number }>(
        token: unknown,
        now: number = Date.now()
    ): T | null {
        if (
            typeof token !== 'string' ||
            token.length === 0 ||
            token.length > MAX_SEALED_LENGTH ||
            !BASE64URL_PATTERN.test(token)
        ) {
            return null;
        }

        try {
            const raw = Buffer.from(token, 'base64url');
            const minLength = IV_BYTES + AUTH_TAG_BYTES;
            if (raw.length < minLength || raw.toString('base64url') !== token) {
                return null;
            }
            const iv = raw.subarray(0, IV_BYTES);
            const authTag = raw.subarray(IV_BYTES, minLength);
            const ciphertext = raw.subarray(minLength);
            const decipher = createDecipheriv('aes-256-gcm', this.deriveKey(), iv);
            decipher.setAuthTag(authTag);
            const plaintext = Buffer.concat([
                decipher.update(ciphertext),
                decipher.final()
            ]).toString('utf8');
            const parsed = JSON.parse(plaintext) as unknown;
            if (!parsed || typeof parsed !== 'object') {
                return null;
            }
            const exp = (parsed as { exp?: unknown }).exp;
            if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= now) {
                return null;
            }
            return parsed as T;
        } catch {
            return null;
        }
    }

    unsealSession(token: unknown, now: number = Date.now()): AuthSession | null {
        const payload = this.unseal<AuthSession>(token, now);
        return isValidSessionPayload(payload, now) ? payload : null;
    }

    verifyOAuthState(
        sealedCookie: unknown,
        queryState: unknown,
        now: number = Date.now()
    ): boolean {
        if (typeof queryState !== 'string' || !OAUTH_STATE_PATTERN.test(queryState)) {
            return false;
        }
        const saved = this.unseal<OAuthStatePayload>(sealedCookie, now);
        if (!isValidOAuthStatePayload(saved, now)) {
            return false;
        }
        return timingSafeEqualsString(queryState, saved.state);
    }

    readSessionFromCookieHeader(
        cookieHeader: string | undefined,
        now: number = Date.now()
    ): AuthSession | null {
        const cookies = this.parseCookies(cookieHeader);
        return this.unsealSession(cookies[SESSION_COOKIE_NAME], now);
    }

    formatCookie(name: string, value: string, maxAgeSeconds: number): string {
        const age = Math.max(0, Math.floor(maxAgeSeconds));
        const secureSuffix = this.isHttpsSite() ? '; Secure' : '';
        return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secureSuffix}`;
    }

    parseCookies(cookieHeader?: string): Record<string, string> {
        if (!cookieHeader) {
            return {};
        }
        const parsed: Record<string, string> = {};
        for (const segment of cookieHeader.split(';')) {
            const trimmed = segment.trim();
            if (!trimmed) {
                continue;
            }
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx <= 0) {
                continue;
            }
            const name = trimmed.slice(0, eqIdx).trim();
            const value = trimmed.slice(eqIdx + 1).trim();
            if (name) {
                parsed[name] = value;
            }
        }
        return parsed;
    }
}
