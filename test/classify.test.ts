/**
 * Every string below was taken from a real pi session file under
 * ~/.pi/agent/sessions. The "counts" cases are the ones that actually cost
 * wall-clock time in those sessions; the "ignores" cases are the ones that
 * must never turn a normal pi retry into a fake hang.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
	isTransportFailure,
	signatureOf,
} from "../extensions/retry-sentinel.ts";

describe("counts: transport failures that will not fix themselves", () => {
	const cases: Array<[string, string]> = [
		[
			"node: refused",
			"Connection error.: connect ECONNREFUSED 127.0.0.1:3425",
		],
		[
			"node: reset",
			"ECONNRESET: The socket connection was closed unexpectedly.",
		],
		[
			"abort by timeout",
			"Request timed out.: This operation was aborted (20)",
		],
		[
			"plain timeout",
			"Request timed out.: The operation timed out after 300s",
		],
		[
			"go gateway: dial tcp",
			'ai-nexus: Post "https://ai-nexus-apisix.prod.ecp.digitalvolvo.com/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused',
		],
		[
			"go gateway: connection refused without dial tcp",
			"proxy: Post https://gw.internal/v1/chat: connect: connection refused",
		],
		[
			"dns: ENOTFOUND",
			"商汤小浣熊: getaddrinfo ENOTFOUND xiaohuanxiong.com (HTTP 502, api_error)",
		],
		[
			"dns: ENOTFOUND with 502 wrapper",
			"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com (502: you can retry your request)",
		],
		["dns: no such host", "dial tcp: lookup gateway on 10.0.0.1: no such host"],
		["unreachable host", "Network is unreachable"],
		["fetch failed", "API Error: fetch failed"],
	];

	for (const [name, message] of cases) {
		test(name, () => {
			assert.equal(isTransportFailure(message), true, message);
		});
	}
});

describe("ignores: failures that have their own path in pi", () => {
	const cases: Array<[string, string]> = [
		[
			"429 quota",
			'429: {"message":"AutoClaw (Zhipu): AutoClaw: GLM-5.3 free quota used up. Subscribe to a membership to continue."}',
		],
		[
			"429 free tier",
			"429 Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day.",
		],
		[
			"429 chinese quota",
			"429: {\"code\":\"insufficient_quota\",\"message\":\"WorkBuddy: 您的使用量已超出频率限制\"}",
		],
		[
			"402 points",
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
			"missing auth",
			"Sign in to Grok with `grok login` on the computer running this chat. no auth method id provided.",
		],
		[
			"context overflow",
			"This model's maximum context length is 200000 tokens. However, your messages resulted in 214531 tokens.",
		],
		[
			"403 upstream busy",
			'403: {"code":null,"message":"CodeArts: {\\"error_code\\":\\"TM.00000001\\",\\"error_msg\\":\\"网络繁忙，请稍后重试\\"}"}',
		],
		["tool failure, not a model failure", "bash: command not found: rg"],
	];

	for (const [name, message] of cases) {
		test(name, () => {
			assert.equal(isTransportFailure(message), false, message);
		});
	}
});

describe("signature: same cause groups, different cause does not", () => {
	test("blanked duration collapses attempts", () => {
		assert.equal(
			signatureOf("Request timed out.: This operation was aborted (20)"),
			signatureOf("Request timed out.: This operation was aborted (35)"),
		);
	});

	test("a Go gateway that changes nothing keeps one signature", () => {
		const a =
			'ai-nexus: Post "https://h/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused';
		assert.equal(signatureOf(a), signatureOf(a));
	});

	test("a different host is a different cause", () => {
		assert.notEqual(
			signatureOf("getaddrinfo ENOTFOUND xiaohuanxiong.com"),
			signatureOf("getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com"),
		);
	});

	test("a different error class is a different cause", () => {
		assert.notEqual(
			signatureOf("ECONNRESET: The socket connection was closed unexpectedly."),
			signatureOf("Request timed out.: This operation was aborted (20)"),
		);
	});
});
