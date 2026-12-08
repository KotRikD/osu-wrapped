export const OSU_ACQUIRE_SCRIPT = `-- script: osu_acquire
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local lane = ARGV[1]
local waiterId = ARGV[2]
local maxRpm = tonumber(ARGV[3])
local minRpm = tonumber(ARGV[4])
local burst = tonumber(ARGV[5])
local replayMaxRpm = tonumber(ARGV[6])
local signinReserve = tonumber(ARGV[7])
local leaseMs = tonumber(ARGV[8])
local fairnessThreshold = tonumber(ARGV[9])

local cooldownUntil = tonumber(redis.call('GET', KEYS[1]) or '0') or 0
if now < cooldownUntil then
    if lane ~= 'replay' then
        local waitKey = lane == 'signin' and KEYS[5] or (lane == 'player' and KEYS[6] or KEYS[7])
        redis.call('ZADD', waitKey, now + leaseMs, waiterId)
        redis.call('PEXPIRE', waitKey, leaseMs * 2)
    end
    return {0, cooldownUntil - now, 0}
end

if lane == 'replay' then
    local state = redis.call('HMGET', KEYS[4], 'tokens', 'last_refill_ms')
    local tokens = tonumber(state[1])
    local lastRefill = tonumber(state[2])
    if not tokens or not lastRefill then
        tokens = 1
        lastRefill = now
    else
        local elapsed = math.max(0, now - lastRefill)
        tokens = math.min(1, tokens + (elapsed * replayMaxRpm) / 60000)
        lastRefill = now
    end
    if tokens >= 1 then
        tokens = tokens - 1
        redis.call('HSET', KEYS[4], 'tokens', tostring(tokens), 'last_refill_ms', tostring(lastRefill))
        return {1, 0, replayMaxRpm}
    end
    redis.call('HSET', KEYS[4], 'tokens', tostring(tokens), 'last_refill_ms', tostring(lastRefill))
    local waitMs = math.max(1, math.ceil(((1 - tokens) * 60000) / replayMaxRpm))
    return {0, waitMs, replayMaxRpm}
end

redis.call('ZREMRANGEBYSCORE', KEYS[5], '-inf', now - 1)
redis.call('ZREMRANGEBYSCORE', KEYS[6], '-inf', now - 1)
redis.call('ZREMRANGEBYSCORE', KEYS[7], '-inf', now - 1)

local signinCount = redis.call('ZCARD', KEYS[5])
local playerCount = redis.call('ZCARD', KEYS[6])
local bgCount = redis.call('ZCARD', KEYS[7])

if lane == 'signin' and redis.call('ZSCORE', KEYS[5], waiterId) then
    signinCount = math.max(0, signinCount - 1)
elseif lane == 'player' and redis.call('ZSCORE', KEYS[6], waiterId) then
    playerCount = math.max(0, playerCount - 1)
elseif lane == 'background' and redis.call('ZSCORE', KEYS[7], waiterId) then
    bgCount = math.max(0, bgCount - 1)
end

local effectiveRpm = tonumber(redis.call('GET', KEYS[2]) or tostring(maxRpm)) or maxRpm
effectiveRpm = math.max(minRpm, math.min(maxRpm, effectiveRpm))

local gState = redis.call('HMGET', KEYS[3], 'tokens', 'last_refill_ms', 'bg_starve')
local tokens = tonumber(gState[1])
local lastRefill = tonumber(gState[2])
local bgStarve = tonumber(gState[3]) or 0

if not tokens or not lastRefill then
    tokens = burst
    lastRefill = now
else
    local elapsed = math.max(0, now - lastRefill)
    tokens = math.min(burst, tokens + (elapsed * effectiveRpm) / 60000)
    lastRefill = now
end

local msPerToken = 60000 / effectiveRpm
local threshold = lane == 'signin' and 1 or (1 + signinReserve)

local blockedByPriority = false
local higherCount = 0

if lane == 'player' then
    if signinCount > 0 and tokens < (1 + signinCount) then
        blockedByPriority = true
        higherCount = signinCount
    elseif bgCount > 0 and bgStarve >= fairnessThreshold then
        blockedByPriority = true
        higherCount = 1
    end
elseif lane == 'background' then
    local fairnessTurn = bgStarve >= fairnessThreshold
    if signinCount > 0 and tokens < (1 + signinReserve + signinCount) then
        blockedByPriority = true
        higherCount = signinCount + (fairnessTurn and 0 or playerCount)
    elseif not fairnessTurn and playerCount > 0 and tokens < (1 + signinReserve + playerCount) then
        blockedByPriority = true
        higherCount = playerCount
    end
end

if (not blockedByPriority) and tokens >= threshold then
    tokens = tokens - 1
    if lane == 'signin' then
        redis.call('ZREM', KEYS[5], waiterId)
    elseif lane == 'player' then
        redis.call('ZREM', KEYS[6], waiterId)
        if bgCount > 0 then
            bgStarve = bgStarve + 1
        else
            bgStarve = 0
        end
    else
        redis.call('ZREM', KEYS[7], waiterId)
        bgStarve = 0
    end
    redis.call('HSET', KEYS[3], 'tokens', tostring(tokens), 'last_refill_ms', tostring(lastRefill), 'bg_starve', tostring(bgStarve))
    return {1, 0, effectiveRpm}
end

local myWaitKey = lane == 'signin' and KEYS[5] or (lane == 'player' and KEYS[6] or KEYS[7])
redis.call('ZADD', myWaitKey, now + leaseMs, waiterId)
redis.call('PEXPIRE', myWaitKey, leaseMs * 2)
redis.call('HSET', KEYS[3], 'tokens', tostring(tokens), 'last_refill_ms', tostring(lastRefill), 'bg_starve', tostring(bgStarve))

local needed = math.max(threshold, 1 + higherCount)
local rawDeficit = needed - tokens
local rawWait = rawDeficit > 0 and math.ceil(rawDeficit * msPerToken) or math.ceil(msPerToken)
local waitMs = math.max(10, math.min(2000, rawWait))
return {0, waitMs, effectiveRpm}
`;

export const OSU_RELEASE_WAITER_SCRIPT = `-- script: osu_release_waiter
redis.call('ZREM', KEYS[1], ARGV[1])
return 1
`;

export const OSU_REPORT_RATE_LIMIT_SCRIPT = `-- script: osu_report_rate_limit
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local cooldownMs = tonumber(ARGV[1])
local maxRpm = tonumber(ARGV[2])
local minRpm = tonumber(ARGV[3])

local currentUntil = tonumber(redis.call('GET', KEYS[1]) or '0') or 0
local effectiveRpm = tonumber(redis.call('GET', KEYS[2]) or tostring(maxRpm)) or maxRpm
effectiveRpm = math.max(minRpm, math.min(maxRpm, effectiveRpm))

local newUntil = math.max(currentUntil, now + cooldownMs)

if now >= currentUntil then
    redis.call('INCR', KEYS[3])
    effectiveRpm = math.max(minRpm, math.floor(effectiveRpm / 2))
    redis.call('SET', KEYS[2], tostring(effectiveRpm))
end

redis.call('SET', KEYS[1], tostring(newUntil))
redis.call('SET', KEYS[4], '0')
if KEYS[5] then
    redis.call('HSET', KEYS[5], 'tokens', '0', 'last_refill_ms', tostring(newUntil), 'bg_starve', '0')
end

return {newUntil - now, effectiveRpm, tonumber(redis.call('GET', KEYS[3]) or '0') or 0}
`;

export const OSU_REPORT_SUCCESS_SCRIPT = `-- script: osu_report_success
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local maxRpm = tonumber(ARGV[1])
local minRpm = tonumber(ARGV[2])
local windowSize = tonumber(ARGV[3])
local stepRpm = tonumber(ARGV[4])

local cooldownUntil = tonumber(redis.call('GET', KEYS[1]) or '0') or 0
local effectiveRpm = tonumber(redis.call('GET', KEYS[2]) or tostring(maxRpm)) or maxRpm
effectiveRpm = math.max(minRpm, math.min(maxRpm, effectiveRpm))

if now < cooldownUntil then
    return {effectiveRpm, 0}
end

if effectiveRpm >= maxRpm then
    redis.call('SET', KEYS[3], '0')
    return {maxRpm, 0}
end

local streak = redis.call('INCR', KEYS[3])
if streak >= windowSize then
    effectiveRpm = math.min(maxRpm, effectiveRpm + stepRpm)
    redis.call('SET', KEYS[2], tostring(effectiveRpm))
    redis.call('SET', KEYS[3], '0')
    streak = 0
end

return {effectiveRpm, streak}
`;

export const OSU_RELEASE_LOCK_SCRIPT = `-- script: osu_release_lock
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
`;
