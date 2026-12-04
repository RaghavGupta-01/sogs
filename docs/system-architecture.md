# System Architecture

This document describes the architecture of SOGS, detailing component interactions, execution flows, and data storage design.

---

## 1. Architecture Overview

SOGS operates as an asynchronous client-server system. The Express API handles client requests and OTP generation, Redis manages in-memory OTP state and job queues, and a decoupled BullMQ worker processes email delivery.

```mermaid
flowchart TB
    Client["Client (Web / Mobile / Postman)"]

    subgraph Backend["Express API Backend"]
        Middleware["Security & Validation<br/>(Helmet, IP Rate Limit, Zod)"]
        API["Express Routing Layer (/api/otp)"]
        RateLimiter["OTP Rate Limiter"]
        OTP["OTP Service"]
        Crypto["Node.js Crypto (CSPRNG & HMAC)"]
        QueueProducer["BullMQ Email Queue"]

        Middleware --> API
        API --> RateLimiter
        API --> OTP
        OTP --> Crypto
        OTP -->|"Enqueue Job"| QueueProducer
    end

    Redis[("Redis<br/>(Cache & Queue Broker)")]

    subgraph WorkerProcess["Email Worker Process"]
        Worker["BullMQ Worker (email.worker.ts)"]
        EmailService["Email Service"]

        Worker --> EmailService
    end

    Dest["Delivery Channel<br/>(Console / SMTP)"]

    Client -->|"HTTP POST /request, /verify"| Middleware
    RateLimiter <-->|"Cooldown & Quotas"| Redis
    OTP <-->|"Store & Verify Hashes (TTL)"| Redis
    QueueProducer -->|"Push Job"| Redis
    Redis -->|"Fetch & Lock Jobs"| Worker
    EmailService -->|"Send Email"| Dest

    style Client fill:#2563eb,color:#fff
    style Backend fill:#1e293b,stroke:#475569,stroke-width:2px,color:#fff
    style WorkerProcess fill:#0f172a,stroke:#3b82f6,stroke-width:2px,color:#fff
    style Redis fill:#dc382d,color:#fff
    style Dest fill:#10b981,color:#fff
```

---

## 2. OTP Lifecycle

### 2.1 Generation (`POST /api/otp/request`)
1. **Middleware Protection:** `helmet` applies security headers and `express-rate-limit` enforces IP-level throttling across `/api`.
2. **Validation & Normalization:** The Zod validation middleware validates email format, trims whitespace, and normalizes to lowercase.
3. **Rate Limiting & Cooldown:** Checks Redis for active resend cooldowns and per-email request quotas, using an atomic lock to block concurrent bursts. Rejects with `429 Too Many Requests` if exceeded.
4. **Generation:** Generates a cryptographically secure 6-digit OTP using `crypto.randomInt()`.
5. **Hashing:** Computes an HMAC-SHA256 signature using `OTP_SECRET` binding `${email}:${otp}`.
6. **Storage:** Stores the hash in Redis under `otp:{email}` with a 5-minute TTL and resets `otp:attempts:{email}`.
7. **Asynchronous Enqueue:** Pushes an email delivery job to BullMQ (`email-queue`) in Redis, responding immediately (`200 OK` with `retryAfter` seconds) without blocking on email transport.

### 2.2 Verification (`POST /api/otp/verify`)
1. **Validation & Normalization:** The Zod validation middleware enforces a valid normalized email and an exact 6-digit numeric OTP before hitting Redis.
2. **Lookup:** Fetches the stored hash from Redis using `otp:{email}`. Fails immediately if missing or expired.
3. **Hash Comparison:** Hashes incoming OTP with `OTP_SECRET` and performs comparison against stored hash.
4. **One-Time Consumption:** On match, immediately deletes the OTP and attempt keys from Redis (`DEL`), preventing replay attacks.
5. **Brute-Force Protection:** On mismatch, increments `otp:attempts:{email}`. If 3 failed attempts are reached, the OTP is permanently invalidated and deleted.
6. **Response:** Returns `200 OK` on match, or `400 Bad Request` with remaining attempt count on mismatch.

---

## 3. Data Storage & Queue Design

### 3.1 Redis OTP State
| Property | Value | Description |
|---|---|---|
| **Key Pattern** | `otp:{normalizedEmail}` | E.g., `otp:user@example.com` |
| **Attempts Pattern** | `otp:attempts:{normalizedEmail}` | Tracks failed verification attempts (max 3) |
| **Value Format** | `HMAC-SHA256` string | 64-character hex digest binding `email:otp` |
| **TTL** | `300 seconds` (5 minutes) | Native auto-expiry managed by Redis |
| **Consumption Policy**| Atomic deletion on success | Ensures single-use verification |

### 3.2 BullMQ Email Queue
| Property | Value | Description |
|---|---|---|
| **Queue Name** | `email-queue` | Redis-backed queue for asynchronous email delivery |
| **Retries** | `3 attempts` | Automatic retry with exponential backoff (1s initial delay) |
| **Concurrency** | `5` (configurable) | Maximum parallel jobs processed per worker instance |
| **Retention** | `100 completed / 500 failed` | Retains recent jobs for observability and debugging |

### 3.3 Rate Limiting & Cooldown State
| Key Pattern | TTL | Description |
|---|---|---|
| `rl:cooldown:{email}` | `30s`–`900s` | Active resend cooldown lock acquired atomically via `SET ... NX` |
| `rl:tier:{email}` | `3600s` (1 hour) | Progressive cooldown tier counter (`30s, 60s, 120s, 300s, 900s`) |
| `rl:count:15m:{email}` | `900s` (15 min) | Short-window request counter (max `5` requests per email) |
| `rl:count:1h:{email}` | `3600s` (1 hour) | Long-window request counter (max `10` requests per email) |

---

## 4. Security Considerations

- **HTTP Security Headers:** `helmet` sets defensive HTTP headers across all Express responses.
- **Layered Rate Limiting:** Combines IP-level API throttling (`express-rate-limit`: 15 req / 15m) with Redis-backed per-email quotas and progressive resend cooldowns.
- **Concurrency Burst Guard:** Atomic `SET ... EX ... NX` on `rl:cooldown:{email}` prevents parallel requests from bypassing cooldowns.
- **Strict Request Validation:** Zod request schemas reject malformed emails and non-6-digit OTPs at the routing layer before touching Redis.
- **CSPRNG Generation:** `crypto.randomInt()` prevents pseudo-random predictability.
- **HMAC Pepper Hashing:** Storing HMAC hashes instead of plaintext protects OTPs against memory dumps or Redis read compromises.
- **One-Time Consumption (Replay Prevention):** Deleting the hash upon successful verification ensures an OTP can never be reused.
- **Brute-Force Invalidation:** Limiting to 3 failed attempts reduces brute-force success probability on a 6-digit space to 0.0003%.
- **Email Normalization:** Prevents bypasses via casing or whitespace anomalies.
- **Strict TTL Expiry:** Records are automatically evicted by Redis after 5 minutes.
