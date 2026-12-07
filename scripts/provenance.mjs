#!/usr/bin/env node
/**
 * Audit the test suite against the session files it claims to come from.
 *
 *   npm run provenance               # check, then print the full-corpus report
 *   npm run provenance -- --quiet    # check only
 *   PI_SESSIONS_DIR=… npm run provenance
 *
 * This runs locally, not in CI, because the session files are personal and are
 * not in the repository. What it enforces:
 *
 *   REAL       must be a substring of an `errorMessage` pi wrote into a
 *              session file. Truncating is fine; inventing is not.
 *   SEEN       must NOT be in any `errorMessage` — otherwise it is REAL.
 *   SYNTHETIC  must NOT be in any `errorMessage` — otherwise it has happened
 *              and should be reclassified.
 *
 * Only `errorMessage` is audited. Every other field can contain text a human
 * typed, including a discussion of the very strings being checked, so a fuzzy
 * "appears anywhere" test would pass on a fabrication. That is how this
 * project shipped an overclaim once already.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { CASES } from "../test/cases.ts";

const SESSIONS_DIR =
	process.env.PI_SESSIONS_DIR ?? join(homedir(), ".pi", "agent", "sessions");
const quiet = process.argv.includes("--quiet");

function walk(dir) {
	const out = [];
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return out;
	}
	for (const e of entries) {
		const p = join(dir, e.name);
		if (e.isDirectory()) out.push(...walk(p));
		else if (e.isFile() && p.endsWith(".jsonl")) out.push(p);
	}
	return out;
}

const files = walk(SESSIONS_DIR);
if (files.length === 0) {
	console.error(
		`no session files under ${SESSIONS_DIR}\n` +
			"set PI_SESSIONS_DIR, or skip this check — it cannot run in CI.",
	);
	process.exit(2);
}

/** errorMessage → { occurrences, firstFile } */
const observed = new Map();
for (const file of files) {
	let text;
	try {
		text = readFileSync(file, "utf8");
	} catch {
		continue;
	}
	for (const line of text.split("\n")) {
		if (!line.includes('"stopReason":"error"')) continue;
		let entry;
		try {
			entry = JSON.parse(line);
		} catch {
			continue;
		}
		const m = entry?.message;
		if (m?.role !== "assistant" || m.stopReason !== "error") continue;
		if (!m.errorMessage) continue;
		const prev = observed.get(m.errorMessage);
		if (prev) prev.occurrences += 1;
		else observed.set(m.errorMessage, { occurrences: 1, firstFile: file });
	}
}

const violations = [];

function isObserved(message) {
	for (const real of observed.keys()) if (real.includes(message)) return true;
	return false;
}

for (const c of CASES) {
	const found = isObserved(c.message);
	if (c.provenance === "REAL" && !found) {
		violations.push(
			`REAL but not in any errorMessage: ${c.name}\n    ${c.message.slice(0, 120)}`,
		);
	}
	if (c.provenance === "SEEN" && found) {
		violations.push(
			`SEEN but it is in an errorMessage — reclassify as REAL: ${c.name}`,
		);
	}
	if (c.provenance === "SYNTHETIC" && found) {
		violations.push(
			`SYNTHETIC but it has happened — reclassify as REAL: ${c.name}`,
		);
	}
}

const tally = { REAL: 0, SEEN: 0, SYNTHETIC: 0 };
for (const c of CASES) tally[c.provenance] += 1;

console.log(`sessions: ${files.length} files under ${SESSIONS_DIR}`);
console.log(`distinct errorMessage strings: ${observed.size}`);
console.log(
	`cases: ${CASES.length} — REAL ${tally.REAL}, SEEN ${tally.SEEN}, SYNTHETIC ${tally.SYNTHETIC}`,
);

if (violations.length > 0) {
	console.error(`\n${violations.length} provenance violation(s):\n`);
	for (const v of violations) console.error(`  ${v}`);
	process.exit(1);
}
console.log("provenance: ok");

if (quiet) process.exit(0);

// ── full-corpus report ────────────────────────────────────────────────────
// The point of this section: every distinct real error is classified and
// printed, so a wrong verdict is visible instead of buried. The Go and DNS
// holes in 0.1.1 were found exactly here, by reading this list.

const { classify } = await import(
	"../extensions/retry-sentinel.ts"
);

// Three verdicts, not two. `isTransportFailure` is a boolean convenience for
// the runtime; the audit needs to know whether a repetition would be *cancelled*
// or only *reported*, because those are different decisions about the user's
// money and time.
const groups = { stop: [], report: [], ignore: [] };
for (const [message, meta] of observed) {
	const verdict = classify(message).verdict;
	groups[verdict].push([meta, message]);
}
const byCount = (a, b) => b[0].occurrences - a[0].occurrences;
const print = (rows) => {
	for (const [meta, message] of rows.sort(byCount)) {
		console.log(
			`  ${String(meta.occurrences).padStart(4)}× ${message.slice(0, 150).replace(/\n/g, " ")}`,
		);
	}
};

console.log(
	`\n=== stop — retries would be cancelled (${groups.stop.length} distinct) ===`,
);
print(groups.stop);

console.log(
	`\n=== report — counted, retry left alone (${groups.report.length} distinct) ===`,
);
print(groups.report);

console.log(`\n=== ignored (${groups.ignore.length} distinct) ===`);
print(groups.ignore);

// A cheap smell test: a counted error that mentions money or a status code pi
// already owns is probably a misclassification, not a transport failure.
const SMELL =
	/\b(?:quota|credits?|billing|subscribe|balance|allowance|plan|402|429)\b/i;
const smelly = [...groups.stop, ...groups.report].filter(([, m]) => SMELL.test(m));
if (smelly.length > 0) {
	console.log(`\n=== check these by hand (${smelly.length}) ===`);
	for (const [, message] of smelly) {
		console.log(`  ? ${message.slice(0, 150).replace(/\n/g, " ")}`);
	}
}
