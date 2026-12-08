import { Redis } from 'ioredis';

interface ZSetMember {
    member: string;
    score: number;
}

interface GeneralBucketState {
    tokens: number;
    lastRefill: number;
    bgStarve: number;
}

type GeneralLane = 'signin' | 'player' | 'background';

function resolveGeneralWaitKey(
    lane: GeneralLane,
    keys: { signinWaitKey: string; playerWaitKey: string; bgWaitKey: string }
): string {
    if (lane === 'signin') {
        return keys.signinWaitKey;
    }
    if (lane === 'player') {
        return keys.playerWaitKey;
    }
    return keys.bgWaitKey;
}

export class InMemoryRedis {
    status: Redis['status'] = 'ready';
    private readonly strings = new Map<string, { value: string; expiresAt: number | null }>();
    private readonly hashes = new Map<string, Map<string, string>>();
    private readonly zsets = new Map<string, Map<string, number>>();
    private readonly keyExpiries = new Map<string, number>();

    private now(): number {
        return Date.now();
    }

    private pruneKey(key: string): void {
        const exp = this.keyExpiries.get(key);
        if (exp !== undefined && this.now() >= exp) {
            this.keyExpiries.delete(key);
            this.strings.delete(key);
            this.hashes.delete(key);
            this.zsets.delete(key);
        }
        const s = this.strings.get(key);
        if (s && s.expiresAt !== null && this.now() >= s.expiresAt) {
            this.strings.delete(key);
        }
    }

    async connect(): Promise<void> {
        this.status = 'ready';
    }

    disconnect(): void {
        this.status = 'end';
    }

    async ping(): Promise<string> {
        return 'PONG';
    }

    private getStringSync(key: string): string | null {
        this.pruneKey(key);
        return this.strings.get(key)?.value ?? null;
    }

    private setStringSync(
        key: string,
        value: string,
        ttlMs: number | null = null,
        onlyIfNotExists: boolean = false
    ): 'OK' | null {
        this.pruneKey(key);
        if (onlyIfNotExists && this.strings.has(key)) {
            return null;
        }
        this.strings.set(key, {
            value,
            expiresAt: ttlMs !== null ? this.now() + ttlMs : null
        });
        return 'OK';
    }

    private delSync(...keys: string[]): number {
        let deleted = 0;
        for (const key of keys) {
            if (this.strings.delete(key) || this.hashes.delete(key) || this.zsets.delete(key)) {
                this.keyExpiries.delete(key);
                deleted++;
            }
        }
        return deleted;
    }

    private incrSync(key: string): number {
        this.pruneKey(key);
        const existing = this.strings.get(key);
        const next = (existing ? Number.parseInt(existing.value, 10) : 0) + 1;
        this.strings.set(key, { value: String(next), expiresAt: existing?.expiresAt ?? null });
        return next;
    }

    private pexpireSync(key: string, ms: number): number {
        this.pruneKey(key);
        const exp = this.now() + ms;
        if (this.strings.has(key)) {
            const existing = this.strings.get(key)!;
            this.strings.set(key, { value: existing.value, expiresAt: exp });
            return 1;
        }
        if (this.hashes.has(key) || this.zsets.has(key)) {
            this.keyExpiries.set(key, exp);
            return 1;
        }
        return 0;
    }

    async get(key: string): Promise<string | null> {
        return this.getStringSync(key);
    }

    async set(key: string, value: string, ...args: Array<string | number>): Promise<'OK' | null> {
        let ttlMs: number | null = null;
        let onlyIfNotExists = false;

        for (let i = 0; i < args.length; i++) {
            const flag = String(args[i]).toUpperCase();
            if (flag === 'NX') {
                onlyIfNotExists = true;
            } else if (flag === 'PX') {
                ttlMs = Number(args[++i]);
            } else if (flag === 'EX') {
                ttlMs = Number(args[++i]) * 1000;
            }
        }

        return this.setStringSync(key, value, ttlMs, onlyIfNotExists);
    }

    async del(...keys: string[]): Promise<number> {
        return this.delSync(...keys);
    }

    async incr(key: string): Promise<number> {
        return this.incrSync(key);
    }

    async expire(key: string, seconds: number): Promise<number> {
        return this.pexpireSync(key, seconds * 1000);
    }

    async pexpire(key: string, ms: number): Promise<number> {
        return this.pexpireSync(key, ms);
    }

    private getOrCreateHash(key: string): Map<string, string> {
        this.pruneKey(key);
        let h = this.hashes.get(key);
        if (!h) {
            h = new Map();
            this.hashes.set(key, h);
        }
        return h;
    }

    private getOrCreateZSet(key: string): Map<string, number> {
        this.pruneKey(key);
        let z = this.zsets.get(key);
        if (!z) {
            z = new Map();
            this.zsets.set(key, z);
        }
        return z;
    }

    private zcard(key: string): number {
        this.pruneKey(key);
        return this.zsets.get(key)?.size ?? 0;
    }

    private zscore(key: string, member: string): number | null {
        this.pruneKey(key);
        return this.zsets.get(key)?.get(member) ?? null;
    }

    private zremrangebyscore(key: string, min: number, max: number): number {
        this.pruneKey(key);
        const z = this.zsets.get(key);
        if (!z) return 0;
        let removed = 0;
        for (const [member, score] of z.entries()) {
            if (score >= min && score <= max) {
                z.delete(member);
                removed++;
            }
        }
        return removed;
    }

    async eval(script: string, numKeys: number, ...rest: Array<string | number>): Promise<unknown> {
        const keys = rest.slice(0, numKeys).map(String);
        const argv = rest.slice(numKeys).map(String);

        if (script.includes('-- script: osu_acquire')) {
            return this.execAcquire(keys, argv);
        }
        if (script.includes('-- script: osu_release_waiter')) {
            this.zsets.get(keys[0]!)?.delete(argv[0]!);
            return 1;
        }
        if (script.includes('-- script: osu_report_rate_limit')) {
            return this.execReportRateLimit(keys, argv);
        }
        if (script.includes('-- script: osu_report_success')) {
            return this.execReportSuccess(keys, argv);
        }
        if (script.includes('-- script: osu_release_lock')) {
            const current = this.getStringSync(keys[0]!);
            if (current === argv[0]) {
                this.delSync(keys[0]!);
                return 1;
            }
            return 0;
        }

        throw new Error(`Unsupported Lua script in InMemoryRedis: ${script.slice(0, 80)}`);
    }

    private execReplayAcquire(
        replayKey: string,
        replayMaxRpm: number,
        now: number
    ): [number, number, number] {
        const h = this.getOrCreateHash(replayKey);
        let tokens = Number(h.get('tokens'));
        let lastRefill = Number(h.get('last_refill_ms'));
        if (!Number.isFinite(tokens) || !Number.isFinite(lastRefill)) {
            tokens = 1;
            lastRefill = now;
        } else {
            const elapsed = Math.max(0, now - lastRefill);
            tokens = Math.min(1, tokens + (elapsed * replayMaxRpm) / 60000);
            lastRefill = now;
        }
        if (tokens >= 1) {
            tokens -= 1;
            h.set('tokens', String(tokens));
            h.set('last_refill_ms', String(lastRefill));
            return [1, 0, replayMaxRpm];
        }
        h.set('tokens', String(tokens));
        h.set('last_refill_ms', String(lastRefill));
        const waitMs = Math.max(1, Math.ceil(((1 - tokens) * 60000) / replayMaxRpm));
        return [0, waitMs, replayMaxRpm];
    }

    private readWaiterCounts(
        lane: GeneralLane,
        waiterId: string,
        now: number,
        waitKeys: { signinWaitKey: string; playerWaitKey: string; bgWaitKey: string }
    ): { signinCount: number; playerCount: number; bgCount: number } {
        this.zremrangebyscore(waitKeys.signinWaitKey, Number.NEGATIVE_INFINITY, now - 1);
        this.zremrangebyscore(waitKeys.playerWaitKey, Number.NEGATIVE_INFINITY, now - 1);
        this.zremrangebyscore(waitKeys.bgWaitKey, Number.NEGATIVE_INFINITY, now - 1);

        let signinCount = this.zcard(waitKeys.signinWaitKey);
        let playerCount = this.zcard(waitKeys.playerWaitKey);
        let bgCount = this.zcard(waitKeys.bgWaitKey);

        if (lane === 'signin' && this.zscore(waitKeys.signinWaitKey, waiterId) !== null) {
            signinCount = Math.max(0, signinCount - 1);
        } else if (lane === 'player' && this.zscore(waitKeys.playerWaitKey, waiterId) !== null) {
            playerCount = Math.max(0, playerCount - 1);
        } else if (lane === 'background' && this.zscore(waitKeys.bgWaitKey, waiterId) !== null) {
            bgCount = Math.max(0, bgCount - 1);
        }

        return { signinCount, playerCount, bgCount };
    }

    private refillGeneralBucket(
        generalKey: string,
        burst: number,
        effectiveRpm: number,
        now: number
    ): GeneralBucketState {
        const gHash = this.getOrCreateHash(generalKey);
        let tokens = Number(gHash.get('tokens'));
        let lastRefill = Number(gHash.get('last_refill_ms'));
        const bgStarve = Number(gHash.get('bg_starve') ?? '0') || 0;

        if (!Number.isFinite(tokens) || !Number.isFinite(lastRefill)) {
            tokens = burst;
            lastRefill = now;
        } else {
            const elapsed = Math.max(0, now - lastRefill);
            tokens = Math.min(burst, tokens + (elapsed * effectiveRpm) / 60000);
            lastRefill = now;
        }
        return { tokens, lastRefill, bgStarve };
    }

    private saveGeneralBucket(generalKey: string, state: GeneralBucketState): void {
        const gHash = this.getOrCreateHash(generalKey);
        gHash.set('tokens', String(state.tokens));
        gHash.set('last_refill_ms', String(state.lastRefill));
        gHash.set('bg_starve', String(state.bgStarve));
    }

    private checkPriorityYield(params: {
        lane: GeneralLane;
        tokens: number;
        signinReserve: number;
        signinCount: number;
        playerCount: number;
        bgCount: number;
        bgStarve: number;
        fairnessThreshold: number;
    }): { blocked: boolean; higherCount: number } {
        if (params.lane === 'player') {
            if (params.signinCount > 0 && params.tokens < 1 + params.signinCount) {
                return { blocked: true, higherCount: params.signinCount };
            }
            if (params.bgCount > 0 && params.bgStarve >= params.fairnessThreshold) {
                return { blocked: true, higherCount: 1 };
            }
            return { blocked: false, higherCount: 0 };
        }
        if (params.lane === 'background') {
            return this.checkBackgroundYield(params);
        }
        return { blocked: false, higherCount: 0 };
    }

    private checkBackgroundYield(params: {
        tokens: number;
        signinReserve: number;
        signinCount: number;
        playerCount: number;
        bgStarve: number;
        fairnessThreshold: number;
    }): { blocked: boolean; higherCount: number } {
        const fairnessTurn = params.bgStarve >= params.fairnessThreshold;
        const playerBump = fairnessTurn ? 0 : params.playerCount;
        if (
            params.signinCount > 0 &&
            params.tokens < 1 + params.signinReserve + params.signinCount
        ) {
            return { blocked: true, higherCount: params.signinCount + playerBump };
        }
        if (
            !fairnessTurn &&
            params.playerCount > 0 &&
            params.tokens < 1 + params.signinReserve + params.playerCount
        ) {
            return { blocked: true, higherCount: params.playerCount };
        }
        return { blocked: false, higherCount: 0 };
    }

    private readEffectiveRpm(effectiveRpmKey: string, maxRpm: number, minRpm: number): number {
        const rawEff = Number(this.getStringSync(effectiveRpmKey) ?? String(maxRpm));
        return Math.max(minRpm, Math.min(maxRpm, Number.isFinite(rawEff) ? rawEff : maxRpm));
    }

    private recordWaiterLease(
        lane: GeneralLane,
        waiterId: string,
        waitKeys: { signinWaitKey: string; playerWaitKey: string; bgWaitKey: string },
        expiresAt: number
    ): void {
        const waitKey = resolveGeneralWaitKey(lane, waitKeys);
        this.getOrCreateZSet(waitKey).set(waiterId, expiresAt);
        this.pexpireSync(waitKey, 10_000);
    }

    private applyGrantState(params: {
        lane: GeneralLane;
        waiterId: string;
        waitKeys: { signinWaitKey: string; playerWaitKey: string; bgWaitKey: string };
        state: GeneralBucketState;
        bgCount: number;
    }): void {
        const { lane, waiterId, waitKeys, state, bgCount } = params;
        state.tokens -= 1;
        this.zsets.get(resolveGeneralWaitKey(lane, waitKeys))?.delete(waiterId);
        if (lane === 'player') {
            state.bgStarve = bgCount > 0 ? state.bgStarve + 1 : 0;
        } else if (lane === 'background') {
            state.bgStarve = 0;
        }
    }

    private execAcquire(keys: string[], argv: string[]): [number, number, number] {
        const now = this.now();
        const [
            cooldownKey,
            effectiveRpmKey,
            generalKey,
            replayKey,
            signinWaitKey,
            playerWaitKey,
            bgWaitKey
        ] = keys as [string, string, string, string, string, string, string];
        const lane = argv[0] as GeneralLane | 'replay';
        const waiterId = argv[1]!;
        const maxRpm = Number(argv[2]);
        const minRpm = Number(argv[3]);
        const burst = Number(argv[4]);
        const replayMaxRpm = Number(argv[5]);
        const signinReserve = Number(argv[6]);
        const leaseMs = Number(argv[7]);
        const fairnessThreshold = Number(argv[8]);
        const waitKeys = { signinWaitKey, playerWaitKey, bgWaitKey };

        const cooldownUntil = Number(this.getStringSync(cooldownKey) ?? '0') || 0;
        if (now < cooldownUntil) {
            if (lane !== 'replay') {
                this.recordWaiterLease(lane, waiterId, waitKeys, now + leaseMs);
            }
            return [0, cooldownUntil - now, 0];
        }

        if (lane === 'replay') {
            return this.execReplayAcquire(replayKey, replayMaxRpm, now);
        }

        const counts = this.readWaiterCounts(lane, waiterId, now, waitKeys);
        const effectiveRpm = this.readEffectiveRpm(effectiveRpmKey, maxRpm, minRpm);
        const state = this.refillGeneralBucket(generalKey, burst, effectiveRpm, now);
        const threshold = lane === 'signin' ? 1 : 1 + signinReserve;
        const { blocked, higherCount } = this.checkPriorityYield({
            lane,
            tokens: state.tokens,
            signinReserve,
            ...counts,
            bgStarve: state.bgStarve,
            fairnessThreshold
        });

        if (!blocked && state.tokens >= threshold) {
            this.applyGrantState({ lane, waiterId, waitKeys, state, bgCount: counts.bgCount });
            this.saveGeneralBucket(generalKey, state);
            return [1, 0, effectiveRpm];
        }

        this.recordWaiterLease(lane, waiterId, waitKeys, now + leaseMs);
        this.saveGeneralBucket(generalKey, state);

        const msPerToken = 60000 / effectiveRpm;
        const needed = Math.max(threshold, 1 + higherCount);
        const rawDeficit = needed - state.tokens;
        const rawWait = rawDeficit > 0 ? Math.ceil(rawDeficit * msPerToken) : Math.ceil(msPerToken);
        return [0, Math.max(10, Math.min(2000, rawWait)), effectiveRpm];
    }

    private execReportRateLimit(keys: string[], argv: string[]): [number, number, number] {
        const now = this.now();
        const [cooldownKey, effectiveRpmKey, epochKey, streakKey, generalKey] = keys as [
            string,
            string,
            string,
            string,
            string | undefined
        ];
        const cooldownMs = Number(argv[0]);
        const maxRpm = Number(argv[1]);
        const minRpm = Number(argv[2]);

        const currentUntil = Number(this.getStringSync(cooldownKey) ?? '0') || 0;
        const rawEff = Number(this.getStringSync(effectiveRpmKey) ?? String(maxRpm));
        let effectiveRpm = Math.max(
            minRpm,
            Math.min(maxRpm, Number.isFinite(rawEff) ? rawEff : maxRpm)
        );

        const newUntil = Math.max(currentUntil, now + cooldownMs);

        if (now >= currentUntil) {
            this.incrSync(epochKey);
            effectiveRpm = Math.max(minRpm, Math.floor(effectiveRpm / 2));
            this.setStringSync(effectiveRpmKey, String(effectiveRpm));
        }

        this.setStringSync(cooldownKey, String(newUntil));
        this.setStringSync(streakKey, '0');
        if (generalKey) {
            this.saveGeneralBucket(generalKey, {
                tokens: 0,
                lastRefill: newUntil,
                bgStarve: 0
            });
        }

        const epoch = Number(this.getStringSync(epochKey) ?? '0') || 0;
        return [newUntil - now, effectiveRpm, epoch];
    }

    private execReportSuccess(keys: string[], argv: string[]): [number, number] {
        const now = this.now();
        const [cooldownKey, effectiveRpmKey, streakKey] = keys as [string, string, string];
        const maxRpm = Number(argv[0]);
        const minRpm = Number(argv[1]);
        const windowSize = Number(argv[2]);
        const stepRpm = Number(argv[3]);

        const cooldownUntil = Number(this.getStringSync(cooldownKey) ?? '0') || 0;
        const rawEff = Number(this.getStringSync(effectiveRpmKey) ?? String(maxRpm));
        let effectiveRpm = Math.max(
            minRpm,
            Math.min(maxRpm, Number.isFinite(rawEff) ? rawEff : maxRpm)
        );

        if (now < cooldownUntil) {
            return [effectiveRpm, 0];
        }

        if (effectiveRpm >= maxRpm) {
            this.setStringSync(streakKey, '0');
            return [maxRpm, 0];
        }

        let streak = this.incrSync(streakKey);
        if (streak >= windowSize) {
            effectiveRpm = Math.min(maxRpm, effectiveRpm + stepRpm);
            this.setStringSync(effectiveRpmKey, String(effectiveRpm));
            this.setStringSync(streakKey, '0');
            streak = 0;
        }
        return [effectiveRpm, streak];
    }

    zcardForTest(key: string): number {
        return this.zcard(key);
    }

    asRedis(): Redis {
        return this as unknown as Redis;
    }
}

export const asZSetMembers = (map: Map<string, number>): ZSetMember[] =>
    Array.from(map.entries()).map(([member, score]) => ({ member, score }));
