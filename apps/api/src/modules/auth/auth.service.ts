import {
    Inject,
    Injectable,
    Logger,
    Optional,
    ServiceUnavailableException,
    forwardRef
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { ReleaseGateService } from '../admin/release-gate.service.js';
import { OsuClientService } from '../osu-api/osu-client.service.js';
import { OsuRateLimiterService } from '../osu-api/osu-rate-limiter.service.js';
import {
    type AuthExchangeResult,
    CONNECTED_PATH,
    ERROR_ADMIN_PATH,
    ERROR_BUSY_PATH,
    ERROR_LOGIN_PATH,
    MAX_AUTH_CODE_LENGTH,
    MAX_SESSION_AGE_SECONDS,
    OAUTH_STATE_TTL_SECONDS,
    type OAuthTokenResponse,
    type OsuMeResponse,
    TOKEN_CHAR_PATTERN,
    type UserLookupResult,
    normalizeGameMode,
    validateCallbackUrl
} from './auth.helpers.js';
import {
    type AuthSession,
    OAUTH_STATE_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    SessionCrypto
} from './session-crypto.js';

export const SIGN_OUT_CLEANUP_HOOK = Symbol('SIGN_OUT_CLEANUP_HOOK');
export type SignOutCleanupHook = (userId: number) => Promise<void>;

export interface RedirectResult {
    location: string;
    cookies: string[];
}

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);

    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService,
        @Inject(OsuRateLimiterService) private readonly rateLimiter: OsuRateLimiterService,
        @Inject(forwardRef(() => ReleaseGateService))
        private readonly releaseGate: ReleaseGateService,
        @Optional()
        @Inject(SIGN_OUT_CLEANUP_HOOK)
        private readonly signOutCleanupHook?: SignOutCleanupHook
    ) {}

    private assertOAuthConfigured(): void {
        if (
            !this.config.osuClientId ||
            !this.config.osuClientSecret ||
            !this.config.osuRedirectUri
        ) {
            throw new ServiceUnavailableException('Login is not configured yet.');
        }
        validateCallbackUrl(this.config.osuRedirectUri);
    }

    buildLoginRedirect(): RedirectResult {
        this.assertOAuthConfigured();
        const state = randomBytes(24).toString('hex');
        const authorizeUrl = new URL('/oauth/authorize', this.config.osuApiBaseUrl);
        authorizeUrl.search = new URLSearchParams({
            client_id: this.config.osuClientId,
            redirect_uri: this.config.osuRedirectUri,
            response_type: 'code',
            scope: 'identify public',
            state
        }).toString();

        const sealedState = this.sessionCrypto.seal({
            kind: 'oauth-state',
            state,
            exp: Date.now() + OAUTH_STATE_TTL_SECONDS * 1000
        });
        return {
            location: authorizeUrl.toString(),
            cookies: [
                this.sessionCrypto.formatCookie(
                    OAUTH_STATE_COOKIE_NAME,
                    sealedState,
                    OAUTH_STATE_TTL_SECONDS
                )
            ]
        };
    }

    private async exchangeAuthCode(code: string): Promise<AuthExchangeResult> {
        const tokenUrl = new URL('/oauth/token', this.config.osuApiBaseUrl).toString();
        let response: Response;
        try {
            await this.rateLimiter.acquire('signin');
            response = await fetch(tokenUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                    client_id: this.config.osuClientId,
                    client_secret: this.config.osuClientSecret,
                    code,
                    grant_type: 'authorization_code',
                    redirect_uri: this.config.osuRedirectUri
                }),
                redirect: 'error',
                signal: AbortSignal.timeout(12_000)
            });
        } catch {
            return { ok: false, redirectTo: ERROR_BUSY_PATH };
        }

        if (response.status === 429 || response.status === 503) {
            await this.rateLimiter
                .reportRateLimit(response.headers.get('retry-after'))
                .catch(() => undefined);
            await response.body?.cancel().catch(() => undefined);
            return { ok: false, redirectTo: ERROR_BUSY_PATH };
        }
        if (!response.ok) {
            await response.body?.cancel().catch(() => undefined);
            return { ok: false, redirectTo: ERROR_LOGIN_PATH };
        }

        await this.rateLimiter.reportSuccess().catch(() => undefined);
        let payload: OAuthTokenResponse;
        try {
            payload = (await response.json()) as OAuthTokenResponse;
        } catch {
            return { ok: false, redirectTo: ERROR_LOGIN_PATH };
        }
        if (
            typeof payload.access_token !== 'string' ||
            !TOKEN_CHAR_PATTERN.test(payload.access_token) ||
            typeof payload.expires_in !== 'number' ||
            !Number.isFinite(payload.expires_in) ||
            payload.expires_in <= 0
        ) {
            return { ok: false, redirectTo: ERROR_LOGIN_PATH };
        }
        return { ok: true, token: payload.access_token, expiresIn: payload.expires_in };
    }

    private async fetchSignedInUser(token: string): Promise<UserLookupResult> {
        let meRes;
        try {
            meRes = await this.osuClient.fetchJson<OsuMeResponse>('/me', { lane: 'signin', token });
        } catch {
            return { ok: false, redirectTo: ERROR_BUSY_PATH };
        }

        if (meRes.status === 429 || meRes.status === 503) {
            return { ok: false, redirectTo: ERROR_BUSY_PATH };
        }
        if (
            meRes.status < 200 ||
            meRes.status >= 300 ||
            !meRes.data ||
            typeof meRes.data.id !== 'number' ||
            !Number.isSafeInteger(meRes.data.id) ||
            meRes.data.id <= 0
        ) {
            return { ok: false, redirectTo: ERROR_LOGIN_PATH };
        }

        const username =
            typeof meRes.data.username === 'string' && meRes.data.username.trim()
                ? meRes.data.username.trim()
                : undefined;
        const playmode = normalizeGameMode(meRes.data.playmode);
        return {
            ok: true,
            user: {
                id: meRes.data.id,
                ...(username ? { username } : {}),
                ...(playmode ? { playmode } : {})
            }
        };
    }

    async handleCallback(
        cookieHeader: string | undefined,
        code: unknown,
        state: unknown
    ): Promise<RedirectResult> {
        const clearStateCookie = this.sessionCrypto.formatCookie(OAUTH_STATE_COOKIE_NAME, '', 0);
        const clearSessionCookie = this.sessionCrypto.formatCookie(SESSION_COOKIE_NAME, '', 0);
        const cookies = this.sessionCrypto.parseCookies(cookieHeader);

        if (
            !this.sessionCrypto.verifyOAuthState(cookies[OAUTH_STATE_COOKIE_NAME], state) ||
            typeof code !== 'string' ||
            code.length === 0 ||
            code.length > MAX_AUTH_CODE_LENGTH
        ) {
            return { location: ERROR_LOGIN_PATH, cookies: [clearStateCookie] };
        }

        this.assertOAuthConfigured();
        const exchange = await this.exchangeAuthCode(code);
        if (!exchange.ok) {
            return { location: exchange.redirectTo, cookies: [clearStateCookie] };
        }

        const me = await this.fetchSignedInUser(exchange.token);
        if (!me.ok) {
            return { location: me.redirectTo, cookies: [clearStateCookie] };
        }

        const releaseStatus = await this.releaseGate.getStatus();
        if (!releaseStatus.publicAccess && !(await this.releaseGate.isAdmin(me.user.id))) {
            return { location: ERROR_ADMIN_PATH, cookies: [clearSessionCookie, clearStateCookie] };
        }

        const age = Math.min(Math.floor(exchange.expiresIn), MAX_SESSION_AGE_SECONDS);
        const session: AuthSession = {
            kind: 'session',
            userId: me.user.id,
            ...(me.user.username ? { username: me.user.username } : {}),
            ...(me.user.playmode ? { playmode: me.user.playmode } : {}),
            token: exchange.token,
            exp: Date.now() + age * 1000
        };

        return {
            location: CONNECTED_PATH,
            cookies: [
                this.sessionCrypto.formatCookie(
                    SESSION_COOKIE_NAME,
                    this.sessionCrypto.seal(session),
                    age
                ),
                clearStateCookie
            ]
        };
    }

    async handleLogout(cookieHeader: string | undefined): Promise<{ clearSessionCookie: string }> {
        const session = this.sessionCrypto.readSessionFromCookieHeader(cookieHeader);
        if (session && this.signOutCleanupHook) {
            try {
                await this.signOutCleanupHook(session.userId);
            } catch (err) {
                const name = err instanceof Error ? err.name : 'UnknownError';
                this.logger.warn(`Sign-out cleanup hook failed (${name})`);
            }
        }
        return { clearSessionCookie: this.sessionCrypto.formatCookie(SESSION_COOKIE_NAME, '', 0) };
    }
}
