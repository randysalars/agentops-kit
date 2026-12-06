/**
 * Agent-Ops Kit MCP Server Benchmark Engine.
 * Evaluates MCP tool manifests for 3-model schema compatibility (Claude, OpenAI Strict, Gemini),
 * context token tax, and deterministic auto-fix recovery scores.
 * Pure Node.js ESM (>=20), zero external dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BENCHMARK_FIXTURES_PATH = fileURLToPath(
  new URL('../data/mcp-benchmark-fixtures.json', import.meta.url),
);

export const MAX_MANIFEST_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_MANIFESTS_PER_DIR = 200;

const TOOL_NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.wrangler',
  'build',
  'coverage',
]);

const OPENAI_STRICT_UNSUPPORTED = new Set(['oneOf', 'not', '$ref', 'patternProperties']);
const GEMINI_UNSUPPORTED = new Set([
  '$schema',
  '$defs',
  'definitions',
  '$ref',
  'const',
  'patternProperties',
]);

const PRICING_PER_MILLION_USD = Object.freeze({
  opus: 15,
  sonnet: 3,
  flash: 0.15,
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function lstatSafe(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

function readSafeUtf8(filePath, maxBytes = MAX_MANIFEST_BYTES) {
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

function deepCloneJson(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepCloneJson(item));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = deepCloneJson(v);
  }
  return out;
}

function scoreToGrade(score) {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

function computeCostsPer1kSessions(totalTokens) {
  // 1,000 sessions * 20 turns/session = 20,000 turns
  const tokensPer1kSessions = totalTokens * 20 * 1000;
  const millions = tokensPer1kSessions / 1_000_000;
  return {
    opus: Number((millions * PRICING_PER_MILLION_USD.opus).toFixed(2)),
    sonnet: Number((millions * PRICING_PER_MILLION_USD.sonnet).toFixed(2)),
    flash: Number((millions * PRICING_PER_MILLION_USD.flash).toFixed(2)),
  };
}

/**
 * Loads and validates the built-in or custom benchmark fixtures JSON file.
 * Refuses symlinks and files exceeding 10 MiB.
 *
 * @param {string} [filePath=DEFAULT_BENCHMARK_FIXTURES_PATH]
 * @returns {{ schemaVersion: number, label: string, archetypes: Array<object> }}
 */
export function loadBenchmarkFixtures(filePath = DEFAULT_BENCHMARK_FIXTURES_PATH) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error('fixturesPath must be a non-empty file path');
  }
  const raw = readSafeUtf8(filePath, MAX_MANIFEST_BYTES);
  const parsed = JSON.parse(raw);
  if (!isPlainObject(parsed) || !Array.isArray(parsed.archetypes)) {
    throw new Error(`Invalid benchmark fixtures format in ${filePath}: expected { archetypes: [] }`);
  }
  return {
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
    label:
      typeof parsed.label === 'string' && parsed.label.trim().length > 0
        ? parsed.label.trim()
        : 'MCP Benchmark Fixtures',
    archetypes: parsed.archetypes,
  };
}

function normalizeManifestEntry(parsed, relPath) {
  const baseName = path.posix.basename(relPath, '.json');

  if (Array.isArray(parsed)) {
    return [
      {
        id: baseName,
        name: baseName,
        category: 'custom',
        description: `Loaded from ${relPath}`,
        tools: parsed,
      },
    ];
  }

  if (isPlainObject(parsed)) {
    if (Array.isArray(parsed.archetypes)) {
      return parsed.archetypes;
    }
    if (Array.isArray(parsed.tools)) {
      const id =
        typeof parsed.id === 'string' && parsed.id.trim().length > 0 ? parsed.id.trim() : baseName;
      const name =
        typeof parsed.name === 'string' && parsed.name.trim().length > 0
          ? parsed.name.trim()
          : typeof parsed.server === 'string' && parsed.server.trim().length > 0
            ? parsed.server.trim()
            : id;
      const category =
        typeof parsed.category === 'string' && parsed.category.trim().length > 0
          ? parsed.category.trim()
          : 'custom';
      return [
        {
          id,
          name,
          category,
          description: typeof parsed.description === 'string' ? parsed.description : '',
          tools: parsed.tools,
        },
      ];
    }
    if (isPlainObject(parsed.result) && Array.isArray(parsed.result.tools)) {
      return [
        {
          id: baseName,
          name: baseName,
          category: 'custom',
          description: `Loaded from ${relPath}`,
          tools: parsed.result.tools,
        },
      ];
    }
  }

  throw new Error(`Invalid MCP manifest in ${relPath}: expected tools array`);
}

/**
 * Loads MCP tool manifest JSON files from a directory without following symlinks.
 * Enforces a 10 MiB limit per file and a maximum of 200 manifest files per directory.
 *
 * @param {string} dirPath
 * @returns {Array<object>}
 */
export function loadManifestsFromDir(dirPath) {
  if (typeof dirPath !== 'string' || dirPath.trim().length === 0) {
    throw new Error('dirPath must be a non-empty directory path');
  }

  const resolvedDir = path.resolve(dirPath);
  const rootStat = fs.lstatSync(resolvedDir);
  if (rootStat.isSymbolicLink()) {
    throw new Error(`Refusing to read manifests from symlink directory: ${resolvedDir}`);
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`Target path is not a directory: ${resolvedDir}`);
  }

  const jsonFiles = [];
  const queue = [resolvedDir];

  while (queue.length > 0) {
    const currentDir = queue.shift();
    const entries = fs.readdirSync(currentDir, { withFileTypes: false });
    entries.sort();

    for (const entryName of entries) {
      const fullPath = path.join(currentDir, entryName);
      const stat = lstatSafe(fullPath);
      if (!stat || stat.isSymbolicLink()) {
        continue;
      }

      if (stat.isDirectory()) {
        if (!SKIP_DIRS.has(entryName)) {
          queue.push(fullPath);
        }
        continue;
      }

      if (!stat.isFile()) {
        continue;
      }

      if (entryName.toLowerCase().endsWith('.json')) {
        jsonFiles.push(fullPath);
        if (jsonFiles.length > MAX_MANIFESTS_PER_DIR) {
          throw new Error(
            `Directory exceeds maximum of ${MAX_MANIFESTS_PER_DIR} manifest files: ${resolvedDir}`,
          );
        }
      }
    }
  }

  jsonFiles.sort();

  const manifests = [];
  for (const fullPath of jsonFiles) {
    const relPosix = path.relative(resolvedDir, fullPath).split(path.sep).join('/');
    const raw = readSafeUtf8(fullPath, MAX_MANIFEST_BYTES);
    const parsed = JSON.parse(raw);
    const entries = normalizeManifestEntry(parsed, relPosix);
    for (const entry of entries) {
      manifests.push(entry);
    }
  }

  return manifests;
}

function walkSchemaNodes(node, depth, visitor, seen = new Set()) {
  if (!isPlainObject(node) || seen.has(node)) {
    return;
  }
  seen.add(node);
  visitor(node, depth);

  if (isPlainObject(node.properties)) {
    for (const propSchema of Object.values(node.properties)) {
      if (isPlainObject(propSchema)) {
        walkSchemaNodes(propSchema, depth + 1, visitor, seen);
      }
    }
  }

  if (isPlainObject(node.items)) {
    walkSchemaNodes(node.items, depth + 1, visitor, seen);
  } else if (Array.isArray(node.items)) {
    for (const itemSchema of node.items) {
      if (isPlainObject(itemSchema)) {
        walkSchemaNodes(itemSchema, depth + 1, visitor, seen);
      }
    }
  }

  for (const combinator of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(node[combinator])) {
      for (const branch of node[combinator]) {
        if (isPlainObject(branch)) {
          walkSchemaNodes(branch, depth + 1, visitor, seen);
        }
      }
    }
  }

  if (isPlainObject(node.additionalProperties)) {
    walkSchemaNodes(node.additionalProperties, depth + 1, visitor, seen);
  }
}

function evaluateTools(tools) {
  let totalTokens = 0;
  let claudeIssues = 0;
  let openaiIssues = 0;
  let geminiIssues = 0;
  let bloatIssues = 0;

  for (const rawTool of tools) {
    const tool = isPlainObject(rawTool) ? rawTool : {};
    const toolName = typeof tool.name === 'string' ? tool.name.trim() : '';
    const schema = tool.inputSchema;

    const toolTokens = Math.ceil(JSON.stringify(tool).length / 4);
    totalTokens += toolTokens;
    if (toolTokens >= 450) {
      bloatIssues += 1;
    }

    let claudeFailed = false;
    let openaiFailed = false;
    let geminiFailed = false;

    if (!TOOL_NAME_RE.test(toolName)) {
      claudeFailed = true;
    }

    const rootIsObject = isPlainObject(schema) && schema.type === 'object';
    if (!rootIsObject) {
      claudeFailed = true;
      openaiFailed = true;
      geminiFailed = true;
    }

    let maxDepth = isPlainObject(schema) ? 1 : 0;

    if (isPlainObject(schema)) {
      walkSchemaNodes(schema, 1, (node, depth) => {
        if (depth > maxDepth) {
          maxDepth = depth;
        }

        const isObjNode = node.type === 'object' || isPlainObject(node.properties);
        if (isObjNode) {
          if (node.additionalProperties !== false) {
            openaiFailed = true;
          }
          if (isPlainObject(node.properties)) {
            const reqSet = new Set(Array.isArray(node.required) ? node.required : []);
            for (const propName of Object.keys(node.properties)) {
              if (!reqSet.has(propName)) {
                openaiFailed = true;
              }
            }
          }
        }

        for (const kw of OPENAI_STRICT_UNSUPPORTED) {
          if (Object.prototype.hasOwnProperty.call(node, kw)) {
            openaiFailed = true;
          }
        }

        for (const kw of GEMINI_UNSUPPORTED) {
          if (Object.prototype.hasOwnProperty.call(node, kw)) {
            geminiFailed = true;
          }
        }

        if (isPlainObject(node.additionalProperties)) {
          geminiFailed = true;
        }
        if (Array.isArray(node.type)) {
          geminiFailed = true;
        }
        if (node.type === 'array' && !isPlainObject(node.items)) {
          geminiFailed = true;
        }
        if (Array.isArray(node.required)) {
          const propKeys = isPlainObject(node.properties)
            ? new Set(Object.keys(node.properties))
            : new Set();
          for (const reqKey of node.required) {
            if (typeof reqKey === 'string' && !propKeys.has(reqKey)) {
              geminiFailed = true;
            }
          }
        }
      });
    }

    if (maxDepth > 6) {
      claudeFailed = true;
    }

    if (claudeFailed) claudeIssues += 1;
    if (openaiFailed) openaiIssues += 1;
    if (geminiFailed) geminiIssues += 1;
  }

  if (totalTokens >= 6000 && bloatIssues === 0) {
    bloatIssues += 1;
  }

  const deduction =
    claudeIssues * 15 + openaiIssues * 12 + geminiIssues * 12 + bloatIssues * 8;
  const score = Math.max(0, Math.min(100, 100 - deduction));

  return {
    toolCount: tools.length,
    totalTokens,
    claudePass: claudeIssues === 0,
    openaiPass: openaiIssues === 0,
    geminiPass: geminiIssues === 0,
    score,
    grade: scoreToGrade(score),
    issueCounts: {
      claude: claudeIssues,
      openaiStrict: openaiIssues,
      gemini: geminiIssues,
      bloat: bloatIssues,
    },
  };
}

function sanitizeToolName(rawName, index, usedNames) {
  let candidate = typeof rawName === 'string' ? rawName.trim() : '';
  candidate = candidate.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  if (!candidate) {
    candidate = `tool_${index}`;
  }
  candidate = candidate.slice(0, 64);
  if (!TOOL_NAME_RE.test(candidate)) {
    candidate = `tool_${index}`;
  }
  let unique = candidate;
  let suffix = 1;
  while (usedNames.has(unique)) {
    const tag = `_${suffix}`;
    unique = `${candidate.slice(0, 64 - tag.length)}${tag}`;
    suffix += 1;
  }
  usedNames.add(unique);
  return unique;
}

function collectDefs(schema) {
  const defs = {};
  if (!isPlainObject(schema)) {
    return defs;
  }
  for (const containerKey of ['$defs', 'definitions']) {
    if (isPlainObject(schema[containerKey])) {
      for (const [k, v] of Object.entries(schema[containerKey])) {
        if (isPlainObject(v)) {
          defs[k] = v;
        }
      }
    }
  }
  return defs;
}

function resolveLocalRefs(node, defsMap, stack = new Set()) {
  if (!isPlainObject(node)) {
    return node;
  }

  let working = node;
  if (typeof working.$ref === 'string') {
    const match = /^#\/(?:\$defs|definitions)\/([^/]+)$/.exec(working.$ref);
    if (match) {
      const defName = match[1].replace(/~1/g, '/').replace(/~0/g, '~');
      if (Object.prototype.hasOwnProperty.call(defsMap, defName) && !stack.has(defName)) {
        stack.add(defName);
        const targetClone = deepCloneJson(defsMap[defName]);
        const { $ref: _ignored, ...rest } = working;
        const resolved = resolveLocalRefs({ ...targetClone, ...rest }, defsMap, stack);
        stack.delete(defName);
        return resolved;
      }
    }
    const { $ref: _unresolved, ...rest } = working;
    working = { type: 'object', ...rest };
  }

  const out = {};
  for (const [k, v] of Object.entries(working)) {
    if (k === '$defs' || k === 'definitions') {
      continue;
    }
    if (k === 'properties' && isPlainObject(v)) {
      const nextProps = {};
      for (const [propName, propVal] of Object.entries(v)) {
        nextProps[propName] = isPlainObject(propVal)
          ? resolveLocalRefs(propVal, defsMap, stack)
          : propVal;
      }
      out[k] = nextProps;
    } else if (k === 'items' && isPlainObject(v)) {
      out[k] = resolveLocalRefs(v, defsMap, stack);
    } else if ((k === 'anyOf' || k === 'oneOf' || k === 'allOf') && Array.isArray(v)) {
      out[k] = v.map((branch) =>
        isPlainObject(branch) ? resolveLocalRefs(branch, defsMap, stack) : branch,
      );
    } else if (k === 'additionalProperties' && isPlainObject(v)) {
      out[k] = resolveLocalRefs(v, defsMap, stack);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function normalizeSchemaNode(node, isRoot) {
  if (!isPlainObject(node)) {
    return isRoot
      ? { type: 'object', additionalProperties: false, properties: {}, required: [] }
      : { type: 'string' };
  }

  let out = deepCloneJson(node);

  for (const stripKey of ['$schema', '$defs', 'definitions', '$ref', 'not', 'patternProperties']) {
    if (Object.prototype.hasOwnProperty.call(out, stripKey)) {
      delete out[stripKey];
    }
  }

  if (Array.isArray(out.oneOf)) {
    const firstBranch = out.oneOf.find((branch) => isPlainObject(branch));
    delete out.oneOf;
    if (firstBranch) {
      const merged = { ...deepCloneJson(firstBranch), ...out };
      out = merged;
    }
  }

  if (Object.prototype.hasOwnProperty.call(out, 'const')) {
    const constVal = out.const;
    delete out.const;
    if (!Array.isArray(out.enum)) {
      out.enum = [constVal];
    }
  }

  if (Array.isArray(out.type)) {
    const nonNull = out.type.filter((t) => t !== 'null');
    out.type = nonNull.length > 0 ? nonNull[0] : 'string';
  }

  if (isRoot) {
    out.type = 'object';
    if (!isPlainObject(out.properties)) {
      out.properties = {};
    }
  }

  const isObj = out.type === 'object' || isPlainObject(out.properties);
  if (isObj) {
    out.type = 'object';
    out.additionalProperties = false;
    if (!isPlainObject(out.properties)) {
      out.properties = {};
    }

    const nextProps = {};
    for (const [propName, propSchema] of Object.entries(out.properties)) {
      nextProps[propName] = normalizeSchemaNode(propSchema, false);
    }
    out.properties = nextProps;

    const propKeys = Object.keys(out.properties);
    const propKeySet = new Set(propKeys);
    const existingReq = Array.isArray(out.required)
      ? out.required.filter((k) => typeof k === 'string' && propKeySet.has(k))
      : [];
    const reqSet = new Set(existingReq);
    for (const k of propKeys) {
      if (!reqSet.has(k)) {
        existingReq.push(k);
        reqSet.add(k);
      }
    }
    out.required = existingReq;
  }

  if (out.type === 'array') {
    if (!isPlainObject(out.items)) {
      out.items = { type: 'string' };
    } else {
      out.items = normalizeSchemaNode(out.items, false);
    }
  }

  return out;
}

function autoFixTools(tools) {
  const usedNames = new Set();
  return tools.map((rawTool, idx) => {
    const tool = isPlainObject(rawTool) ? deepCloneJson(rawTool) : {};
    tool.name = sanitizeToolName(tool.name, idx, usedNames);
    const defsMap = collectDefs(tool.inputSchema);
    const inlined = isPlainObject(tool.inputSchema)
      ? resolveLocalRefs(tool.inputSchema, defsMap)
      : { type: 'object', properties: {} };
    tool.inputSchema = normalizeSchemaNode(inlined, true);
    return tool;
  });
}

/**
 * Evaluates a single MCP server archetype or manifest entry.
 *
 * @param {object} entry
 * @returns {{
 *   id: string,
 *   name: string,
 *   category: string,
 *   toolCount: number,
 *   totalTokens: number,
 *   costPer1kSessionsUsd: { opus: number, sonnet: number, flash: number },
 *   claudePass: boolean,
 *   openaiPass: boolean,
 *   geminiPass: boolean,
 *   score: number,
 *   grade: string,
 *   afterAutoFixScore: number,
 *   afterAutoFixGrade: string,
 *   issueCounts: { claude: number, openaiStrict: number, gemini: number, bloat: number }
 * }}
 */
export function evaluateArchetype(entry) {
  const safeEntry = isPlainObject(entry) ? entry : {};
  const tools = Array.isArray(safeEntry.tools) ? safeEntry.tools : [];
  const id =
    typeof safeEntry.id === 'string' && safeEntry.id.trim().length > 0
      ? safeEntry.id.trim()
      : 'unknown';
  const name =
    typeof safeEntry.name === 'string' && safeEntry.name.trim().length > 0
      ? safeEntry.name.trim()
      : id;
  const category =
    typeof safeEntry.category === 'string' && safeEntry.category.trim().length > 0
      ? safeEntry.category.trim()
      : 'general';

  const baseline = evaluateTools(tools);
  const fixedTools = autoFixTools(tools);
  const afterFix = evaluateTools(fixedTools);

  return {
    id,
    name,
    category,
    toolCount: baseline.toolCount,
    totalTokens: baseline.totalTokens,
    costPer1kSessionsUsd: computeCostsPer1kSessions(baseline.totalTokens),
    claudePass: baseline.claudePass,
    openaiPass: baseline.openaiPass,
    geminiPass: baseline.geminiPass,
    score: baseline.score,
    grade: baseline.grade,
    afterAutoFixScore: afterFix.score,
    afterAutoFixGrade: afterFix.grade,
    issueCounts: baseline.issueCounts,
  };
}

/**
 * Runs the MCP benchmark across either a local directory of manifests or the built-in reference fixtures.
 *
 * @param {{ dir?: string|null, fixturesPath?: string }} [options]
 * @returns {object}
 */
export function runBenchmark({ dir = null, fixturesPath = DEFAULT_BENCHMARK_FIXTURES_PATH } = {}) {
  let source = 'fixtures';
  let label = '';
  let entries = [];

  if (dir !== null && dir !== undefined) {
    source = 'directory';
    const resolvedDir = path.resolve(dir);
    label = `Local MCP Manifests (${resolvedDir})`;
    entries = loadManifestsFromDir(resolvedDir);
  } else {
    const loaded = loadBenchmarkFixtures(fixturesPath);
    label = loaded.label;
    entries = loaded.archetypes;
  }

  const results = entries.map((entry) => evaluateArchetype(entry));

  results.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.totalTokens !== b.totalTokens) return b.totalTokens - a.totalTokens;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  let totalTools = 0;
  let scoreSum = 0;
  let afterFixScoreSum = 0;
  let claudeReadyCount = 0;
  let openaiReadyCount = 0;
  let geminiReadyCount = 0;
  let totalTokensAcrossFleet = 0;

  for (const r of results) {
    totalTools += r.toolCount;
    scoreSum += r.score;
    afterFixScoreSum += r.afterAutoFixScore;
    if (r.claudePass) claudeReadyCount += 1;
    if (r.openaiPass) openaiReadyCount += 1;
    if (r.geminiPass) geminiReadyCount += 1;
    totalTokensAcrossFleet += r.totalTokens;
  }

  const serverCount = results.length;
  const avgScore = serverCount > 0 ? Number((scoreSum / serverCount).toFixed(1)) : 0;
  const avgAfterFixScore =
    serverCount > 0 ? Number((afterFixScoreSum / serverCount).toFixed(1)) : 0;

  return {
    source,
    label,
    generatedAt: new Date().toISOString(),
    summary: {
      serverCount,
      totalTools,
      avgScore,
      avgAfterFixScore,
      claudeReadyCount,
      openaiReadyCount,
      geminiReadyCount,
      totalTokensAcrossFleet,
    },
    results,
  };
}

function escapeMdCell(value) {
  return String(value ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, '\\`');
}

function padRight(text, width) {
  const s = String(text);
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

/**
 * Formats a benchmark report as plain text for terminal output.
 *
 * @param {object} report
 * @returns {string}
 */
export function formatBenchmarkText(report) {
  const s = report.summary;
  const lines = [
    `MCP Server Benchmark — ${report.label}`,
    `Servers: ${s.serverCount} | Tools: ${s.totalTools} | Avg Score: ${s.avgScore}/100 -> Auto-Fix: ${s.avgAfterFixScore}/100`,
    `Ready: Claude ${s.claudeReadyCount}/${s.serverCount} | OpenAI Strict ${s.openaiReadyCount}/${s.serverCount} | Gemini ${s.geminiReadyCount}/${s.serverCount} | Fleet Tokens: ${s.totalTokensAcrossFleet}`,
    '',
    `${padRight('Server', 22)} ${padRight('Score', 11)} ${padRight('Fix', 9)} ${padRight('C/O/G', 9)} ${padRight('Tokens', 8)} Cost/1k (O/S/F)`,
    '-'.repeat(84),
  ];

  for (const r of report.results) {
    const cog = `${r.claudePass ? 'Y' : 'N'}/${r.openaiPass ? 'Y' : 'N'}/${r.geminiPass ? 'Y' : 'N'}`;
    const scoreStr = `${r.score}/${r.grade}`;
    const fixStr = `${r.afterAutoFixScore}/${r.afterAutoFixGrade}`;
    const costStr = `$${r.costPer1kSessionsUsd.opus}/$${r.costPer1kSessionsUsd.sonnet}/$${r.costPer1kSessionsUsd.flash}`;
    lines.push(
      `${padRight(r.id, 22)} ${padRight(scoreStr, 11)} ${padRight(fixStr, 9)} ${padRight(cog, 9)} ${padRight(r.totalTokens, 8)} ${costStr}`,
    );
  }

  return lines.join('\n');
}

/**
 * Formats a benchmark report as safe GitHub-Flavored Markdown.
 *
 * @param {object} report
 * @returns {string}
 */
export function formatBenchmarkMarkdown(report) {
  const s = report.summary;
  const lines = [
    `## MCP Server Benchmark: ${escapeMdCell(report.label)}`,
    '',
    `- **Servers evaluated:** ${s.serverCount} (${s.totalTools} tools)`,
    `- **Average score:** ${s.avgScore}/100 (after auto-fix: **${s.avgAfterFixScore}/100**)`,
    `- **3-model readiness:** Claude ${s.claudeReadyCount}/${s.serverCount} | OpenAI Strict ${s.openaiReadyCount}/${s.serverCount} | Gemini ${s.geminiReadyCount}/${s.serverCount}`,
    `- **Fleet token footprint:** ${s.totalTokensAcrossFleet} tokens/turn`,
    '',
    '| Server | Category | Tools | Score | After Auto-Fix | Claude | OpenAI Strict | Gemini | Tokens | 1K Sessions (Opus / Sonnet / Flash) |',
    '| --- | --- | ---: | --- | --- | :---: | :---: | :---: | ---: | --- |',
  ];

  for (const r of report.results) {
    const cost = `$${r.costPer1kSessionsUsd.opus} / $${r.costPer1kSessionsUsd.sonnet} / $${r.costPer1kSessionsUsd.flash}`;
    lines.push(
      `| ${escapeMdCell(r.id)} | ${escapeMdCell(r.category)} | ${r.toolCount} | ${r.score}/100 (${escapeMdCell(r.grade)}) | ${r.afterAutoFixScore}/100 (${escapeMdCell(r.afterAutoFixGrade)}) | ${r.claudePass ? 'PASS' : 'FAIL'} | ${r.openaiPass ? 'PASS' : 'FAIL'} | ${r.geminiPass ? 'PASS' : 'FAIL'} | ${r.totalTokens} | ${cost} |`,
    );
  }

  return lines.join('\n');
}
