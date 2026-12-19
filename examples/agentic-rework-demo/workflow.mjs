/**
 * Synthetic 4-Stage Hardened Agentic Operations Demo (Zero External Dependencies).
 * Illustrates idempotent intake, deterministic pre-filtering + hard USD budget cap,
 * single-use SHA-256 parameter-bound HITL approval, and redacted hash-chained audit logging.
 */

import crypto from 'node:crypto';

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

export function redactSensitive(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((v) => redactSensitive(v));
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/secret|token|password|apikey|authorization/i.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitive(v);
    }
  }
  return out;
}

export class AgenticWorkflowEngine {
  constructor({ maxUsdBudget = 10.0, minFitScore = 70 } = {}) {
    this.maxUsdBudget = maxUsdBudget;
    this.minFitScore = minFitScore;
    this.spentUsd = 0;
    this.seenIds = new Set();
    this.tickets = new Map();
    this.ledger = [];
  }

  /** Stage 1: Idempotent intake deduplication */
  ingest(records) {
    const accepted = [];
    for (const r of records) {
      if (!r?.id || this.seenIds.has(r.id)) continue;
      this.seenIds.add(r.id);
      accepted.push(r);
    }
    return accepted;
  }

  /** Stage 2: Deterministic pre-filter + hard reserve-before-act USD circuit breaker */
  triageAndDraft(record, { estimatedCostUsd = 0.25 } = {}) {
    if (Number(record.fitScore || 0) < this.minFitScore) {
      return { action: 'skip', reason: 'below_fit_threshold' };
    }
    if (this.spentUsd + estimatedCostUsd > this.maxUsdBudget) {
      return { action: 'blocked', status: 429, reason: 'budget_cap_exceeded' };
    }
    this.spentUsd = Number((this.spentUsd + estimatedCostUsd).toFixed(4));

    const toolName = 'dispatch_rfp_response';
    const args = {
      rfpId: record.id,
      company: record.company,
      estimatedValueUsd: record.estimatedValueUsd,
      apiKey: record.apiKey,
    };
    const fingerprint = sha256Hex(canonicalJson({ toolName, args }));
    const ticketId = `tkt_${sha256Hex(`${record.id}:${fingerprint}`).slice(0, 12)}`;
    const ticket = {
      ticketId,
      toolName,
      redactedArgs: redactSensitive(args),
      fingerprint,
      status: 'pending',
    };
    this.tickets.set(ticketId, ticket);
    this.#appendLedger('ticket_created', ticketId, ticket.redactedArgs);
    return { action: 'await_approval', ticket };
  }

  /** Stage 3a: Human approval (mirrors Slack Block Kit callback on relay.salars.net) */
  approveTicket(ticketId, actor) {
    const t = this.tickets.get(ticketId);
    if (!t || t.status !== 'pending') return { ok: false, status: 409 };
    t.status = 'approved';
    t.approvedBy = actor;
    this.#appendLedger('ticket_approved', ticketId, { actor });
    return { ok: true, ticket: t };
  }

  /** Stage 3b: Single-use canonical fingerprint verification (blocks tamper 403 & replay 409) */
  consumeTicket(ticketId, { toolName, args }) {
    const t = this.tickets.get(ticketId);
    if (!t) return { ok: false, status: 404, error: 'not_found' };
    if (t.status === 'consumed') return { ok: false, status: 409, error: 'already_consumed' };
    if (t.status !== 'approved') return { ok: false, status: 403, error: 'not_approved' };
    const presented = sha256Hex(canonicalJson({ toolName, args }));
    if (presented !== t.fingerprint) {
      this.#appendLedger('tamper_blocked', ticketId, { presented });
      return { ok: false, status: 403, error: 'parameter_tampered' };
    }
    t.status = 'consumed';
    this.#appendLedger('ticket_consumed', ticketId, { toolName });
    return { ok: true, status: 200, ticket: t };
  }

  /** Stage 4: Verify tamper-evident SHA-256 hash chain + emit heartbeat summary */
  verifyLedger() {
    let prev = 'GENESIS';
    for (const entry of this.ledger) {
      if (entry.prevHash !== prev) return false;
      const expected = sha256Hex(
        canonicalJson({
          seq: entry.seq,
          event: entry.event,
          ticketId: entry.ticketId,
          payload: entry.payload,
          prevHash: entry.prevHash,
        }),
      );
      if (entry.hash !== expected) return false;
      prev = entry.hash;
    }
    return true;
  }

  heartbeat() {
    return {
      ok: true,
      processed: this.seenIds.size,
      spentUsd: this.spentUsd,
      remainingUsd: Number((this.maxUsdBudget - this.spentUsd).toFixed(4)),
      ledgerEntries: this.ledger.length,
      ledgerIntact: this.verifyLedger(),
    };
  }

  #appendLedger(event, ticketId, payload) {
    const prevHash = this.ledger.length > 0 ? this.ledger[this.ledger.length - 1].hash : 'GENESIS';
    const seq = this.ledger.length + 1;
    const hash = sha256Hex(canonicalJson({ seq, event, ticketId, payload, prevHash }));
    this.ledger.push({ seq, event, ticketId, payload, prevHash, hash });
  }
}
