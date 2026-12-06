# Agent-Ops Suite Distribution & Commercial Launch Kit

Ready-to-edit distribution drafts and B2B monetization structure for the five-repo open-core Agent-Ops suite (`mcpcheck-cli`, `agentgate-cli`, `agentgate-relay`, `swarmtrace-cli`, and `agentops-kit`). All technical claims below are verified against executed test suites and live Cloudflare Workers deployments.

## 1. Unified Suite Positioning

- **Hub:** `https://agentops-kit.randy-232.workers.dev` (`randysalars/agentops-kit`)
- **Stage 1 (Pre-Ship):** `mcpcheck-cli` (`https://mcpcheck-audit.randy-232.workers.dev`) validates MCP tool schemas across Claude, OpenAI Strict Mode, and Gemini, calculates per-turn and 1,000-session context token tax, auto-fixes schema incompatibilities, and probes live stdio/HTTP MCP servers.
- **Stage 2 (Runtime):** `agentgate-cli` (`https://agentgate-audit.randy-232.workers.dev`) audits `.mcp.json` / agent configs offline, blocks destructive shell/SQL/cloud commands outside the LLM context window, enforces atomic reserve-before-act USD and loop circuit breakers, locks MCP tool schemas with SHA-256, and provides a single-use Human-in-the-Loop approval queue.
- **Stage 2b (Hosted Edge Relay):** `agentgate-relay` (`https://agentgate-relay.randy-232.workers.dev`, `randysalars/agentgate-relay`) routes blocked `agentgate proxy` calls into Slack Block Kit interactive approvals on Cloudflare Workers with fail-closed Bearer auth, HMAC-SHA256 + 300-second replay protection, server-signed action MACs, single-use parameter-bound tickets, and a hash-chained JSONL ledger.
- **Stage 3 (Post-Run):** `swarmtrace-cli` (`https://swarmtrace-audit.randy-232.workers.dev`) parses Claude Code, Codex, and OpenTelemetry GenAI traces offline, renders token-cost flamegraphs, classifies 6 UC Berkeley MAST failure modes, diffs A/B trajectories, and outputs JUnit XML CI evals.

## 2. Show HN Launch Drafts (Value-First, Zero Hype)

### Draft A: Unified Suite Launch
**Title:** `Show HN: Zero-upload, zero-dependency CLI & browser tools for MCP and AI agent ops`

**Body:**
> We built three offline-first Node.js (`>=20`, zero runtime dependencies) CLIs and zero-upload Cloudflare Workers browser tools to fix the recurring failure modes we kept hitting with coding agents and MCP servers:
>
> 1. **MCPCheck** (`https://mcpcheck-audit.randy-232.workers.dev`): Checks `tools/list` manifests against Claude, OpenAI Strict, and Gemini schema quirks (`additionalProperties: false`, `$defs`, union types, bare arrays), calculates context token tax across 1,000 sessions, auto-fixes broken schemas, and probes live stdio/HTTP MCP servers.
> 2. **AgentGate** (`https://agentgate-audit.randy-232.workers.dev`): Audits `.mcp.json`, Claude/Cursor settings, and workflows offline (SARIF 2.1.0, Markdown, HTML), runs a destructive command firewall and Claude `PreToolUse` hook, enforces reserve-before-act USD/loop caps in an MCP proxy, and verifies SHA-256 MCP tool lockfiles.
> 3. **SwarmTrace** (`https://swarmtrace-audit.randy-232.workers.dev`): Parses Claude Code, Codex, and OpenTelemetry JSONL traces locally to build token-cost flamegraphs, classify loop/thrash/cache-bust failures, diff A/B runs, and run deterministic CI evals with JUnit XML.
>
> Every web workbench ships with `Content-Security-Policy: connect-src 'none'` so configs, tool manifests, and transcripts never leave your browser tab. All three repos are MIT-licensed with composite GitHub Actions, plus `agentops-kit` (`https://agentops-kit.randy-232.workers.dev`) to bootstrap all three gates in one CI workflow.
>
> Would love feedback on schema rules or trace formats we should add next.

### Draft B: Single-Tool Deep Dive (`SwarmTrace`)
**Title:** `Show HN: Offline cost flamegraph and loop forensics for Claude Code and Codex traces`

**Body:**
> Agent transcripts contain source code and secrets, so most teams will not upload them to cloud observability SaaS. I built `swarmtrace-cli` (pure Node.js, zero dependencies) and a zero-upload browser flamegraph (`CSP: connect-src 'none'`) at `https://swarmtrace-audit.randy-232.workers.dev`.
>
> Drop in a Claude Code, Codex, or OpenTelemetry JSONL trace and it computes per-turn USD spend, prompt-cache hit rate, repeated tool-loop waste (`ST-LOOP-001`), error thrashing (`ST-THRASH-001`), mid-session cache busts (`ST-CACHE-001`), and exports deterministic JUnit CI evals plus a matching `agentgate.policy.json`.

## 3. B2B Commercial Offer & Monetization Path

Target B2B teams running autonomous coding agents, internal MCP servers, or multi-agent workflows ($49 to $199+/mo recurring software or fixed-price hardening sprints):

1. **AI Agent & MCP Hardening Sprint ($1,500 fixed price, 3 to 5 days):**
   - Full `mcpcheck` 3-model schema normalization + token-tax reduction (trimming bloated `tools/list` prompts).
   - `agentgate` CI gate, SHA-256 MCP tool lockfiles, Claude/Codex `PreToolUse` firewall hooks, and isolated dev/prod credential boundaries.
   - `swarmtrace` baseline cost/cache-hit audit + automated CI regression evals.
2. **Monthly Agent-Ops Care Retainer ($450/mo):**
   - Nightly MCP schema drift & rug-pull monitoring, model-upgrade A/B trajectory evals, and monthly token-waste optimization reports.
3. **Hosted AgentGate Relay ($49/mo Team, $199/mo Org — or $0 MIT Self-Hosted):**
   - Live Cloudflare Workers Slack Human-in-the-Loop approval relay (`https://agentgate-relay.randy-232.workers.dev`) for `agentgate proxy`, with multi-tenant KV isolation, HMAC-SHA256 + 300-second replay protection, and tamper-evident JSONL compliance ledgers.

## 4. Autonomous Multi-Repo Maintenance Runbook

Run checks across all five repositories before cutting any release:

```bash
for repo in mcpcheck-cli agentgate-cli agentgate-relay swarmtrace-cli agentops-kit; do
  echo "=== $repo ==="
  (cd "/home/rsalars/Work/$repo" && npm run check)
done
```
