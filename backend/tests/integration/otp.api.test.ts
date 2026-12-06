import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const enqueuedEmails: Array<{ to: string; subject: string; text: string }> = [];

vi.mock("../../src/infrastructure/queue/email.queue.js", () => ({
    addEmailJob: vi.fn(async (payload: { to: string; subject: string; text: string }) => {
        enqueuedEmails.push(payload);
    }),
}));

import app from "../../src/server.js";
import { redis } from "../../src/infrastructure/redis/redis.js";

const createdEmails: string[] = [];
let ipCounter = 10;

function nextTestContext() {
    ipCounter += 1;
    const email = `vitest-${Date.now()}-${ipCounter}@example.com`;
    const ip = `10.0.0.${ipCounter}`;
    createdEmails.push(email);
    return { email, ip };
}

function extractLastOtp(email: string): string {
    const job = [...enqueuedEmails].reverse().find((item) => item.to === email);
    const match = job?.text.match(/\b(\d{6})\b/);
    if (!match?.[1]) {
        throw new Error(`No OTP found in enqueued emails for ${email}`);
    }
    return match[1];
}

async function cleanupRedisForEmail(email: string) {
    await redis.del(
        `otp:${email}`,
        `otp:attempts:${email}`,
        `rl:cooldown:${email}`,
        `rl:tier:${email}`,
        `rl:count:15m:${email}`,
        `rl:count:1h:${email}`
    );
}

describe("OTP API integration", () => {
    afterEach(async () => {
        while (createdEmails.length > 0) {
            const email = createdEmails.pop();
            if (email) await cleanupRedisForEmail(email);
        }
        enqueuedEmails.length = 0;
    });

    afterAll(async () => {
        await redis.quit();
    });

    it("returns health status and Helmet security headers", async () => {
        const res = await request(app).get("/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: "ok" });
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
    });

    it("rejects invalid payloads via Zod validation", async () => {
        const { ip } = nextTestContext();

        const reqRes = await request(app)
            .post("/api/otp/request")
            .set("X-Forwarded-For", ip)
            .send({ email: "invalid-email" });

        expect(reqRes.status).toBe(400);
        expect(reqRes.body.success).toBe(false);

        const verifyRes = await request(app)
            .post("/api/otp/verify")
            .set("X-Forwarded-For", ip)
            .send({ email: "user@example.com", otp: "123" });

        expect(verifyRes.status).toBe(400);
        expect(verifyRes.body).toEqual({
            success: false,
            error: "OTP must be a 6-digit code",
        });
    });

    it("generates, verifies once, and prevents replay", async () => {
        const { email, ip } = nextTestContext();

        const reqRes = await request(app)
            .post("/api/otp/request")
            .set("X-Forwarded-For", ip)
            .send({ email: `  ${email.toUpperCase()}  ` });

        expect(reqRes.status).toBe(200);
        expect(reqRes.body.success).toBe(true);
        expect(reqRes.body.retryAfter).toBe(30);

        const otp = extractLastOtp(email);

        // Wrong attempt #1
        const wrongRes = await request(app)
            .post("/api/otp/verify")
            .set("X-Forwarded-For", ip)
            .send({ email, otp: "000000" === otp ? "999999" : "000000" });

        expect(wrongRes.status).toBe(400);
        expect(wrongRes.body.remainingAttempts).toBe(2);

        // Correct attempt
        const okRes = await request(app)
            .post("/api/otp/verify")
            .set("X-Forwarded-For", ip)
            .send({ email, otp });

        expect(okRes.status).toBe(200);
        expect(okRes.body.success).toBe(true);

        // Replay must fail
        const replayRes = await request(app)
            .post("/api/otp/verify")
            .set("X-Forwarded-For", ip)
            .send({ email, otp });

        expect(replayRes.status).toBe(400);
        expect(replayRes.body.success).toBe(false);
    });

    it("invalidates OTP after 3 failed verification attempts", async () => {
        const { email, ip } = nextTestContext();

        await request(app)
            .post("/api/otp/request")
            .set("X-Forwarded-For", ip)
            .send({ email });

        const otp = extractLastOtp(email);
        const wrongOtp = otp === "000000" ? "111111" : "000000";

        for (const expectedRemaining of [2, 1, 0]) {
            const res = await request(app)
                .post("/api/otp/verify")
                .set("X-Forwarded-For", ip)
                .send({ email, otp: wrongOtp });

            expect(res.status).toBe(400);
            expect(res.body.remainingAttempts).toBe(expectedRemaining);
        }

        // Even the correct OTP must now be rejected
        const afterLockRes = await request(app)
            .post("/api/otp/verify")
            .set("X-Forwarded-For", ip)
            .send({ email, otp });

        expect(afterLockRes.status).toBe(400);
        expect(afterLockRes.body.remainingAttempts).toBe(0);
    });

    it("enforces resend cooldown with 429 and Retry-After header", async () => {
        const { email, ip } = nextTestContext();

        const firstRes = await request(app)
            .post("/api/otp/request")
            .set("X-Forwarded-For", ip)
            .send({ email });

        expect(firstRes.status).toBe(200);
        expect(firstRes.body.retryAfter).toBe(30);

        const secondRes = await request(app)
            .post("/api/otp/request")
            .set("X-Forwarded-For", ip)
            .send({ email });

        expect(secondRes.status).toBe(429);
        expect(secondRes.body.success).toBe(false);
        expect(secondRes.body.retryAfter).toBeGreaterThan(0);
        expect(Number(secondRes.headers["retry-after"])).toBeGreaterThan(0);
    });
});
