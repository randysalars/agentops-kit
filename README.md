# agentops-kit

Unified zero-dependency bootstrap CLI, CI workflow generator, and client-side ROI hub for the three-pillar open-core Agent-Ops suite:

1. **[mcpcheck-cli](https://github.com/randysalars/mcpcheck-cli)** ([Live Workbench](https://mcpcheck-audit.randy-232.workers.dev)): Pre-ship Claude/OpenAI Strict/Gemini MCP tool schema compatibility matrix, context token-tax estimator, auto-fixer, and live server prober.
2. **[agentgate-cli](https://github.com/randysalars/agentgate-cli)** ([Live Workbench](https://agentgate-audit.randy-232.workers.dev)): Runtime MCP/agent firewall, offline secret & injection auditor, reserve-before-act budget circuit breaker, SHA-256 tool lockfile guard, and Human-in-the-Loop approval queue.
3. **[swarmtrace-cli](https://github.com/randysalars/swarmtrace-cli)** ([Live Workbench](https://swarmtrace-audit.randy-232.workers.dev)): Post-run trace forensics for Claude Code, Codex, and OpenTelemetry GenAI, token-cost flamegraph, 6-rule UC Berkeley MAST failure classifier, A/B trajectory diff, and JUnit CI eval runner.

- **Live Unified Suite Hub & ROI Calculator:** https://agentops-kit.randy-232.workers.dev (`CSP: connect-src 'none'`, zero uploads)
- **Bootstrap Any Repository in One Command:** `npx git+https://github.com/randysalars/agentops-kit.git init`

## Quick Start

```bash
# Detect MCP configs, tool manifests, trace fixtures, and workflows in a repo
npx git+https://github.com/randysalars/agentops-kit.git detect . --json

# Preview generated CI workflow, AgentGate policy, and SwarmTrace eval rules
npx git+https://github.com/randysalars/agentops-kit.git init . --dry-run

# Write .github/workflows/agent-ops-gate.yml, agentgate.policy.json, and swarmtrace.eval.json
npx git+https://github.com/randysalars/agentops-kit.git init . --max-usd 5 --tools-file mcp/tools.json --trace-file artifacts/agent-trace.jsonl
```

## Distribution & Commercial Launch Pack

See [docs/SUITE-LAUNCH-KIT.md](docs/SUITE-LAUNCH-KIT.md) for Show HN drafts, B2B AI Agent & MCP Hardening Sprint and retainer offer structure, and multi-repo maintenance commands.

## Local Verification

```bash
npm test
npm run check
```
