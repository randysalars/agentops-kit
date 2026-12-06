# AGENTS.md

Lean repository guide for AI CLI coding agents maintaining `agentops-kit`.

## Architecture
- Pure Node.js ESM (`>=20`) with zero external runtime dependencies.
- `src/detect.js`: Offline, symlink-safe repository profile detector for MCP configs, tool manifests, trace logs, and CI workflows.
- `src/generate.js`: Deterministic generators for `.github/workflows/agent-ops-gate.yml`, `agentgate.policy.json`, `swarmtrace.eval.json`, and Claude Code `PreToolUse` hook config.
- `src/benchmark.js` and `data/mcp-benchmark-fixtures.json`: Reproducible MCP server archetype compatibility and 20-turn token-tax benchmark engine (supports custom `--dir` manifests).
- `src/health.js`: Live Cloudflare Workers health and security-header auditor (HTTP 200, strict CSP, DENY/nosniff, HTTP 404).
- `bin/agentops.js`: Executable CLI (`detect`, `init`, `benchmark`, `health`, `--help`, `--version`) enforcing `lstatSync` + `O_NOFOLLOW` symlink refusal and bounded file writes.
- `.github/workflows/weekly-suite-health.yml`: Cloud-native weekly GitHub Actions monitor auditing all 4 live Workers and public CLI packages.
- `web/`: Client-side Cloudflare Workers suite hub, ROI calculator, and workflow builder (`CSP: connect-src 'none'`, zero external CDN assets).
- `docs/SUITE-LAUNCH-KIT.md`: Ready-to-edit Show HN, Reddit, GitHub Marketplace, and B2B hardening sprint launch materials.

## Verification Commands
```bash
npm test
npm run check
```

## Hard Guardrails
- Keep zero external runtime dependencies in `package.json`.
- Never log, return, or commit unredacted secrets or stack traces.
- Keep `web/` 100% self-contained with zero external scripts, fonts, or `innerHTML` sinks.
- Never widen `web/_headers` CSP beyond `connect-src 'none'`.
- Run `npm run check` before committing any change.
