/**
 * Compare the verdicts in test/pi-classification.ts against pi's live list.
 *
 * Used twice: by `npm run classification -- --check` as a gate, and by
 * test/pi-drift.test.ts so a plain `npm test` catches it too.
 */

import { NON_RETRYABLE, RETRYABLE } from "../test/pi-classification.ts";
import { piAiVersion, piPatterns } from "./pi-patterns.mjs";

export function driftViolations() {
	const live = piPatterns();
	const violations = [];

	function reconcile(liveList, ours, label) {
		const liveSet = new Set(liveList);
		const ourSet = new Set(ours.map((r) => r.pattern));

		for (const pattern of liveList) {
			if (!ourSet.has(pattern)) {
				violations.push(`${label}: no verdict for new pi pattern → ${pattern}`);
			}
		}
		for (const pattern of ourSet) {
			if (!liveSet.has(pattern)) {
				violations.push(
					`${label}: verdict for a pattern pi no longer has → ${pattern}`,
				);
			}
		}
		if (ours.length !== ourSet.size) {
			violations.push(
				`${label}: duplicate verdicts in test/pi-classification.ts`,
			);
		}
	}

	reconcile(live.nonRetryable, NON_RETRYABLE, "non-retryable");
	reconcile(live.retryable, RETRYABLE, "retryable");

	return { violations, live, version: piAiVersion() };
}
