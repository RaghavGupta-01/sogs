import "dotenv/config";
import { redis } from "../src/infrastructure/redis/redis.js";
import {
  checkOtpRequestRateLimit,
  RESEND_COOLDOWNS,
  MAX_15M_REQUESTS,
  MAX_1H_REQUESTS,
} from "../src/infrastructure/rate-limit/rate-limiter.service.js";

const TEST_EMAIL = "rate-limit-test-user@example.com";
const CONCURRENT_EMAIL = "concurrent-burst-user@example.com";

async function cleanupKeys(email: string) {
  const normalized = email.trim().toLowerCase();
  await redis.del(
    `rl:cooldown:${normalized}`,
    `rl:tier:${normalized}`,
    `rl:count:15m:${normalized}`,
    `rl:count:1h:${normalized}`,
    `otp:${normalized}`,
    `otp:attempts:${normalized}`
  );
}

async function runTests() {
  console.log("===Rate Limiter Service & Cooldowns Test===\n");

  try {
    await cleanupKeys(TEST_EMAIL);
    await cleanupKeys(CONCURRENT_EMAIL);

    // Test 1: Initial OTP Request
    console.log("1. Testing initial OTP request (Tier 1)...");
    const res1 = await checkOtpRequestRateLimit(TEST_EMAIL);
    console.log("  Result 1:", res1);
    if (!res1.allowed || res1.retryAfter !== RESEND_COOLDOWNS[0]) {
      throw new Error(`Expected allowed=true with retryAfter=${RESEND_COOLDOWNS[0]}, got ${JSON.stringify(res1)}`);
    }
    console.log(`  PASS: Initial request allowed with cooldown of ${res1.retryAfter}s.\n`);

    // Test 2: Immediate Resend Attempt during Cooldown
    console.log("2. Testing immediate resend during active cooldown...");
    const res2 = await checkOtpRequestRateLimit(TEST_EMAIL);
    console.log("  Result 2:", res2);
    if (res2.allowed || res2.retryAfter <= 0) {
      throw new Error(`Expected allowed=false with active retryAfter, got ${JSON.stringify(res2)}`);
    }
    console.log(`  PASS: Immediate resend blocked (remaining cooldown: ${res2.retryAfter}s).\n`);

    // Test 3: Progressive Resend Cooldowns (Tiers 2 through 5)
    console.log("3. Testing progressive cooldown escalation...");
    // Clear the active cooldown key to simulate cooldown timer expiration
    for (let tier = 1; tier < RESEND_COOLDOWNS.length; tier++) {
      await redis.del(`rl:cooldown:${TEST_EMAIL}`);
      const res = await checkOtpRequestRateLimit(TEST_EMAIL);
      const expectedCooldown = RESEND_COOLDOWNS[tier];
      console.log(`  Tier ${tier + 1} (Attempt #${tier + 1}) -> Cooldown: ${res.retryAfter}s (expected: ${expectedCooldown}s)`);
      if (!res.allowed || res.retryAfter !== expectedCooldown) {
        throw new Error(`Expected tier ${tier + 1} cooldown of ${expectedCooldown}s, got ${res.retryAfter}s`);
      }
    }
    console.log("  PASS: Progressive cooldowns escalated correctly: [30s, 60s, 120s, 300s, 900s].\n");

    // Test 4: 15-Minute Request Limit (Max 5 Requests)
    console.log("4. Testing 15-minute volume cap (Max 5 requests)...");
    await redis.del(`rl:cooldown:${TEST_EMAIL}`);
    const res6 = await checkOtpRequestRateLimit(TEST_EMAIL);
    console.log("  Attempt #6 Result:", res6);
    if (res6.allowed) {
      throw new Error("Expected attempt #6 to be blocked by 15-minute cap (max 5 requests)!");
    }
    if (!res6.error?.includes("15 minutes")) {
      throw new Error(`Expected 15-minute cap error message, got: ${res6.error}`);
    }
    console.log(`  PASS: 15-minute volume cap blocked attempt #6 (retryAfter: ${res6.retryAfter}s).\n`);

    // Test 5: 1-Hour Request Limit (Max 10 Requests)
    console.log("5. Testing 1-hour volume cap (Max 10 requests)...");
    // Reset only the 15-minute counter to allow simulating additional requests toward the 1-hour cap
    await redis.del(`rl:count:15m:${TEST_EMAIL}`);

    for (let i = 6; i <= MAX_1H_REQUESTS; i++) {
      await redis.del(`rl:cooldown:${TEST_EMAIL}`);
      const res = await checkOtpRequestRateLimit(TEST_EMAIL);
      if (!res.allowed) {
        throw new Error(`Unexpected block at attempt #${i} before reaching 1-hour limit: ${JSON.stringify(res)}`);
      }
    }

    // Attempt #11 should be blocked by 1-hour limit
    await redis.del(`rl:cooldown:${TEST_EMAIL}`);
    await redis.del(`rl:count:15m:${TEST_EMAIL}`); // Ensure 15m counter doesn't interfere
    const res11 = await checkOtpRequestRateLimit(TEST_EMAIL);
    console.log("  Attempt #11 Result:", res11);
    if (res11.allowed) {
      throw new Error("Expected attempt #11 to be blocked by 1-hour cap (max 10 requests)!");
    }
    if (!res11.error?.includes("Hourly")) {
      throw new Error(`Expected hourly error message, got: ${res11.error}`);
    }
    console.log(`  PASS: 1-hour volume cap blocked attempt #11 (retryAfter: ${res11.retryAfter}s).\n`);

    // Test 6: Concurrent Burst Protection (SET NX)
    console.log("6. Testing concurrent burst protection (Promise.all 5 simultaneous requests)...");
    const concurrentRequests = Array.from({ length: 5 }, () =>
      checkOtpRequestRateLimit(CONCURRENT_EMAIL)
    );

    const results = await Promise.all(concurrentRequests);
    const allowedCount = results.filter((r) => r.allowed).length;
    const blockedCount = results.filter((r) => !r.allowed).length;

    console.log(`  Concurrent results -> Allowed: ${allowedCount}, Blocked: ${blockedCount}`);
    if (allowedCount !== 1 || blockedCount !== 4) {
      throw new Error(`Expected exactly 1 allowed and 4 blocked, got ${allowedCount} allowed and ${blockedCount} blocked!`);
    }
    console.log("  PASS: Concurrent burst protected: exactly 1 request succeeded, 4 rejected.\n");

    console.log("=== All Rate Limiting and Cooldown Tests Passed! ===\n");
  } finally {
    await cleanupKeys(TEST_EMAIL);
    await cleanupKeys(CONCURRENT_EMAIL);
    await redis.quit();
  }
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
