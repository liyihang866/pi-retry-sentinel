/**
 * The classification document is only worth something if it cannot go stale.
 *
 * Two things are checked here, both cheap:
 *
 *  1. Drift. pi added, removed or reworded a pattern in its retry classifier
 *     and no verdict exists for it. This is the failure that produced 0.1.2:
 *     the classifier was a spelling list nobody diffed against the upstream
 *     list, so `dial tcp … connection refused` and `getaddrinfo ENOTFOUND …`
 *     were invisible for two releases.
 *
 *  2. Shape. A verdict with no reason is a guess wearing a table. A verdict
 *     that cites evidence must cite something. `basis: "evidence"` with no
 *     string would be the same overclaim this project already shipped once.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
	NON_RETRYABLE,
	RETRYABLE,
	type Basis,
	type Verdict,
} from "./pi-classification.ts";
import { driftViolations } from "../scripts/pi-drift.mjs";

const VERDICTS: Verdict[] = ["stop", "report", "ignore"];
const BASES: Basis[] = ["evidence", "semantics", "none"];

describe("drift against the installed pi-ai", () => {
	const { violations, version, live } = driftViolations();

	test(`every pattern in pi-ai ${version} has a verdict`, () => {
		assert.deepEqual(violations, [], `\n  ${violations.join("\n  ")}`);
	});

	test("the snapshot is not empty", () => {
		assert.ok(live.retryable.length > 0, "parsed zero retryable patterns");
		assert.ok(live.nonRetryable.length > 0, "parsed zero non-retryable patterns");
	});
});

describe("shape of every verdict", () => {
	const all = [...RETRYABLE, ...NON_RETRYABLE];

	test("patterns are unique", () => {
		const seen = new Set();
		for (const r of all) {
			assert.ok(!seen.has(r.pattern), `duplicate: ${r.pattern}`);
			seen.add(r.pattern);
		}
	});

	test("verdicts and bases are from the closed sets", () => {
		for (const r of all) {
			assert.ok(VERDICTS.includes(r.verdict), `${r.pattern}: ${r.verdict}`);
			assert.ok(BASES.includes(r.basis), `${r.pattern}: ${r.basis}`);
		}
	});

	test("every verdict carries a reason that is not a restatement", () => {
		for (const r of all) {
			assert.ok(r.reason.trim().length > 8, `${r.pattern}: reason too short`);
			assert.notEqual(
				r.reason.trim().toLowerCase(),
				r.pattern.toLowerCase(),
				`${r.pattern}: reason just repeats the pattern`,
			);
		}
	});

	test("a claim of evidence carries the evidence", () => {
		for (const r of all) {
			if (r.basis === "evidence") {
				assert.ok(
					r.evidence && r.evidence.trim().length > 20,
					`${r.pattern}: basis "evidence" without an error string`,
				);
			} else {
				assert.equal(
					r.evidence,
					undefined,
					`${r.pattern}: cites evidence but is labelled "${r.basis}"`,
				);
			}
		}
	});

	test("pi's non-retryable list is never counted", () => {
		for (const r of NON_RETRYABLE) {
			assert.equal(r.verdict, "ignore", `${r.pattern} would be counted`);
		}
	});

	test("all three verdicts are used, so none is decorative", () => {
		for (const v of VERDICTS) {
			assert.ok(
				all.some((r) => r.verdict === v),
				`no pattern uses verdict "${v}"`,
			);
		}
	});
});
