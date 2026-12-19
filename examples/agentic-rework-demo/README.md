# Agentic Operations Rework — Synthetic Reference Demo (MIT)

A zero-dependency, 100% synthetic reference implementation demonstrating the **4-Stage Hardened Agentic Department** pattern for B2B operations (synthetic B2B RFP intake & proposal triage):

1. **Stage 1 — Idempotent Cloud Intake:** Normalizes and deduplicates incoming records (safe to re-run on Cloudflare Workers Cron or GitHub Actions).
2. **Stage 2 — Deterministic Triage + Hard USD Budget Circuit Breaker:** Filters low-fit items with zero-cost rules first and enforces an atomic USD reserve-before-act cap so runaway loops cannot burn API spend.
3. **Stage 3 — Single-Use Cryptographic HITL Approval Gate (`https://relay.salars.net`):** Computes a canonical SHA-256 fingerprint over `{ toolName, args }`, blocks execution until human approval, rejects parameter tampering (`403`), and rejects replay (`409`).
4. **Stage 4 — Redacted Hash-Chained Audit Ledger:** Scrubs sensitive fields before writing SHA-256 chained audit entries and emits a dead-man's-switch heartbeat payload.

## Run Locally (Node >= 20, Zero Dependencies)

```bash
node --test examples/agentic-rework-demo/workflow.test.mjs
```

## Production Hosting & Hardening
- **Managed Slack HITL Relay:** `https://relay.salars.net/#pricing` (MIT self-host or `$49/mo` Team / `$490/yr` Annual)
- **Full Agent-Ops Suite Hub:** `https://agentops.salars.net`
- **Fixed-Scope PR Hardening (`$399` Rescue / `$1,500` Sprint):** `https://agentops.salars.net/#services`
