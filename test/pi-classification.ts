/**
 * One verdict per pattern in pi's own retry classifier.
 *
 * The patterns themselves are not copied here. They are read at check time
 * from the installed @earendil-works/pi-ai (see scripts/pi-patterns.mjs), and
 * every entry below is matched against that live list by
 * `npm run classification -- --check`. If pi adds a pattern, that check fails
 * until someone writes a verdict for it. That is the whole point: a spelling
 * list that is not diffed against the upstream list rots silently, which is
 * how 0.1.1 missed `dial tcp` and `getaddrinfo`.
 *
 * ── The criterion ──────────────────────────────────────────────────────────
 *
 * One question, asked of each pattern:
 *
 *   After this failure, would sending the identical request again have a
 *   better chance of succeeding *because time passed*?
 *
 *   No  → `stop`.    Waiting buys nothing. Count it, and after the threshold
 *                    cancel what is left of pi's retry budget.
 *   Yes → `ignore`.  pi's own backoff is the right tool. Do not count it.
 *   ?   → `report`.  Waiting might help (a new connection may land on a
 *                    healthy path), so never cancel. Count it and report it,
 *                    so a human sees the repetition.
 *
 * ── The basis ──────────────────────────────────────────────────────────────
 *
 *   evidence   A real `errorMessage` in a session file matches this pattern,
 *              and its verdict was checked against that string.
 *   semantics  The wording names the mechanism. `overloaded` cannot mean a
 *              deterministic wall; `ENOTFOUND` cannot mean a busy queue.
 *   none       Assigned by default. No sample, no decisive wording. These are
 *              the rows to revisit when `PI_RETRY_SENTINEL_LOG=1` has produced
 *              something to look at.
 *
 * A `none` basis is not a failure of this document. It is the document being
 * honest about what it does not know, which is the thing that was missing
 * before.
 */

export type Verdict = "stop" | "report" | "ignore";
export type Basis = "evidence" | "semantics" | "none";

export interface Verdict_ {
	/** pi's pattern, character for character. */
	pattern: string;
	verdict: Verdict;
	basis: Basis;
	/** One line. Why this verdict, not what the pattern says. */
	reason: string;
	/** For basis "evidence": the real error string that was checked. */
	evidence?: string;
}

export const PI_AI_VERSION_AT_SNAPSHOT = "1.8.0";

/** pi refuses to retry these at all. We must never count them. */
export const NON_RETRYABLE: Verdict_[] = [
	{
		pattern: "GoUsageLimitError",
		verdict: "ignore",
		basis: "semantics",
		reason: "A subscription limit. pi already refuses to retry it.",
	},
	{
		pattern: "FreeUsageLimitError",
		verdict: "ignore",
		basis: "semantics",
		reason: "Same: a free-tier limit, not a transport wall.",
	},
	{
		pattern: "Monthly usage limit reached",
		verdict: "ignore",
		basis: "semantics",
		reason: "Resets in weeks. Retrying is not the fix and neither are we.",
	},
	{
		pattern: "available balance",
		verdict: "ignore",
		basis: "semantics",
		reason: "An empty wallet does not refill during a backoff.",
	},
	{
		pattern: "insufficient_quota",
		verdict: "ignore",
		basis: "evidence",
		reason: "OpenAI's quota code. pi owns it; counting it would fight pi.",
		evidence:
			'429: {"code":"insufficient_quota","message":"WorkBuddy: 您的使用量已超出频率限制，将在 2026-12-06 15:46:56 UTC+8 重置，您也可以切换其他模型继续使用。 (out of its allowance: not asked again before 15:46 UTC+8)","param":null,"type":"rate_limit_error"}',
	},
	{
		pattern: "out of budget",
		verdict: "ignore",
		basis: "semantics",
		reason: "Billing state, not a connection.",
	},
	{
		pattern: "quota exceeded",
		verdict: "ignore",
		basis: "semantics",
		reason: "Same class. pi's backoff cannot buy quota.",
	},
	{
		pattern: "billing",
		verdict: "ignore",
		basis: "semantics",
		reason: "Same class.",
	},
	{
		pattern: "subscription_sharing_usage_limit_exceeded",
		verdict: "ignore",
		basis: "semantics",
		reason: "A shared plan limit that resets in hours.",
	},
	{
		pattern:
			"subscription_sharing_workplace_individual_usage_limit_exceeded",
		verdict: "ignore",
		basis: "semantics",
		reason: "An admin-set workspace limit. Only the admin can lift it.",
	},
];

export const RETRYABLE: Verdict_[] = [
	// ── capacity: waiting is exactly the right response ────────────────────
	{
		pattern: "overloaded",
		verdict: "ignore",
		basis: "semantics",
		reason: "By definition transient. A backoff is the fix; we are not.",
	},
	{
		pattern: "server_busy",
		verdict: "ignore",
		basis: "semantics",
		reason: "The provider says it is busy. A backoff is the remedy, not a cancelled retry.",
	},
	{
		pattern: "servers are currently busy",
		verdict: "ignore",
		basis: "semantics",
		reason: "Same, in prose.",
	},
	{
		pattern: "currently experiencing high demand",
		verdict: "ignore",
		basis: "semantics",
		reason: "A demand spike is the definition of a thing that passes.",
	},
	{
		pattern: "model is at capacity",
		verdict: "ignore",
		basis: "semantics",
		reason: "Capacity, not a route. pi's backoff is built for exactly this.",
	},
	{
		pattern: "admission ceiling",
		verdict: "ignore",
		basis: "semantics",
		reason: "A queue position. The provider even hints the delay.",
	},
	{
		pattern: "rate.?limit",
		verdict: "ignore",
		basis: "evidence",
		reason: "pi backs off and often recovers. Counting this would fight it.",
		evidence:
			"429 Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day",
	},
	{
		pattern: "too many requests",
		verdict: "ignore",
		basis: "semantics",
		reason: "The 429 body.",
	},
	{
		pattern: "rate increased too quickly",
		verdict: "ignore",
		basis: "semantics",
		reason: "A throttle, with the remedy built in.",
	},
	{
		pattern: "^throttling error:",
		verdict: "ignore",
		basis: "semantics",
		reason:
			"Bedrock's ThrottlingException prefix. A throttle by name; waiting is the fix.",
	},
	{
		pattern: "(?<![a-z0-9])(?:429|500|502|503|504|520|524|525)(?![a-z0-9])",
		verdict: "ignore",
		basis: "evidence",
		reason:
			"All capacity or transient gateway statuses. 520/524/525 are Cloudflare while the origin restarts.",
		evidence:
			'503: {"code":null,"message":"Qoder CN: Qoder queued the request for gfmodel (this plan\'s queue: p4, 1 ahead); try again in 60s","param":null,"type":"api_error"}',
	},
	{
		pattern: "service.?(?:is.?)?(?:temporarily.?)?unavailable",
		verdict: "ignore",
		basis: "semantics",
		reason: "The word 'temporarily' is in the message.",
	},
	{
		pattern: "provider.?(?:is.?)?temporarily.?unavailable",
		verdict: "ignore",
		basis: "semantics",
		reason: "The word 'temporarily' is the provider saying it will come back.",
	},
	{
		pattern: "server.?error",
		verdict: "ignore",
		basis: "semantics",
		reason: "A 5xx class. pi retries it; that is the correct response.",
	},
	{
		pattern: "internal.?error",
		verdict: "ignore",
		basis: "semantics",
		reason: "A 5xx class failure. The server may well answer the next attempt.",
	},
	{
		pattern: "provider.?returned.?(?:an.?)?error",
		verdict: "ignore",
		basis: "evidence",
		reason:
			"OpenRouter's wrapper. In every sample here it wrapped a rate limit, not a dead route.",
		evidence:
			"429 Provider returned error qwen/qwen3-coder:free is temporarily rate-limited upstream. Please retry shortly, or add your own key to accumulate",
	},
	{
		pattern: "websocket.?connection.?limit.?reached",
		verdict: "ignore",
		basis: "semantics",
		reason:
			"pi's own comment: a retry opens a fresh connection with a fresh limit.",
	},

	// ── deterministic: waiting buys nothing ───────────────────────────────
	{
		pattern: "exceeded request buffer limit while retrying upstream",
		verdict: "stop",
		basis: "semantics",
		reason:
			"The request body is too large for the gateway. The same body will be too large next time.",
	},
	{
		pattern: "connection.?refused",
		verdict: "stop",
		basis: "evidence",
		reason:
			"Nothing is listening. Found in 0.1.2 after four identical attempts cost 342 seconds.",
		evidence:
			'ai-nexus: Post "https://ai-nexus-apisix.prod.ecp.digitalvolvo.com/v1/chat/completions": dial tcp 10.37.241.159:443: connect: connection refused',
	},
	{
		pattern: "getaddrinfo",
		verdict: "stop",
		basis: "evidence",
		reason: "Name resolution failed. A DNS record does not appear in five minutes.",
		evidence:
			"CodeArts: getaddrinfo ENOTFOUND snap-access.cn-north-4.myhuaweicloud.com (502: you can retry your request)",
	},
	{
		pattern:
			"(?<![a-z0-9_])(?:ECONNRESET|ECONNABORTED|ECONNREFUSED|ETIMEDOUT|EPIPE)(?![a-z0-9_])",
		verdict: "stop",
		basis: "evidence",
		reason: "Bare socket codes. The socket is gone, not busy.",
		evidence: "Connection error.: connect ECONNREFUSED 127.0.0.1:3425",
	},
	{
		pattern: "connection reset by peer",
		verdict: "stop",
		basis: "semantics",
		reason: "The ECONNRESET wording for the same event.",
	},
	{
		pattern: "ENOTFOUND",
		verdict: "stop",
		basis: "evidence",
		reason: "No such host.",
		evidence:
			"商汤小浣熊: getaddrinfo ENOTFOUND xiaohuanxiong.com (HTTP 502, api_error)",
	},
	{
		pattern: "timed? out",
		verdict: "stop",
		basis: "evidence",
		reason:
			"The original case. 24 occurrences in the sessions on this machine, every one a full 300 seconds.",
		evidence: "Request timed out.: This operation was aborted (20)",
	},
	{
		pattern: "timeout",
		verdict: "stop",
		basis: "evidence",
		reason: "Same event, without the space.",
		evidence: "Request timed out.: This operation was aborted (20)",
	},
	{
		pattern: "reset before headers",
		verdict: "stop",
		basis: "semantics",
		reason:
			"The connection died before any response. There is nothing partial to resume.",
	},
	{
		pattern: "connection to the provider was reset",
		verdict: "stop",
		basis: "semantics",
		reason: "A reset before any bytes arrived. The same request meets the same closed socket.",
	},

	// ── mid-stream: count it, but never cancel the retry ──────────────────
	{
		pattern: "unable to forward upstream",
		verdict: "report",
		basis: "semantics",
		reason: "A gateway routing failure. A new connection may land elsewhere.",
	},
	{
		pattern: "upstream.?request.?failed",
		verdict: "report",
		basis: "semantics",
		reason: "The gateway failed to reach its own upstream. A fresh route may exist.",
	},
	{
		pattern: "upstream_stream_read_error",
		verdict: "report",
		basis: "semantics",
		reason: "The gateway's read from upstream broke. A new connection may land elsewhere.",
	},
	{
		pattern: "stream was interrupted",
		verdict: "report",
		basis: "semantics",
		reason:
			"Tokens were already generated and billed. Worth reporting; not worth forbidding a retry.",
	},
	{
		pattern: "http/?2 stream failed",
		verdict: "report",
		basis: "semantics",
		reason: "An HTTP/2 stream died mid-flight; the session can be re-established.",
	},
	{
		pattern: "upstream.?sse.?stream.?failed",
		verdict: "report",
		basis: "semantics",
		reason:
			"The gateway's SSE relay to its own upstream broke mid-response. A new connection may not.",
	},
	{
		pattern: "connection.?closed",
		verdict: "report",
		basis: "semantics",
		reason: "Closed mid-response. The next attempt opens a new connection.",
	},
	{
		pattern: "other side closed",
		verdict: "report",
		basis: "semantics",
		reason: "The peer hung up mid-stream. A new connection may be accepted.",
	},
	{
		pattern: "connection.?lost",
		verdict: "report",
		basis: "semantics",
		reason: "Lost mid-flight. Nothing proves the next connection will also drop.",
	},
	{
		pattern: "socket hang up",
		verdict: "report",
		basis: "semantics",
		reason: "Node's wording for a socket closed before a response; often per-connection.",
	},
	{
		pattern: "socket connection was closed",
		verdict: "report",
		basis: "semantics",
		reason: "The socket closed during the exchange. Worth reporting, not worth forbidding.",
	},
	{
		pattern: "upstream.?connect",
		verdict: "report",
		basis: "semantics",
		reason: "Codex's raw-fetch wording for a connection that never settled.",
	},
	{
		pattern: "ended without",
		verdict: "report",
		basis: "semantics",
		reason: "A stream that stopped early.",
	},
	{
		pattern: "stream ended before message_stop",
		verdict: "report",
		basis: "semantics",
		reason: "Anthropic's stream stopped before its terminal event. A retry restarts it.",
	},
	{
		pattern: "stream ended before a terminal response event",
		verdict: "report",
		basis: "semantics",
		reason: "The same event in the Responses API wording.",
	},
	{
		pattern: "http2 request did not get a response",
		verdict: "report",
		basis: "semantics",
		reason: "An HTTP/2 session that died before answering.",
	},
	{
		pattern: "provider finish_reason: error",
		verdict: "report",
		basis: "semantics",
		reason: "A provider-side mid-stream failure, surfaced as a finish reason.",
	},
	{
		pattern: "provider stopped with: error",
		verdict: "report",
		basis: "semantics",
		reason: "Mistral's wording for the same thing.",
	},
	{
		pattern: "provider stopped with: malformed_response",
		verdict: "ignore",
		basis: "semantics",
		reason:
			"Gemini's transient MALFORMED_RESPONSE stop. The next attempt usually parses; nothing is structurally wrong.",
	},
	{
		pattern: "returned an empty response",
		verdict: "report",
		basis: "semantics",
		reason: "OpenRouter: the provider gave up.",
	},
	{
		pattern: "stopped before completing the response",
		verdict: "report",
		basis: "semantics",
		reason: "The provider gave up mid-answer. It may not give up twice.",
	},
	{
		pattern: "stream disconnected before completion",
		verdict: "report",
		basis: "semantics",
		reason: "Codex CLI mid-stream disconnect.",
	},
	{
		pattern: "cut short after the reply had begun",
		verdict: "report",
		basis: "semantics",
		reason: "A relayed Anthropic stream that was truncated.",
	},
	{
		pattern: "ended the response before it was complete",
		verdict: "report",
		basis: "semantics",
		reason: "An SSE error frame without a status code.",
	},
	{
		pattern: "reported a failure while generating the response",
		verdict: "report",
		basis: "semantics",
		reason: "A mid-generation failure relayed by a gateway.",
	},
	{
		pattern: "pending stream has been canceled",
		verdict: "report",
		basis: "semantics",
		reason: "ERR_HTTP2_STREAM_CANCEL after a session timeout.",
	},
	{
		pattern: "websocket.?closed",
		verdict: "report",
		basis: "semantics",
		reason: "A websocket transport closing is not a route that is down.",
	},
	{
		pattern: "websocket.?error",
		verdict: "report",
		basis: "semantics",
		reason: "A websocket transport error, not a routing verdict.",
	},
	{
		pattern: "EAI_AGAIN",
		verdict: "report",
		basis: "semantics",
		reason:
			"Temporary failure in name resolution — the one DNS error that can heal, unlike ENOTFOUND.",
	},
	{
		pattern: "network.?error",
		verdict: "report",
		basis: "none",
		reason:
			"Too vague to decide: a wifi blip and a dead gateway read the same. Needs samples.",
	},
	{
		pattern: "connection.?error",
		verdict: "report",
		basis: "none",
		reason: "Vague: could be a refused socket or a transient blip. No sample to decide.",
	},
	{
		pattern: "fetch failed",
		verdict: "report",
		basis: "none",
		reason:
			"undici's outer wrapper. The real cause is one level down, so this string alone decides nothing.",
	},
	{
		pattern: "request to \\S+ failed, reason:",
		verdict: "report",
		basis: "none",
		reason: "node-fetch's wrapper, with the reason often empty.",
	},
	{
		pattern: "terminated",
		verdict: "report",
		basis: "none",
		reason: "A bare word. Could be a TLS abort or a process exit.",
	},

	// ── explicit retry guidance: the provider is telling pi what to do ────
	{
		pattern: "retry delay",
		verdict: "ignore",
		basis: "semantics",
		reason: "A control-flow marker for pi's backoff, not a failure cause.",
	},
	{
		pattern: "you can retry your request",
		verdict: "ignore",
		basis: "semantics",
		reason: "The gateway is asking for the retry. Do not cancel it.",
	},
	{
		pattern: "try your request again",
		verdict: "ignore",
		basis: "semantics",
		reason: "The provider is asking for the retry in its own words.",
	},
	{
		pattern: "please retry your request",
		verdict: "ignore",
		basis: "semantics",
		reason: "Explicit retry guidance; cancelling it would contradict the provider.",
	},
	{
		pattern: "repeat the request later",
		verdict: "ignore",
		basis: "semantics",
		reason: "An explicit instruction to retry after a delay.",
	},
	{
		pattern: "ResourceExhausted",
		verdict: "ignore",
		basis: "semantics",
		reason: "gRPC's quota status. The remedy is more quota.",
	},
	{
		pattern: "subscription_sharing_usage_unavailable",
		verdict: "ignore",
		basis: "semantics",
		reason: "A plan-level availability state.",
	},
	{
		pattern: "subscription_sharing_user_unavailable",
		verdict: "ignore",
		basis: "semantics",
		reason: "A plan-level availability state, not a network path.",
	},
];
