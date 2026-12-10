import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  COMMERCIAL_PACKAGES,
  QUICKSTART_CLI_COMMAND,
  formatOfferRecommendationMarkdown,
  recommendCommercialPackage,
} from '../src/offer-qualifier.js';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function loadWebCommercialDefinitions() {
  const webAppSource = fs.readFileSync(path.join(REPO_ROOT, 'web', 'app.js'), 'utf8');
  const startIdx = webAppSource.indexOf('const CHECKOUT_LINKS =');
  const endIdx = webAppSource.indexOf('const DEFAULT_BLOCKER_TEXT =');
  assert.ok(startIdx !== -1 && endIdx > startIdx, 'Expected CHECKOUT_LINKS and INTAKE_PACKAGES in web/app.js');

  const snippet = `${webAppSource.slice(startIdx, endIdx)}\n({ CHECKOUT_LINKS, INTAKE_PACKAGES })`;
  return vm.runInNewContext(snippet, Object.create(null));
}

describe('offer-qualifier commercial parity', () => {
  it('matches web/app.js CHECKOUT_LINKS, INTAKE_PACKAGES, and expected priceUsd tiers verbatim', () => {
    const { CHECKOUT_LINKS, INTAKE_PACKAGES } = loadWebCommercialDefinitions();

    assert.deepEqual(Object.keys(COMMERCIAL_PACKAGES), ['rescue', 'sprint', 'retainer']);
    assert.deepEqual(Object.keys(CHECKOUT_LINKS), ['rescue', 'sprint', 'retainer']);
    assert.deepEqual(Object.keys(INTAKE_PACKAGES), ['rescue', 'sprint', 'retainer']);

    const expectedPrices = {
      rescue: 399,
      sprint: 1500,
      retainer: 450,
    };

    for (const tier of ['rescue', 'sprint', 'retainer']) {
      const commercial = COMMERCIAL_PACKAGES[tier];
      const intake = INTAKE_PACKAGES[tier];

      assert.equal(commercial.id, intake.id);
      assert.equal(commercial.name, intake.name);
      assert.equal(commercial.priceUsd, expectedPrices[tier]);
      assert.equal(commercial.priceLabel, intake.priceLabel);
      assert.equal(commercial.paymentTerms, intake.paymentTerms);
      assert.equal(commercial.issueTitle, intake.issueTitle);
      assert.equal(commercial.checkoutUrl, CHECKOUT_LINKS[tier]);
      assert.deepEqual([...commercial.deliverables], Array.from(intake.deliverables));
    }

    assert.equal(
      COMMERCIAL_PACKAGES.rescue.checkoutUrl,
      'https://buy.stripe.com/4gMeVe1zS3m5flq2Lx2Fa0c',
    );
    assert.equal(
      COMMERCIAL_PACKAGES.sprint.checkoutUrl,
      'https://buy.stripe.com/aFa6oIfqI4q9ddi0Dp2Fa0d',
    );
    assert.equal(
      COMMERCIAL_PACKAGES.retainer.checkoutUrl,
      'https://buy.stripe.com/28E4gAdiA6yh3CIadZ2Fa0e',
    );
  });
});

describe('recommendCommercialPackage routing and boundary clamping', () => {
  it('routes low-signal and empty inputs to the $399 rescue package', () => {
    const emptyResult = recommendCommercialPackage();
    assert.equal(emptyResult.packageId, 'rescue');
    assert.equal(emptyResult.package.priceUsd, 399);
    assert.equal(emptyResult.estimatedPaybackDays, null);
    assert.equal(emptyResult.nextStepCommand, QUICKSTART_CLI_COMMAND);

    const belowThreshold = recommendCommercialPackage({
      schemaFailures: 4,
      monthlyTokenWasteUsd: 999.99,
      needsRuntimeFirewall: false,
      teamSize: 4,
      wantsOngoingDriftMonitoring: false,
    });
    assert.equal(belowThreshold.packageId, 'rescue');
    assert.equal(belowThreshold.estimatedPaybackDays, 12);
  });

  it('routes to sprint on any sprint trigger threshold', () => {
    assert.equal(
      recommendCommercialPackage({ needsRuntimeFirewall: true }).packageId,
      'sprint',
    );
    assert.equal(
      recommendCommercialPackage({ schemaFailures: 5 }).packageId,
      'sprint',
    );
    assert.equal(
      recommendCommercialPackage({ monthlyTokenWasteUsd: 1000 }).packageId,
      'sprint',
    );
    assert.equal(
      recommendCommercialPackage({ teamSize: 5 }).packageId,
      'sprint',
    );

    const sprintWithWaste = recommendCommercialPackage({ monthlyTokenWasteUsd: 1500 });
    assert.equal(sprintWithWaste.packageId, 'sprint');
    assert.equal(sprintWithWaste.estimatedPaybackDays, 30);
  });

  it('routes to retainer when wantsOngoingDriftMonitoring is true and notes sprint-first for high risk', () => {
    const pureRetainer = recommendCommercialPackage({
      wantsOngoingDriftMonitoring: true,
      monthlyTokenWasteUsd: 450,
    });
    assert.equal(pureRetainer.packageId, 'retainer');
    assert.equal(pureRetainer.package.priceUsd, 450);
    assert.equal(pureRetainer.estimatedPaybackDays, 30);
    assert.doesNotMatch(pureRetainer.rationale, /start with the AI Agent & MCP Hardening Sprint/i);

    const retainerWithFirewall = recommendCommercialPackage({
      wantsOngoingDriftMonitoring: true,
      needsRuntimeFirewall: true,
    });
    assert.equal(retainerWithFirewall.packageId, 'retainer');
    assert.match(retainerWithFirewall.rationale, /sprint/i);

    const retainerWithHighFailures = recommendCommercialPackage({
      wantsOngoingDriftMonitoring: true,
      schemaFailures: 7,
    });
    assert.equal(retainerWithHighFailures.packageId, 'retainer');
    assert.match(retainerWithHighFailures.rationale, /sprint/i);
  });

  it('clamps negative, zero, NaN, Infinity, and string inputs safely', () => {
    const negativeSignals = recommendCommercialPackage({
      schemaFailures: -10,
      monthlyTokenWasteUsd: -500,
      teamSize: -4,
      needsRuntimeFirewall: false,
      wantsOngoingDriftMonitoring: false,
    });
    assert.equal(negativeSignals.packageId, 'rescue');
    assert.equal(negativeSignals.estimatedPaybackDays, null);

    const nanSignals = recommendCommercialPackage({
      schemaFailures: Number.NaN,
      monthlyTokenWasteUsd: Number.POSITIVE_INFINITY,
      teamSize: Number.NEGATIVE_INFINITY,
      needsRuntimeFirewall: 'true',
      wantsOngoingDriftMonitoring: 'true',
    });
    assert.equal(nanSignals.packageId, 'rescue');
    assert.equal(nanSignals.estimatedPaybackDays, null);

    const nonNumericStrings = recommendCommercialPackage({
      schemaFailures: 'not-a-number',
      monthlyTokenWasteUsd: 'NaN',
      teamSize: '   ',
    });
    assert.equal(nonNumericStrings.packageId, 'rescue');
    assert.equal(nonNumericStrings.estimatedPaybackDays, null);

    const numericStringSprint = recommendCommercialPackage({
      monthlyTokenWasteUsd: '1500',
    });
    assert.equal(numericStringSprint.packageId, 'sprint');
    assert.equal(numericStringSprint.estimatedPaybackDays, 30);

    const invalidRoot = recommendCommercialPackage(null);
    assert.equal(invalidRoot.packageId, 'rescue');
    assert.equal(invalidRoot.estimatedPaybackDays, null);
  });
});

describe('formatOfferRecommendationMarkdown', () => {
  it('renders concise markdown with price, payment terms, checkout URL, rationale, and CLI quickstart', () => {
    const rec = recommendCommercialPackage({
      schemaFailures: 6,
      monthlyTokenWasteUsd: 1200,
    });
    const md = formatOfferRecommendationMarkdown(rec);

    assert.match(md, /AI Agent & MCP Hardening Sprint/);
    assert.match(md, /\$1,500 \(5-7 days · \$750 upfront \/ \$750 on final PR\)/);
    assert.match(md, /50\/50 split \(\$750 upfront \/ \$750 on final PR\)/);
    assert.match(md, /https:\/\/buy\.stripe\.com\/aFa6oIfqI4q9ddi0Dp2Fa0d/);
    assert.match(md, /38 days/);
    assert.match(md, /npx git\+https:\/\/github\.com\/randysalars\/agentops-kit\.git init \./);
    assert.equal(md.includes('\u2014'), false);
    assert.equal(/^---$/m.test(md), false);
  });

  it('sanitizes injected control characters, HTML angle brackets, and unsafe URLs', () => {
    const md = formatOfferRecommendationMarkdown({
      packageId: 'rescue',
      package: {
        ...COMMERCIAL_PACKAGES.rescue,
        checkoutUrl: 'javascript:alert(1)',
      },
      rationale: 'Line1\r\n<script>alert(1)</script>\x07Line2',
      nextStepCommand: QUICKSTART_CLI_COMMAND,
      estimatedPaybackDays: 0,
    });

    assert.equal(md.includes('<script>'), false);
    assert.equal(md.includes('javascript:alert(1)'), false);
    assert.match(md, /\[invalid-url\]/);
    assert.match(md, /N\/A \(no monthly token waste baseline provided\)/);
    assert.equal(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(md), false);
  });
});
