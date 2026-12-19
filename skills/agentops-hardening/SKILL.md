---
name: agentops-hardening
description: Harden MCP servers, coding agent configs, CI workflows, and multi-agent swarms offline using the zero-dependency MIT Agent-Ops suite (agentops-kit, mcpcheck-cli, agentgate-cli, agentgate-relay, swarmtrace-cli).
---

# Agent-Ops Hardening Skill

Use this skill whenever a user asks to audit `.mcp.json` or Claude/Codex configs, fix OpenAI Strict or Gemini MCP tool schema errors, reduce `tools/list` prompt token bloat, add destructive command firewalls or budget caps, analyze Claude Code/Codex token waste, or wire Slack Human-in-the-Loop (HITL) approvals.

## Core Security Rules
- Always invoke CLIs via explicit GitHub URLs (`npx git+https://github.com/randysalars/...`) — **never** run unscoped `npx agentgate-cli` from npmjs.org (unrelated third-party package).
- Never upload proprietary configs, secrets, or traces to third-party SaaS; all CLI tools run 100% offline in Node >= 20 with zero runtime dependencies, and web workbenches enforce `CSP: connect-src 'none'`.

## Standard 4-Step Hardening Procedure

1. **Bootstrap CI & Policies (`agentops-kit`):**
   ```bash
   npx git+https://github.com/randysalars/agentops-kit.git detect . --json
   npx git+https://github.com/randysalars/agentops-kit.git init . --max-usd 5
   ```
2. **Pre-Ship MCP Schema & Token-Tax Check (`mcpcheck-cli`):**
   ```bash
   npx git+https://github.com/randysalars/mcpcheck-cli.git audit mcp/tools.json
   npx git+https://github.com/randysalars/mcpcheck-cli.git fix mcp/tools.json --out mcp/tools.fixed.json
   ```
3. **Runtime Firewall, Config Audit & Lockfile (`agentgate-cli`):**
   ```bash
   npx git+https://github.com/randysalars/agentgate-cli.git audit . --fail-on high
   npx git+https://github.com/randysalars/agentgate-cli.git lock mcp/tools.json --out agentgate.lock.json
   ```
   For Slack Human-in-the-Loop approvals on sensitive tool calls, pair `agentgate proxy` with `agentgate-relay` (MIT self-host or managed Team plan at `https://relay.salars.net`):
   ```bash
   npx git+https://github.com/randysalars/agentgate-cli.git proxy \
     --mode http --upstream-url http://127.0.0.1:3000/mcp \
     --approval-relay https://relay.salars.net \
     --approval-relay-token-env RELAY_API_TOKEN
   ```
4. **Post-Run Trace Cost & Loop Forensics (`swarmtrace-cli`):**
   ```bash
   npx git+https://github.com/randysalars/swarmtrace-cli.git analyze artifacts/agent-trace.jsonl
   ```

## Live Zero-Upload Workbenches & Docs
- Hub & ROI Calculator: `https://agentops.salars.net` (`/llms.txt`)
- AgentGate Auditor: `https://agentgate.salars.net` (`/llms.txt`)
- AgentGate Slack HITL Relay: `https://relay.salars.net` (`/llms.txt`, `/v1/claim`)
- MCPCheck Auditor: `https://mcpcheck.salars.net` (`/llms.txt`)
- SwarmTrace Flamegraph: `https://swarmtrace.salars.net` (`/llms.txt`)
