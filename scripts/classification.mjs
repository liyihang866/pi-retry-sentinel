#!/usr/bin/env node
/**
 * Generate docs/CLASSIFICATION.md, and check it against pi's live pattern list.
 *
 *   npm run classification            # regenerate the document
 *   npm run classification -- --check # fail on drift, write nothing
 *
 * Drift means pi added, removed or reworded a pattern in its retry classifier
 * and this project has no verdict for it. That is exactly how 0.1.1 came to
 * ignore `dial tcp … connection refused` and `getaddrinfo ENOTFOUND …` for two
 * releases: a spelling list nobody diffed against the upstream list.
 */

import { writeFileSync } from "node:fs";

import {
	NON_RETRYABLE,
	RETRYABLE,
	PI_AI_VERSION_AT_SNAPSHOT,
} from "../test/pi-classification.ts";
import { driftViolations } from "./pi-drift.mjs";

const check = process.argv.includes("--check");

/**
 * The document describes what the shipped code does for each pattern. Ask the
 * code itself — `classify` — but with a *real* error string, never with the
 * regex source: `connection.?refused` as a literal string does not contain
 * `connection refused`, so testing the source produces fake gaps.
 *
 * When no real string exists for a pattern, report "unobserved" instead of
 * guessing. A fabricated sample in a drift report is the exact mistake this
 * project already documented in docs/EVIDENCE.md.
 */
const { classify } = await import("../extensions/retry-sentinel.ts");

function currentVerdict(row) {
	return row.evidence ? classify(row.evidence).verdict : "unobserved";
}

const { violations, live, version } = driftViolations();

if (violations.length > 0) {
	console.error(
		`\n${violations.length} drift violation(s) against pi-ai ${version}:\n`,
	);
	for (const v of violations) console.error(`  ${v}`);
	console.error(
		"\nAdd or update the verdict in test/pi-classification.ts, then run\n" +
			"`npm run classification` to regenerate docs/CLASSIFICATION.md.\n",
	);
	process.exit(1);
}

if (check) {
	console.log(
		`classification: ok — ${live.retryable.length} retryable + ${live.nonRetryable.length} non-retryable patterns, all with a verdict (pi-ai ${version})`,
	);
	process.exit(0);
}

// ── counts ────────────────────────────────────────────────────────────────
const all = [...RETRYABLE, ...NON_RETRYABLE];
const by = (v) => all.filter((r) => r.verdict === v).length;
const byBasis = (b) => all.filter((r) => r.basis === b).length;

const stopRows = RETRYABLE.filter((r) => r.verdict === "stop");
const reportRows = RETRYABLE.filter((r) => r.verdict === "report");
const ignoreRetryable = RETRYABLE.filter((r) => r.verdict === "ignore");

const gaps = all.filter((r) => currentVerdict(r) !== "unobserved" && currentVerdict(r) !== r.verdict);
const unobserved = all.filter((r) => currentVerdict(r) === "unobserved");

// ── document ──────────────────────────────────────────────────────────────
const lines = [];
const p = (s = "") => lines.push(s);

p("# Classification");
p();
p("Every pattern in pi's own retry classifier, and what this project does with it.");
p();
p(
	`Generated from ` +
		"`test/pi-classification.ts` against `@earendil-works/pi-ai@" +
		version +
		"`. Do not edit by hand — run `npm run classification`.",
);
p();
p("## The criterion");
p();
p("One question, asked of each pattern:");
p();
p("> After this failure, would sending the identical request again have a");
p("> better chance of succeeding **because time passed**?");
p();
p("| Answer | Verdict | What retry-sentinel does |");
p("|---|---|---|");
p(
	"| No — the wall is structural | `stop` | Counts it. After the threshold, cancels the rest of pi's retry budget. |",
);
p(
	"| Yes — it is capacity or throttle | `ignore` | Nothing. pi's backoff is the right tool. |",
);
p(
	"| Unknown — it may heal on a new connection | `report` | Counts it and reports the repetition, but never cancels. |",
);
p();
p(
	"The list below is an instance of the criterion, not the criterion. When a new",
);
p(
	"spelling appears, ask the question again rather than adding a regex.",
);
p();
p("## Basis");
p();
p("| Basis | Meaning |");
p("|---|---|");
p(
	"| `evidence` | A real `errorMessage` in a session file matches this pattern, and the verdict was checked against that string. |",
);
p(
	"| `semantics` | The wording names the mechanism. `overloaded` cannot mean a structural wall; `ENOTFOUND` cannot mean a busy queue. |",
);
p(
	"| `none` | Assigned by default. No sample, no decisive wording. These are the rows to revisit once `PI_RETRY_SENTINEL_LOG=1` has produced something. |",
);
p();
p("## Totals");
p();
p("| | Count |");
p("|---|---|");
p(`| Patterns in pi-ai ${version} | ${all.length} |`);
p(`| → \`stop\` | ${by("stop")} |`);
p(`| → \`report\` | ${by("report")} |`);
p(`| → \`ignore\` | ${by("ignore")} |`);
p(`| Basis \`evidence\` | ${byBasis("evidence")} |`);
p(`| Basis \`semantics\` | ${byBasis("semantics")} |`);
p(`| Basis \`none\` | ${byBasis("none")} |`);
p(`| Where the shipped code disagrees with this table | ${gaps.length} |`);
p(`| Patterns with no real sample to check | ${unobserved.length} |`);
p();

function table(rows) {
	p("| # | pi pattern | Verdict | Basis | Reason | Code today |");
	p("|---|---|---|---|---|---|");
	rows.forEach((r, i) => {
		const cur = currentVerdict(r);
		const mark = cur === "unobserved" ? " ?" : cur === r.verdict ? "" : " **≠**";
		p(
			`| ${i + 1} | \`${r.pattern.replace(/\|/g, "\\|")}\` | \`${r.verdict}\` | ${r.basis} | ${r.reason.replace(/\|/g, "\\|")} | \`${cur}\`${mark} |`,
		);
	});
	p();
}

p("## Counted, and the retry is cancelled (`stop`)");
p();
p(
	"These are the cases this extension exists for: the same request into the same wall.",
);
p();
table(stopRows);

p("## Counted, and the retry is left alone (`report`)");
p();
p(
	"Mid-stream failures. Tokens were already generated and billed, so the repetition",
);
p(
	"is worth showing — but a fresh connection may land on a healthy path, so this",
);
p("project must not cancel what pi would have tried.");
p();
p(
	"**The shipped code does not have this verdict yet.** Every row marked `≠` is",
);
p(
	"currently treated as `stop`, which is stricter than this document says it should",
);
p("be. Implementing `report` is tracked as the next behaviour change.");
p();
table(reportRows);

p("## Ignored (`ignore`)");
p();
p("pi already has a path for these, and waiting is part of it.");
p();
table(ignoreRetryable);

p("## pi refuses to retry these at all");
p();
p(
	"pi checks its non-retryable list first. Anything in it produces at most one",
);
p(
	"error per prompt, so counting it could never reach a same-cause threshold — but",
);
p(
	"it is listed so that a future broadening of the classifier cannot quietly start",
);
p("counting a quota error as a transport failure.");
p();
table(NON_RETRYABLE);

p("## What has not been observed");
p();
p(
	`${unobserved.length} of the ${all.length} patterns have no real error string in any`,
);
p(
	"session file on this machine. Their verdict rests on the wording, and the",
);
p(
	"document says `?` in the Code-today column rather than pretending to have",
);
p("checked them. This is the gap that `PI_RETRY_SENTINEL_LOG=1` exists to close.");
p();

if (gaps.length > 0) {
	p("## Where the code disagrees with this document");
	p();
	p("| pi pattern | Document says | Code does | Basis |");
	p("|---|---|---|---|");
	for (const r of gaps) {
		p(
			`| \`${r.pattern.replace(/\|/g, "\\|")}\` | \`${r.verdict}\` | \`${currentVerdict(r)}\` | ${r.basis} |`,
		);
	}
	p();
	p(
		"Each row is a decision already made in this document and not yet made in",
	);
	p("`extensions/retry-sentinel.ts`.");
	p();
}

p("## Keeping this true");
p();
p("```bash");
p("npm run classification -- --check   # fails when pi adds or removes a pattern");
p("npm run classification              # regenerate this file");
p("npm run provenance                  # check the evidence strings still exist");
p("```");
p();
p(
	"The drift check reads the pattern list from the installed `pi-ai` at check",
);
p(
	"time, not from a copy. When pi adds a pattern, CI fails until someone writes a",
);
p("verdict for it — which is the failure mode that produced 0.1.2.");
p();

writeFileSync(new URL("../docs/CLASSIFICATION.md", import.meta.url), `${lines.join("\n")}\n`);

console.log(
	`classification: ok — wrote docs/CLASSIFICATION.md (${all.length} patterns, ${gaps.length} code/doc gaps, pi-ai ${version})`,
);
if (version !== PI_AI_VERSION_AT_SNAPSHOT) {
	console.log(
		`note: the verdicts were written against pi-ai ${PI_AI_VERSION_AT_SNAPSHOT}, now checking ${version}`,
	);
}
