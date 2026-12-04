# ADR-001: Decouple Email Delivery from BullMQ Worker

## Context

While researching and evaluating email service providers such as Resend, Brevo, and Gmail SMTP (Nodemailer), several uncertainties and constraints emerged:

- Different providers have different free-tier usage limits.
- Some providers require a verified custom domain to send emails to arbitrary recipients.
- Provider-specific authentication and integration requirements vary.
- Deployment platforms may impose restrictions on SMTP ports and outbound connections.
- The email provider might need to change as the project evolves from local development to production.

Integrating a specific email provider directly into the BullMQ email worker would tightly couple the worker to that provider's implementation.

This would make switching providers more difficult and could require changes to the worker's existing logic.

## Decision

Introduce an independent email service abstraction that separates email delivery from the BullMQ queue and worker.

The implementation will use the Factory Method design pattern to instantiate an email provider based on environment configuration.

The initial architecture will consist of:

- **EmailService:** Defines the common email delivery contract.
- **GmailProvider:** Initial implementation using Nodemailer and Gmail SMTP.
- **BrevoProvider:** Potential future implementation.
- **ResendProvider:** Potential future implementation.
- **EmailFactory:** Creates the configured email provider.
- **EmailWorker:** Processes BullMQ jobs and delegates email delivery to the email service.

All providers must implement the same email delivery contract.

The BullMQ worker must remain unaware of the underlying email provider.

## Consequences

### Positive
- Email delivery is decoupled from BullMQ.
- Email providers can be replaced without modifying queue or worker logic.
- Provider-specific configuration remains isolated.
- Different providers can be evaluated without redesigning the email architecture.
- The application becomes easier to maintain, test, and extend.

### Trade-offs
- Introduces additional abstraction and files.
- Each new provider requires its own implementation and testing.
- Provider-specific features may require additional capabilities beyond the common email contract.

## Initial Implementation

Gmail SMTP using Nodemailer will be used for initial development and testing.

The provider can be replaced later depending on deployment constraints, sending limits, deliverability requirements, and project needs.

## Future Considerations

- Evaluate transactional email providers when moving towards production.
- Reassess free-tier limitations and custom-domain requirements.
- Introduce provider-specific delivery tracking where necessary.
- Ensure retry handling and duplicate-delivery considerations remain independent of the email provider.

---

# ADR-002: Separate Background Worker Process from API Server

## Context

Background job execution (email delivery via BullMQ) can run either within the same Node.js process as the Express HTTP server or as a standalone process.

Running both in a single process introduces several trade-offs:
- CPU-heavy tasks or worker crashes can degrade or bring down the public HTTP API.
- Scaling the API forces horizontal scaling of the worker at the same ratio, which may violate email provider concurrency and rate limits.
- Process restarts during web deployments disrupt active background jobs and cause unnecessary job stalling.

## Decision

Decouple the BullMQ worker from the Express server process.
- The HTTP server (`src/server.ts`) will act exclusively as a **job producer** (enqueuing jobs into Redis).
- The worker (`src/infrastructure/queue/email.worker.ts`) will run as an **isolated consumer process**.
- Separate runtime scripts will be provided (`dev:backend` for the API, `dev:worker` for background jobs).

## Consequences

### Positive
- **Fault Isolation:** A worker crash or memory leak has zero impact on HTTP request handling.
- **Independent Scaling:** API and worker processes can be scaled independently based on workload.
- **Zero Event Loop Contention:** Express latency is never affected by email processing, template compilation, or SMTP connection retries.
- **Clean Architecture:** Enforces a strict producer-consumer boundary.
- **Competing Consumers Validation:** Confirmed through testing that multiple worker processes safely pull from the queue concurrently without race conditions or duplicate deliveries, as Redis atomically coordinates job leasing.

### Trade-offs
- Requires running and monitoring two separate processes in development and production environments.

---

# ADR-003: Multi-Layer Rate Limiting & Progressive Cooldowns

## Context

Unrestricted OTP generation endpoints are vulnerable to email bombing, SMTP cost abuse, and concurrent burst requests. Relying only on frontend countdown timers is easily bypassed via direct API calls or page refreshes.

## Decision

Enforce rate limiting at two layers on the backend:
1. **Gateway IP Throttling:** Apply general per-IP rate limiting and defensive HTTP security headers at the Express middleware layer.
2. **Domain-Level Email Quotas & Progressive Cooldowns:** Enforce per-email request windows and escalating resend cooldowns backed by Redis, using an atomic lock to prevent concurrent burst bypasses. Return the remaining cooldown duration from the API so clients stay synchronized with backend state.

## Consequences

### Positive
- Prevents resend spam and concurrent request race conditions at the API boundary.
- Keeps the backend as the single source of truth for cooldown timers across page refreshes.

### Trade-offs
- Rate-limit counters add Redis key management and TTL overhead per active email.

---

# ADR-004: Schema-First Request Validation

## Context

Manual type and string checks scattered across controllers lead to duplicated boilerplate, inconsistent error responses, and weak type guarantees between the HTTP boundary and service layer.

## Decision

Introduce a schema-first validation middleware using **Zod** at the routing layer:
- Define strict request schemas per endpoint to validate and normalize inputs (such as trimming and lowercasing emails and enforcing 6-digit OTP format) before controller execution.
- Use a reusable validation middleware that forwards normalized payloads on success and returns uniform `400 Bad Request` responses on failure.

## Consequences

### Positive
- Removes repetitive validation boilerplate from controllers.
- Rejects malformed payloads before they reach Redis or the email queue.

### Trade-offs
- Adds a runtime validation dependency and requires keeping schemas aligned with route contracts.

