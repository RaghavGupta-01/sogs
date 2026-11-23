import http from "http";
import app from "../src/server.js";

process.env.NODE_ENV = "test";

async function runTests() {
  console.log("=== Helmet Security Headers & IP Rate Limiting ===\n");

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Unable to obtain test server address");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Verify Helmet Security Headers
    console.log("1. Testing Helmet Security Headers on GET /health...");
    const healthRes = await fetch(`${baseUrl}/health`);
    const headers = healthRes.headers;

    const expectedHeaders: Record<string, string | undefined> = {
      "x-content-type-options": "nosniff",
      "x-frame-options": "SAMEORIGIN",
      "x-dns-prefetch-control": "off",
      "x-download-options": "noopen",
      "strict-transport-security": undefined,
    };

    let helmetPassed = true;
    for (const [header, expectedValue] of Object.entries(expectedHeaders)) {
      const actualValue = headers.get(header);
      if (!actualValue && expectedValue !== undefined) {
        console.error(`  FAIL: Missing expected header '${header}'`);
        helmetPassed = false;
      } else if (actualValue) {
        console.log(`  PASS: Found '${header}': ${actualValue}`);
      }
    }

    if (!helmetPassed) {
      throw new Error("Helmet header checks failed!");
    }
    console.log("Helmet Security Headers verification passed!\n");

    // 2. Testing express-rate-limit IP Threshold (15 requests per IP per 15 min)
    console.log("2. Testing IP Rate Limiter (limit = 15)...");
    console.log("Sending 15 requests to /api/otp/request (expecting them to pass IP layer)...");

    for (let i = 1; i <= 15; i++) {
      const res = await fetch(`${baseUrl}/api/otp/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `rate-limit-test-${i}@example.com` }),
      });

      if (res.status === 429) {
        throw new Error(`Unexpected rate limit on request #${i}`);
      }
    }
    console.log("  PASS: Requests 1-15 passed the IP rate limit filter.");

    // 16th request should be rejected by express-rate-limit with HTTP 429
    console.log("Sending 16th request (expecting HTTP 429)...");
    const blockedRes = await fetch(`${baseUrl}/api/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rate-limit-test-16@example.com" }),
    });

    console.log(`  Status received: ${blockedRes.status}`);
    const body = (await blockedRes.json()) as { success: boolean; error?: string };
    console.log(`  Body received:`, body);

    if (blockedRes.status !== 429) {
      throw new Error(`Expected HTTP 429 on request #16, got ${blockedRes.status}`);
    }

    if (body.error !== "Too many requests from this IP, please try again after 15 minutes") {
      throw new Error(`Unexpected error message: ${body.error}`);
    }

    console.log("  PASS: Request #16 was correctly rejected with HTTP 429 and rate-limit message.");
    console.log("\n=== Phase 1 Verification Successful! All checks passed. ===");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
