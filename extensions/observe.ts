/**
 * Local observation log for the classifier.
 *
 * Off by default. With PI_RETRY_SENTINEL_LOG=1, write one line to stderr and
 * one JSON line to a local file for every assistant error whose verdict the
 * project decided without a real sample — or whose verdict was wrong.
 *
 * Nothing is sent anywhere. The file stays under the pi agent dir. This exists
 * because 69 of the 79 patterns in docs/CLASSIFICATION.md have no real sample
 * on this machine, and a verdict with no sample is a guess wearing a table.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import type { Verdict } from "./classification.ts";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

export const LOG_ENABLED = process.env.PI_RETRY_SENTINEL_LOG === "1";

const DEFAULT_PATH = join(
	process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent"),
	"retry-sentinel-observations.jsonl",
);
const LOG_PATH = process.env.PI_RETRY_SENTINEL_LOG_PATH ?? DEFAULT_PATH;

let written = 0;

/**
 * Record an error we have no evidence for.
 *
 * `basis` is the confidence in the verdict: "none" means the wording alone
 * decided it. Those are the rows worth collecting.
 */
export function observe(
	errorMessage: string,
	verdict: Verdict,
	basis: "evidence" | "semantics" | "none",
	durationMs?: number,
): void {
	if (!LOG_ENABLED) return;
	try {
		mkdirSync(dirname(LOG_PATH), { recursive: true });
		const row = {
			at: new Date().toISOString(),
			verdict,
			basis,
			durationMs: durationMs ?? 0,
			errorMessage,
		};
		appendFileSync(LOG_PATH, `${JSON.stringify(row)}\n`, "utf8");
		written++;
		if (written === 1) {
			console.error(
				`[retry-sentinel] observing ${basis} verdicts → ${LOG_PATH}`,
			);
		}
	} catch (error) {
		// A logging failure must never break the extension.
		console.error(
			`[retry-sentinel] could not write observation log: ${String(error)}`,
		);
	}
}

export const OBSERVATION_PATH = LOG_PATH;
