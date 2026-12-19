/**
 * Agent-Ops Kit deterministic generators for GitHub Actions CI workflows,
 * AgentGate runtime policies, SwarmTrace eval rules, and Claude Code hooks.
 * Pure Node.js ESM (>=20), zero external dependencies.
 */

export const MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MiB

const SAFE_OPTION_RE = /^[a-zA-Z0-9._/@-]+$/;
const VALID_FAIL_ON = new Set(['critical', 'high', 'medium', 'low', 'none']);

const DEFAULT_POLICY_ALLOWLIST = [
  'PATH',
  'HOME',
  'USER',
  'SHELL',
  'TERM',
  'LANG',
  'LC_ALL',
  'TMPDIR',
  'NODE_ENV',
];

const DEFAULT_POLICY_DENY_PATTERNS = [
  'KEY',
  'SECRET',
  'TOKEN',
  'PASSWORD',
  'PASSWD',
  'DATABASE_URL',
  'DB_URL',
  'POSTGRES',
  'RAILWAY',
  'STRIPE',
  'AWS_',
  'OPENAI_',
  'ANTHROPIC_',
  'GEMINI_',
  'GITHUB_',
  'CLOUDFLARE_',
];

/**
 * Validates interpolated YAML path/option strings to prevent injection and path traversal.
 * @param {string} value
 * @param {string} fieldName
 * @returns {string}
 */
export function validateSafeOptionValue(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid ${fieldName}: expected a non-empty string`);
  }
  if (value.length > 256) {
    throw new Error(`Invalid ${fieldName}: exceeds 256 character limit`);
  }
  if (!SAFE_OPTION_RE.test(value)) {
    throw new Error(
      `Invalid ${fieldName}: contains disallowed characters (allowed: a-zA-Z0-9._/@-)`,
    );
  }
  if (value.includes('..')) {
    throw new Error(`Invalid ${fieldName}: path traversal ("..") is not permitted`);
  }
  if (value.startsWith('/') || value.startsWith('-') || value.startsWith('@')) {
    throw new Error(`Invalid ${fieldName}: must be a relative value not starting with "/", "-", or "@"`);
  }
  return value;
}

function validateFailOn(value) {
  if (typeof value !== 'string' || !VALID_FAIL_ON.has(value)) {
    throw new Error(
      `Invalid failOn "${value}": expected one of critical, high, medium, low, none`,
    );
  }
  return value;
}

function assertPositiveFinite(value, fieldName) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${fieldName}: expected positive finite number`);
  }
  return value;
}

function assertNonNegativeFinite(value, fieldName, maxBound = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maxBound) {
    throw new Error(`Invalid ${fieldName}: expected finite number in [0, ${maxBound}]`);
  }
  return value;
}

function assertPositiveInt(value, fieldName) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ${fieldName}: expected positive integer`);
  }
  return value;
}

function assertStringArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${fieldName}: expected array of non-empty strings`);
  }
  for (let i = 0; i < value.length; i++) {
    if (typeof value[i] !== 'string' || value[i].trim().length === 0) {
      throw new Error(`Invalid ${fieldName}[${i}]: expected non-empty string`);
    }
  }
  return value.slice();
}

/**
 * Generates a least-privilege GitHub Actions workflow (.github/workflows/agent-ops-gate.yml)
 * running AgentGate and optionally MCPCheck and SwarmTrace.
 *
 * @param {object} [options={}]
 * @param {string} [options.targetDir='.']
 * @param {'critical'|'high'|'medium'|'low'|'none'} [options.failOn='high']
 * @param {string} [options.toolsFile]
 * @param {string} [options.traceFile]
 * @param {boolean} [options.includeMcpcheck=false]
 * @param {boolean} [options.includeSwarmtrace=false]
 * @param {boolean} [options.uploadSarif=false]
 * @returns {string}
 */
export function generateWorkflowYaml(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('options must be a plain object');
  }

  const targetDir = validateSafeOptionValue(options.targetDir ?? '.', 'targetDir');
  const failOn = validateFailOn(options.failOn ?? 'high');
  const toolsFile =
    options.toolsFile !== undefined && options.toolsFile !== null
      ? validateSafeOptionValue(options.toolsFile, 'toolsFile')
      : undefined;
  const traceFile =
    options.traceFile !== undefined && options.traceFile !== null
      ? validateSafeOptionValue(options.traceFile, 'traceFile')
      : undefined;

  const includeMcpcheck = Boolean(options.includeMcpcheck || toolsFile !== undefined);
  const includeSwarmtrace = Boolean(options.includeSwarmtrace || traceFile !== undefined);
  const uploadSarif = Boolean(options.uploadSarif);

  const resolvedToolsFile = includeMcpcheck ? (toolsFile ?? 'tools.json') : undefined;
  const resolvedTraceFile = includeSwarmtrace
    ? (traceFile ?? 'agent-trace.jsonl')
    : undefined;

  const lines = [
    'name: Agent-Ops Security & Eval Gate',
    '',
    'on:',
    '  push:',
    '    branches: [main, master]',
    '  pull_request:',
    '',
    'permissions:',
    '  contents: read',
  ];

  if (uploadSarif) {
    lines.push('  security-events: write');
  }

  lines.push(
    '',
    'jobs:',
    '  agent-ops-gate:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Checkout repository',
    '        uses: actions/checkout@v4',
    '',
    '      - name: AgentGate Security Audit',
    '        uses: randysalars/agentgate-cli@v0.2.4',
    '        with:',
    `          target-dir: ${targetDir}`,
    `          fail-on: ${failOn}`,
    "          github-summary: 'true'",
    '          sarif-file: agentgate.sarif',
  );

  if (uploadSarif) {
    lines.push(
      '',
      '      - name: Upload AgentGate SARIF',
      '        if: always()',
      '        uses: github/codeql-action/upload-sarif@v3',
      '        with:',
      '          sarif_file: agentgate.sarif',
    );
  }

  if (includeMcpcheck) {
    lines.push(
      '',
      '      - name: MCPCheck Schema & Token-Tax Audit',
      '        uses: randysalars/mcpcheck-cli@v0.1.1',
      '        with:',
      `          tools-file: ${resolvedToolsFile}`,
      `          fail-on: ${failOn}`,
      '          export-lock: agentgate.lock.json',
      "          github-summary: 'true'",
    );
  }

  if (includeSwarmtrace) {
    lines.push(
      '',
      '      - name: SwarmTrace Forensics & CI Eval',
      '        uses: randysalars/swarmtrace-cli@v0.1.1',
      '        with:',
      `          trace-file: ${resolvedTraceFile}`,
      '          rules-file: swarmtrace.eval.json',
      `          fail-on: ${failOn}`,
      '          junit-file: swarmtrace-junit.xml',
      "          github-summary: 'true'",
    );
  }

  const yaml = `${lines.join('\n')}\n`;
  if (Buffer.byteLength(yaml, 'utf8') > MAX_OUTPUT_BYTES) {
    throw new Error(`Generated workflow YAML exceeds ${MAX_OUTPUT_BYTES} byte limit`);
  }
  return yaml;
}

/**
 * Generates an AgentGate v1 runtime policy object matching agentgate-cli's schema.
 *
 * @param {object} [options={}]
 * @param {number} [options.maxUsd=5.0]
 * @param {number} [options.maxCalls=100]
 * @param {number} [options.maxConcurrent=4]
 * @param {number} [options.maxConsecutiveRepeats=3]
 * @param {number} [options.defaultCallCostUsd=0.05]
 * @returns {object}
 */
export function generatePolicyJson(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('options must be a plain object');
  }

  const maxUsd =
    options.maxUsd !== undefined ? assertPositiveFinite(options.maxUsd, 'maxUsd') : 5.0;
  const maxCalls =
    options.maxCalls !== undefined ? assertPositiveInt(options.maxCalls, 'maxCalls') : 100;
  const maxConcurrent =
    options.maxConcurrent !== undefined
      ? assertPositiveInt(options.maxConcurrent, 'maxConcurrent')
      : 4;
  const maxConsecutiveRepeats =
    options.maxConsecutiveRepeats !== undefined
      ? assertPositiveInt(options.maxConsecutiveRepeats, 'maxConsecutiveRepeats')
      : 3;
  const defaultCallCostUsd =
    options.defaultCallCostUsd !== undefined
      ? assertNonNegativeFinite(options.defaultCallCostUsd, 'defaultCallCostUsd')
      : 0.05;

  return {
    version: 1,
    budget: {
      maxUsd,
      maxCalls,
      maxConcurrent,
      maxConsecutiveRepeats,
      defaultCallCostUsd,
      toolCosts: {},
    },
    firewall: {
      blockDestructiveCommands: true,
      scanToolArguments: true,
      blockPromptInjection: true,
    },
    tools: {
      allow: [],
      deny: [],
      requireApproval: [],
    },
    commands: {
      allowPatterns: [],
      denyPatterns: [],
    },
    env: {
      stripSensitive: true,
      allowlist: [...DEFAULT_POLICY_ALLOWLIST],
      denyPatterns: [...DEFAULT_POLICY_DENY_PATTERNS],
    },
  };
}

/**
 * Generates a SwarmTrace v1 deterministic CI eval rules object matching DEFAULT_EVAL_RULES.
 *
 * @param {object} [options={}]
 * @returns {object}
 */
export function generateEvalJson(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('options must be a plain object');
  }

  const maxUsd =
    options.maxUsd !== undefined ? assertNonNegativeFinite(options.maxUsd, 'maxUsd') : 5.0;
  const maxTokens =
    options.maxTokens !== undefined
      ? assertNonNegativeFinite(options.maxTokens, 'maxTokens')
      : 500000;
  const minCacheHitRate =
    options.minCacheHitRate !== undefined
      ? assertNonNegativeFinite(options.minCacheHitRate, 'minCacheHitRate', 1)
      : 0.25;
  const maxToolErrors =
    options.maxToolErrors !== undefined
      ? assertNonNegativeFinite(options.maxToolErrors, 'maxToolErrors')
      : 3;
  const maxConsecutiveRepeats =
    options.maxConsecutiveRepeats !== undefined
      ? assertNonNegativeFinite(options.maxConsecutiveRepeats, 'maxConsecutiveRepeats')
      : 3;
  const minScore =
    options.minScore !== undefined
      ? assertNonNegativeFinite(options.minScore, 'minScore', 100)
      : 70;
  const maxDurationMs =
    options.maxDurationMs !== undefined
      ? assertNonNegativeFinite(options.maxDurationMs, 'maxDurationMs')
      : 300000;

  const requiredTools =
    options.requiredTools !== undefined
      ? assertStringArray(options.requiredTools, 'requiredTools')
      : [];
  const forbiddenTools =
    options.forbiddenTools !== undefined
      ? assertStringArray(options.forbiddenTools, 'forbiddenTools')
      : [];

  let requireVerificationAfterEdit = true;
  if (options.requireVerificationAfterEdit !== undefined) {
    if (typeof options.requireVerificationAfterEdit !== 'boolean') {
      throw new Error('Invalid requireVerificationAfterEdit: expected boolean');
    }
    requireVerificationAfterEdit = options.requireVerificationAfterEdit;
  }

  return {
    version: 1,
    maxUsd,
    maxTokens,
    minCacheHitRate,
    maxToolErrors,
    maxConsecutiveRepeats,
    minScore,
    maxDurationMs,
    requiredTools,
    forbiddenTools,
    requireVerificationAfterEdit,
  };
}

/**
 * Generates a Claude Code .claude/settings.json PreToolUse hook snippet
 * invoking AgentGate's deterministic policy firewall.
 *
 * @returns {object}
 */
export function generateClaudeHookSnippet() {
  return {
    hooks: {
      PreToolUse: [
        {
          matcher: '*',
          hooks: [
            {
              type: 'command',
              command: 'npx git+https://github.com/randysalars/agentgate-cli.git check --hook claude',
            },
          ],
        },
      ],
    },
  };
}

/**
 * Generates a verifiable GitHub Actions workflow status badge markdown snippet
 * for .github/workflows/agent-ops-gate.yml (no spoofable static grade badges).
 *
 * @param {string} [repoSlug='<OWNER>/<REPO>']
 * @returns {string}
 */
export function generateWorkflowBadgeSnippet(repoSlug = '<OWNER>/<REPO>') {
  const safeSlug =
    typeof repoSlug === 'string' && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repoSlug)
      ? repoSlug
      : '<OWNER>/<REPO>';
  const workflowUrl = `https://github.com/${safeSlug}/actions/workflows/agent-ops-gate.yml`;
  return `[![Agent-Ops Gate](${workflowUrl}/badge.svg)](${workflowUrl})`;
}
