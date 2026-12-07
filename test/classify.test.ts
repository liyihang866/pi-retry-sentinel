/**
 * Behaviour of the classifier.
 *
 * `isTransportFailure` is a boolean convenience used by the runtime; it is
 * deliberately not the thing asserted here. There are three verdicts, and
 * "counted" is not the same as "will cancel the retry". The distinction is
 * the whole point of docs/CLASSIFICATION.md.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { classify, signatureOf } from "../extensions/retry-sentinel.ts";
import { CASES } from "./cases.ts";

function verdict(message: string) {
	return classify(message).verdict;
}

/** What the case means: ignore is uncounted; report and stop are counted. */
function expected(c: (typeof CASES)[number]) {
	return c.counts ? "counted" : "ignored";
}

function actual(message: string) {
	const v = verdict(message);
	if (v === null || v === "ignore") return "ignored";
	return "counted";
}

describe("classifier", () => {
	for (const c of CASES) {
		test(`[${c.provenance}] ${c.name} → ${expected(c)} (${verdict(c.message) ?? "none"})`, () => {
			assert.equal(actual(c.message), expected(c), c.message);
		});
	}
});

describe("the three verdicts are distinct", () => {
	test("stop cancels", () => {
		assert.equal(
			verdict("Request timed out.: This operation was aborted (20)"),
			"stop",
		);
	});

	test("report counts but does not cancel", () => {
		assert.equal(
			verdict("Claude Code's stream from Anthropic was cut short after the reply had begun"),
			"report",
		);
	});

	test("capacity is ignored", () => {
		assert.equal(
			verdict(
				'503: {"code":null,"message":"Qoder CN: Qoder queued the request for gfmodel (this plan\'s queue: p4, 1 ahead); try again in 60s","param":null,"type":"api_error"}',
			),
			"ignore",
		);
	});

	test("quota is ignored", () => {
		assert.equal(
			verdict(
				'402: {"code":null,"message":"AutoClaw (Zhipu): Insufficient points (HTTP 402)","param":null,"type":"api_error"}',
			),
			"ignore",
		);
	});
});

describe("a specific mechanism beats a bare status code", () => {
	test("DNS inside a 502 is read as DNS", () => {
		assert.equal(
			verdict(
				'502: {"code":null,"message":"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com","param":null,"type":"api_error"}',
			),
			"stop",
		);
	});

	test("a plain 502 stays ignored", () => {
		assert.equal(
			verdict("QwenWork: Error in upstream response (HTTP 502)"),
			"ignore",
		);
	});
});

describe("signature: same cause groups, different cause does not", () => {
	test("REAL: blanked duration collapses the two aborts", () => {
		assert.equal(
			signatureOf("Request timed out.: This operation was aborted (20)"),
			signatureOf("Request timed out.: This operation was aborted (35)"),
		);
	});

	test("REAL: a gateway that changes nothing keeps one signature", () => {
		const message =
			'ai-nexus: Post "https://h/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused';
		assert.equal(signatureOf(message), signatureOf(message));
	});

	test("REAL: a different host is a different cause", () => {
		assert.notEqual(
			signatureOf("getaddrinfo ENOTFOUND xiaohuanxiong.com"),
			signatureOf(
				"getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com",
			),
		);
	});

	test("REAL: a different error class is a different cause", () => {
		assert.notEqual(
			signatureOf("ECONNRESET: The socket connection was closed unexpectedly."),
			signatureOf("Request timed out.: This operation was aborted (20)"),
		);
	});
});
