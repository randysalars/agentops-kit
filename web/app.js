'use strict';

(() => {
  // Configurable commercial checkout / intake endpoints.
  // Replace any GitHub Issue base URL below with a live Stripe Payment Link
  // (e.g. 'https://buy.stripe.com/...') or Contra package URL (e.g. 'https://contra.com/...')
  // to switch every package CTA to direct paid checkout in 10 seconds.
  // GitHub Issue URLs automatically receive ?title=...&body=... with the sanitized scope brief.
  const CHECKOUT_LINKS = {
    rescue: 'https://buy.stripe.com/4gMeVe1zS3m5flq2Lx2Fa0c',
    sprint: 'https://buy.stripe.com/aFa6oIfqI4q9ddi0Dp2Fa0d',
    retainer: 'https://buy.stripe.com/28E4gAdiA6yh3CIadZ2Fa0e',
  };

  const INTAKE_PACKAGES = {
    rescue: {
      id: 'rescue',
      name: 'Claude Code & MCP Security Rescue',
      priceLabel: '$399 (Fixed Scope · 48h delivery · 100% credited to Sprint)',
      paymentTerms: '100% fixed fee ($399, 100% credited to $1,500 Sprint within 30 days) via Stripe or Contra',
      issueTitle: 'Claude Code & MCP Security Rescue ($399) Inquiry',
      deliverables: [
        'Audit & harden Claude Code (PreToolUse / managed-settings.json) & MCP configs',
        'Fix OpenAI Strict & Gemini breaking tool schemas + cut tools/list token tax',
        'Deliver reviewed Pull Request + agentgate.lock.json + CI gate',
      ],
    },
    sprint: {
      id: 'sprint',
      name: 'AI Agent & MCP Hardening Sprint',
      priceLabel: '$1,500 (5-7 days · $750 upfront / $750 on final PR)',
      paymentTerms: '50/50 split ($750 upfront / $750 on final PR) + 1-page MSA ($1,200 agency wholesale) via Stripe or Contra',
      issueTitle: 'AI Agent & MCP Hardening Sprint ($1,500) Inquiry',
      deliverables: [
        'mcpcheck 3-model schema compliance (Claude, OpenAI Strict, Gemini)',
        'agentgate command firewall + Claude Code managed-settings.json & PreToolUse hooks',
        'Dev/prod credential isolation review + SHA-256 lockfiles',
        'swarmtrace cost/cache baseline + JUnit CI regression evals',
        '60 days Hosted AgentGate Relay Team ($49/mo) pre-wired for Slack HITL approvals',
      ],
    },
    retainer: {
      id: 'retainer',
      name: 'Monthly Agent-Ops Care Retainer',
      priceLabel: '$450/mo (Up to 4 reviewed PRs/mo)',
      paymentTerms: '$450/month recurring via Stripe Payment Link or Contra rail',
      issueTitle: 'Monthly Agent-Ops Care Retainer ($450/mo) Inquiry',
      deliverables: [
        'Weekly MCP schema drift & rug-pull lockfile monitoring',
        'Model-upgrade A/B trajectory evals before switching models',
        'Priority triage & up to 4 reviewed PRs per month',
      ],
    },
  };

  const DEFAULT_BLOCKER_TEXT = 'OpenAI strict schema failures, high token spend, or missing prod guardrails';

  const WORKDAYS_PER_MONTH = 22;
  const MONTHS_PER_YEAR = 12;
  const TOKENS_PER_TOOL = 260;
  const BASELINE_PAYLOAD_TOKENS_PER_TURN = 15000;
  const SCHEMA_RECOVERY_SHARE = 0.50;
  const LOOP_RECOVERY_SHARE = 0.70;

  const ALLOWED_FAIL_ON = new Set(['critical', 'high', 'medium']);
  const DEFAULT_TOOLS_PATH = 'mcp/tools.json';
  const DEFAULT_TRACE_PATH = 'artifacts/agent-trace.jsonl';

  const MODEL_NAMES = {
    '15': 'Claude Opus 4',
    '3': 'Claude Sonnet 4',
    '1.25': 'GPT-5',
    '0.15': 'Gemini 2.5 Flash',
  };

  const BENCHMARK_TURNS_PER_1K_SESSIONS = 20_000;
  const BENCHMARK_MODEL_NAMES = {
    '15': 'Claude Opus 4 ($15/1M)',
    '3': 'Claude Sonnet 4 ($3/1M)',
    '0.15': 'Gemini 2.5 Flash ($0.15/1M)',
  };

  // Exact reproducible MCP archetype benchmark results matching `agentops benchmark --json` (20 turns/session)
  const BENCHMARK_ARCHETYPES = [
    {
      id: 'cloud-infra-ops',
      category: 'infrastructure',
      tools: 2,
      tokensPerTurn: 273,
      claude: false,
      openaiStrict: false,
      gemini: false,
      initialScore: 22,
      initialGrade: 'F',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'github-repo-tools',
      category: 'developer-tools',
      tools: 2,
      tokensPerTurn: 879,
      claude: true,
      openaiStrict: false,
      gemini: false,
      initialScore: 44,
      initialGrade: 'D',
      fixedScore: 92,
      fixedGrade: 'A',
    },
    {
      id: 'billing-ledger-api',
      category: 'finance',
      tools: 2,
      tokensPerTurn: 190,
      claude: true,
      openaiStrict: false,
      gemini: false,
      initialScore: 52,
      initialGrade: 'D',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'browser-automation',
      category: 'browser',
      tools: 2,
      tokensPerTurn: 270,
      claude: true,
      openaiStrict: false,
      gemini: false,
      initialScore: 76,
      initialGrade: 'B',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'sql-query-ops',
      category: 'database',
      tools: 2,
      tokensPerTurn: 199,
      claude: true,
      openaiStrict: false,
      gemini: true,
      initialScore: 76,
      initialGrade: 'B',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'issue-tracker-sync',
      category: 'project-management',
      tools: 4,
      tokensPerTurn: 476,
      claude: true,
      openaiStrict: true,
      gemini: true,
      initialScore: 100,
      initialGrade: 'A',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'filesystem-scoped',
      category: 'filesystem',
      tools: 3,
      tokensPerTurn: 249,
      claude: true,
      openaiStrict: true,
      gemini: true,
      initialScore: 100,
      initialGrade: 'A',
      fixedScore: 100,
      fixedGrade: 'A',
    },
    {
      id: 'docs-rag-search',
      category: 'knowledge-base',
      tools: 2,
      tokensPerTurn: 143,
      claude: true,
      openaiStrict: true,
      gemini: true,
      initialScore: 100,
      initialGrade: 'A',
      fixedScore: 100,
      fixedGrade: 'A',
    },
  ];

  let activeBenchmarkFilter = 'all';

  const elements = {
    agents: document.getElementById('roi-agents'),
    turns: document.getElementById('roi-turns'),
    tools: document.getElementById('roi-tools'),
    model: document.getElementById('roi-model'),
    waste: document.getElementById('roi-waste'),

    agentsVal: document.getElementById('roi-agents-val'),
    turnsVal: document.getElementById('roi-turns-val'),
    toolsVal: document.getElementById('roi-tools-val'),
    modelVal: document.getElementById('roi-model-val'),
    wasteVal: document.getElementById('roi-waste-val'),

    presetSolo: document.getElementById('preset-solo'),
    presetTeam: document.getElementById('preset-team'),
    presetOrg: document.getElementById('preset-org'),

    outSchemaMonthly: document.getElementById('out-schema-monthly'),
    outSchemaAnnual: document.getElementById('out-schema-annual'),
    outWasteMonthly: document.getElementById('out-waste-monthly'),
    outWasteAnnual: document.getElementById('out-waste-annual'),
    outRecoverableAnnual: document.getElementById('out-recoverable-annual'),
    outRecoverableDetail: document.getElementById('out-recoverable-detail'),
    outGrossMonthly: document.getElementById('out-gross-monthly'),

    barSchema: document.getElementById('bar-schema'),
    barLoop: document.getElementById('bar-loop'),
    barKeep: document.getElementById('bar-keep'),
    legSchema: document.getElementById('leg-schema'),
    legLoop: document.getElementById('leg-loop'),
    legKeep: document.getElementById('leg-keep'),

    gateAgentGate: document.getElementById('gate-agentgate'),
    gateMcpCheck: document.getElementById('gate-mcpcheck'),
    gateSwarmTrace: document.getElementById('gate-swarmtrace'),
    ciFailOn: document.getElementById('ci-fail-on'),
    ciMaxUsd: document.getElementById('ci-max-usd'),
    ciToolsPath: document.getElementById('ci-tools-path'),
    ciTracePath: document.getElementById('ci-trace-path'),
    ciStatus: document.getElementById('ci-status'),

    workflowCode: document.getElementById('workflow-yaml-code'),
    bootstrapCode: document.getElementById('bootstrap-cli-code'),

    benchmarkModel: document.getElementById('benchmark-model'),
    benchmarkStatus: document.getElementById('benchmark-status'),
    benchmarkTbody: document.getElementById('benchmark-tbody'),
    benchmarkChips: Array.from(document.querySelectorAll('#mcp-benchmark .chip-btn[data-filter]')),

    intakeSection: document.getElementById('intake-generator'),
    intakeForm: document.getElementById('intake-form'),
    intakePackage: document.getElementById('intake-package'),
    intakeRepo: document.getElementById('intake-repo'),
    intakeBlocker: document.getElementById('intake-blocker'),
    intakeStatus: document.getElementById('intake-status'),
    intakeBriefCode: document.getElementById('intake-brief-code'),
    intakeCtaLink: document.getElementById('intake-cta-link'),
    intakeCtaNote: document.getElementById('intake-cta-note'),
    intakeStackChecks: Array.from(document.querySelectorAll('#intake-form input[name="stack"]')),
    tierSelectButtons: Array.from(document.querySelectorAll('#services button[data-select-package]')),
  };

  function formatUsd(amount) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }

  function formatInt(num) {
    return new Intl.NumberFormat('en-US').format(Math.round(num));
  }

  function formatTokens(tokens) {
    if (tokens >= 1_000_000_000) {
      return `${(tokens / 1_000_000_000).toFixed(2)}B`;
    }
    if (tokens >= 1_000_000) {
      return `${(tokens / 1_000_000).toFixed(1)}M`;
    }
    if (tokens >= 1_000) {
      return `${(tokens / 1_000).toFixed(1)}K`;
    }
    return String(Math.round(tokens));
  }

  function syncSliderVisual(slider) {
    if (!slider) return;
    slider.style.setProperty('--attr-min', slider.min || '0');
    slider.style.setProperty('--attr-max', slider.max || '100');
    slider.style.setProperty('--control-value', slider.value);
  }

  function clampInt(raw, min, max, fallback) {
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function clampFloat(raw, min, max, fallback) {
    const parsed = Number.parseFloat(String(raw));
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function updateRoi() {
    const agents = clampInt(elements.agents.value, 1, 100, 5);
    const turnsPerDay = clampInt(elements.turns.value, 10, 400, 80);
    const tools = clampInt(elements.tools.value, 5, 80, 25);
    const modelRate = clampFloat(elements.model.value, 0.01, 100, 3);
    const wastePct = clampInt(elements.waste.value, 5, 60, 25);

    for (const slider of [elements.agents, elements.turns, elements.tools, elements.waste]) {
      syncSliderVisual(slider);
    }

    const schemaTokensPerTurn = tools * TOKENS_PER_TOOL;
    const monthlyTurns = agents * turnsPerDay * WORKDAYS_PER_MONTH;
    const monthlySchemaTokens = monthlyTurns * schemaTokensPerTurn;
    const monthlyWorkloadTokens = monthlyTurns * BASELINE_PAYLOAD_TOKENS_PER_TURN;
    const monthlyGrossTokens = monthlySchemaTokens + monthlyWorkloadTokens;

    const monthlySchemaUsd = (monthlySchemaTokens / 1_000_000) * modelRate;
    const annualSchemaUsd = monthlySchemaUsd * MONTHS_PER_YEAR;

    const monthlyGrossUsd = (monthlyGrossTokens / 1_000_000) * modelRate;
    const monthlyWasteUsd = monthlyGrossUsd * (wastePct / 100);
    const annualWasteUsd = monthlyWasteUsd * MONTHS_PER_YEAR;

    const annualRecoverableUsd =
      annualSchemaUsd * SCHEMA_RECOVERY_SHARE + annualWasteUsd * LOOP_RECOVERY_SHARE;
    const monthlyRecoverableUsd = annualRecoverableUsd / MONTHS_PER_YEAR;

    elements.agentsVal.textContent = `${agents} ${agents === 1 ? 'agent' : 'agents'}`;
    elements.turnsVal.textContent = `${turnsPerDay} turns/day`;
    elements.toolsVal.textContent = `${tools} tools (~${formatInt(schemaTokensPerTurn)} tok/turn)`;
    elements.modelVal.textContent = `$${modelRate.toFixed(2)} / 1M`;
    elements.wasteVal.textContent = `${wastePct}%`;

    elements.agents.setAttribute('aria-valuetext', `${agents} active agents`);
    elements.turns.setAttribute('aria-valuetext', `${turnsPerDay} turns per workday`);
    elements.tools.setAttribute('aria-valuetext', `${tools} loaded MCP tools`);
    elements.waste.setAttribute('aria-valuetext', `${wastePct} percent loop and cache-bust waste`);

    elements.outSchemaMonthly.textContent = `${formatUsd(monthlySchemaUsd)} / mo`;
    elements.outSchemaAnnual.textContent = `${formatUsd(annualSchemaUsd)} / yr · ${formatTokens(monthlySchemaTokens)} tok/mo`;

    elements.outWasteMonthly.textContent = `${formatUsd(monthlyWasteUsd)} / mo`;
    elements.outWasteAnnual.textContent = `${formatUsd(annualWasteUsd)} / yr across ${formatInt(monthlyTurns)} turns/mo`;

    elements.outRecoverableAnnual.textContent = `${formatUsd(annualRecoverableUsd)} / yr`;
    const modelName = MODEL_NAMES[elements.model.value] || 'Selected Model';
    elements.outRecoverableDetail.textContent = `${formatUsd(monthlyRecoverableUsd)} / mo on ${modelName} · Assumes 50% schema trim + 70% loop/cache-bust elimination`;
    elements.outGrossMonthly.textContent = `${formatUsd(monthlyGrossUsd)} / mo total`;

    const schemaShareOfGross = monthlyGrossUsd > 0 ? (monthlySchemaUsd / monthlyGrossUsd) * 100 : 0;
    const loopShareOfGross = wastePct;
    const adjustedSchemaShare = Math.min(schemaShareOfGross, Math.max(0, 100 - loopShareOfGross));
    const keepShare = Math.max(0, 100 - adjustedSchemaShare - loopShareOfGross);

    elements.barSchema.style.width = `${adjustedSchemaShare.toFixed(1)}%`;
    elements.barLoop.style.width = `${loopShareOfGross.toFixed(1)}%`;
    elements.barKeep.style.width = `${keepShare.toFixed(1)}%`;

    elements.legSchema.textContent = `Schema Tax (${Math.round(schemaShareOfGross)}%)`;
    elements.legLoop.textContent = `Loop / Cache Waste (${Math.round(loopShareOfGross)}%)`;
    elements.legKeep.textContent = `Remaining Workload (${Math.round(keepShare)}%)`;
  }

  function applyTeamPreset(agents, turns) {
    elements.agents.value = String(agents);
    elements.turns.value = String(turns);
    updateRoi();
  }

  function sanitizeRepoPath(raw, fallback) {
    if (typeof raw !== 'string') return fallback;
    const cleaned = raw
      .replace(/[^a-zA-Z0-9._/@-]/g, '')
      .replace(/^[/@-]+/, '');

    if (!cleaned) return fallback;

    const segments = cleaned
      .split('/')
      .map((part) => part.trim())
      .filter((part) => part.length > 0 && part !== '.' && part !== '..');

    if (segments.length === 0) return fallback;
    const joined = segments.join('/');
    if (joined.startsWith('-') || joined.startsWith('@') || joined.startsWith('/')) {
      return fallback;
    }
    return joined;
  }

  function formatCliUsd(value) {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  }

  function buildWorkflowYaml(config) {
    const lines = [
      'name: Agent-Ops Suite Gate',
      '',
      'on:',
      '  push:',
      '    branches: [main, master]',
      '  pull_request:',
      '',
      'permissions:',
      '  contents: read',
      '',
      'jobs:',
      '  agent-ops-gate:',
      '    name: Pre-Ship · Runtime · Post-Run Gates',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - name: Checkout repository',
      '        uses: actions/checkout@v4',
    ];

    if (config.agentgate) {
      lines.push(
        '',
        '      - name: AgentGate Config & Secret Audit',
        '        uses: randysalars/agentgate-cli@v0.2.4',
        '        with:',
        '          target-dir: .',
        `          fail-on: ${config.failOn}`,
        "          sarif-file: 'agentgate.sarif'",
        "          github-summary: 'true'"
      );
    }

    if (config.mcpcheck) {
      lines.push(
        '',
        '      - name: MCPCheck 3-Model Schema Gate',
        '        uses: randysalars/mcpcheck-cli@v0.1.1',
        '        with:',
        `          tools-file: '${config.toolsPath}'`,
        `          fail-on: ${config.failOn}`,
        "          export-lock: 'agentgate.lock.json'",
        "          github-summary: 'true'"
      );
    }

    if (config.swarmtrace) {
      lines.push(
        '',
        `      # Session budget target: $${config.maxUsdDisplay} USD (agentgate.policy.json)`,
        '      - name: SwarmTrace CI Eval Gate',
        '        uses: randysalars/swarmtrace-cli@v0.1.1',
        '        with:',
        `          trace-file: '${config.tracePath}'`,
        "          rules-file: 'swarmtrace.eval.json'",
        `          fail-on: ${config.failOn}`,
        "          junit-file: 'swarmtrace-junit.xml'",
        "          github-summary: 'true'"
      );
    }

    if (!config.agentgate && !config.mcpcheck && !config.swarmtrace) {
      lines.push(
        '',
        '      - name: No gates selected',
        '        run: |',
        '          echo "Enable at least one Agent-Ops gate in the builder above."'
      );
    }

    return lines.join('\n');
  }

  function createEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function gradeBadgeClass(grade) {
    if (grade === 'A') return 'stage-badge badge-ok';
    if (grade === 'B') return 'stage-badge badge-info';
    if (grade === 'C') return 'stage-badge badge-warn';
    return 'stage-badge badge-crit';
  }

  function createCompatBadge(passed) {
    return createEl(
      'span',
      passed ? 'stage-badge badge-ok' : 'stage-badge badge-crit',
      passed ? 'Pass' : 'Fail'
    );
  }

  function matchesBenchmarkFilter(row, filterKey) {
    if (filterKey === 'fails-openai') return !row.openaiStrict;
    if (filterKey === 'fails-gemini') return !row.gemini;
    if (filterKey === 'ready-all') return row.claude && row.openaiStrict && row.gemini;
    return true;
  }

  function renderBenchmark() {
    if (!elements.benchmarkTbody || !elements.benchmarkModel) return;

    const rate = clampFloat(elements.benchmarkModel.value, 0.01, 100, 3);
    const rateLabel = BENCHMARK_MODEL_NAMES[elements.benchmarkModel.value] || `$${rate.toFixed(2)}/1M`;
    const filtered = BENCHMARK_ARCHETYPES.filter((row) =>
      matchesBenchmarkFilter(row, activeBenchmarkFilter)
    );

    const fragment = document.createDocumentFragment();
    for (const item of filtered) {
      const tr = document.createElement('tr');

      const th = document.createElement('th');
      th.setAttribute('scope', 'row');
      const archWrap = createEl('div', 'archetype-cell');
      archWrap.append(
        createEl('span', 'archetype-slug', item.id),
        createEl('span', 'archetype-cat', item.category)
      );
      th.append(archWrap);
      tr.append(th);

      tr.append(createEl('td', 'num-cell', formatInt(item.tools)));
      tr.append(createEl('td', 'num-cell', `${formatInt(item.tokensPerTurn)} tok`));

      const taxUsd = ((item.tokensPerTurn * BENCHMARK_TURNS_PER_1K_SESSIONS) / 1_000_000) * rate;
      tr.append(createEl('td', 'num-cell tax-cell', formatUsd(taxUsd)));

      const tdClaude = document.createElement('td');
      tdClaude.append(createCompatBadge(item.claude));
      tr.append(tdClaude);

      const tdOai = document.createElement('td');
      tdOai.append(createCompatBadge(item.openaiStrict));
      tr.append(tdOai);

      const tdGem = document.createElement('td');
      tdGem.append(createCompatBadge(item.gemini));
      tr.append(tdGem);

      const tdScore = document.createElement('td');
      const flow = createEl('div', 'score-flow');
      const arrow = createEl('span', 'score-arrow', '->');
      arrow.setAttribute('aria-hidden', 'true');
      flow.append(
        createEl('span', gradeBadgeClass(item.initialGrade), `${item.initialScore} (${item.initialGrade})`),
        arrow,
        createEl('span', gradeBadgeClass(item.fixedGrade), `${item.fixedScore} (${item.fixedGrade})`)
      );
      tdScore.append(flow);
      tr.append(tdScore);

      fragment.append(tr);
    }

    elements.benchmarkTbody.replaceChildren(fragment);

    if (elements.benchmarkStatus) {
      elements.benchmarkStatus.textContent = `Showing ${filtered.length} of ${BENCHMARK_ARCHETYPES.length} synthetic archetypes at ${rateLabel} · 20,000 turns / 1k sessions.`;
    }
  }

  function updateCiBuilder() {
    const failOn = ALLOWED_FAIL_ON.has(elements.ciFailOn.value) ? elements.ciFailOn.value : 'high';
    const maxUsd = clampFloat(elements.ciMaxUsd.value, 0.1, 10000, 5);
    const maxUsdCli = formatCliUsd(maxUsd);
    const maxUsdDisplay = maxUsd.toFixed(2);

    const rawTools = elements.ciToolsPath.value;
    const rawTrace = elements.ciTracePath.value;
    const toolsPath = sanitizeRepoPath(rawTools, DEFAULT_TOOLS_PATH);
    const tracePath = sanitizeRepoPath(rawTrace, DEFAULT_TRACE_PATH);

    const config = {
      agentgate: Boolean(elements.gateAgentGate.checked),
      mcpcheck: Boolean(elements.gateMcpCheck.checked),
      swarmtrace: Boolean(elements.gateSwarmTrace.checked),
      failOn,
      maxUsdCli,
      maxUsdDisplay,
      toolsPath,
      tracePath,
    };

    const statusNotes = [];
    if (rawTools.trim() && toolsPath !== rawTools.trim()) {
      statusNotes.push(`Sanitized tools manifest path to "${toolsPath}".`);
    }
    if (rawTrace.trim() && tracePath !== rawTrace.trim()) {
      statusNotes.push(`Sanitized trace fixture path to "${tracePath}".`);
    }
    if (!config.agentgate && !config.mcpcheck && !config.swarmtrace) {
      statusNotes.push('Select at least one gate to generate an active CI job.');
    }
    elements.ciStatus.textContent = statusNotes.join(' ');

    elements.workflowCode.textContent = buildWorkflowYaml(config);
    const cliParts = [
      'npx git+https://github.com/randysalars/agentops-kit.git init .',
      `--fail-on ${failOn}`,
      `--max-usd ${maxUsdCli}`,
    ];
    if (config.mcpcheck) {
      cliParts.push(`--tools-file ${toolsPath}`);
    }
    if (config.swarmtrace) {
      cliParts.push(`--trace-file ${tracePath}`);
    }
    elements.bootstrapCode.textContent = cliParts.join(' ');
  }

  // Copy button handling following Modern Web Guidance (Invoker Commands + fallback)
  const copyTimers = new WeakMap();
  let lastAnnouncement = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.insetBlockStart = '0';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  function reportCopyResult(button, ok) {
    const tip = button.nextElementSibling;
    if (!tip) return;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastAnnouncement) {
      message += '\u00A0';
    }
    lastAnnouncement = message;

    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      tip.textContent = message;
    });

    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        tip.textContent = '';
      }, 2000)
    );
  }

  async function copyFromTarget(button, target) {
    if (!button || !target) return;
    const text = target.matches('input, textarea') ? target.value : target.textContent.trim();
    if (!text) return;

    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      } else {
        copied = legacyCopy(text);
      }
    } catch {
      try {
        copied = legacyCopy(text);
      } catch {
        copied = false;
      }
    }
    reportCopyResult(button, copied);
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (typeof event.command === 'string' && event.command.startsWith('--copy')) {
          copyFromTarget(event.source, event.target);
        }
      },
      true
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command^="--copy"]');
      if (!button) return;
      const targetId = button.getAttribute('commandfor');
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) copyFromTarget(button, target);
    });
  }

  // Intake Scope & Brief Generator (100% client-side, CSP connect-src 'none' safe)
  function sanitizeRepoUrl(raw) {
    if (typeof raw !== 'string') {
      return { value: '(not provided yet — will share privately at kickoff)', note: '' };
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return { value: '(not provided yet — will share privately at kickoff)', note: '' };
    }

    const stripped = trimmed
      .replace(/[\u0000-\u001F\u007F<>"'`]/g, '')
      .slice(0, 160);

    if (!stripped) {
      return {
        value: '(omitted — enter an https:// URL or org/repo slug)',
        note: 'Unsupported characters stripped from repository input.',
      };
    }

    if (/^(?:javascript|data|vbscript):/i.test(stripped)) {
      return {
        value: '(omitted — enter an https:// URL or org/repo slug)',
        note: 'Unsupported repository URL scheme; omitted from brief.',
      };
    }

    if (/^https?:\/\//i.test(stripped)) {
      try {
        const parsed = new URL(stripped);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return {
            value: parsed.href,
            note: stripped !== trimmed ? 'Sanitized unsafe characters from repository URL.' : '',
          };
        }
      } catch {
        return {
          value: '(omitted — enter a valid https:// URL or org/repo slug)',
          note: 'Invalid repository URL format; omitted from brief.',
        };
      }
    }

    const safeSlug = stripped.replace(/[^a-zA-Z0-9._/@:-]/g, '');
    if (!safeSlug) {
      return {
        value: '(omitted — enter a valid https:// URL or org/repo slug)',
        note: 'Unsupported characters stripped from repository input.',
      };
    }

    return {
      value: safeSlug,
      note: safeSlug !== trimmed ? 'Sanitized repository identifier.' : '',
    };
  }

  function sanitizeBlockerText(raw) {
    if (typeof raw !== 'string') return DEFAULT_BLOCKER_TEXT;
    const cleaned = raw
      .replace(/[\u0000-\u001F\u007F]+/g, ' ')
      .replace(/[<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    return cleaned || DEFAULT_BLOCKER_TEXT;
  }

  function buildIntakeBrief(pkg, repoValue, selectedStacks, blockerText) {
    const stackLine = selectedStacks.length > 0 ? selectedStacks.join(', ') : 'Not specified yet';
    return [
      `## AgentOps Hardening Scope Brief — ${pkg.name}`,
      `- Package: ${pkg.name} — ${pkg.priceLabel}`,
      `- Payment & Delivery: ${pkg.paymentTerms} (PR-only delivery)`,
      `- Repository: ${repoValue}`,
      `- Primary Stack: ${stackLine}`,
      `- Primary Blocker: ${blockerText}`,
      '',
      '### Included Deliverables',
      ...pkg.deliverables.map((item) => `- [ ] ${item}`),
      '',
      '### Delivery & Security Guardrails',
      '- PR-only delivery: all changes submitted via Pull Request for review and merge (no live production DB mutations).',
      '- AI tooling: zero-training commercial API terms; no contractual ZDR claimed without an executed Enterprise ZDR addendum.',
      '- Repo hygiene: regulated PII/PHI and raw .env production secrets excluded prior to kickoff.',
    ].join('\n');
  }

  function resolveCheckoutHref(pkgKey, issueTitle, briefText) {
    const fallback = 'https://github.com/randysalars/agentops-kit/issues/new';
    const rawTarget = CHECKOUT_LINKS[pkgKey] || CHECKOUT_LINKS.sprint || fallback;
    try {
      const url = new URL(rawTarget);
      if (url.protocol !== 'https:') {
        return { href: fallback, isGithubIssue: true };
      }
      const isGithubIssue =
        url.hostname === 'github.com' && url.pathname.endsWith('/issues/new');
      if (isGithubIssue) {
        url.searchParams.set('title', issueTitle);
        url.searchParams.set('body', briefText.slice(0, 1800));
      }
      return { href: url.href, isGithubIssue };
    } catch {
      return { href: fallback, isGithubIssue: true };
    }
  }

  function updateIntakeGenerator() {
    if (!elements.intakePackage || !elements.intakeBriefCode || !elements.intakeCtaLink) return;

    const pkgKey = Object.hasOwn(INTAKE_PACKAGES, elements.intakePackage.value)
      ? elements.intakePackage.value
      : 'sprint';
    const pkg = INTAKE_PACKAGES[pkgKey];

    const repoCheck = sanitizeRepoUrl(elements.intakeRepo ? elements.intakeRepo.value : '');
    const selectedStacks = elements.intakeStackChecks
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);
    const blockerText = sanitizeBlockerText(
      elements.intakeBlocker ? elements.intakeBlocker.value : ''
    );

    const statusParts = [];
    if (repoCheck.note) statusParts.push(repoCheck.note);
    if (selectedStacks.length === 0) {
      statusParts.push('Select at least one stack item to sharpen your scope brief.');
    }
    if (elements.intakeStatus) {
      elements.intakeStatus.textContent = statusParts.join(' ');
    }

    const briefText = buildIntakeBrief(pkg, repoCheck.value, selectedStacks, blockerText);
    elements.intakeBriefCode.textContent = briefText;

    const resolved = resolveCheckoutHref(pkgKey, pkg.issueTitle, briefText);
    elements.intakeCtaLink.setAttribute('href', resolved.href);
    elements.intakeCtaLink.textContent = resolved.isGithubIssue
      ? 'Open Pre-Filled Inquiry'
      : 'Proceed to Stripe Checkout';
    if (elements.intakeCtaNote) {
      elements.intakeCtaNote.textContent = resolved.isGithubIssue
        ? 'Opens a pre-filled GitHub Issue on agentops-kit (or swap CHECKOUT_LINKS in app.js for Stripe/Contra).'
        : 'Opens direct Stripe checkout for this package. Copy your intake brief above to include at kickoff.';
    }
  }

  function selectServicePackage(pkgKey) {
    if (!elements.intakePackage || !Object.hasOwn(INTAKE_PACKAGES, pkgKey)) return;
    elements.intakePackage.value = pkgKey;
    updateIntakeGenerator();

    if (elements.intakeSection) {
      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      elements.intakeSection.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
    elements.intakePackage.focus({ preventScroll: true });
  }

  // Event bindings
  for (const el of [elements.agents, elements.turns, elements.tools, elements.waste]) {
    el.addEventListener('input', updateRoi);
  }
  elements.model.addEventListener('change', updateRoi);

  elements.presetSolo.addEventListener('click', () => applyTeamPreset(1, 50));
  elements.presetTeam.addEventListener('click', () => applyTeamPreset(5, 80));
  elements.presetOrg.addEventListener('click', () => applyTeamPreset(25, 120));

  for (const el of [
    elements.gateAgentGate,
    elements.gateMcpCheck,
    elements.gateSwarmTrace,
    elements.ciFailOn,
  ]) {
    el.addEventListener('change', updateCiBuilder);
  }
  for (const el of [elements.ciMaxUsd, elements.ciToolsPath, elements.ciTracePath]) {
    el.addEventListener('input', updateCiBuilder);
  }

  for (const chip of elements.benchmarkChips) {
    chip.addEventListener('click', () => {
      activeBenchmarkFilter = chip.getAttribute('data-filter') || 'all';
      for (const btn of elements.benchmarkChips) {
        btn.setAttribute('aria-pressed', btn === chip ? 'true' : 'false');
      }
      renderBenchmark();
    });
  }
  if (elements.benchmarkModel) {
    elements.benchmarkModel.addEventListener('change', renderBenchmark);
  }

  if (elements.intakeForm) {
    elements.intakeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      updateIntakeGenerator();
    });
  }
  if (elements.intakePackage) {
    elements.intakePackage.addEventListener('change', updateIntakeGenerator);
  }
  for (const el of [elements.intakeRepo, elements.intakeBlocker]) {
    if (el) el.addEventListener('input', updateIntakeGenerator);
  }
  for (const cb of elements.intakeStackChecks) {
    cb.addEventListener('change', updateIntakeGenerator);
  }
  for (const btn of elements.tierSelectButtons) {
    btn.addEventListener('click', () => {
      const pkgKey = btn.getAttribute('data-select-package');
      if (pkgKey) selectServicePackage(pkgKey);
    });
  }

  updateRoi();
  renderBenchmark();
  updateCiBuilder();
  updateIntakeGenerator();
})();
