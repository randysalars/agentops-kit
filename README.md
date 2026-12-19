# agentops-kit

Unified zero-dependency bootstrap CLI, CI workflow generator, and client-side ROI hub for the three-pillar open-core Agent-Ops suite:

1. **[mcpcheck-cli](https://github.com/randysalars/mcpcheck-cli)** ([Live Workbench](https://mcpcheck.salars.net)): Pre-ship Claude/OpenAI Strict/Gemini MCP tool schema compatibility matrix, context token-tax estimator, auto-fixer, and live server prober.
2. **[agentgate-cli](https://github.com/randysalars/agentgate-cli)** ([Live Workbench](https://agentgate.salars.net)): Runtime MCP/agent firewall, offline secret & injection auditor, reserve-before-act budget circuit breaker, SHA-256 tool lockfile guard, and Human-in-the-Loop approval queue.
3. **[agentgate-relay](https://github.com/randysalars/agentgate-relay)** ([Live Simulator & Pricing](https://relay.salars.net)): Zero-dependency Cloudflare Workers Slack HITL approval relay for `agentgate proxy` with HMAC-SHA256 verification, 300-second replay guard, single-use parameter-bound tickets, and hash-chained JSONL ledger.
4. **[swarmtrace-cli](https://github.com/randysalars/swarmtrace-cli)** ([Live Workbench](https://swarmtrace.salars.net)): Post-run trace forensics for Claude Code, Codex, and OpenTelemetry GenAI, token-cost flamegraph, 6-rule UC Berkeley MAST failure classifier, A/B trajectory diff, and JUnit CI eval runner.

- **Live Unified Suite Hub & ROI Calculator:** https://agentops.salars.net (`CSP: connect-src 'none'`, zero uploads)
- **Bootstrap Any Repository in One Command:** `npx git+https://github.com/randysalars/agentops-kit.git init`

## Quick Start

```bash
# Detect MCP configs, tool manifests, trace fixtures, and workflows in a repo
npx git+https://github.com/randysalars/agentops-kit.git detect . --json

# Preview generated CI workflow, AgentGate policy, and SwarmTrace eval rules
npx git+https://github.com/randysalars/agentops-kit.git init . --dry-run

# Write .github/workflows/agent-ops-gate.yml, agentgate.policy.json, and swarmtrace.eval.json
npx git+https://github.com/randysalars/agentops-kit.git init . --max-usd 5 --tools-file mcp/tools.json --trace-file artifacts/agent-trace.jsonl

# Benchmark built-in synthetic MCP server archetypes or your own manifests directory
npx git+https://github.com/randysalars/agentops-kit.git benchmark --markdown
npx git+https://github.com/randysalars/agentops-kit.git benchmark --dir ./mcp-manifests --markdown

# Audit live HTTP 200, strict CSP, and 404 responses across all 5 Cloudflare Workers
npx git+https://github.com/randysalars/agentops-kit.git health --markdown
```

## Cloud-Native Weekly Self-Monitoring

[.github/workflows/weekly-suite-health.yml](.github/workflows/weekly-suite-health.yml) runs every Monday at `13:00 UTC` (and on manual `workflow_dispatch`) to verify live HTTP `200`, `CSP: connect-src 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and HTTP `404` responses across all five Cloudflare Workers, smoke-test each public CLI via a shallow `git -c core.hooksPath=/dev/null clone --depth 1` and `node ... --version` check across all four CLI repositories, and publish a GitHub Step Summary scorecard.

## 4-Stage Synthetic Agentic Rework Demo & Official Agent Skill

- **Runnable 4-Stage Demo:** [examples/agentic-rework-demo/](examples/agentic-rework-demo/README.md) — zero-dependency Node.js demonstration of deterministic deduplication, reserve-before-act budget caps, single-use SHA-256 tamper/replay-resistant human approval gates, and redacted hash-chained audit logs (`node examples/agentic-rework-demo/workflow.mjs`).
- **Official Agent Skill (`SKILL.md`):** [skills/agentops-hardening/SKILL.md](skills/agentops-hardening/SKILL.md) — drop into Claude Code, Codex, or Antigravity skills directories to teach coding agents the standard pre-ship MCP + runtime guardrail workflow.
- **Verifiable README CI Badge:** After running `agentops init`, embed the verifiable GitHub Actions status badge for `.github/workflows/agent-ops-gate.yml`:

```markdown
[![Agent-Ops Gate](https://github.com/<OWNER>/<REPO>/actions/workflows/agent-ops-gate.yml/badge.svg)](https://github.com/<OWNER>/<REPO>/actions/workflows/agent-ops-gate.yml)
```

## Distribution & Commercial Launch Pack

See [docs/SUITE-LAUNCH-KIT.md](docs/SUITE-LAUNCH-KIT.md) for Show HN drafts, B2B AI Agent & MCP Hardening Sprint and retainer offer structure, and multi-repo maintenance commands.

## Local Verification

```bash
npm test
npm run check
```
