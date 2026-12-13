/**
 * Agent-Ops Kit Live Suite Health Checker.
 * Verifies Cloudflare Workers suite endpoints for HTTP 200 root, strict CSP/framing/nosniff
 * security headers, and clean 404 handling with zero redirects and bounded timeouts.
 * Pure Node.js ESM (>=20), zero external dependencies.
 */

export const SUITE_WORKERS = Object.freeze([
  { id: 'agentops-kit', name: 'AgentOps Kit Hub', url: 'https://agentops-kit.randy-232.workers.dev' },
  { id: 'mcpcheck-audit', name: 'MCPCheck Workbench', url: 'https://mcpcheck-audit.randy-232.workers.dev' },
  { id: 'agentgate-audit', name: 'AgentGate Workbench', url: 'https://agentgate-audit.randy-232.workers.dev' },
  { id: 'agentgate-relay', name: 'AgentGate Relay', url: 'https://agentgate-relay.randy-232.workers.dev' },
  { id: 'swarmtrace-audit', name: 'SwarmTrace Workbench', url: 'https://swarmtrace-audit.randy-232.workers.dev' },
]);

const CSP_CONNECT_NONE_RE = /connect-src\s+'none'/i;
const CSP_SCRIPT_SELF_RE = /script-src\s+'self'/i;

function sanitizeErrorMessage(err) {
  if (!err) return 'Unknown error';
  if (err.name === 'AbortError') return 'Request timed out';
  const msg = err instanceof Error ? err.message : String(err);
  // Strip any embedded credentials if a URL was interpolated by an error message.
  return msg.replace(/\b(https?:\/\/)[^@\s/]+@/gi, '$1[REDACTED]@').split('\n')[0];
}

function sanitizeDisplayUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.username || parsed.password) {
      parsed.username = '';
      parsed.password = '';
    }
    return parsed.origin === 'null' ? '[invalid-url]' : parsed.origin;
  } catch {
    return '[invalid-url]';
  }
}

/**
 * Validates that a health-check URL uses https:// or local loopback http://127.0.0.1 / http://localhost
 * and does not contain embedded userinfo credentials.
 *
 * @param {string} urlStr
 * @returns {string}
 */
export function validateHealthUrl(urlStr) {
  if (typeof urlStr !== 'string' || urlStr.trim().length === 0) {
    throw new Error('Health URL must be a non-empty string');
  }

  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    throw new Error(`Invalid health URL: ${urlStr}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('Health URL must not contain embedded credentials');
  }

  if (parsed.protocol === 'https:') {
    return parsed.origin;
  }

  if (
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  ) {
    return parsed.origin;
  }

  throw new Error(
    `Disallowed health URL scheme or host (${parsed.protocol}//${parsed.hostname}): only https:// or http://127.0.0.1 / http://localhost are allowed`,
  );
}

async function cancelBodyQuietly(res) {
  try {
    if (res && res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel();
    }
  } catch {
    // Ignore stream cancellation errors
  }
}

/**
 * Checks a single suite endpoint for HTTP 200, security headers, and 404 probe behavior.
 *
 * @param {{ id?: string, name?: string, url: string }} endpoint
 * @param {{ fetchImpl?: typeof globalThis.fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{
 *   id: string,
 *   name: string,
 *   url: string,
 *   ok: boolean,
 *   latencyMs: number,
 *   rootStatus: number|null,
 *   notFoundStatus: number|null,
 *   cspOk: boolean,
 *   framingOk: boolean,
 *   nosniffOk: boolean,
 *   errors: string[]
 * }>}
 */
export async function checkEndpointHealth(
  endpoint,
  { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {},
) {
  const safeEp =
    typeof endpoint === 'string'
      ? { id: endpoint, name: endpoint, url: endpoint }
      : endpoint && typeof endpoint === 'object'
        ? endpoint
        : { id: 'unknown', name: 'unknown', url: '' };

  const id = typeof safeEp.id === 'string' && safeEp.id.trim() ? safeEp.id.trim() : 'unknown';
  const name = typeof safeEp.name === 'string' && safeEp.name.trim() ? safeEp.name.trim() : id;
  const rawUrl = typeof safeEp.url === 'string' ? safeEp.url.trim() : '';

  const errors = [];
  let baseOrigin;

  try {
    baseOrigin = validateHealthUrl(rawUrl);
  } catch (err) {
    return {
      id,
      name,
      url: sanitizeDisplayUrl(rawUrl),
      ok: false,
      latencyMs: 0,
      rootStatus: null,
      notFoundStatus: null,
      cspOk: false,
      framingOk: false,
      nosniffOk: false,
      errors: [sanitizeErrorMessage(err)],
    };
  }

  if (typeof fetchImpl !== 'function') {
    return {
      id,
      name,
      url: baseOrigin,
      ok: false,
      latencyMs: 0,
      rootStatus: null,
      notFoundStatus: null,
      cspOk: false,
      framingOk: false,
      nosniffOk: false,
      errors: ['fetch implementation is unavailable'],
    };
  }

  const effectiveTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : 10000;

  let rootStatus = null;
  let notFoundStatus = null;
  let cspOk = false;
  let framingOk = false;
  let nosniffOk = false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
  const startedAt = performance.now();

  try {
    const rootUrl = new URL('/', baseOrigin).toString();
    const notFoundUrl = new URL('/__agentops_404_check__', baseOrigin).toString();

    const [rootRes, notFoundRes] = await Promise.all([
      fetchImpl(rootUrl, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
      }),
      fetchImpl(notFoundUrl, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
      }),
    ]);

    rootStatus = rootRes.status;
    notFoundStatus = notFoundRes.status;

    const cspHeader = rootRes.headers.get('content-security-policy') || '';
    const frameHeader = (rootRes.headers.get('x-frame-options') || '').trim();
    const nosniffHeader = (rootRes.headers.get('x-content-type-options') || '').trim();

    await Promise.all([cancelBodyQuietly(rootRes), cancelBodyQuietly(notFoundRes)]);

    if (rootStatus !== 200) {
      errors.push(`GET / returned status ${rootStatus} (expected 200)`);
    }

    cspOk = CSP_CONNECT_NONE_RE.test(cspHeader) && CSP_SCRIPT_SELF_RE.test(cspHeader);
    if (!cspOk) {
      errors.push("Content-Security-Policy missing connect-src 'none' or script-src 'self'");
    }

    framingOk = frameHeader.toUpperCase() === 'DENY';
    if (!framingOk) {
      errors.push(`X-Frame-Options is "${frameHeader || 'missing'}" (expected DENY)`);
    }

    nosniffOk = nosniffHeader.toLowerCase() === 'nosniff';
    if (!nosniffOk) {
      errors.push(`X-Content-Type-Options is "${nosniffHeader || 'missing'}" (expected nosniff)`);
    }

    if (notFoundStatus !== 404) {
      errors.push(`GET /__agentops_404_check__ returned status ${notFoundStatus} (expected 404)`);
    }
  } catch (err) {
    errors.push(sanitizeErrorMessage(err));
  } finally {
    clearTimeout(timer);
  }

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const ok =
    errors.length === 0 &&
    rootStatus === 200 &&
    notFoundStatus === 404 &&
    cspOk &&
    framingOk &&
    nosniffOk;

  return {
    id,
    name,
    url: baseOrigin,
    ok,
    latencyMs,
    rootStatus,
    notFoundStatus,
    cspOk,
    framingOk,
    nosniffOk,
    errors,
  };
}

/**
 * Checks all endpoints in the Agent-Ops suite concurrently.
 *
 * @param {{ endpoints?: Array<object>, fetchImpl?: typeof globalThis.fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{
 *   ok: boolean,
 *   checkedAt: string,
 *   passed: number,
 *   failed: number,
 *   total: number,
 *   results: Array<object>
 * }>}
 */
export async function checkSuiteHealth({
  endpoints = SUITE_WORKERS,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
} = {}) {
  const list = Array.isArray(endpoints) ? endpoints : [];
  const results = await Promise.all(
    list.map((endpoint) => checkEndpointHealth(endpoint, { fetchImpl, timeoutMs })),
  );

  let passed = 0;
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      passed += 1;
    } else {
      failed += 1;
    }
  }

  const total = results.length;
  return {
    ok: total > 0 && failed === 0,
    checkedAt: new Date().toISOString(),
    passed,
    failed,
    total,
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
 * Formats a suite health report as plain text for terminal output.
 *
 * @param {object} report
 * @returns {string}
 */
export function formatHealthText(report) {
  const lines = [
    `Agent-Ops Live Suite Health — ${report.ok ? 'PASS' : 'FAIL'} (${report.passed}/${report.total} passed)`,
    `Checked at: ${report.checkedAt}`,
    '',
    `${padRight('Service', 22)} ${padRight('Status', 8)} ${padRight('Root', 6)} ${padRight('404', 6)} ${padRight('Headers', 10)} Latency`,
    '-'.repeat(72),
  ];

  for (const r of report.results) {
    const hdrs = `${r.cspOk ? 'C' : '-'}${r.framingOk ? 'F' : '-'}${r.nosniffOk ? 'N' : '-'}`;
    lines.push(
      `${padRight(r.id, 22)} ${padRight(r.ok ? 'PASS' : 'FAIL', 8)} ${padRight(r.rootStatus ?? '-', 6)} ${padRight(r.notFoundStatus ?? '-', 6)} ${padRight(hdrs, 10)} ${r.latencyMs}ms`,
    );
    for (const err of r.errors) {
      lines.push(`  ! ${err}`);
    }
  }

  return lines.join('\n');
}

/**
 * Formats a suite health report as a safe GitHub-Flavored Markdown table ready for $GITHUB_STEP_SUMMARY.
 *
 * @param {object} report
 * @returns {string}
 */
export function formatHealthMarkdown(report) {
  const lines = [
    `## Agent-Ops Live Suite Health: ${report.ok ? 'PASS' : 'FAIL'}`,
    '',
    `- **Summary:** ${report.passed}/${report.total} endpoints healthy (${report.failed} failed)`,
    `- **Checked at:** ${escapeMdCell(report.checkedAt)}`,
    '',
    '| Service | Status | Root | 404 Probe | CSP | X-Frame-Options | X-Content-Type-Options | Latency | Notes |',
    '| --- | :---: | :---: | :---: | :---: | :---: | :---: | ---: | --- |',
  ];

  for (const r of report.results) {
    const notes = r.errors.length > 0 ? escapeMdCell(r.errors.join('; ')) : 'ok';
    lines.push(
      `| ${escapeMdCell(r.name)} (${escapeMdCell(r.id)}) | ${r.ok ? 'PASS' : 'FAIL'} | ${r.rootStatus ?? '-'} | ${r.notFoundStatus ?? '-'} | ${r.cspOk ? 'PASS' : 'FAIL'} | ${r.framingOk ? 'PASS' : 'FAIL'} | ${r.nosniffOk ? 'PASS' : 'FAIL'} | ${r.latencyMs}ms | ${notes} |`,
    );
  }

  return lines.join('\n');
}
