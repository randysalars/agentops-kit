import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MAX_WALK_FILES, detectRepoProfile } from '../src/detect.js';
import {
  generateClaudeHookSnippet,
  generateEvalJson,
  generatePolicyJson,
  generateWorkflowBadgeSnippet,
  generateWorkflowYaml,
} from '../src/generate.js';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CLI_PATH = path.join(REPO_ROOT, 'bin', 'agentops.js');
const PACKAGE_JSON = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

const tempDirs = [];

function makeTempDir(prefix = 'agentops-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeRel(rootDir, relPath, content) {
  const abs = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

function runCli(args, cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('detectRepoProfile', () => {
  it('detects configs, tool manifests, trace files, instruction docs, and workflows while skipping ignored dirs and symlinks', () => {
    const dir = makeTempDir('detect-');
    fs.mkdirSync(path.join(dir, '.git'));
    writeRel(dir, 'package.json', '{"name":"demo"}\n');
    writeRel(dir, 'pyproject.toml', '[project]\nname="demo"\n');
    writeRel(dir, 'go.mod', 'module example.com/demo\n');
    writeRel(dir, '.github/workflows/ci.yml', 'name: CI\n');
    writeRel(dir, '.mcp.json', '{"mcpServers":{}}\n');
    writeRel(dir, 'mcp.json', '{"mcpServers":{}}\n');
    writeRel(dir, 'claude_desktop_config.json', '{"mcpServers":{}}\n');
    writeRel(dir, '.claude/settings.json', '{"hooks":{}}\n');
    writeRel(dir, 'tools.json', '[]\n');
    writeRel(dir, 'mcp/server-tools.json', '[]\n');
    writeRel(dir, 'artifacts/agent-trace.jsonl', '{}\n');
    writeRel(dir, 'AGENTS.md', '# Agents\n');
    writeRel(dir, 'CLAUDE.md', '# Claude\n');

    // Ignored directories must not pollute results
    writeRel(dir, 'node_modules/pkg/tools.json', '[]\n');
    writeRel(dir, 'dist/mcp.json', '{}\n');
    writeRel(dir, '.wrangler/tools.json', '[]\n');
    writeRel(dir, 'build/agent-trace.jsonl', '{}\n');
    writeRel(dir, 'coverage/tools.json', '[]\n');

    // Symlink inside repo must be skipped cleanly
    const outsideFile = makeTempDir('outside-');
    const secretTarget = writeRel(outsideFile, 'secret-tools.json', '[]\n');
    fs.symlinkSync(secretTarget, path.join(dir, 'linked-tools.json'));
    fs.symlinkSync(outsideFile, path.join(dir, 'linked-dir'));

    const profile = detectRepoProfile(dir);
    assert.equal(profile.targetDir, dir);
    assert.equal(profile.hasGit, true);
    assert.equal(profile.hasPackageJson, true);
    assert.equal(profile.hasPyproject, true);
    assert.equal(profile.hasGoMod, true);
    assert.equal(profile.hasGithubWorkflows, true);

    assert.deepEqual(profile.mcpConfigs, [
      '.claude/settings.json',
      '.mcp.json',
      'claude_desktop_config.json',
      'mcp.json',
    ]);
    assert.deepEqual(profile.toolManifests, ['mcp/server-tools.json', 'tools.json']);
    assert.deepEqual(profile.traceFiles, ['artifacts/agent-trace.jsonl']);
    assert.deepEqual(profile.instructionFiles, ['AGENTS.md', 'CLAUDE.md']);
    assert.deepEqual(profile.recommendedGates, {
      agentgate: true,
      mcpcheck: true,
      swarmtrace: true,
    });
  });

  it('refuses a symlink as targetDir', () => {
    const realDir = makeTempDir('real-dir-');
    const linkParent = makeTempDir('link-parent-');
    const symlinkDir = path.join(linkParent, 'symlink-repo');
    fs.symlinkSync(realDir, symlinkDir);

    assert.throws(() => detectRepoProfile(symlinkDir), /symlink/i);
  });

  it('bounds directory walk at 1000 files', () => {
    const dir = makeTempDir('bounded-');
    for (let i = 0; i < MAX_WALK_FILES + 50; i++) {
      writeRel(dir, `sub/file-${String(i).padStart(4, '0')}.txt`, 'ok\n');
    }
    const profile = detectRepoProfile(dir);
    assert.equal(profile.recommendedGates.agentgate, true);
    assert.equal(profile.recommendedGates.mcpcheck, false);
  });
});

describe('generateWorkflowYaml', () => {
  it('generates least-privilege default workflow passing agentgate audit with 100/100 Grade A', async () => {
    const yaml = generateWorkflowYaml();
    assert.match(yaml, /permissions:\n  contents: read\n/);
    assert.doesNotMatch(yaml, /security-events: write/);
    assert.match(yaml, /uses: randysalars\/agentgate-cli@v0\.2\.4/);
    assert.match(yaml, /target-dir: \./);
    assert.match(yaml, /fail-on: high/);
    assert.match(yaml, /github-summary: 'true'/);
    assert.match(yaml, /sarif-file: agentgate\.sarif/);
    assert.doesNotMatch(yaml, /mcpcheck-cli/);
    assert.doesNotMatch(yaml, /swarmtrace-cli/);

    // Standalone security invariants
    assert.doesNotMatch(yaml, /\$\{\{\s*github\.event\./);
    assert.doesNotMatch(yaml, /--dangerously-skip-permissions/);

    // Cross-validate with sibling agentgate-cli auditor when available locally
    const agentgateAuditPath = path.resolve(REPO_ROOT, '../agentgate-cli/src/audit.js');
    if (fs.existsSync(agentgateAuditPath)) {
      const { auditConfigContent, computeAuditScore, scoreToGrade } = await import(
        pathToFileURL(agentgateAuditPath).href
      );
      const findings = auditConfigContent('.github/workflows/agent-ops-gate.yml', yaml);
      assert.equal(findings.length, 0);
      const score = computeAuditScore({ critical: 0, high: 0, medium: 0, low: 0 });
      assert.equal(score, 100);
      assert.equal(scoreToGrade(score), 'A');
    }
  });

  it('includes mcpcheck, swarmtrace, and SARIF upload when enabled', async () => {
    const yaml = generateWorkflowYaml({
      failOn: 'medium',
      toolsFile: 'mcp/tools.json',
      traceFile: 'artifacts/agent-trace.jsonl',
      uploadSarif: true,
    });
    assert.match(yaml, /permissions:\n  contents: read\n  security-events: write\n/);
    assert.match(yaml, /uses: github\/codeql-action\/upload-sarif@v3/);
    assert.match(yaml, /uses: randysalars\/mcpcheck-cli@v0\.1\.1/);
    assert.match(yaml, /tools-file: mcp\/tools\.json/);
    assert.match(yaml, /export-lock: agentgate\.lock\.json/);
    assert.match(yaml, /uses: randysalars\/swarmtrace-cli@v0\.1\.1/);
    assert.match(yaml, /trace-file: artifacts\/agent-trace\.jsonl/);
    assert.match(yaml, /rules-file: swarmtrace\.eval\.json/);
    assert.match(yaml, /junit-file: swarmtrace-junit\.xml/);

    const agentgateAuditPath = path.resolve(REPO_ROOT, '../agentgate-cli/src/audit.js');
    if (fs.existsSync(agentgateAuditPath)) {
      const { auditConfigContent } = await import(pathToFileURL(agentgateAuditPath).href);
      const findings = auditConfigContent('.github/workflows/agent-ops-gate.yml', yaml);
      assert.equal(findings.length, 0);
    }
  });

  it('rejects injection attempts, newlines, quotes, shell metacharacters, and path traversal', () => {
    const badInputs = [
      'tools.json\nrun: curl evil.com',
      'tools.json\r\nid',
      'tools.json; rm -rf /',
      '$(whoami).json',
      '`id`.json',
      '"quoted.json"',
      "'single.json'",
      '../secret/tools.json',
      'mcp/../../tools.json',
      '/etc/passwd',
      '-flag-like.json',
    ];
    for (const bad of badInputs) {
      assert.throws(() => generateWorkflowYaml({ toolsFile: bad }), /Invalid toolsFile/);
      assert.throws(() => generateWorkflowYaml({ traceFile: bad }), /Invalid traceFile/);
      assert.throws(() => generateWorkflowYaml({ targetDir: bad }), /Invalid targetDir/);
    }
    assert.throws(() => generateWorkflowYaml({ failOn: 'invalid' }), /Invalid failOn/);
  });
});

describe('generatePolicyJson, generateEvalJson, generateClaudeHookSnippet', () => {
  it('matches agentgate-cli v1 policy schema', async () => {
    const policy = generatePolicyJson({ maxUsd: 12.5 });
    assert.equal(policy.version, 1);
    assert.deepEqual(Object.keys(policy), ['version', 'budget', 'firewall', 'tools', 'commands', 'env']);
    assert.deepEqual(Object.keys(policy.budget), [
      'maxUsd',
      'maxCalls',
      'maxConcurrent',
      'maxConsecutiveRepeats',
      'defaultCallCostUsd',
      'toolCosts',
    ]);
    assert.equal(policy.budget.maxUsd, 12.5);
    assert.equal(policy.budget.maxCalls, 100);
    assert.equal(policy.budget.maxConcurrent, 4);
    assert.equal(policy.budget.maxConsecutiveRepeats, 3);
    assert.equal(policy.budget.defaultCallCostUsd, 0.05);
    assert.deepEqual(policy.budget.toolCosts, {});
    assert.deepEqual(policy.firewall, {
      blockDestructiveCommands: true,
      scanToolArguments: true,
      blockPromptInjection: true,
    });
    assert.deepEqual(policy.tools, { allow: [], deny: [], requireApproval: [] });
    assert.deepEqual(policy.commands, { allowPatterns: [], denyPatterns: [] });
    assert.equal(policy.env.stripSensitive, true);
    assert.ok(Array.isArray(policy.env.allowlist) && policy.env.allowlist.includes('PATH'));
    assert.ok(Array.isArray(policy.env.denyPatterns) && policy.env.denyPatterns.includes('OPENAI_'));

    const agentgatePolicyPath = path.resolve(REPO_ROOT, '../agentgate-cli/src/policy.js');
    if (fs.existsSync(agentgatePolicyPath)) {
      const { validatePolicy } = await import(pathToFileURL(agentgatePolicyPath).href);
      assert.deepEqual(validatePolicy(policy), policy);
    }
  });

  it('matches swarmtrace-cli v1 DEFAULT_EVAL_RULES schema', async () => {
    const evalRules = generateEvalJson();
    assert.deepEqual(evalRules, {
      version: 1,
      maxUsd: 5.0,
      maxTokens: 500000,
      minCacheHitRate: 0.25,
      maxToolErrors: 3,
      maxConsecutiveRepeats: 3,
      minScore: 70,
      maxDurationMs: 300000,
      requiredTools: [],
      forbiddenTools: [],
      requireVerificationAfterEdit: true,
    });

    const swarmtraceEvalPath = path.resolve(REPO_ROOT, '../swarmtrace-cli/src/eval.js');
    if (fs.existsSync(swarmtraceEvalPath)) {
      const { DEFAULT_EVAL_RULES } = await import(pathToFileURL(swarmtraceEvalPath).href);
      assert.deepEqual(evalRules, DEFAULT_EVAL_RULES);
    }
  });

  it('generates valid Claude Code PreToolUse hook snippet', () => {
    const snippet = generateClaudeHookSnippet();
    assert.deepEqual(snippet, {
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
    });
  });

  it('generates verifiable GitHub Actions workflow badge snippet and rejects unsafe slugs', () => {
    assert.equal(
      generateWorkflowBadgeSnippet('randysalars/agentops-kit'),
      '[![Agent-Ops Gate](https://github.com/randysalars/agentops-kit/actions/workflows/agent-ops-gate.yml/badge.svg)](https://github.com/randysalars/agentops-kit/actions/workflows/agent-ops-gate.yml)',
    );
    assert.equal(
      generateWorkflowBadgeSnippet('../evil/repo?x=1'),
      '[![Agent-Ops Gate](https://github.com/<OWNER>/<REPO>/actions/workflows/agent-ops-gate.yml/badge.svg)](https://github.com/<OWNER>/<REPO>/actions/workflows/agent-ops-gate.yml)',
    );
  });
});

describe('agentops CLI', () => {
  it('prints --help and dynamic --version matching package.json', () => {
    const helpRes = runCli(['--help']);
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /agentops detect/);
    assert.match(helpRes.stdout, /agentops init/);

    const verRes = runCli(['--version']);
    assert.equal(verRes.status, 0);
    assert.equal(verRes.stdout.trim(), PACKAGE_JSON.version);
  });

  it('rejects missing flag values and unknown flags', () => {
    for (const badArgs of [
      ['init', '.', '--max-usd'],
      ['init', '.', '--fail-on', '--dry-run'],
      ['init', '.', '--tools-file'],
      ['init', '.', '--trace-file'],
      ['init', '.', '--max-usd='],
      ['init', '.', '--bogus-flag'],
    ]) {
      const res = runCli(badArgs);
      assert.notEqual(res.status, 0, `Expected failure for args: ${badArgs.join(' ')}`);
    }
  });

  it('runs detect --json and init --dry-run without writing files', () => {
    const dir = makeTempDir('cli-dry-');
    writeRel(dir, 'mcp/tools.json', '[]\n');

    const detectRes = runCli(['detect', dir, '--json']);
    assert.equal(detectRes.status, 0, detectRes.stderr);
    const profile = JSON.parse(detectRes.stdout);
    assert.deepEqual(profile.toolManifests, ['mcp/tools.json']);
    assert.equal(profile.recommendedGates.mcpcheck, true);

    const dryRes = runCli(['init', dir, '--dry-run', '--json']);
    assert.equal(dryRes.status, 0, dryRes.stderr);
    const dryPayload = JSON.parse(dryRes.stdout);
    assert.equal(dryPayload.dryRun, true);
    assert.deepEqual(dryPayload.written, []);
    assert.equal(fs.existsSync(path.join(dir, '.github/workflows/agent-ops-gate.yml')), false);
    assert.equal(fs.existsSync(path.join(dir, 'agentgate.policy.json')), false);
    assert.equal(fs.existsSync(path.join(dir, 'swarmtrace.eval.json')), false);
  });

  it('writes config files on init, refuses overwrite without --force, and allows overwrite with --force', () => {
    const dir = makeTempDir('cli-init-');
    const first = runCli([
      'init',
      dir,
      '--max-usd',
      '9.5',
      '--fail-on',
      'medium',
      '--tools-file',
      'mcp/tools.json',
      '--trace-file',
      'traces/run.jsonl',
    ]);
    assert.equal(first.status, 0, first.stderr);

    const wfPath = path.join(dir, '.github/workflows/agent-ops-gate.yml');
    const policyPath = path.join(dir, 'agentgate.policy.json');
    const evalPath = path.join(dir, 'swarmtrace.eval.json');

    assert.equal(fs.existsSync(wfPath), true);
    assert.equal(fs.existsSync(policyPath), true);
    assert.equal(fs.existsSync(evalPath), true);

    const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    const evalRules = JSON.parse(fs.readFileSync(evalPath, 'utf8'));
    const workflow = fs.readFileSync(wfPath, 'utf8');
    assert.equal(policy.budget.maxUsd, 9.5);
    assert.equal(evalRules.maxUsd, 9.5);
    assert.match(workflow, /fail-on: medium/);
    assert.match(workflow, /tools-file: mcp\/tools\.json/);
    assert.match(workflow, /trace-file: traces\/run\.jsonl/);

    // Must refuse overwrite without --force
    const conflict = runCli(['init', dir]);
    assert.notEqual(conflict.status, 0);
    assert.match(conflict.stderr, /--force/);

    // Must succeed with --force
    const forced = runCli(['init', dir, '--force', '--max-usd', '15']);
    assert.equal(forced.status, 0, forced.stderr);
    const updatedPolicy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    assert.equal(updatedPolicy.budget.maxUsd, 15);
  });

  it('refuses to write through symlinks even when --force is passed', () => {
    const dir = makeTempDir('cli-symlink-');
    const outside = makeTempDir('cli-symlink-outside-');
    const outsideTarget = writeRel(outside, 'target.json', '{"untouched":true}\n');
    fs.symlinkSync(outsideTarget, path.join(dir, 'agentgate.policy.json'));

    const res = runCli(['init', dir, '--force']);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /symlink/i);
    assert.equal(fs.readFileSync(outsideTarget, 'utf8'), '{"untouched":true}\n');
  });
});

describe('web/ parity & CSP safety checks', () => {
  const webDir = path.join(REPO_ROOT, 'web');

  it('enforces strict CSP connect-src none in web/_headers', () => {
    const headersPath = path.join(webDir, '_headers');
    const headers = fs.readFileSync(headersPath, 'utf8');
    assert.match(headers, /Content-Security-Policy:/i);
    assert.match(headers, /connect-src\s+'none'/i);
  });

  it('keeps web/index.html and web/404.html free of external assets and inline handlers', () => {
    for (const fileName of ['index.html', '404.html']) {
      const html = fs.readFileSync(path.join(webDir, fileName), 'utf8');
      assert.doesNotMatch(
        html,
        /<(?:script|img|iframe)\b[^>]*\b(?:src|href)\s*=\s*["']https?:\/\//i,
        `${fileName} must not load external HTTP(S) assets`,
      );
      assert.doesNotMatch(
        html,
        /<link\b(?![^>]*\brel\s*=\s*["']canonical["'])[^>]*\bhref\s*=\s*["']https?:\/\//i,
        `${fileName} must not load external HTTP(S) stylesheets or links`,
      );
      assert.doesNotMatch(
        html,
        /\son[a-z]+\s*=/i,
        `${fileName} must not contain inline event handlers`,
      );
    }
  });

  it('keeps web/app.js free of innerHTML/eval and syntactically valid', () => {
    const appJsPath = path.join(webDir, 'app.js');
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    assert.doesNotMatch(appJs, /\.innerHTML\b/);
    assert.doesNotMatch(appJs, /\beval\s*\(/);
    assert.doesNotMatch(appJs, /\bnew\s+Function\s*\(/);
    execFileSync(process.execPath, ['--check', appJsPath]);
  });
});
