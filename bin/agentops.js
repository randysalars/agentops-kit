#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatBenchmarkMarkdown,
  formatBenchmarkText,
  runBenchmark,
} from '../src/benchmark.js';
import { detectRepoProfile } from '../src/detect.js';
import {
  MAX_OUTPUT_BYTES,
  generateClaudeHookSnippet,
  generateEvalJson,
  generatePolicyJson,
  generateWorkflowBadgeSnippet,
  generateWorkflowYaml,
} from '../src/generate.js';
import {
  checkSuiteHealth,
  formatHealthMarkdown,
  formatHealthText,
} from '../src/health.js';

const VALUE_FLAGS = new Set(['max-usd', 'fail-on', 'tools-file', 'trace-file', 'dir', 'timeout']);
const BOOLEAN_FLAGS = new Set([
  'dry-run',
  'force',
  'include-mcpcheck',
  'include-swarmtrace',
  'upload-sarif',
  'json',
  'markdown',
  'help',
  'version',
]);

const PACKAGE_JSON_PATH = fileURLToPath(new URL('../package.json', import.meta.url));

function lstatSafe(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function readSafeUtf8(filePath, maxBytes = MAX_OUTPUT_BYTES) {
  const resolved = path.resolve(filePath);
  const stat = fs.lstatSync(resolved);
  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing to read symlink file: ${resolved}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Path is not a regular file: ${resolved}`);
  }
  if (stat.size > maxBytes) {
    throw new Error(`File exceeds maximum size (${maxBytes} bytes): ${resolved}`);
  }

  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(resolved, openFlags);
  try {
    const buf = fs.readFileSync(fd);
    if (buf.length > maxBytes) {
      throw new Error(`File exceeds maximum size (${maxBytes} bytes): ${resolved}`);
    }
    return buf.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function readPackageVersion() {
  const raw = readSafeUtf8(PACKAGE_JSON_PATH, MAX_OUTPUT_BYTES);
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed.version !== 'string') {
    throw new Error('Unable to read version from package.json');
  }
  return parsed.version;
}

function assertBoundedOutput(text, label = 'output') {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_OUTPUT_BYTES) {
    throw new Error(`${label} exceeds 1 MiB (${MAX_OUTPUT_BYTES} bytes) limit`);
  }
  return bytes;
}

function printStdout(text) {
  assertBoundedOutput(text, 'stdout output');
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

function printHelp() {
  const version = readPackageVersion();
  printStdout(
    [
      `agentops-kit v${version} — Unified bootstrap CLI for mcpcheck, agentgate, and swarmtrace`,
      '',
      'Usage:',
      '  agentops detect [dir] [--json]',
      '  agentops init [dir] [options]',
      '  agentops benchmark [--dir <folder>] [--json] [--markdown]',
      '  agentops health [--json] [--markdown] [--timeout <ms>]',
      '  agentops --help | --version',
      '',
      'Init Options:',
      '  --dry-run                  Preview files that would be created without writing',
      '  --force                    Overwrite existing generated files (never symlinks)',
      '  --max-usd <n>              Budget cap in USD for policy and eval rules (default: 5)',
      '  --fail-on <severity>       critical | high | medium | low | none (default: high)',
      '  --tools-file <path>        Path to MCP tools/list manifest (enables mcpcheck gate)',
      '  --trace-file <path>        Path to agent trace JSONL file (enables swarmtrace gate)',
      '  --include-mcpcheck         Include mcpcheck-cli gate in workflow',
      '  --include-swarmtrace       Include swarmtrace-cli gate in workflow',
      '  --upload-sarif             Enable security-events: write and SARIF upload step',
      '',
      'Benchmark & Health Options:',
      '  --dir <folder>             Directory of custom MCP JSON manifests to benchmark',
      '  --timeout <ms>             HTTP request timeout in ms for health checks (default: 10000)',
      '  --json                     Output structured JSON',
      '  --markdown                 Output GitHub-Flavored Markdown table',
      '  -h, --help                 Show this help message',
      '  -v, --version              Show CLI version',
    ].join('\n'),
  );
}

function parseCliArgs(argv) {
  const flags = {};
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '-h') {
      flags.help = true;
      continue;
    }
    if (arg === '-v') {
      flags.version = true;
      continue;
    }
    if (arg === '--') {
      for (let j = i + 1; j < argv.length; j++) {
        positionals.push(argv[j]);
      }
      break;
    }

    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        if (VALUE_FLAGS.has(key)) {
          if (val.length === 0) {
            throw new Error(`Flag --${key} requires a non-empty value`);
          }
          flags[key] = val;
        } else if (BOOLEAN_FLAGS.has(key)) {
          if (val === 'true') {
            flags[key] = true;
          } else if (val === 'false') {
            flags[key] = false;
          } else {
            throw new Error(`Boolean flag --${key} does not accept value "${val}"`);
          }
        } else {
          throw new Error(`Unknown flag: --${key}`);
        }
        continue;
      }

      const key = arg.slice(2);
      if (VALUE_FLAGS.has(key)) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          throw new Error(`Flag --${key} requires a value`);
        }
        flags[key] = next;
        i += 1;
      } else if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
      } else {
        throw new Error(`Unknown flag: --${key}`);
      }
      continue;
    }

    if (arg.startsWith('-') && arg.length > 1) {
      throw new Error(`Unknown flag: ${arg}`);
    }

    positionals.push(arg);
  }

  return { flags, positionals };
}

function verifyParentPathSafe(rootDir, relFilePath, createMissing) {
  const relDir = path.posix.dirname(relFilePath);
  if (relDir === '.' || relDir === '') {
    return;
  }
  const segments = relDir.split('/').filter(Boolean);
  let current = rootDir;
  for (const segment of segments) {
    current = path.join(current, segment);
    const stat = lstatSafe(current);
    if (stat) {
      if (stat.isSymbolicLink()) {
        throw new Error(`Refusing to traverse symlink directory: ${current}`);
      }
      if (!stat.isDirectory()) {
        throw new Error(`Expected directory but found non-directory: ${current}`);
      }
    } else if (createMissing) {
      fs.mkdirSync(current);
    }
  }
}

function preflightTargetFile(rootDir, relFilePath, content, force) {
  const bytes = assertBoundedOutput(content, relFilePath);
  verifyParentPathSafe(rootDir, relFilePath, false);

  const absPath = path.join(rootDir, relFilePath);
  const stat = lstatSafe(absPath);
  if (stat) {
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to write to symlink: ${absPath}`);
    }
    if (!stat.isFile()) {
      throw new Error(`Target path exists and is not a regular file: ${absPath}`);
    }
    if (!force) {
      throw new Error(`Refusing to overwrite existing file without --force: ${relFilePath}`);
    }
  }

  return {
    relPath: relFilePath,
    absPath,
    bytes,
    exists: Boolean(stat),
  };
}

function writeFileNoFollow(rootDir, relFilePath, content, force) {
  assertBoundedOutput(content, relFilePath);
  verifyParentPathSafe(rootDir, relFilePath, true);

  const absPath = path.join(rootDir, relFilePath);
  const stat = lstatSafe(absPath);
  if (stat && stat.isSymbolicLink()) {
    throw new Error(`Refusing to write to symlink: ${absPath}`);
  }

  const openFlags =
    fs.constants.O_WRONLY |
    fs.constants.O_CREAT |
    (force ? fs.constants.O_TRUNC : fs.constants.O_EXCL) |
    (fs.constants.O_NOFOLLOW || 0);

  const fd = fs.openSync(absPath, openFlags, 0o644);
  try {
    fs.writeFileSync(fd, content, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function formatDetectSummary(profile) {
  const lines = [
    `Repository: ${profile.targetDir}`,
    `Git: ${profile.hasGit ? 'yes' : 'no'} | Workflows: ${profile.hasGithubWorkflows ? 'yes' : 'no'} | Node: ${profile.hasPackageJson ? 'yes' : 'no'} | Python: ${profile.hasPyproject ? 'yes' : 'no'} | Go: ${profile.hasGoMod ? 'yes' : 'no'}`,
    `MCP configs (${profile.mcpConfigs.length}): ${profile.mcpConfigs.join(', ') || 'none'}`,
    `Tool manifests (${profile.toolManifests.length}): ${profile.toolManifests.join(', ') || 'none'}`,
    `Trace files (${profile.traceFiles.length}): ${profile.traceFiles.join(', ') || 'none'}`,
    `Instruction docs (${profile.instructionFiles.length}): ${profile.instructionFiles.join(', ') || 'none'}`,
    `Recommended gates: agentgate=${profile.recommendedGates.agentgate}, mcpcheck=${profile.recommendedGates.mcpcheck}, swarmtrace=${profile.recommendedGates.swarmtrace}`,
  ];
  return lines.join('\n');
}

function handleDetect(positionals, flags) {
  const targetDir = positionals[1] || '.';
  const profile = detectRepoProfile(targetDir);
  if (flags.json) {
    printStdout(JSON.stringify(profile, null, 2));
  } else {
    printStdout(formatDetectSummary(profile));
  }
}

function handleInit(positionals, flags) {
  const targetDir = positionals[1] || '.';
  const profile = detectRepoProfile(targetDir);

  let maxUsd = 5.0;
  if (flags['max-usd'] !== undefined) {
    maxUsd = Number(flags['max-usd']);
    if (!Number.isFinite(maxUsd) || maxUsd <= 0) {
      throw new Error(`Invalid --max-usd "${flags['max-usd']}": expected a positive finite number`);
    }
  }

  const failOn = flags['fail-on'] ?? 'high';
  const toolsFile = flags['tools-file'] ?? profile.toolManifests[0];
  const traceFile = flags['trace-file'] ?? profile.traceFiles[0];
  const includeMcpcheck = Boolean(flags['include-mcpcheck'] || toolsFile);
  const includeSwarmtrace = Boolean(flags['include-swarmtrace'] || traceFile);
  const uploadSarif = Boolean(flags['upload-sarif']);
  const dryRun = Boolean(flags['dry-run']);
  const force = Boolean(flags.force);

  const workflowYaml = generateWorkflowYaml({
    targetDir: '.',
    failOn,
    toolsFile,
    traceFile,
    includeMcpcheck,
    includeSwarmtrace,
    uploadSarif,
  });

  const policyJson = `${JSON.stringify(generatePolicyJson({ maxUsd }), null, 2)}\n`;
  const evalJson = `${JSON.stringify(generateEvalJson({ maxUsd }), null, 2)}\n`;
  const claudeHookSnippet = generateClaudeHookSnippet();
  const workflowBadgeSnippet = generateWorkflowBadgeSnippet();

  const plannedFiles = [
    { relPath: '.github/workflows/agent-ops-gate.yml', content: workflowYaml },
    { relPath: 'agentgate.policy.json', content: policyJson },
    { relPath: 'swarmtrace.eval.json', content: evalJson },
  ];

  const checks = plannedFiles.map((item) => {
    if (dryRun) {
      const bytes = assertBoundedOutput(item.content, item.relPath);
      verifyParentPathSafe(profile.targetDir, item.relPath, false);
      const stat = lstatSafe(path.join(profile.targetDir, item.relPath));
      if (stat && stat.isSymbolicLink()) {
        throw new Error(`Refusing to target symlink: ${item.relPath}`);
      }
      return {
        path: item.relPath,
        bytes,
        exists: Boolean(stat),
        action: stat ? (force ? 'overwrite' : 'conflict') : 'create',
      };
    }

    const info = preflightTargetFile(profile.targetDir, item.relPath, item.content, force);
    return {
      path: info.relPath,
      bytes: info.bytes,
      exists: info.exists,
      action: info.exists ? 'overwrite' : 'create',
    };
  });

  if (!dryRun) {
    for (const item of plannedFiles) {
      writeFileNoFollow(profile.targetDir, item.relPath, item.content, force);
    }
  }

  if (flags.json) {
    printStdout(
      JSON.stringify(
        {
          dryRun,
          targetDir: profile.targetDir,
          files: checks,
          written: dryRun ? [] : checks.map((c) => c.path),
          gates: {
            agentgate: true,
            mcpcheck: includeMcpcheck,
            swarmtrace: includeSwarmtrace,
          },
          claudeHookSnippet,
          workflowBadgeSnippet,
        },
        null,
        2,
      ),
    );
    return;
  }

  const header = dryRun
    ? `Dry run for ${profile.targetDir} (no files written):`
    : `Initialized Agent-Ops suite in ${profile.targetDir}:`;
  const lines = [header];
  for (const c of checks) {
    lines.push(`  - ${c.path} (${c.bytes} bytes, ${c.action})`);
  }
  if (dryRun) {
    lines.push('Re-run without --dry-run to write these files.');
  } else {
    lines.push(
      'Verifiable GitHub Actions README badge (replace <OWNER>/<REPO>):',
      `  ${workflowBadgeSnippet}`,
      'Optional Claude Code PreToolUse hook (.claude/settings.json):',
      JSON.stringify(claudeHookSnippet, null, 2),
    );
  }
  printStdout(lines.join('\n'));
}

function handleBenchmark(positionals, flags) {
  const dir = flags.dir !== undefined ? flags.dir : positionals[1] ?? null;
  const report = runBenchmark({ dir });
  if (flags.json) {
    printStdout(JSON.stringify(report, null, 2));
  } else if (flags.markdown) {
    printStdout(formatBenchmarkMarkdown(report));
  } else {
    printStdout(formatBenchmarkText(report));
  }
}

async function handleHealth(flags) {
  let timeoutMs = 10000;
  if (flags.timeout !== undefined) {
    timeoutMs = Number(flags.timeout);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error(
        `Invalid --timeout "${flags.timeout}": expected a positive finite number`,
      );
    }
  }

  const report = await checkSuiteHealth({ timeoutMs });
  if (flags.json) {
    printStdout(JSON.stringify(report, null, 2));
  } else if (flags.markdown) {
    printStdout(formatHealthMarkdown(report));
  } else {
    printStdout(formatHealthText(report));
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

async function main() {
  const { flags, positionals } = parseCliArgs(process.argv.slice(2));

  if (flags.version) {
    printStdout(readPackageVersion());
    return;
  }

  if (flags.help || positionals.length === 0) {
    printHelp();
    return;
  }

  const command = positionals[0];
  if (command === 'detect') {
    handleDetect(positionals, flags);
  } else if (command === 'init') {
    handleInit(positionals, flags);
  } else if (command === 'benchmark') {
    handleBenchmark(positionals, flags);
  } else if (command === 'health') {
    await handleHealth(flags);
  } else {
    throw new Error(`Unknown command "${command}". Run "agentops --help" for usage.`);
  }
}

main().catch((err) => {
  process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
