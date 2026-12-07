import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
	isTransportFailure,
	signatureOf,
} from "../extensions/retry-sentinel.ts";
import { CASES } from "./cases.ts";

describe("classifier", () => {
	for (const c of CASES) {
		test(`[${c.provenance}] ${c.name} → ${c.counts ? "counts" : "ignores"}`, () => {
			assert.equal(isTransportFailure(c.message), c.counts, c.message);
		});
	}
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
