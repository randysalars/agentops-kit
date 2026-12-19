import assert from 'node:assert/strict';
import test from 'node:test';
import { AgenticWorkflowEngine } from './workflow.mjs';

test('4-stage hardened agentic workflow enforces dedup, budget cap, tamper/replay rejection, and secret redaction', () => {
  const engine = new AgenticWorkflowEngine({ maxUsdBudget: 0.5, minFitScore: 70 });

  // Stage 1: Idempotent dedup
  const batch = engine.ingest([
    { id: 'rfp-001', company: 'Northstar Logistics', fitScore: 92, estimatedValueUsd: 45000, apiKey: 'demo_secret_token_99' },
    { id: 'rfp-001', company: 'Northstar Logistics', fitScore: 92, estimatedValueUsd: 45000 },
    { id: 'rfp-002', company: 'Low Fit Corp', fitScore: 40, estimatedValueUsd: 1000 },
    { id: 'rfp-003', company: 'Summit Health', fitScore: 88, estimatedValueUsd: 60000 },
  ]);
  assert.equal(batch.length, 3);

  // Stage 2: Deterministic filter + USD circuit breaker
  assert.equal(engine.triageAndDraft(batch[1]).action, 'skip');
  const step1 = engine.triageAndDraft(batch[0], { estimatedCostUsd: 0.35 });
  assert.equal(step1.action, 'await_approval');
  assert.equal(step1.ticket.redactedArgs.apiKey, '[REDACTED]');

  const overBudget = engine.triageAndDraft(batch[2], { estimatedCostUsd: 0.35 });
  assert.equal(overBudget.action, 'blocked');
  assert.equal(overBudget.status, 429);

  // Stage 3: Unapproved blocked, tampered blocked (403), valid succeeds once (200), replay blocked (409)
  const validPayload = {
    toolName: 'dispatch_rfp_response',
    args: { rfpId: 'rfp-001', company: 'Northstar Logistics', estimatedValueUsd: 45000, apiKey: 'demo_secret_token_99' },
  };
  assert.equal(engine.consumeTicket(step1.ticket.ticketId, validPayload).status, 403);
  assert.equal(engine.approveTicket(step1.ticket.ticketId, 'ops-lead').ok, true);

  const tampered = engine.consumeTicket(step1.ticket.ticketId, {
    toolName: 'dispatch_rfp_response',
    args: { ...validPayload.args, estimatedValueUsd: 4500000 },
  });
  assert.equal(tampered.status, 403);
  assert.equal(tampered.error, 'parameter_tampered');

  const ok = engine.consumeTicket(step1.ticket.ticketId, validPayload);
  assert.equal(ok.status, 200);

  const replay = engine.consumeTicket(step1.ticket.ticketId, validPayload);
  assert.equal(replay.status, 409);
  assert.equal(replay.error, 'already_consumed');

  // Stage 4: Hash-chained ledger intact and zero raw secret leaked
  assert.equal(engine.verifyLedger(), true);
  assert.equal(JSON.stringify(engine.ledger).includes('demo_secret_token_99'), false);
  const hb = engine.heartbeat();
  assert.equal(hb.ok, true);
  assert.equal(hb.ledgerIntact, true);
});
