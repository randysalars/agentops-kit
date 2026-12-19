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

### Draft C: X Launch Thread (`@randysalars`) — Agent Governance + Paid Hosted Relay
**Post 1:**
Every team shipping coding agents and MCP servers in 2027 hits the same 4 failure modes:
1. OpenAI Strict & Gemini silently reject MCP schemas
2. Bloated `tools/list` definitions burn thousands of tokens per turn
3. Unpinned MCP servers + raw shell access create real security debt
4. Agents loop overnight with no budget cap or human-approval gate

So I open-sourced a zero-dependency, zero-upload Agent-Ops suite (MIT):

**Post 2:**
All 5 tools run locally in Node >=20 (zero runtime deps) and every browser workbench enforces `CSP: connect-src 'none'` — configs and traces never leave your tab:
• `mcpcheck-cli` — 3-model schema check + token-tax calculator
• `agentgate-cli` — offline config auditor, destructive command firewall, SHA-256 tool lockfile, budget breaker
• `agentgate-relay` — Slack Block Kit human-in-the-loop approval relay on Cloudflare Durable Objects (MIT self-host or $49/mo managed Team tier)
• `swarmtrace-cli` — offline Claude Code / Codex cost flamegraph & CI evals

**Post 3:**
Dogfooding paid off immediately: running `agentgate audit` on two of my own GitHub Actions deploy repos caught 3 unpinned `npx wrangler@4` invocations (Grade C → Grade A in one commit).

Bootstrap all 3 CI gates in one command:
`npx git+https://github.com/randysalars/agentops-kit.git init .`

Hub + ROI calculator + `/llms.txt`: https://agentops-kit.randy-232.workers.dev
Live Slack HITL simulator & Team Relay ($49/mo): https://agentgate-relay.randy-232.workers.dev

## 3. B2B Commercial Offer & Monetization Path

Target B2B teams running autonomous coding agents, internal MCP servers, or multi-agent workflows ($49 to $199+/mo recurring software or fixed-price hardening sprints):

1. **MCP Schema & Token-Tax Rescue (`$399 (Fixed Scope · 48h delivery)`):**
   - **Payment Terms:** `100% fixed fee ($399) via Stripe Payment Link or Contra rail` (`https://buy.stripe.com/4gMeVe1zS3m5flq2Lx2Fa0c`)
   - Fix OpenAI Strict & Gemini breaking tool schemas
   - Cut recurring tools/list prompt token tax
   - Deliver reviewed Pull Request + agentgate.lock.json + CI gate
2. **AI Agent & MCP Hardening Sprint (`$1,500 (5-7 days · $750 upfront / $750 on final PR)`):**
   - **Payment Terms:** `50/50 split ($750 upfront / $750 on final PR) + 1-page MSA via Stripe or Contra` (`https://buy.stripe.com/aFa6oIfqI4q9ddi0Dp2Fa0d`)
   - `mcpcheck` 3-model schema compliance (Claude, OpenAI Strict, Gemini)
   - `agentgate` command firewall + Claude/Codex `PreToolUse` hooks
   - Dev/prod credential isolation review + SHA-256 lockfiles
   - `swarmtrace` cost/cache baseline + JUnit CI regression evals
3. **Monthly Agent-Ops Care Retainer (`$450/mo (Up to 4 reviewed PRs/mo)`):**
   - **Payment Terms:** `$450/month recurring via Stripe Payment Link or Contra rail` (`https://buy.stripe.com/28E4gAdiA6yh3CIadZ2Fa0e`)
   - Weekly MCP schema drift & rug-pull lockfile monitoring
   - Model-upgrade A/B trajectory evals before switching models
   - Priority triage & up to 4 reviewed PRs per month
4. **Hosted AgentGate Relay ($49/mo Team, $199/mo Org, $999/mo Enterprise, or $0 MIT Self-Hosted):**
   - Live Cloudflare Workers Durable Objects Slack Human-in-the-Loop approval relay (`https://agentgate-relay.randy-232.workers.dev`) for `agentgate proxy`, with HMAC-SHA256 + 300-second replay protection, single-use parameter-bound tickets, tamper-evident JSONL compliance ledgers, and self-serve post-checkout token claim at `/v1/claim`:
     - **Team ($49/mo, 10,000 tickets/mo):** `https://buy.stripe.com/14AeVe92kf4Nehmcm72Fa0f`
     - **Org ($199/mo, 100,000 tickets/mo):** `https://buy.stripe.com/8x28wQ6Uc09Tehm1Ht2Fa0g`
     - **Enterprise ($999/mo, 1,000,000 tickets/mo + SOC2/ISO compliance report):** `https://buy.stripe.com/8x23cw7Yg5ud4GM2Lx2Fa0k`
   - Machine-readable agent discovery available at `/llms.txt` across `agentops-kit`, `agentgate-audit`, and `agentgate-relay`.

## 4. Founder B2B Outbound Workflow

1. **LinkedIn Proof Post + Profile CTA:**
   - Publish one concrete before-and-after breakdown per week (for example, turning an OpenAI Strict failing MCP manifest from Grade F to Grade A and cutting `tools/list` prompt token tax by 40%+).
   - Point the profile featured CTA and post comment link directly to the zero-upload hub (`https://agentops-kit.randy-232.workers.dev`) and the `$399` 48h Rescue checkout link.
2. **5-Minute Loom Handraiser (Ask Before Sending Video):**
   - Never drop an unsolicited video link in message one. Send a two-line DM or email after spotting a public `.mcp.json`, Claude/Codex workflow, or open MCP schema issue: ask if they want a 5-minute silent or narrated teardown showing exact schema breaks and token waste.
   - Record and send the 5-minute Loom only after they reply yes, using local `mcpcheck` and `swarmtrace` output on their public manifest.
3. **5-Part Short Cold Email (`cold-email-university` / PClub Structure):**
   - **Part 1 (Observation):** Reference their shipped MCP server, Claude/Codex workflow, or engineering hiring signal.
   - **Part 2 (Problem & Quantified Cost):** Point out how OpenAI Strict / Gemini schema quirks break tool calls silently while bloated `tools/list` definitions add recurring token tax on every turn.
   - **Part 3 (Proof):** Cite MIT-licensed offline tools (`mcpcheck-cli`, `agentgate-cli`, `swarmtrace-cli`) running with zero uploads (`CSP: connect-src 'none'`).
   - **Part 4 (Low-Friction Ask):** Offer a 5-minute Loom audit or the fixed-scope `$399` 48h Rescue PR.
   - **Part 5 (Sign-Off):** Plain-text signature with repo hub link and zero calendar-link spam in email one.
4. **Mutual Success Plan (MSP) Milestones:**
   - **Day 0 (Kickoff):** Scope confirmation, checkout/MSA completion, and read-only repo + sample manifest/trace access.
   - **Day 1 (Baseline Audit):** Run `mcpcheck`, `agentgate`, and `swarmtrace` locally; share exact schema matrix, token-tax math, and firewall policy diff.
   - **Day 2 (Rescue Delivery) or Days 2-5 (Sprint PRs):** Open reviewed PRs with fixed schemas, `agentgate.lock.json`, `PreToolUse` firewall hooks, and JUnit CI gate.
   - **Final Day (Sign-Off & Handoff):** Green CI check on target repo, second-half Sprint invoice release (`$750 on final PR`), and optional handoff to the `$450/mo` Retainer.
5. **Budget & Security Objection Responses:**
   - **Security ("We cannot upload proprietary traces, secrets, or MCP configs to third-party SaaS"):** Every CLI runs 100% offline in Node.js (`>=20`, zero runtime dependencies) inside your own GitHub Actions runner, and all web workbenches enforce `Content-Security-Policy: connect-src 'none'` so no manifest or transcript ever leaves the browser tab.
   - **Budget ("$1,500 is too steep before we prove ROI"):** Start with the `$399` `MCP Schema & Token-Tax Rescue` (48h delivery) to bank immediate token savings and a green CI lockfile PR, or split the `$1,500` Sprint `50/50` (`$750 upfront / $750 on final PR`) so half is gated on merged deliverables.

## 5. Autonomous Multi-Repo Maintenance Runbook

Run checks across all five repositories before cutting any release:

```bash
for repo in mcpcheck-cli agentgate-cli agentgate-relay swarmtrace-cli agentops-kit; do
  echo "=== $repo ==="
  (cd "/home/rsalars/Work/$repo" && npm run check)
done
```
