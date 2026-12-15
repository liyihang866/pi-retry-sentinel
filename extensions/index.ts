/**
 * pi-retry-sentinel
 *
 * Watches consecutive transport failures in a pi session.
 *
 * What counts as a transport failure, and whether the retry is cancelled or
 * only reported, is decided in `./classification.ts` — one list, shared with
 * the documentation and with `npm run provenance`. Nothing here re-decides it.
 *
 * When the last N failures share one signature, a "stop" pattern cancels the
 * remaining retries; a "report" pattern is counted and shown but never
 * cancelled. When the run ends, either way, a short attempt history is printed
 * instead of one line of "Request timed out".
 *
 * This extension never sends an extra request and never rewrites a payload.
 *
 * Counting survives pi's retry because every retry is a new low-level run
 * (`agent_start` fires again). The counter resets only on a successful
 * reply or a new user prompt (`before_agent_start`).
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";

import {
	type Verdict,
	NOT_A_WALL,
	PATTERNS,
} from "./classification.ts";
import { observe } from "./observe.ts";

interface FailureRecord {
	/** Error text with durations blanked, so "aborted (20)" equals "aborted (35)". */
	signature: string;
	errorMessage: string;
	durationMs: number;
	/** How the classifier read this failure. */
	verdict: Verdict;
}

function envCount(name: string, fallback: number, min: number): number {
	const raw = Number(process.env[name]);
	if (!Number.isFinite(raw) || raw < min) return fallback;
	return Math.floor(raw);
}

const DEFAULT_MIN_FAILURES = envCount("PI_RETRY_SENTINEL_MIN_FAILURES", 2, 2);
const DEFAULT_NO_STOP = process.env.PI_RETRY_SENTINEL_NO_STOP === "1";
const DISABLED = process.env.PI_RETRY_SENTINEL_OFF === "1";

/**
 * Reduce an error to its cause, not its incident number.
 *
 * Two attempts at the same dead request differ in their request id, their
 * timestamp and the random hex a gateway sprinkles into the body. None of
 * those is a cause. A host, a status, an error class or a request *size* is:
 * a 758077-byte request that failed may succeed at 161124 bytes, so the byte
 * count is deliberately preserved.
 *
 * Order matters: the long, distinctive forms go first, before the bare-hex
 * rule can eat part of them.
 */
export function signatureOf(errorMessage: string): string {
	return errorMessage
		// An id assigned by the gateway to this attempt, e.g.
		// "request id 2026120707062751943d4ee6226b2be5d4"
		.replace(/\brequest[-_ ]?id\s*[:=]?\s*[0-9a-f]{8,}\b/gi, "request id <id>")
		.replace(/\b(?:request|trace|correlation)[-_ ]?id\s*[:=]?\s*[\w-]{8,}/gi, "<id>")
		// UUIDs and ISO timestamps, wherever they appear.
		.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
		.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/gi, "<time>")
		// Durations and the parenthesised abort code.
		.replace(/\d+(\.\d+)?\s*(ms|s|sec|seconds|min)\b/gi, "<duration>")
		.replace(/\(\d+\)/g, "")
		// Long random hex, after the named forms above have been handled.
		.replace(/\b[0-9a-f]{16,}\b/gi, "<hex>")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * The classifier is derived from the pattern list, never maintained beside it.
 * `classify` returns the first matching verdict, so the list's order matters:
 * specific wording before generic wording.
 */
const COMPILED = PATTERNS.map((p) => ({
	re: new RegExp(p.pattern, "i"),
	verdict: p.verdict,
	reason: p.reason,
	basis: p.basis,
}));

export type Classification = {
	verdict: Verdict;
	reason: string;
	basis: "evidence" | "semantics" | "none";
};

/** What an error that is not a wall looks like. */
const IGNORED: Classification = {
	verdict: "ignore",
	reason: "Not a transport failure.",
	basis: "none",
};

/** Which verdict this error earns, or null when it is not a wall at all. */
export function classify(errorMessage: string): Classification {
	if (NOT_A_WALL.some((re) => re.test(errorMessage))) return IGNORED;
	for (const { re, verdict, reason, basis } of COMPILED) {
		if (re.test(errorMessage)) return { verdict, reason, basis };
	}
	return IGNORED;
}

/** True when the failure joins the same-cause count (stop or report). */
export function isTransportFailure(errorMessage: string): boolean {
	return classify(errorMessage) !== null;
}

/** True when the failure should cancel what is left of pi's retry budget. */
export function shouldCancel(errorMessage: string): boolean {
	return classify(errorMessage)?.verdict === "stop";
}

function isSameCause(failures: FailureRecord[], n: number): boolean {
	const recent = failures.slice(-n);
	return (
		recent.length === n &&
		recent.every((f) => f.signature === recent[0].signature)
	);
}

export default function retrySentinel(pi: ExtensionAPI): void {
	if (DISABLED) return;

	// Environment variables are the defaults. `/retry-sentinel` overrides
	// them for the current session.
	let minFailures = DEFAULT_MIN_FAILURES;
	let noStop = DEFAULT_NO_STOP;

	let failures: FailureRecord[] = [];
	let runStartAt = 0;
	let stoppedByUs = false;
	let currentCtx: ExtensionContext | undefined;

	/** TUI gets a notify; print and JSON get stderr. Never both. */
	function report(text: string): void {
		if (currentCtx?.hasUI) currentCtx.ui?.notify(text, "error");
		else console.error(`[retry-sentinel] ${text}`);
	}

	/**
	 * Persist the report as a visible session message.
	 *
	 * `ui.notify` is fire-and-forget JSON-RPC in RPC/structured-chat hosts
	 * (Orca chat, ACP): it is not rendered and never reaches the session file.
	 * A displayed custom message does both — it stays in the jsonl and shows
	 * up in `agent read`. No `triggerTurn`, so this never starts a new run.
	 */
	function record(text: string): void {
		pi.sendMessage({
			customType: "retry-sentinel",
			content: text,
			display: true,
		});
	}

	pi.registerCommand("retry-sentinel", {
		description: "Show or change retry-sentinel (threshold, early stop)",
		getArgumentCompletions: (prefix) => {
			const options = ["status", "min", "stop", "resume"];
			const matches = options.filter((option) => option.startsWith(prefix));
			return matches.length > 0
				? matches.map((option) => ({ value: option, label: option }))
				: null;
		},
		handler: async (args, ctx) => {
			const [sub, value] = args.trim().split(/\s+/);
			switch (sub) {
				case "min": {
					const next = Number(value);
					if (!Number.isFinite(next) || next < 2) {
						ctx.ui.notify(
							"Usage: /retry-sentinel min <n>  (n >= 2)",
							"warning",
						);
						return;
					}
					minFailures = Math.floor(next);
					ctx.ui.notify(`Same-cause threshold: ${minFailures}`, "info");
					return;
				}
				case "stop":
					noStop = false;
					ctx.ui.notify("Early stop: on", "info");
					return;
				case "resume":
					noStop = true;
					ctx.ui.notify("Early stop: off (report only)", "info");
					return;
				default: {
					const last = failures.at(-1);
					const lines = [
						`Early stop: ${noStop ? "off" : "on"}`,
						`Same-cause threshold: ${minFailures}`,
						`Failures this prompt: ${failures.length}`,
					];
					if (last) {
						lines.push(
							`Last failure: ${(last.durationMs / 1000).toFixed(1)}s — ${last.errorMessage.slice(0, 80)}`,
						);
					}
					lines.push("Commands: /retry-sentinel min <n> · stop · resume");
					ctx.ui.notify(lines.join("\n"), "info");
				}
			}
		},
	});

	pi.on("session_start", (_event, ctx) => {
		currentCtx = ctx;
	});

	pi.on("agent_start", (_event, ctx) => {
		currentCtx = ctx;
		runStartAt = runStartAt || Date.now();
	});

	pi.on("before_agent_start", () => {
		failures = [];
		runStartAt = 0;
		stoppedByUs = false;
	});

	pi.on("message_end", (event, ctx) => {
		currentCtx = ctx;
		const message = event.message as Partial<AssistantMessage> | undefined;
		if (message?.role !== "assistant") return;
		if (message.stopReason !== "error") {
			failures = [];
			return;
		}
		const errorMessage = message.errorMessage;
		const verdict = errorMessage ? classify(errorMessage) : null;
		if (!errorMessage || !verdict || verdict.verdict === "ignore") return;

		// Collect the rows this project guessed at: a verdict with no real
		// sample behind it. Local file only, off unless explicitly enabled.
		if (verdict.basis === "none") {
			observe(errorMessage, verdict.verdict, verdict.basis, message.durationMs);
		}

		failures.push({
			signature: signatureOf(errorMessage),
			errorMessage,
			durationMs: message.durationMs ?? 0,
			verdict: verdict.verdict,
		});

		// Only a "stop" verdict cancels. A "report" verdict is a mid-stream
		// failure that a fresh connection may survive; showing it is useful,
		// forbidding pi's retry is not.
		if (verdict.verdict !== "stop") return;
		if (noStop || stoppedByUs) return;
		if (!isSameCause(failures, minFailures)) return;

		stoppedByUs = true;
		ctx.abort();

		// The whole reason, not just the fact of the cancellation. pi's own
		// UI shows only "Retry cancelled" here — the last error line lands
		// several seconds later at agent_settled, and in the meantime the
		// user is looking at a cancellation with no cause. One notify, with
		// the errors inline.
		report(cancelSummary());
	});

	/** What to show at the moment of cancelling, so the reason travels with it. */
	function cancelSummary(): string {
		const seconds = runStartAt > 0 ? (Date.now() - runStartAt) / 1000 : 0;
		const lines = [
			`Stopped after ${failures.length} same-cause failures — remaining retries cancelled.`,
			`${failures.length} transport failure${failures.length === 1 ? "" : "s"} in ${seconds.toFixed(1)}s:`,
		];
		for (const f of failures) {
			lines.push(
				`${(f.durationMs / 1000).toFixed(1)}s — ${f.errorMessage.slice(0, 140)}`,
			);
		}
		return lines.join("\n");
	}

	pi.on("agent_settled", (event, ctx) => {
		currentCtx = ctx;
		if (failures.length === 0) return;
		// A user Escape is not our report's business. Our own abort is.
		if (event.aborted && !stoppedByUs) return;

		const branch = ctx.sessionManager?.getBranch() ?? [];
		const last = branch.at(-1) as
			| { message?: { stopReason?: string } }
			| undefined;
		const endedInError = last?.message?.stopReason === "error";
		if (!endedInError && !stoppedByUs) return;

		const seconds = runStartAt > 0 ? (Date.now() - runStartAt) / 1000 : 0;
		const lines = [
			`${failures.length} transport failure${failures.length === 1 ? "" : "s"} in ${seconds.toFixed(1)}s`,
		];

		const bySignature = new Map<string, number>();
		for (const f of failures) {
			bySignature.set(f.signature, (bySignature.get(f.signature) ?? 0) + 1);
		}
		for (const [signature, count] of bySignature) {
			lines.push(`${count} × ${signature}`);
		}
		for (const f of failures) {
			lines.push(
				`${(f.durationMs / 1000).toFixed(1)}s — ${f.errorMessage.slice(0, 140)}`,
			);
		}

		if (stoppedByUs) {
			lines.push(
				`Stopped early: ${failures.length} failures share one signature. Remaining retries were cancelled.`,
			);
		} else if (isSameCause(failures, minFailures)) {
			const reported = failures.some((f) => f.verdict === "report");
			lines.push(
				`Same cause: the last ${minFailures} failures share one signature. This is not jitter — look at the gateway or the request payload.`,
			);
			if (reported) {
				lines.push(
					"Not cancelled: a mid-stream failure can survive a fresh connection, so pi's retry was left to finish.",
				);
			}
		} else {
			lines.push(
				"Mixed causes: the failures do not share one signature. Read the per-attempt lines above.",
			);
		}

		const summary = lines.join("\n");
		// When we cancelled, cancelSummary() already showed the full reason
		// at the moment of cancellation — repeating it here would say the
		// same thing twice. Record it (it persists), but do not notify again.
		if (stoppedByUs) {
			record(summary);
			return;
		}
		report(summary);
		record(summary);
	});
}
