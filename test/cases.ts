/**
 * Every classification case this project knows about, and where it came from.
 *
 * The provenance tag is not decoration. It exists because this project once
 * shipped a suite that claimed every string came from a real session when
 * eight of twenty-one were written from memory. See docs/EVIDENCE.md.
 *
 * REAL      Copied from an `errorMessage` written by pi into a real session
 *           file. Must be a substring of that field, verbatim. Truncating is
 *           fine — the cut keeps it a substring. `npm run provenance` checks
 *           this against ~/.pi/agent/sessions and fails if a REAL case is not
 *           there.
 *
 * SEEN      A string that exists in this machine's logs but has never arrived
 *           as a model error — a tool result, a terminal capture, an
 *           escalation payload. Must NOT appear in any `errorMessage`, or it
 *           would be REAL.
 *
 * SYNTHETIC Not observed anywhere. Written from the provider's own message
 *           format so a plausible spelling cannot regress silently. Must NOT
 *           appear in any `errorMessage`; if it ever does, reclassify it.
 *
 * Only `errorMessage` is safe to audit against. Everything else in a session
 * file — including this very discussion — can contain strings a human typed,
 * so a fuzzy "does it appear anywhere" check would pass on a fabrication.
 */

export type Provenance = "REAL" | "SEEN" | "SYNTHETIC";

export interface Case {
	/** What this case is about, in one line. */
	name: string;
	/** The error text, as it arrived. */
	message: string;
	/** Whether retry-sentinel should count it. */
	counts: boolean;
	provenance: Provenance;
	/** REAL and SEEN: the session id or capture the string came from. */
	source?: string;
	/** SEEN and SYNTHETIC: why it is still in the suite. */
	note?: string;
}

export const CASES: Case[] = [
	// ── counted ────────────────────────────────────────────────────────────
	{
		name: "node: connection refused",
		message: "Connection error.: connect ECONNREFUSED 127.0.0.1:3425",
		counts: true,
		provenance: "REAL",
		source: "01a217d5",
	},
	{
		name: "node: connection reset",
		message:
			"ECONNRESET: The socket connection was closed unexpectedly. For more information, pass `verbose: true` in the second argument to fetch() (502: you can retry your request)",
		counts: true,
		provenance: "REAL",
		source: "01a22ba2",
	},
	{
		name: "aborted by timeout",
		message: "Request timed out.: This operation was aborted (20)",
		counts: true,
		provenance: "REAL",
		source: "01a20bce",
	},
	{
		name: "go gateway: dial tcp refused",
		message:
			'ai-nexus: Post "https://ai-nexus-apisix.prod.ecp.digitalvolvo.com/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused',
		counts: true,
		provenance: "REAL",
		source: "01a2315d",
	},
	{
		name: "dns: ENOTFOUND, provider prose",
		message:
			"商汤小浣熊: getaddrinfo ENOTFOUND xiaohuanxiong.com (HTTP 502, api_error)",
		counts: true,
		provenance: "REAL",
		source: "01a1f7e4",
	},
	{
		name: "dns: ENOTFOUND, 502 suffix",
		message:
			"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com (502: you can retry your request)",
		counts: true,
		provenance: "REAL",
		source: "01a20bfb",
	},
	{
		name: "dns: ENOTFOUND, code-wrapped",
		message:
			'502: {"code":null,"message":"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com","param":null,"type":"api_error"}',
		counts: true,
		provenance: "REAL",
		source: "01a1f7e4",
	},
	{
		name: "dns: ENOTFOUND, third host",
		message:
			"Open Design: getaddrinfo ENOTFOUND amr-link.open-design.ai (502: you can retry your request)",
		counts: true,
		provenance: "REAL",
		source: "01a20cdd",
	},
	{
		name: "network unreachable",
		message:
			"ssh: connect to host 10.37.7.77 port 22: Network is unreachable",
		counts: true,
		provenance: "SEEN",
		source: "01a1f7e4 tool result",
		note: "Arrived from ssh, not from a provider. A provider can spell it the same way.",
	},
	{
		name: "fetch failed",
		message: "API Error: fetch failed",
		counts: true,
		provenance: "SEEN",
		source: "01a20cdd terminal capture",
		note: "A worker terminal, not pi's own error channel.",
	},
	{
		name: "plain timeout, no abort suffix",
		message: "Request timed out.: The operation timed out after 300s",
		counts: true,
		provenance: "SYNTHETIC",
		note: "pi has always appended the abort suffix here; kept for providers that do not.",
	},
	{
		name: "go refused without dial tcp",
		message: "proxy: Post https://gw.internal/v1/chat: connect: connection refused",
		counts: true,
		provenance: "SYNTHETIC",
		note: "Covers a gateway that drops the dial tcp prefix.",
	},
	{
		name: "dns: no such host",
		message: "dial tcp: lookup gateway on 10.0.0.1: no such host",
		counts: true,
		provenance: "SYNTHETIC",
		note: "The Go spelling of ENOTFOUND.",
	},
	{
		name: "dns: EAI_AGAIN",
		message: "getaddrinfo EAI_AGAIN api.provider.example",
		counts: true,
		provenance: "SYNTHETIC",
		note: "Temporary resolver failure; still deterministic enough after two attempts.",
	},
	{
		name: "i/o timeout",
		message: "read tcp 10.0.0.2:52144->10.0.0.9:443: i/o timeout",
		counts: true,
		provenance: "SYNTHETIC",
		note: "Go's wording; Node writes 'timed out'.",
	},
	{
		name: "tls handshake timeout",
		message: "net/http: TLS handshake timeout",
		counts: true,
		provenance: "SYNTHETIC",
		note: "A handshake that fails twice will fail a third time.",
	},
	{
		name: "no route to host",
		message: "connect: no route to host",
		counts: true,
		provenance: "SYNTHETIC",
		note: "Found by this very suite on its first run: the classifier was missing it.",
	},

	{
		name: "mid-stream: cut short after the reply had begun",
		message: "Claude Code's stream from Anthropic was cut short after the reply had begun",
		counts: true,
		provenance: "SYNTHETIC",
		note: "pi retries it (a fresh connection may work). Count and report, never cancel.",
	},
	{
		name: "mid-stream: stream ended without finish_reason",
		message: "Stream ended without finish_reason",
		counts: true,
		provenance: "SEEN",
		source: "22:09 pi testbed, real pi process",
		note: "Produced by a fake upstream in this workspace; confirms report never aborts.",
	},
	// ── not counted: pi owns these ─────────────────────────────────────────
	{
		name: "429 free tier",
		message:
			"429 Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day",
		counts: false,
		provenance: "REAL",
		source: "01a248d3",
	},
	{
		name: "429 zhipu free quota",
		message:
			'429: {"message":"AutoClaw (Zhipu): AutoClaw: GLM-5.3 free quota used up. Subscribe to a membership to continue.","type":"rate_limit_error","code":810000}',
		counts: false,
		provenance: "REAL",
		source: "01a20cdd",
	},
	{
		name: "429 workbuddy allowance",
		message:
			'429: {"code":"insufficient_quota","message":"WorkBuddy: 您的使用量已超出频率限制，将在 2026-12-06 15:46:56 UTC+8 重置，您也可以切换其他模型继续使用。 (out of its allowance: not asked again before 15:46 UTC+8)","param":null,"type":"rate_limit_error"}',
		counts: false,
		provenance: "REAL",
		source: "01a2457e",
	},
	{
		name: "402 insufficient points",
		message:
			'402: {"code":null,"message":"AutoClaw (Zhipu): Insufficient points (HTTP 402)","param":null,"type":"api_error"}',
		counts: false,
		provenance: "REAL",
		source: "01a217d5",
	},
	{
		name: "402 insufficient points, chinese",
		message:
			'402: {"code":null,"message":"AutoClaw 国内 (Zhipu): 积分不足,请充值 (HTTP 402)","param":null,"type":"api_error"}',
		counts: false,
		provenance: "REAL",
		source: "01a217d5",
	},
	{
		name: "401 expired sign-in",
		message:
			"CodeArts: the sign-in expired; sign in again (HTTP 401, authentication_error)",
		counts: false,
		provenance: "REAL",
		source: "01a1f7e4",
	},
	{
		name: "403 upstream busy",
		message:
			'403: {"code":null,"message":"CodeArts: {\\"error_code\\":\\"TM.00000001\\",\\"error_msg\\":\\"网络繁忙，请稍后重试\\"} (HTTP 403, request id a7b972d3e2a3fcf1badaef67b8299e07)","param":null,"type":"permission_error"}',
		counts: false,
		provenance: "REAL",
		source: "01a20bfb",
	},
	{
		name: "413 request body too large",
		message:
			'413: {"code":null,"message":"AutoClaw 国内 (Zhipu): AutoClaw: the gateway answered a 161124-byte request 403, but the sign-in holds; the largest request it has answered is 159264 bytes. The request is too large for AutoClaw, not signed out. (HTTP 413: the request is 0.2 MB, over the 0.2 MB AutoClaw 国内 (Zhipu) takes in one request, it has no earlier image to leave out) — This is a request-body byte limit, not the model\'s context: compact the conversation (/compact in Codex or Claude Code), or start a new one with a short summary; fewer images or smaller tool results also help.","param":null,"type":"request_too_large"}',
		counts: false,
		provenance: "REAL",
		source: "01a1f7e4",
	},
	{
		name: "503 queue position",
		message:
			'503: {"code":null,"message":"Qoder CN: Qoder queued the request for gfmodel (this plan\'s queue: p4, 1 ahead); try again in 60s","param":null,"type":"api_error"}',
		counts: false,
		provenance: "REAL",
		source: "01a1f7e4",
	},
	{
		name: "400 no model instance",
		message:
			'400: {"message":"sensenova-166: matched user group has no available model instance (HTTP 400, 9, request id 679a7815d1e449c797aec670d5cf45a5)","type":"failed_precondition_error","code":"9"}',
		counts: false,
		provenance: "REAL",
		source: "01a2315d",
	},
	{
		name: "not signed in",
		message:
			"Sign in to Grok with `grok login` on the computer running this chat. no auth method id provided. Then send your message again.",
		counts: false,
		provenance: "SEEN",
		source: "01a20cdd Orca escalation",
		note: "A worker's startup failure, not pi's error channel.",
	},
	{
		name: "context overflow",
		message:
			"This model's maximum context length is 200000 tokens. However, your messages resulted in 214531 tokens.",
		counts: false,
		provenance: "SYNTHETIC",
		note: "pi compacts for this; counting it would fight the compactor.",
	},
	{
		name: "a tool failure is not a model failure",
		message: "bash: command not found: rg",
		counts: false,
		provenance: "SYNTHETIC",
		note: "Guards against counting anything that merely mentions a failure.",
	},
];
