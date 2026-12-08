import fs from 'node:fs';
import path from 'node:path';

export const APP_CONFIG = Symbol('APP_CONFIG');

export const DEFAULT_DATABASE_URL =
    'postgresql://osu_wrapped:osu_wrapped_dev@127.0.0.1:5432/osu_wrapped';
export const DEFAULT_SITE_URL = 'https://wrapped.kotworks.cyou';
export const DEFAULT_OSU_REDIRECT_URI = 'http://127.0.0.1:3000/api/auth/callback';
export const DEFAULT_OSU_API_BASE_URL = 'https://osu.ppy.sh';
export const DEFAULT_RELEASE_AT = '2026-11-29T00:00:00.000Z';

export interface AppConfig {
    nodeEnv: string;
    apiPort: number;
    apiHost: string;
    trustProxy: boolean;
    runMigrationsOnStartup: boolean;
    databaseUrl: string;
    redisHost: string;
    redisPort: number;
    redisPassword?: string;
    redisCacheHost: string;
    redisCachePort: number;
    redisCachePassword?: string;
    osuClientId: string;
    osuClientSecret: string;
    osuRedirectUri: string;
    osuApiBaseUrl: string;
    sessionSecret: string;
    clubTrackingSecret: string;
    internalApiSecret: string;
    requireInternalSecret: boolean;
    siteUrl: string;
    siteOrigin: string;
    ownerOsuUserId: number;
    releaseAt: string;
    wrappedYear: number;
    osuApiMaxRpm: number;
    osuApiBurst: number;
    osuApiMinRpm: number;
    osuReplayMaxRpm: number;
    wrapWorkerConcurrency: number;
    wrapCacheTtlHours: number;
    wrapRefreshCooldownMinutes: number;
    attrCacheVersion: string;
    mediaCacheDir: string;
    localPlayerLookup: boolean;
    rateLimitEnabled: boolean;
    rateLimitPerMin: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(raw?.trim() ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseSiteOrigin(rawUrl: string): string {
    try {
        return new URL(rawUrl).origin;
    } catch {
        throw new Error(`Invalid SITE_URL configuration: "${rawUrl}"`);
    }
}

export function loadOptionalEnv(): void {
    const candidates = [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '../../.env')
    ];
    for (const filePath of candidates) {
        if (fs.existsSync(filePath)) {
            process.loadEnvFile(filePath);
            return;
        }
    }
}

export function createDefaultAppConfig(): AppConfig {
    return {
        nodeEnv: 'development',
        apiPort: 4000,
        apiHost: '127.0.0.1',
        trustProxy: false,
        runMigrationsOnStartup: true,
        databaseUrl: DEFAULT_DATABASE_URL,
        redisHost: '127.0.0.1',
        redisPort: 6379,
        redisCacheHost: '127.0.0.1',
        redisCachePort: 6379,
        osuClientId: '',
        osuClientSecret: '',
        osuRedirectUri: DEFAULT_OSU_REDIRECT_URI,
        osuApiBaseUrl: DEFAULT_OSU_API_BASE_URL,
        sessionSecret: '',
        clubTrackingSecret: '',
        internalApiSecret: '',
        requireInternalSecret: false,
        siteUrl: DEFAULT_SITE_URL,
        siteOrigin: DEFAULT_SITE_URL,
        ownerOsuUserId: 7933825,
        releaseAt: DEFAULT_RELEASE_AT,
        wrappedYear: 2026,
        osuApiMaxRpm: 120,
        osuApiBurst: 10,
        osuApiMinRpm: 45,
        osuReplayMaxRpm: 10,
        wrapWorkerConcurrency: 4,
        wrapCacheTtlHours: 24,
        wrapRefreshCooldownMinutes: 15,
        attrCacheVersion: 'v1',
        mediaCacheDir: './.cache/media',
        localPlayerLookup: false,
        rateLimitEnabled: true,
        rateLimitPerMin: 120
    };
}

function resolveCacheRedisConfig(
    env: Record<string, string | undefined>,
    redisHost: string,
    redisPort: number,
    redisPassword: string | undefined
): { host: string; port: number; password?: string } {
    const explicitCacheHost = env.REDIS_CACHE_HOST?.trim();
    const host = explicitCacheHost || redisHost;
    const port = parsePositiveInt(env.REDIS_CACHE_PORT, redisPort);
    const password = env.REDIS_CACHE_PASSWORD ?? (explicitCacheHost ? undefined : redisPassword);
    return {
        host,
        port,
        ...(password ? { password } : {})
    };
}

function isLocalOrigin(origin: string): boolean {
    try {
        const host = new URL(origin).hostname;
        return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
        return false;
    }
}

function resolveLocalPlayerLookup(
    env: Record<string, string | undefined>,
    nodeEnv: string,
    siteOrigin: string
): boolean {
    if (env.WRAPPED_LOCAL_PLAYER_LOOKUP === '1') return true;
    if (env.WRAPPED_LOCAL_PLAYER_LOOKUP === '0') return false;
    return nodeEnv !== 'production' && isLocalOrigin(siteOrigin);
}

function resolveRequireInternalSecret(
    env: Record<string, string | undefined>,
    nodeEnv: string,
    internalApiSecret: string
): boolean {
    if (env.REQUIRE_INTERNAL_SECRET === 'false') {
        return false;
    }
    return (
        env.REQUIRE_INTERNAL_SECRET === 'true' ||
        nodeEnv === 'production' ||
        Boolean(internalApiSecret)
    );
}

export function loadAppConfig(env: Record<string, string | undefined> = process.env): AppConfig {
    const defaults = createDefaultAppConfig();
    const nodeEnv = env.NODE_ENV?.trim() || defaults.nodeEnv;
    const redisHost = env.REDIS_HOST?.trim() || defaults.redisHost;
    const redisPort = parsePositiveInt(env.REDIS_PORT, defaults.redisPort);
    const redisPassword = env.REDIS_PASSWORD || undefined;
    const cacheRedis = resolveCacheRedisConfig(env, redisHost, redisPort, redisPassword);
    const siteUrl = env.SITE_URL?.trim() || defaults.siteUrl;
    const siteOrigin = parseSiteOrigin(siteUrl);
    const internalApiSecret = env.INTERNAL_API_SECRET?.trim() ?? '';
    const osuApiMinRpm = parsePositiveInt(env.OSU_API_MIN_RPM, defaults.osuApiMinRpm);
    const osuApiMaxRpm = Math.max(
        osuApiMinRpm,
        parsePositiveInt(env.OSU_API_MAX_RPM, defaults.osuApiMaxRpm)
    );

    return {
        nodeEnv,
        apiPort: parsePositiveInt(env.API_PORT, defaults.apiPort),
        apiHost: env.API_HOST?.trim() || defaults.apiHost,
        trustProxy: env.TRUST_PROXY === 'true',
        runMigrationsOnStartup: env.RUN_MIGRATIONS_ON_STARTUP !== 'false',
        databaseUrl: env.DATABASE_URL?.trim() || defaults.databaseUrl,
        redisHost,
        redisPort,
        ...(redisPassword ? { redisPassword } : {}),
        redisCacheHost: cacheRedis.host,
        redisCachePort: cacheRedis.port,
        ...(cacheRedis.password ? { redisCachePassword: cacheRedis.password } : {}),
        osuClientId: env.OSU_CLIENT_ID?.trim() ?? '',
        osuClientSecret: env.OSU_CLIENT_SECRET?.trim() ?? '',
        osuRedirectUri: env.OSU_REDIRECT_URI?.trim() || defaults.osuRedirectUri,
        osuApiBaseUrl: env.OSU_API_BASE_URL?.trim() || defaults.osuApiBaseUrl,
        sessionSecret: env.SESSION_SECRET?.trim() ?? '',
        clubTrackingSecret: env.CLUB_TRACKING_SECRET?.trim() ?? '',
        internalApiSecret,
        requireInternalSecret: resolveRequireInternalSecret(env, nodeEnv, internalApiSecret),
        siteUrl,
        siteOrigin,
        ownerOsuUserId: parsePositiveInt(env.OWNER_OSU_USER_ID, defaults.ownerOsuUserId),
        releaseAt: env.RELEASE_AT?.trim() || defaults.releaseAt,
        wrappedYear: parsePositiveInt(env.WRAPPED_YEAR, defaults.wrappedYear),
        osuApiMaxRpm,
        osuApiBurst: parsePositiveInt(env.OSU_API_BURST, defaults.osuApiBurst),
        osuApiMinRpm,
        osuReplayMaxRpm: parsePositiveInt(env.OSU_REPLAY_MAX_RPM, defaults.osuReplayMaxRpm),
        wrapWorkerConcurrency: parsePositiveInt(
            env.WRAP_WORKER_CONCURRENCY,
            defaults.wrapWorkerConcurrency
        ),
        wrapCacheTtlHours: parsePositiveInt(env.WRAP_CACHE_TTL_HOURS, defaults.wrapCacheTtlHours),
        wrapRefreshCooldownMinutes: parsePositiveInt(
            env.WRAP_REFRESH_COOLDOWN_MINUTES,
            defaults.wrapRefreshCooldownMinutes
        ),
        attrCacheVersion: env.ATTR_CACHE_VERSION?.trim() || defaults.attrCacheVersion,
        mediaCacheDir: env.MEDIA_CACHE_DIR?.trim() || defaults.mediaCacheDir,
        localPlayerLookup: resolveLocalPlayerLookup(env, nodeEnv, siteOrigin),
        rateLimitEnabled: env.RATE_LIMIT_ENABLED !== 'false',
        rateLimitPerMin: parsePositiveInt(env.RATE_LIMIT_DEFAULT_PER_MIN, defaults.rateLimitPerMin)
    };
}
