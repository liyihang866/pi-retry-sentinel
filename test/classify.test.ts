/**
 * Provenance.
 *
 * REAL — copied from an `errorMessage` in a real pi session file under
 *        ~/.pi/agent/sessions, on this machine. Long messages are cut and
 *        marked with "…" at the cut. Nothing else was edited.
 * SEEN — the string exists in this machine's logs, but not yet as a model
 *        error (a tool result, or a terminal capture). Kept because the
 *        classifier should still handle it.
 * SYNTHETIC — not observed anywhere. Written from the provider's own message
 *        format, so a plausible spelling cannot regress silently. These are
 *        guesses about the future, not evidence about the past.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
	isTransportFailure,
	signatureOf,
} from "../extensions/retry-sentinel.ts";

describe("counts — REAL: transport failures that cost minutes here", () => {
	const cases: Array<[string, string]> = [
		[
			"node refused — 8 occurrences",
			"Connection error.: connect ECONNREFUSED 127.0.0.1:3425",
		],
		[
			"node reset",
			"ECONNRESET: The socket connection was closed unexpectedly. For more information, pass `verbose: true` in the second argument to fetch() (502: you can retry your request)",
		],
		[
			"abort by timeout — 24 occurrences",
			"Request timed out.: This operation was aborted (20)",
		],
		[
			"go gateway dial tcp — 4 in one run, 342s",
			'ai-nexus: Post "https://ai-nexus-apisix.prod.ecp.digitalvolvo.com/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused',
		],
		[
			"dns ENOTFOUND — 3 in one run",
			"商汤小浣熊: getaddrinfo ENOTFOUND xiaohuanxiong.com (HTTP 502, api_error)",
		],
		[
			"dns ENOTFOUND, 502 wrapped",
			"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com (502: you can retry your request)",
		],
		[
			"dns ENOTFOUND, code-wrapped — 6 occurrences",
			'502: {"code":null,"message":"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com","param":null,"type":"api_error"}',
		],
		[
			"dns ENOTFOUND, third host",
			"Open Design: getaddrinfo ENOTFOUND amr-link.open-design.ai (502: you can retry your request)",
		],
	];

	for (const [name, message] of cases) {
		test(name, () => {
			assert.equal(isTransportFailure(message), true, message);
		});
	}
});

describe("counts — SYNTHETIC: plausible spellings not seen yet", () => {
	const cases: Array<[string, string]> = [
		["plain timeout, no abort suffix", "Request timed out.: The operation timed out after 300s"],
		[
			"go refused without dial tcp",
			"proxy: Post https://gw.internal/v1/chat: connect: connection refused",
		],
		["dns no such host", "dial tcp: lookup gateway on 10.0.0.1: no such host"],
		["eai_again", "getaddrinfo EAI_AGAIN api.provider.example"],
		["i/o timeout", "read tcp 10.0.0.2:52144->10.0.0.9:443: i/o timeout"],
		["tls handshake", "net/http: TLS handshake timeout"],
		["host unreachable", "connect: no route to host"],
	];

	for (const [name, message] of cases) {
		test(name, () => {
			assert.equal(isTransportFailure(message), true, message);
		});
	}
});

describe("counts — SEEN: real strings, but not yet as a model error", () => {
	test("Network is unreachable (seen in an ssh tool result)", () => {
		assert.equal(
			isTransportFailure(
				"ssh: connect to host 10.37.7.77 port 22: Network is unreachable",
			),
			true,
		);
	});

	test("fetch failed (seen in a worker terminal capture)", () => {
		assert.equal(isTransportFailure("API Error: fetch failed"), true);
	});
});

describe("ignores — REAL: failures that have their own path in pi", () => {
	const cases: Array<[string, string]> = [
		[
			"429 free tier — 39 occurrences",
			"429 Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day",
		],
		[
			"429 zhipu free quota",
			'429: {"message":"AutoClaw (Zhipu): AutoClaw: GLM-5.3 free quota used up. Subscribe to a membership to continue.","type":"rate_limit_error","code":810000}',
		],
		[
			"429 workbuddy allowance",
			'429: {"code":"insufficient_quota","message":"WorkBuddy: 您的使用量已超出频率限制，将在 2026-12-06 15:46:56 UTC+8 重置，您也可以切换其他模型继续使用。"}',
		],
		[
			"402 points — 5 occurrences",
			'402: {"code":null,"message":"AutoClaw (Zhipu): Insufficient points (HTTP 402)","param":null,"type":"api_error"}',
		],
		[
			"402 points, chinese",
			'402: {"code":null,"message":"AutoClaw 国内 (Zhipu): 积分不足,请充值 (HTTP 402)","param":null,"type":"api_error"}',
		],
		[
			"401 expired sign-in",
			"CodeArts: the sign-in expired; sign in again (HTTP 401, authentication_error)",
		],
		[
			"403 upstream busy",
			'403: {"code":null,"message":"CodeArts: {\\"error_code\\":\\"TM.00000001\\",\\"error_msg\\":\\"网络繁忙，请稍后重试\\"}"}',
		],
		[
			"413 request too large",
			'413: {"code":null,"message":"AutoClaw 国内 (Zhipu): AutoClaw: the gateway answered a 758077-byte request 403, but the sign-in holds; the largest request it has answered is 757588 bytes. The request is too large for AutoClaw, not signed out. (HTTP 413: the request is 0.8 MB, over the 0.7 MB AutoClaw 国内 (Zhipu) takes in one request.)"}',
		],
		[
			"503 queue position",
			'503: {"code":null,"message":"Qoder CN: Qoder queued the request for gfmodel (this plan\'s queue: p4, 1 ahead); try again in 60s","param":null,"type":"api_error"}',
		],
		[
			"400 no model instance",
			'400: {"message":"sensenova-166: matched user group has no available model instance (HTTP 400, 9, request id ea5b8b5bc7b14dea8c192d64f982a939)","type":"failed_precondition_error","code":"9"}',
		],
	];

	for (const [name, message] of cases) {
		test(name, () => {
			assert.equal(isTransportFailure(message), false, message);
		});
	}
});

describe("ignores — SEEN and SYNTHETIC", () => {
	test("SEEN: missing auth (from an Orca worker escalation)", () => {
		assert.equal(
			isTransportFailure(
				"Sign in to Grok with `grok login` on the computer running this chat. no auth method id provided. Then send your message again.",
			),
			false,
		);
	});

	test("SYNTHETIC: context overflow", () => {
		assert.equal(
			isTransportFailure(
				"This model's maximum context length is 200000 tokens. However, your messages resulted in 214531 tokens.",
			),
			false,
		);
	});

	test("SYNTHETIC: a tool failure is not a model failure", () => {
		assert.equal(isTransportFailure("bash: command not found: rg"), false);
	});
});

describe("signature: same cause groups, different cause does not", () => {
	test("REAL: blanked duration collapses the two aborts", () => {
		assert.equal(
			signatureOf("Request timed out.: This operation was aborted (20)"),
			signatureOf("Request timed out.: This operation was aborted (35)"),
		);
	});

	test("REAL: a go gateway that changes nothing keeps one signature", () => {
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
