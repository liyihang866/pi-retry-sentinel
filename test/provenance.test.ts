/**
 * Metadata discipline, enforced in CI.
 *
 * This file does not check behaviour — classify.test.ts does that. It checks
 * that the suite does not lie about where its inputs came from. The check is
 * cheap and it runs everywhere, because the failure it prevents is not a code
 * failure; it is a claim failure.
 *
 * The one thing it cannot check here is whether a REAL string is actually in a
 * session file. That needs the files, so it lives in `npm run provenance`.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { CASES, type Provenance } from "./cases.ts";

const PROVENANCES: Provenance[] = ["REAL", "SEEN", "SYNTHETIC"];

describe("provenance metadata", () => {
	test("every case carries a known provenance", () => {
		for (const c of CASES) {
			assert.ok(
				PROVENANCES.includes(c.provenance),
				`${c.name}: ${String(c.provenance)}`,
			);
		}
	});

	test("names are unique", () => {
		const seen = new Set<string>();
		for (const c of CASES) {
			assert.ok(!seen.has(c.name), `duplicate name: ${c.name}`);
			seen.add(c.name);
		}
	});

	test("messages are unique", () => {
		const seen = new Set<string>();
		for (const c of CASES) {
			assert.ok(!seen.has(c.message), `duplicate message: ${c.name}`);
			seen.add(c.message);
		}
	});

	test("REAL and SEEN name their source", () => {
		for (const c of CASES) {
			if (c.provenance === "REAL" || c.provenance === "SEEN") {
				assert.ok(
					c.source && c.source.trim().length > 0,
					`${c.name}: ${c.provenance} needs a source`,
				);
			}
		}
	});

	test("SEEN and SYNTHETIC explain why they are still here", () => {
		for (const c of CASES) {
			if (c.provenance === "SEEN" || c.provenance === "SYNTHETIC") {
				assert.ok(
					c.note && c.note.trim().length > 0,
					`${c.name}: ${c.provenance} needs a note`,
				);
			}
		}
	});

	test("both outcomes are represented, and neither is a token case", () => {
		const counted = CASES.filter((c) => c.counts);
		const ignored = CASES.filter((c) => !c.counts);
		assert.ok(counted.length >= 8, `counted: ${counted.length}`);
		assert.ok(ignored.length >= 8, `ignored: ${ignored.length}`);
	});

	test("the count of REAL cases is reported, not assumed", () => {
		const by = (p: Provenance) => CASES.filter((c) => c.provenance === p).length;
		const total = CASES.length;
		// Not an assertion about a target; a guard against the number quietly
		// dropping to zero when someone rewrites the suite.
		assert.ok(by("REAL") > 0, "no REAL cases left");
		assert.ok(
			by("REAL") + by("SEEN") + by("SYNTHETIC") === total,
			"a case escaped the three-way split",
		);
	});
});
