import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { signatureOf } from "../extensions/retry-sentinel.ts";

/**
 * A signature decides "is this the same cause?" — so it must remove what
 * changes between otherwise identical attempts (request ids, timestamps,
 * random hex) while keeping what actually changed (a different host, a
 * different byte count, a different error class).
 *
 * The request-id cases below are verbatim from one run in 01a217d5: two
 * identical failures that the old signature treated as different causes.
 */

describe("signature: volatile identifiers are removed", () => {
	test("REAL: ZCode, two attempts differing only by request id", () => {
		const a =
			"ZCode: Insufficient Start Plan balance. Switch models or subscribe to a Coding Plan. (HTTP 429, 1005, request id 2026120707062751943d4ee6226b2be5d4)";
		const b =
			"ZCode: Insufficient Start Plan balance. Switch models or subscribe to a Coding Plan. (HTTP 429, 1005, request id 202612070706360de5958a4cf907d90ca7)";
		assert.equal(signatureOf(a), signatureOf(b));
	});

	test("REAL: CodeArts 403, two attempts differing only by request id", () => {
		const a =
			'403: {"code":null,"message":"CodeArts: {\\"error_code\\":\\"TM.00000001\\",\\"error_msg\\":\\"网络繁忙，请稍后重试\\"} (HTTP 403, request id a7b972d3e2a3fcf1badaef67b8299e07)","param":null,"type":"permission_error"}';
		const b =
			'403: {"code":null,"message":"CodeArts: {\\"error_code\\":\\"TM.00000001\\",\\"error_msg\\":\\"网络繁忙，请稍后重试\\"} (HTTP 403, request id ae5cb13c4580a54db9ed7251249ced52)","param":null,"type":"permission_error"}';
		assert.equal(signatureOf(a), signatureOf(b));
	});

	test("a uuid is volatile", () => {
		assert.equal(
			signatureOf("gateway rejected 6b1c9d2e-8f4a-4b31-9c77-1a2b3c4d5e6f"),
			signatureOf("gateway rejected 2f9e8d7c-1a3b-4c5d-8e6f-9a0b1c2d3e4f"),
		);
	});

	test("an ISO timestamp is volatile", () => {
		assert.equal(
			signatureOf("upstream failed at 2026-12-07T09:14:02.123Z"),
			signatureOf("upstream failed at 2026-12-07T09:15:47.981Z"),
		);
	});

	test("durations keep collapsing", () => {
		assert.equal(
			signatureOf("Request timed out.: This operation was aborted (20)"),
			signatureOf("Request timed out.: This operation was aborted (35)"),
		);
	});
});

describe("signature: meaningful differences are kept", () => {
	test("a different host is a different cause", () => {
		assert.notEqual(
			signatureOf("getaddrinfo ENOTFOUND xiaohuanxiong.com"),
			signatureOf(
				"getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com",
			),
		);
	});

	test("a different error class is a different cause", () => {
		assert.notEqual(
			signatureOf("ECONNRESET: The socket connection was closed unexpectedly."),
			signatureOf("Request timed out.: This operation was aborted (20)"),
		);
	});

	test("a changed request body size is a different cause", () => {
		// The 413 messages on this machine differ in byte count. That is not
		// noise: a smaller request may fit where a larger one did not.
		assert.notEqual(
			signatureOf("the gateway answered a 758077-byte request 403"),
			signatureOf("the gateway answered a 161124-byte request 403"),
		);
	});
});
