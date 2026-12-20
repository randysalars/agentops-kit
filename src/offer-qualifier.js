/**
 * Agent-Ops Commercial Offer Qualifier.
 * Deterministic B2B offer routing and sanitized Markdown summary formatting
 * matching the live checkout tiers in web/app.js.
 * Pure Node.js ESM (>=20), zero external dependencies.
 */

export const QUICKSTART_CLI_COMMAND =
  'npx git+https://github.com/randysalars/agentops-kit.git init .';

const MAX_SIGNAL_NUMBER = 1_000_000_000;
const MAX_PAYBACK_DAYS = 3650;
const DAYS_PER_MONTH = 30;
const SPRINT_MIN_SCHEMA_FAILURES = 5;
const SPRINT_MIN_MONTHLY_WASTE_USD = 1000;
const SPRINT_MIN_TEAM_SIZE = 5;

export const COMMERCIAL_PACKAGES = Object.freeze({
  rescue: Object.freeze({
    id: 'rescue',
    name: 'Claude Code & MCP Security Rescue',
    priceUsd: 399,
    billingCycle: 'one-time',
    deliveryWindow: '48h',
    priceLabel: '$399 (Fixed Scope · 48h delivery · 100% credited to Sprint)',
    paymentTerms: '100% fixed fee ($399, 100% credited to $1,500 Sprint within 30 days) via Stripe or Contra',
    checkoutUrl: 'https://buy.stripe.com/4gMeVe1zS3m5flq2Lx2Fa0c',
    issueTitle: 'Claude Code & MCP Security Rescue ($399) Inquiry',
    deliverables: Object.freeze([
      'Audit & harden Claude Code (PreToolUse / managed-settings.json) & MCP configs',
      'Fix OpenAI Strict & Gemini breaking tool schemas + cut tools/list token tax',
      'Deliver reviewed Pull Request + agentgate.lock.json + CI gate',
    ]),
  }),
  sprint: Object.freeze({
    id: 'sprint',
    name: 'AI Agent & MCP Hardening Sprint',
    priceUsd: 1500,
    billingCycle: 'one-time',
    deliveryWindow: '5-7 days',
    priceLabel: '$1,500 (5-7 days · $750 upfront / $750 on final PR)',
    paymentTerms:
      '50/50 split ($750 upfront / $750 on final PR) + 1-page MSA ($1,200 agency wholesale) via Stripe or Contra',
    checkoutUrl: 'https://buy.stripe.com/aFa6oIfqI4q9ddi0Dp2Fa0d',
    issueTitle: 'AI Agent & MCP Hardening Sprint ($1,500) Inquiry',
    deliverables: Object.freeze([
      'mcpcheck 3-model schema compliance (Claude, OpenAI Strict, Gemini)',
      'agentgate command firewall + Claude Code managed-settings.json & PreToolUse hooks',
      'Dev/prod credential isolation review + SHA-256 lockfiles',
      'swarmtrace cost/cache baseline + JUnit CI regression evals',
      '60 days Hosted AgentGate Relay Team ($49/mo) pre-wired for Slack HITL approvals',
    ]),
  }),
  retainer: Object.freeze({
    id: 'retainer',
    name: 'Monthly Agent-Ops Care Retainer',
    priceUsd: 450,
    billingCycle: 'monthly',
    deliveryWindow: 'Up to 4 reviewed PRs/mo',
    priceLabel: '$450/mo (Up to 4 reviewed PRs/mo)',
    paymentTerms: '$450/month recurring via Stripe Payment Link or Contra rail',
    checkoutUrl: 'https://buy.stripe.com/28E4gAdiA6yh3CIadZ2Fa0e',
    issueTitle: 'Monthly Agent-Ops Care Retainer ($450/mo) Inquiry',
    deliverables: Object.freeze([
      'Weekly MCP schema drift & rug-pull lockfile monitoring',
      'Model-upgrade A/B trajectory evals before switching models',
      'Priority triage & up to 4 reviewed PRs per month',
    ]),
  }),
});

function clampNonNegativeNumber(value) {
  let num;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return 0;
    num = Number(trimmed);
  } else {
    return 0;
  }

  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }

  return Math.min(num, MAX_SIGNAL_NUMBER);
}

function clampNonNegativeInteger(value) {
  return Math.floor(clampNonNegativeNumber(value));
}

function computeEstimatedPaybackDays(priceUsd, monthlyTokenWasteUsd) {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return null;
  if (!Number.isFinite(monthlyTokenWasteUsd) || monthlyTokenWasteUsd <= 0) {
    return null;
  }

  const rawDays = Math.ceil((priceUsd * DAYS_PER_MONTH) / monthlyTokenWasteUsd);
  if (!Number.isFinite(rawDays)) return null;
  return Math.max(1, Math.min(MAX_PAYBACK_DAYS, rawDays));
}

function sanitizeInlineText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\u2014/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeCheckoutUrl(urlStr) {
  if (typeof urlStr !== 'string' || urlStr.trim().length === 0) {
    return '[invalid-url]';
  }
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return '[invalid-url]';
    }
    return parsed.href;
  } catch {
    return '[invalid-url]';
  }
}

/**
 * Recommends the best-fit Agent-Ops commercial tier from bounded operational signals.
 *
 * @param {object} [signals]
 * @param {number} [signals.schemaFailures]
 * @param {number} [signals.monthlyTokenWasteUsd]
 * @param {boolean} [signals.needsRuntimeFirewall]
 * @param {number} [signals.teamSize]
 * @param {boolean} [signals.wantsOngoingDriftMonitoring]
 * @returns {{
 *   packageId: 'rescue' | 'sprint' | 'retainer',
 *   package: typeof COMMERCIAL_PACKAGES[keyof typeof COMMERCIAL_PACKAGES],
 *   rationale: string,
 *   nextStepCommand: string,
 *   estimatedPaybackDays: number | null,
 * }}
 */
export function recommendCommercialPackage(signals = {}) {
  const input = signals && typeof signals === 'object' && !Array.isArray(signals) ? signals : {};

  const schemaFailures = clampNonNegativeInteger(input.schemaFailures);
  const monthlyTokenWasteUsd = clampNonNegativeNumber(input.monthlyTokenWasteUsd);
  const needsRuntimeFirewall = input.needsRuntimeFirewall === true;
  const teamSize = clampNonNegativeInteger(input.teamSize);
  const wantsOngoingDriftMonitoring = input.wantsOngoingDriftMonitoring === true;

  let packageId = 'rescue';
  let rationale;

  if (wantsOngoingDriftMonitoring) {
    packageId = 'retainer';
    if (needsRuntimeFirewall || schemaFailures >= SPRINT_MIN_SCHEMA_FAILURES) {
      rationale =
        'Ongoing drift monitoring fits the Monthly Agent-Ops Care Retainer ($450/mo); start with the AI Agent & MCP Hardening Sprint ($1,500) first to clear active firewall or high schema-failure debt before transitioning to monthly care.';
    } else {
      rationale =
        'Ongoing weekly schema-drift monitoring, lockfile checks, and model-upgrade trajectory evals match the Monthly Agent-Ops Care Retainer ($450/mo).';
    }
  } else if (
    needsRuntimeFirewall ||
    schemaFailures >= SPRINT_MIN_SCHEMA_FAILURES ||
    monthlyTokenWasteUsd >= SPRINT_MIN_MONTHLY_WASTE_USD ||
    teamSize >= SPRINT_MIN_TEAM_SIZE
  ) {
    packageId = 'sprint';
    const drivers = [];
    if (needsRuntimeFirewall) drivers.push('runtime command firewall / PreToolUse hooks');
    if (schemaFailures >= SPRINT_MIN_SCHEMA_FAILURES) {
      drivers.push(`${schemaFailures} schema failures (>=${SPRINT_MIN_SCHEMA_FAILURES})`);
    }
    if (monthlyTokenWasteUsd >= SPRINT_MIN_MONTHLY_WASTE_USD) {
      drivers.push(
        `$${Math.round(monthlyTokenWasteUsd)}/mo token waste (>=$${SPRINT_MIN_MONTHLY_WASTE_USD})`,
      );
    }
    if (teamSize >= SPRINT_MIN_TEAM_SIZE) {
      drivers.push(`team size ${teamSize} (>=${SPRINT_MIN_TEAM_SIZE})`);
    }
    rationale = `Recommended AI Agent & MCP Hardening Sprint ($1,500, 5-7 days) due to ${drivers.join(', ')}.`;
  } else {
    packageId = 'rescue';
    rationale =
      'Fixed-scope 48h Claude Code & MCP Security Rescue ($399, 100% credited to Sprint) is the fastest entry tier to harden PreToolUse/managed-settings.json, repair schema incompatibilities, trim tools/list token tax, and ship an agentgate.lock.json CI gate.';
  }

  const selectedPackage = COMMERCIAL_PACKAGES[packageId];
  const estimatedPaybackDays = computeEstimatedPaybackDays(
    selectedPackage.priceUsd,
    monthlyTokenWasteUsd,
  );

  return {
    packageId,
    package: selectedPackage,
    rationale,
    nextStepCommand: QUICKSTART_CLI_COMMAND,
    estimatedPaybackDays,
  };
}

/**
 * Formats an offer recommendation as sanitized Markdown.
 *
 * @param {ReturnType<typeof recommendCommercialPackage>} result
 * @returns {string}
 */
export function formatOfferRecommendationMarkdown(result) {
  const safeResult = result && typeof result === 'object' ? result : recommendCommercialPackage({});
  const pkg =
    safeResult.package && typeof safeResult.package === 'object'
      ? safeResult.package
      : COMMERCIAL_PACKAGES[safeResult.packageId] || COMMERCIAL_PACKAGES.rescue;

  const name = sanitizeInlineText(pkg.name) || COMMERCIAL_PACKAGES.rescue.name;
  const priceLabel = sanitizeInlineText(pkg.priceLabel) || COMMERCIAL_PACKAGES.rescue.priceLabel;
  const paymentTerms =
    sanitizeInlineText(pkg.paymentTerms) || COMMERCIAL_PACKAGES.rescue.paymentTerms;
  const checkoutUrl = sanitizeCheckoutUrl(pkg.checkoutUrl);
  const rationale = sanitizeInlineText(safeResult.rationale);
  const cliCommand =
    sanitizeInlineText(safeResult.nextStepCommand) || QUICKSTART_CLI_COMMAND;
  const deliverables = Array.isArray(pkg.deliverables)
    ? pkg.deliverables.map((item) => sanitizeInlineText(item)).filter(Boolean)
    : [];

  const paybackText =
    typeof safeResult.estimatedPaybackDays === 'number' &&
    Number.isFinite(safeResult.estimatedPaybackDays) &&
    safeResult.estimatedPaybackDays > 0
      ? `${Math.round(safeResult.estimatedPaybackDays)} days`
      : 'N/A (no monthly token waste baseline provided)';

  const lines = [
    `## Recommended Package: ${name}`,
    '',
    `- **Price:** ${priceLabel}`,
    `- **Payment Terms:** ${paymentTerms}`,
    `- **Estimated Payback:** ${paybackText}`,
    `- **Checkout URL:** ${checkoutUrl}`,
    `- **Rationale:** ${rationale}`,
    '',
    '### Deliverables',
    ...deliverables.map((item) => `- ${item}`),
    '',
    '### CLI Quickstart',
    '```bash',
    cliCommand,
    '```',
  ];

  return `${lines.join('\n')}\n`;
}
