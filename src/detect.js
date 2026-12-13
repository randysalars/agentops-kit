/**
 * Agent-Ops Kit offline, symlink-safe repository profile detector.
 * Pure Node.js ESM (>=20), zero external dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';

export const MAX_WALK_FILES = 1000;
export const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.wrangler',
  'build',
  'coverage',
]);

const MCP_CONFIG_BASENAMES = new Set([
  '.mcp.json',
  'mcp.json',
  'claude_desktop_config.json',
]);

const INSTRUCTION_BASENAMES = new Set(['AGENTS.md', 'CLAUDE.md']);

function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

function lstatSafe(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

/**
 * Safely inspects a repository directory without following symlinks and returns
 * detected agent/MCP configs, tool manifests, trace files, instruction docs,
 * and recommended Agent-Ops CI gates.
 *
 * @param {string} [targetDir='.']
 * @returns {{
 *   targetDir: string,
 *   hasGit: boolean,
 *   hasPackageJson: boolean,
 *   hasPyproject: boolean,
 *   hasGoMod: boolean,
 *   hasGithubWorkflows: boolean,
 *   mcpConfigs: string[],
 *   toolManifests: string[],
 *   traceFiles: string[],
 *   instructionFiles: string[],
 *   recommendedGates: { agentgate: boolean, mcpcheck: boolean, swarmtrace: boolean }
 * }}
 */
export function detectRepoProfile(targetDir = '.') {
  if (typeof targetDir !== 'string' || targetDir.trim().length === 0) {
    throw new Error('targetDir must be a non-empty directory path');
  }

  const resolvedDir = path.resolve(targetDir);
  const rootStat = fs.lstatSync(resolvedDir);
  if (rootStat.isSymbolicLink()) {
    throw new Error(`Refusing to inspect symlink target directory: ${resolvedDir}`);
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`Target path is not a directory: ${resolvedDir}`);
  }

  const gitStat = lstatSafe(path.join(resolvedDir, '.git'));
  const hasGit = Boolean(
    gitStat && !gitStat.isSymbolicLink() && (gitStat.isDirectory() || gitStat.isFile()),
  );

  let hasPackageJson = false;
  let hasPyproject = false;
  let hasGoMod = false;
  let hasGithubWorkflows = false;

  const mcpConfigs = [];
  const toolManifests = [];
  const traceFiles = [];
  const instructionFiles = [];

  let visitedFiles = 0;
  const queue = [resolvedDir];
  let queueIdx = 0;

  while (queueIdx < queue.length && visitedFiles < MAX_WALK_FILES) {
    const currentDir = queue[queueIdx++];
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (visitedFiles >= MAX_WALK_FILES) {
        break;
      }

      const entryName = entry.name;
      if (entry.isSymbolicLink()) {
        continue;
      }

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entryName)) {
          continue;
        }
        queue.push(path.join(currentDir, entryName));
        continue;
      }

      const fullPath = path.join(currentDir, entryName);
      if (!entry.isFile()) {
        if (SKIP_DIRS.has(entryName)) {
          continue;
        }
        const stat = lstatSafe(fullPath);
        if (!stat || stat.isSymbolicLink()) {
          continue;
        }
        if (stat.isDirectory()) {
          queue.push(fullPath);
          continue;
        }
        if (!stat.isFile()) {
          continue;
        }
      }

      visitedFiles += 1;

      const relPosix = toPosix(path.relative(resolvedDir, fullPath));
      const base = path.posix.basename(relPosix);
      const lowerBase = base.toLowerCase();

      if (relPosix === 'package.json') {
        hasPackageJson = true;
      } else if (relPosix === 'pyproject.toml') {
        hasPyproject = true;
      } else if (relPosix === 'go.mod') {
        hasGoMod = true;
      }

      if (
        relPosix.startsWith('.github/workflows/') &&
        (lowerBase.endsWith('.yml') || lowerBase.endsWith('.yaml'))
      ) {
        hasGithubWorkflows = true;
      }

      if (
        MCP_CONFIG_BASENAMES.has(base) ||
        relPosix === '.claude/settings.json' ||
        relPosix.endsWith('/.claude/settings.json')
      ) {
        mcpConfigs.push(relPosix);
      }

      if (lowerBase.endsWith('.json') && lowerBase.includes('tools')) {
        toolManifests.push(relPosix);
      }

      if (lowerBase.endsWith('.jsonl') && lowerBase.includes('trace')) {
        traceFiles.push(relPosix);
      }

      if (INSTRUCTION_BASENAMES.has(base)) {
        instructionFiles.push(relPosix);
      }
    }
  }

  mcpConfigs.sort();
  toolManifests.sort();
  traceFiles.sort();
  instructionFiles.sort();

  return {
    targetDir: resolvedDir,
    hasGit,
    hasPackageJson,
    hasPyproject,
    hasGoMod,
    hasGithubWorkflows,
    mcpConfigs,
    toolManifests,
    traceFiles,
    instructionFiles,
    recommendedGates: {
      agentgate: true,
      mcpcheck: toolManifests.length > 0 || mcpConfigs.length > 0,
      swarmtrace: traceFiles.length > 0,
    },
  };
}
