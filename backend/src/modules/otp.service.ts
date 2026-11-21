import "dotenv/config";
import { randomInt, createHmac } from "node:crypto";
import { redis } from "../infrastructure/redis/redis.js";
import { addEmailJob } from "../infrastructure/queue/email.queue.js";

const OTP_TTL_SECONDS = 300;
const MAX_OTP_ATTEMPTS = 3;

export interface VerifyOtpResult {
    success: boolean;
    error?: string;
    remainingAttempts?: number;
}

const hashOtp = (otp: string, email: string): string => {
    const secret = process.env.OTP_SECRET;

    if (!secret) {
        throw new Error("OTP_SECRET is not configured");
    }

    return createHmac("sha256", secret)
        .update(`${email}:${otp}`)
        .digest("hex");
};

export const generateOtp = async (email: string): Promise<string> => {
    const normalizedEmail = email.trim().toLowerCase();

    const otp = randomInt(0, 1_000_000)
        .toString()
        .padStart(6, "0");
    console.log("otp: ", otp);

    const hashedOtp = hashOtp(otp, normalizedEmail);

    const key = `otp:${normalizedEmail}`;
    const attemptsKey = `otp:attempts:${normalizedEmail}`;

    await redis.set(key, hashedOtp, "EX", OTP_TTL_SECONDS);
    await redis.del(attemptsKey);

    await addEmailJob({
        to: normalizedEmail,
        subject: "Your SOGS Verification Code",
        text: `Your one-time verification code is: ${otp}. It will expire in 5 minutes.`,
    });

    return otp;
};

export const verifyOtp = async (email: string, otp: string): Promise<VerifyOtpResult> => {
    const normalizedEmail = email.trim().toLowerCase();

    const key = `otp:${normalizedEmail}`;
    const attemptsKey = `otp:attempts:${normalizedEmail}`;

    const storedHashedOtp = await redis.get(key);

    if (!storedHashedOtp) {
        const attempts = await redis.get(attemptsKey);
        if (attempts && Number(attempts) >= MAX_OTP_ATTEMPTS) {
            return {
                success: false,
                error: "Invalid OTP. Please request a new one.",
                remainingAttempts: 0,
            };
        }

        return {
            success: false,
            error: "This OTP has expired. Please request a new one.",
        };
    }

    const providedHashedOtp = hashOtp(otp, normalizedEmail);

    if (storedHashedOtp === providedHashedOtp) {
        await redis.del(key, attemptsKey);
        return {
            success: true,
        };
    }

    const attempts = await redis.incr(attemptsKey);

    if (attempts === 1) {
        const ttl = await redis.ttl(key);
        if (ttl > 0) {
            await redis.expire(attemptsKey, ttl);
        }
    }

    if (attempts >= MAX_OTP_ATTEMPTS) {
        await redis.del(key);
        return {
            success: false,
            error: "Too many failed attempts. This OTP has been invalidated. Please request a new one.",
            remainingAttempts: 0,
        };
    }

    const remaining = MAX_OTP_ATTEMPTS - attempts;
    return {
        success: false,
        error: `Incorrect OTP entered. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`,
        remainingAttempts: remaining,
    };
};