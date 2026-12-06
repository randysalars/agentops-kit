import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_BENCHMARK_FIXTURES_PATH,
  evaluateArchetype,
  formatBenchmarkMarkdown,
  formatBenchmarkText,
  loadBenchmarkFixtures,
  loadManifestsFromDir,
  runBenchmark,
} from '../src/benchmark.js';
import {
  SUITE_WORKERS,
  checkSuiteHealth,
  formatHealthMarkdown,
  formatHealthText,
  validateHealthUrl,
} from '../src/health.js';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CLI_PATH = path.join(REPO_ROOT, 'bin', 'agentops.js');

const tempDirs = [];

function makeTempDir(prefix = 'agentops-bh-test-') {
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

function listenOnEphemeralPort(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('MCP benchmark engine', () => {
  it('evaluates all 8 built-in archetypes, verifies 3-model matrix, token math, and auto-fix lift', () => {
    const fixtures = loadBenchmarkFixtures(DEFAULT_BENCHMARK_FIXTURES_PATH);
    assert.equal(fixtures.schemaVersion, 1);
    assert.equal(fixtures.archetypes.length, 8);

    const report = runBenchmark();
    assert.equal(report.source, 'fixtures');
    assert.equal(report.summary.serverCount, 8);
    assert.ok(report.summary.totalTools > 0);
    assert.ok(report.summary.avgAfterFixScore > report.summary.avgScore);
    assert.equal(report.summary.claudeReadyCount, 7);
    assert.equal(report.summary.openaiReadyCount, 3);
    assert.equal(report.summary.geminiReadyCount, 4);

    // Verify sorting: score ascending, then totalTokens descending
    for (let i = 1; i < report.results.length; i++) {
      const prev = report.results[i - 1];
      const curr = report.results[i];
      assert.ok(prev.score <= curr.score, 'results must be sorted by score ascending');
      if (prev.score === curr.score) {
        assert.ok(
          prev.totalTokens >= curr.totalTokens,
          'equal-score results must be sorted by totalTokens descending',
        );
      }
    }

    const byId = new Map(report.results.map((r) => [r.id, r]));

    for (const cleanId of ['filesystem-scoped', 'issue-tracker-sync', 'docs-rag-search']) {
      const clean = byId.get(cleanId);
      assert.ok(clean, `missing ${cleanId}`);
      assert.equal(clean.score, 100);
      assert.equal(clean.grade, 'A');
      assert.equal(clean.claudePass, true);
      assert.equal(clean.openaiPass, true);
      assert.equal(clean.geminiPass, true);
    }

    const sql = byId.get('sql-query-ops');
    assert.equal(sql.claudePass, true);
    assert.equal(sql.openaiPass, false);
    assert.equal(sql.geminiPass, true);
    assert.equal(sql.afterAutoFixScore, 100);

    const gh = byId.get('github-repo-tools');
    assert.equal(gh.claudePass, true);
    assert.equal(gh.openaiPass, false);
    assert.equal(gh.geminiPass, false);
    assert.ok(gh.issueCounts.bloat > 0);
    assert.ok(gh.afterAutoFixScore > gh.score);

    const browser = byId.get('browser-automation');
    assert.equal(browser.claudePass, true);
    assert.equal(browser.openaiPass, false);
    assert.equal(browser.geminiPass, false);
    assert.equal(browser.afterAutoFixScore, 100);

    const infra = byId.get('cloud-infra-ops');
    assert.equal(infra.claudePass, false);
    assert.equal(infra.openaiPass, false);
    assert.equal(infra.geminiPass, false);
    assert.equal(infra.afterAutoFixScore, 100);

    const billing = byId.get('billing-ledger-api');
    assert.equal(billing.claudePass, true);
    assert.equal(billing.openaiPass, false);
    assert.equal(billing.geminiPass, false);
    assert.equal(billing.afterAutoFixScore, 100);

    // Verify 1,000 sessions * 20 turns/session = 20,000 turns cost math
    for (const r of report.results) {
      const millions = (r.totalTokens * 20 * 1000) / 1_000_000;
      assert.equal(r.costPer1kSessionsUsd.opus, Number((millions * 15).toFixed(2)));
      assert.equal(r.costPer1kSessionsUsd.sonnet, Number((millions * 3).toFixed(2)));
      assert.equal(r.costPer1kSessionsUsd.flash, Number((millions * 0.15).toFixed(2)));
    }
  });

  it('escapes Markdown table cells safely and formats text output', () => {
    const adversarial = evaluateArchetype({
      id: 'evil|id\n<script>alert(1)</script>',
      name: 'Evil | Name',
      category: 'test|cat\nline2',
      tools: [
        {
          name: 'safe_tool',
          description: 'Safe synthetic tool.',
          inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              q: { type: 'string', description: 'Query' },
            },
            required: ['q'],
          },
        },
      ],
    });

    const report = {
      source: 'directory',
      label: 'Custom | <img src=x>',
      generatedAt: '2026-12-06T00:00:00.000Z',
      summary: {
        serverCount: 1,
        totalTools: 1,
        avgScore: adversarial.score,
        avgAfterFixScore: adversarial.afterAutoFixScore,
        claudeReadyCount: 1,
        openaiReadyCount: 1,
        geminiReadyCount: 1,
        totalTokensAcrossFleet: adversarial.totalTokens,
      },
      results: [adversarial],
    };

    const md = formatBenchmarkMarkdown(report);
    assert.doesNotMatch(md, /<script>/);
    assert.doesNotMatch(md, /<img/);
    assert.match(md, /\\\|/);
    assert.match(md, /&lt;script&gt;/);
    const dataRow = md.split('\n').find((line) => line.startsWith('| evil'));
    assert.ok(dataRow, 'expected escaped markdown table row');
    assert.equal(dataRow.includes('\n'), false);

    const text = formatBenchmarkText(report);
    assert.match(text, /MCP Server Benchmark/);
  });

  it('runs benchmark from a temp directory of manifests while skipping symlinks', () => {
    const dir = makeTempDir('bench-dir-');
    const outsideDir = makeTempDir('bench-outside-');

    writeRel(
      dir,
      'clean-server.json',
      JSON.stringify({
        id: 'clean-local',
        name: 'Clean Local Server',
        category: 'local',
        tools: [
          {
            name: 'ping_local',
            description: 'Ping local service.',
            inputSchema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                target: { type: 'string', description: 'Target host.' },
              },
              required: ['target'],
            },
          },
        ],
      }),
    );

    writeRel(
      dir,
      'broken-server.json',
      JSON.stringify({
        result: {
          tools: [
            {
              name: 'bad.tool.name',
              description: 'Broken schema tool.',
              inputSchema: {
                type: 'object',
                properties: {
                  tags: { type: 'array' },
                },
              },
            },
          ],
        },
      }),
    );

    // Symlinked file & symlinked dir must be skipped cleanly
    const secretFile = writeRel(
      outsideDir,
      'outside.json',
      JSON.stringify({ id: 'should-not-load', tools: [] }),
    );
    fs.symlinkSync(secretFile, path.join(dir, 'linked-manifest.json'));
    fs.symlinkSync(outsideDir, path.join(dir, 'linked-dir'));

    const manifests = loadManifestsFromDir(dir);
    assert.equal(manifests.length, 2);

    const report = runBenchmark({ dir });
    assert.equal(report.source, 'directory');
    assert.equal(report.summary.serverCount, 2);
    assert.equal(report.results[0].id, 'broken-server');
    assert.equal(report.results[1].id, 'clean-local');
    assert.equal(report.results[1].score, 100);

    // Symlink root dir itself must throw
    const linkParent = makeTempDir('bench-link-parent-');
    const symlinkRoot = path.join(linkParent, 'symlink-root');
    fs.symlinkSync(dir, symlinkRoot);
    assert.throws(() => loadManifestsFromDir(symlinkRoot), /symlink/i);
  });
});

describe('Live suite health checker', () => {
  it('validates health URLs strictly', () => {
    assert.equal(validateHealthUrl('https://agentops-kit.randy-232.workers.dev'), 'https://agentops-kit.randy-232.workers.dev');
    assert.equal(validateHealthUrl('http://127.0.0.1:8080/path'), 'http://127.0.0.1:8080');
    assert.equal(validateHealthUrl('http://localhost:3000'), 'http://localhost:3000');

    assert.throws(() => validateHealthUrl('file:///etc/passwd'), /Disallowed/);
    assert.throws(() => validateHealthUrl('http://example.com'), /Disallowed/);
    assert.throws(() => validateHealthUrl('https://user:pass@example.com'), /credentials/i);
    assert.throws(() => validateHealthUrl('https://token@example.com'), /credentials/i);

    assert.equal(SUITE_WORKERS.length, 5);
    assert.ok(SUITE_WORKERS.some((w) => w.id === 'agentgate-relay'));
  });

  it('passes against local healthy HTTP server with _headers and 404 probe, and flags degraded server', async () => {
    const healthy = await listenOnEphemeralPort((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; frame-ancestors 'none'",
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end('ok');
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    });

    const degraded = await listenOnEphemeralPort((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
        });
        res.end('missing headers');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('spa fallback 200');
    });

    try {
      const okReport = await checkSuiteHealth({
        endpoints: [{ id: 'local-ok', name: 'Local Healthy', url: healthy.url }],
        timeoutMs: 3000,
      });
      assert.equal(okReport.ok, true);
      assert.equal(okReport.passed, 1);
      assert.equal(okReport.failed, 0);
      assert.equal(okReport.results[0].rootStatus, 200);
      assert.equal(okReport.results[0].notFoundStatus, 404);
      assert.equal(okReport.results[0].cspOk, true);
      assert.equal(okReport.results[0].framingOk, true);
      assert.equal(okReport.results[0].nosniffOk, true);
      assert.deepEqual(okReport.results[0].errors, []);

      const badReport = await checkSuiteHealth({
        endpoints: [{ id: 'local-bad', name: 'Local Degraded', url: degraded.url }],
        timeoutMs: 3000,
      });
      assert.equal(badReport.ok, false);
      assert.equal(badReport.passed, 0);
      assert.equal(badReport.failed, 1);
      assert.equal(badReport.results[0].cspOk, false);
      assert.equal(badReport.results[0].framingOk, false);
      assert.equal(badReport.results[0].nosniffOk, false);
      assert.equal(badReport.results[0].notFoundStatus, 200);
      assert.ok(
        badReport.results[0].errors.some((e) => e.includes('Content-Security-Policy')),
        'expected CSP error message',
      );
      assert.ok(
        badReport.results[0].errors.some((e) => e.includes('expected 404')),
        'expected 404 probe error message',
      );

      const md = formatHealthMarkdown(badReport);
      assert.match(md, /Agent-Ops Live Suite Health: FAIL/);
      assert.match(md, /Local Degraded/);
      const text = formatHealthText(okReport);
      assert.match(text, /PASS \(1\/1 passed\)/);
    } finally {
      await healthy.close();
      await degraded.close();
    }
  });
});

describe('agentops CLI benchmark & health subcommands', () => {
  it('runs benchmark --json and --markdown and prints updated --help', () => {
    const helpRes = runCli(['--help']);
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /agentops benchmark/);
    assert.match(helpRes.stdout, /agentops health/);

    const jsonRes = runCli(['benchmark', '--json']);
    assert.equal(jsonRes.status, 0, jsonRes.stderr);
    const payload = JSON.parse(jsonRes.stdout);
    assert.equal(payload.summary.serverCount, 8);
    assert.equal(payload.results.length, 8);

    const mdRes = runCli(['benchmark', '--markdown']);
    assert.equal(mdRes.status, 0, mdRes.stderr);
    assert.match(mdRes.stdout, /^## MCP Server Benchmark:/);
    assert.match(mdRes.stdout, /\| filesystem-scoped \|/);
  });

  it('validates health --timeout flag', () => {
    const badTimeout = runCli(['health', '--timeout', 'abc']);
    assert.notEqual(badTimeout.status, 0);
    assert.match(badTimeout.stderr, /Invalid --timeout/);
  });
});
