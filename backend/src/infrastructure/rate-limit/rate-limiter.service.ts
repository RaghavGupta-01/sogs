import { redis } from "../redis/redis.js";

export const RESEND_COOLDOWNS = [30, 60, 120, 300, 900]; // 30s, 1m, 2m, 5m, 15m
export const MAX_15M_REQUESTS = 5;
export const MAX_1H_REQUESTS = 10;

export interface RateLimitCheckResult {
    allowed: boolean;
    retryAfter: number;
    error?: string;
}

const safeIncr = async (key: string, ttlSeconds: number): Promise<number> => {
    const count = await redis.incr(key);
    if (count === 1) {
        await redis.expire(key, ttlSeconds);
    } else {
        const ttl = await redis.ttl(key);
        if (ttl === -1) {
            await redis.expire(key, ttlSeconds);
        }
    }
    return count;
};

/**
 * Checks rate limits and cooldowns for an email requesting an OTP.
 * - Enforces progressive cooldowns (30s, 60s, 120s, 300s, 900s)
 * - Limits to max 5 requests per 15 minutes
 * - Limits to max 10 requests per 1 hour
 * - Prevents concurrent burst bypasses via atomic Redis SET NX
 */
export const checkOtpRequestRateLimit = async (email: string): Promise<RateLimitCheckResult> => {
    const normalizedEmail = email.trim().toLowerCase();

    const cooldownKey = `rl:cooldown:${normalizedEmail}`;
    const count15mKey = `rl:count:15m:${normalizedEmail}`;
    const count1hKey = `rl:count:1h:${normalizedEmail}`;
    const tierKey = `rl:tier:${normalizedEmail}`;

    const cooldownTtl = await redis.ttl(cooldownKey);
    if (cooldownTtl > 0) {
        return {
            allowed: false,
            retryAfter: cooldownTtl,
            error: `Please wait ${cooldownTtl} second${cooldownTtl === 1 ? "" : "s"} before requesting another OTP.`,
        };
    }

    const count15mVal = await redis.get(count15mKey);
    const count15m = count15mVal ? parseInt(count15mVal, 10) : 0;
    if (count15m >= MAX_15M_REQUESTS) {
        const ttl15m = await redis.ttl(count15mKey);
        const retryAfter = ttl15m > 0 ? ttl15m : 900;
        return {
            allowed: false,
            retryAfter,
            error: "Too many OTP requests for this email. Please try again after 15 minutes.",
        };
    }

    const count1hVal = await redis.get(count1hKey);
    const count1h = count1hVal ? parseInt(count1hVal, 10) : 0;
    if (count1h >= MAX_1H_REQUESTS) {
        const ttl1h = await redis.ttl(count1hKey);
        const retryAfter = ttl1h > 0 ? ttl1h : 3600;
        return {
            allowed: false,
            retryAfter,
            error: "Hourly OTP request limit reached for this email. Please try again later.",
        };
    }

    const currentTierVal = await redis.get(tierKey);
    const nextTier = (currentTierVal ? parseInt(currentTierVal, 10) : 0) + 1;
    const cooldownSeconds = RESEND_COOLDOWNS[Math.min(nextTier - 1, RESEND_COOLDOWNS.length - 1)] ?? 30;

    // Atomic SET NX to lock the cooldown and guard against concurrent requests
    const acquired = await redis.set(cooldownKey, "1", "EX", cooldownSeconds, "NX");
    if (!acquired) {
        const ttl = await redis.ttl(cooldownKey);
        return {
            allowed: false,
            retryAfter: ttl > 0 ? ttl : cooldownSeconds,
            error: "Please wait before requesting another OTP.",
        };
    }

    await safeIncr(tierKey, 3600); 
    await safeIncr(count15mKey, 900);
    await safeIncr(count1hKey, 3600); 

    return {
        allowed: true,
        retryAfter: cooldownSeconds,
    };
};
