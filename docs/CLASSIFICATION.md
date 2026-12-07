# Classification

Every pattern in pi's own retry classifier, and what this project does with it.

Generated from `test/pi-classification.ts` against `@earendil-works/pi-ai@1.8.0`. Do not edit by hand — run `npm run classification`.

## The criterion

One question, asked of each pattern:

> After this failure, would sending the identical request again have a
> better chance of succeeding **because time passed**?

| Answer | Verdict | What retry-sentinel does |
|---|---|---|
| No — the wall is structural | `stop` | Counts it. After the threshold, cancels the rest of pi's retry budget. |
| Yes — it is capacity or throttle | `ignore` | Nothing. pi's backoff is the right tool. |
| Unknown — it may heal on a new connection | `report` | Counts it and reports the repetition, but never cancels. |

The list below is an instance of the criterion, not the criterion. When a new
spelling appears, ask the question again rather than adding a regex.

## Basis

| Basis | Meaning |
|---|---|
| `evidence` | A real `errorMessage` in a session file matches this pattern, and the verdict was checked against that string. |
| `semantics` | The wording names the mechanism. `overloaded` cannot mean a structural wall; `ENOTFOUND` cannot mean a busy queue. |
| `none` | Assigned by default. No sample, no decisive wording. These are the rows to revisit once `PI_RETRY_SENTINEL_LOG=1` has produced something. |

## Totals

| | Count |
|---|---|
| Patterns in pi-ai 1.8.0 | 79 |
| → `stop` | 10 |
| → `report` | 33 |
| → `ignore` | 36 |
| Basis `evidence` | 10 |
| Basis `semantics` | 64 |
| Basis `none` | 5 |
| Where the shipped code disagrees with this table | 36 |

## Counted, and the retry is cancelled (`stop`)

These are the cases this extension exists for: the same request into the same wall.

| # | pi pattern | Verdict | Basis | Reason | Code today |
|---|---|---|---|---|---|
| 1 | `exceeded request buffer limit while retrying upstream` | `stop` | semantics | The request body is too large for the gateway. The same body will be too large next time. | `ignore` **≠** |
| 2 | `connection.?refused` | `stop` | evidence | Nothing is listening. Found in 0.1.2 after four identical attempts cost 342 seconds. | `stop` |
| 3 | `getaddrinfo` | `stop` | evidence | Name resolution failed. A DNS record does not appear in five minutes. | `stop` |
| 4 | `(?<![a-z0-9_])(?:ECONNRESET\|ECONNABORTED\|ECONNREFUSED\|ETIMEDOUT\|EPIPE)(?![a-z0-9_])` | `stop` | evidence | Bare socket codes. The socket is gone, not busy. | `stop` |
| 5 | `connection reset by peer` | `stop` | semantics | The ECONNRESET wording for the same event. | `stop` |
| 6 | `ENOTFOUND` | `stop` | evidence | No such host. | `stop` |
| 7 | `timed? out` | `stop` | evidence | The original case. 24 occurrences in the sessions on this machine, every one a full 300 seconds. | `stop` |
| 8 | `timeout` | `stop` | evidence | Same event, without the space. | `stop` |
| 9 | `reset before headers` | `stop` | semantics | The connection died before any response. There is nothing partial to resume. | `ignore` **≠** |
| 10 | `connection to the provider was reset` | `stop` | semantics | A reset before any bytes arrived. The same request meets the same closed socket. | `ignore` **≠** |

## Counted, and the retry is left alone (`report`)

Mid-stream failures. Tokens were already generated and billed, so the repetition
is worth showing — but a fresh connection may land on a healthy path, so this
project must not cancel what pi would have tried.

**The shipped code does not have this verdict yet.** Every row marked `≠` is
currently treated as `stop`, which is stricter than this document says it should
be. Implementing `report` is tracked as the next behaviour change.

| # | pi pattern | Verdict | Basis | Reason | Code today |
|---|---|---|---|---|---|
| 1 | `unable to forward upstream` | `report` | semantics | A gateway routing failure. A new connection may land elsewhere. | `ignore` **≠** |
| 2 | `upstream.?request.?failed` | `report` | semantics | The gateway failed to reach its own upstream. A fresh route may exist. | `ignore` **≠** |
| 3 | `upstream_stream_read_error` | `report` | semantics | The gateway's read from upstream broke. A new connection may land elsewhere. | `ignore` **≠** |
| 4 | `stream was interrupted` | `report` | semantics | Tokens were already generated and billed. Worth reporting; not worth forbidding a retry. | `ignore` **≠** |
| 5 | `http/?2 stream failed` | `report` | semantics | An HTTP/2 stream died mid-flight; the session can be re-established. | `ignore` **≠** |
| 6 | `upstream.?sse.?stream.?failed` | `report` | semantics | The gateway's SSE relay to its own upstream broke mid-response. A new connection may not. | `ignore` **≠** |
| 7 | `connection.?closed` | `report` | semantics | Closed mid-response. The next attempt opens a new connection. | `ignore` **≠** |
| 8 | `other side closed` | `report` | semantics | The peer hung up mid-stream. A new connection may be accepted. | `ignore` **≠** |
| 9 | `connection.?lost` | `report` | semantics | Lost mid-flight. Nothing proves the next connection will also drop. | `ignore` **≠** |
| 10 | `socket hang up` | `report` | semantics | Node's wording for a socket closed before a response; often per-connection. | `stop` **≠** |
| 11 | `socket connection was closed` | `report` | semantics | The socket closed during the exchange. Worth reporting, not worth forbidding. | `stop` **≠** |
| 12 | `upstream.?connect` | `report` | semantics | Codex's raw-fetch wording for a connection that never settled. | `ignore` **≠** |
| 13 | `ended without` | `report` | semantics | A stream that stopped early. | `ignore` **≠** |
| 14 | `stream ended before message_stop` | `report` | semantics | Anthropic's stream stopped before its terminal event. A retry restarts it. | `ignore` **≠** |
| 15 | `stream ended before a terminal response event` | `report` | semantics | The same event in the Responses API wording. | `ignore` **≠** |
| 16 | `http2 request did not get a response` | `report` | semantics | An HTTP/2 session that died before answering. | `ignore` **≠** |
| 17 | `provider finish_reason: error` | `report` | semantics | A provider-side mid-stream failure, surfaced as a finish reason. | `ignore` **≠** |
| 18 | `provider stopped with: error` | `report` | semantics | Mistral's wording for the same thing. | `ignore` **≠** |
| 19 | `returned an empty response` | `report` | semantics | OpenRouter: the provider gave up. | `ignore` **≠** |
| 20 | `stopped before completing the response` | `report` | semantics | The provider gave up mid-answer. It may not give up twice. | `ignore` **≠** |
| 21 | `stream disconnected before completion` | `report` | semantics | Codex CLI mid-stream disconnect. | `ignore` **≠** |
| 22 | `cut short after the reply had begun` | `report` | semantics | A relayed Anthropic stream that was truncated. | `ignore` **≠** |
| 23 | `ended the response before it was complete` | `report` | semantics | An SSE error frame without a status code. | `ignore` **≠** |
| 24 | `reported a failure while generating the response` | `report` | semantics | A mid-generation failure relayed by a gateway. | `ignore` **≠** |
| 25 | `pending stream has been canceled` | `report` | semantics | ERR_HTTP2_STREAM_CANCEL after a session timeout. | `ignore` **≠** |
| 26 | `websocket.?closed` | `report` | semantics | A websocket transport closing is not a route that is down. | `ignore` **≠** |
| 27 | `websocket.?error` | `report` | semantics | A websocket transport error, not a routing verdict. | `ignore` **≠** |
| 28 | `EAI_AGAIN` | `report` | semantics | Temporary failure in name resolution — the one DNS error that can heal, unlike ENOTFOUND. | `stop` **≠** |
| 29 | `network.?error` | `report` | none | Too vague to decide: a wifi blip and a dead gateway read the same. Needs samples. | `ignore` **≠** |
| 30 | `connection.?error` | `report` | none | Vague: could be a refused socket or a transient blip. No sample to decide. | `ignore` **≠** |
| 31 | `fetch failed` | `report` | none | undici's outer wrapper. The real cause is one level down, so this string alone decides nothing. | `stop` **≠** |
| 32 | `request to \S+ failed, reason:` | `report` | none | node-fetch's wrapper, with the reason often empty. | `ignore` **≠** |
| 33 | `terminated` | `report` | none | A bare word. Could be a TLS abort or a process exit. | `ignore` **≠** |

## Ignored (`ignore`)

pi already has a path for these, and waiting is part of it.

| # | pi pattern | Verdict | Basis | Reason | Code today |
|---|---|---|---|---|---|
| 1 | `overloaded` | `ignore` | semantics | By definition transient. A backoff is the fix; we are not. | `ignore` |
| 2 | `server_busy` | `ignore` | semantics | The provider says it is busy. A backoff is the remedy, not a cancelled retry. | `ignore` |
| 3 | `servers are currently busy` | `ignore` | semantics | Same, in prose. | `ignore` |
| 4 | `currently experiencing high demand` | `ignore` | semantics | A demand spike is the definition of a thing that passes. | `ignore` |
| 5 | `model is at capacity` | `ignore` | semantics | Capacity, not a route. pi's backoff is built for exactly this. | `ignore` |
| 6 | `admission ceiling` | `ignore` | semantics | A queue position. The provider even hints the delay. | `ignore` |
| 7 | `rate.?limit` | `ignore` | evidence | pi backs off and often recovers. Counting this would fight it. | `ignore` |
| 8 | `too many requests` | `ignore` | semantics | The 429 body. | `ignore` |
| 9 | `rate increased too quickly` | `ignore` | semantics | A throttle, with the remedy built in. | `ignore` |
| 10 | `^throttling error:` | `ignore` | semantics | Bedrock's ThrottlingException prefix. A throttle by name; waiting is the fix. | `ignore` |
| 11 | `(?<![a-z0-9])(?:429\|500\|502\|503\|504\|520\|524\|525)(?![a-z0-9])` | `ignore` | evidence | All capacity or transient gateway statuses. 520/524/525 are Cloudflare while the origin restarts. | `ignore` |
| 12 | `service.?(?:is.?)?(?:temporarily.?)?unavailable` | `ignore` | semantics | The word 'temporarily' is in the message. | `ignore` |
| 13 | `provider.?(?:is.?)?temporarily.?unavailable` | `ignore` | semantics | The word 'temporarily' is the provider saying it will come back. | `ignore` |
| 14 | `server.?error` | `ignore` | semantics | A 5xx class. pi retries it; that is the correct response. | `ignore` |
| 15 | `internal.?error` | `ignore` | semantics | A 5xx class failure. The server may well answer the next attempt. | `ignore` |
| 16 | `provider.?returned.?(?:an.?)?error` | `ignore` | evidence | OpenRouter's wrapper. In every sample here it wrapped a rate limit, not a dead route. | `ignore` |
| 17 | `websocket.?connection.?limit.?reached` | `ignore` | semantics | pi's own comment: a retry opens a fresh connection with a fresh limit. | `ignore` |
| 18 | `provider stopped with: malformed_response` | `ignore` | semantics | Gemini's transient MALFORMED_RESPONSE stop. The next attempt usually parses; nothing is structurally wrong. | `ignore` |
| 19 | `retry delay` | `ignore` | semantics | A control-flow marker for pi's backoff, not a failure cause. | `ignore` |
| 20 | `you can retry your request` | `ignore` | semantics | The gateway is asking for the retry. Do not cancel it. | `ignore` |
| 21 | `try your request again` | `ignore` | semantics | The provider is asking for the retry in its own words. | `ignore` |
| 22 | `please retry your request` | `ignore` | semantics | Explicit retry guidance; cancelling it would contradict the provider. | `ignore` |
| 23 | `repeat the request later` | `ignore` | semantics | An explicit instruction to retry after a delay. | `ignore` |
| 24 | `ResourceExhausted` | `ignore` | semantics | gRPC's quota status. The remedy is more quota. | `ignore` |
| 25 | `subscription_sharing_usage_unavailable` | `ignore` | semantics | A plan-level availability state. | `ignore` |
| 26 | `subscription_sharing_user_unavailable` | `ignore` | semantics | A plan-level availability state, not a network path. | `ignore` |

## pi refuses to retry these at all

pi checks its non-retryable list first. Anything in it produces at most one
error per prompt, so counting it could never reach a same-cause threshold — but
it is listed so that a future broadening of the classifier cannot quietly start
counting a quota error as a transport failure.

| # | pi pattern | Verdict | Basis | Reason | Code today |
|---|---|---|---|---|---|
| 1 | `GoUsageLimitError` | `ignore` | semantics | A subscription limit. pi already refuses to retry it. | `ignore` |
| 2 | `FreeUsageLimitError` | `ignore` | semantics | Same: a free-tier limit, not a transport wall. | `ignore` |
| 3 | `Monthly usage limit reached` | `ignore` | semantics | Resets in weeks. Retrying is not the fix and neither are we. | `ignore` |
| 4 | `available balance` | `ignore` | semantics | An empty wallet does not refill during a backoff. | `ignore` |
| 5 | `insufficient_quota` | `ignore` | evidence | OpenAI's quota code. pi owns it; counting it would fight pi. | `ignore` |
| 6 | `out of budget` | `ignore` | semantics | Billing state, not a connection. | `ignore` |
| 7 | `quota exceeded` | `ignore` | semantics | Same class. pi's backoff cannot buy quota. | `ignore` |
| 8 | `billing` | `ignore` | semantics | Same class. | `ignore` |
| 9 | `subscription_sharing_usage_limit_exceeded` | `ignore` | semantics | A shared plan limit that resets in hours. | `ignore` |
| 10 | `subscription_sharing_workplace_individual_usage_limit_exceeded` | `ignore` | semantics | An admin-set workspace limit. Only the admin can lift it. | `ignore` |

## Where the code disagrees with this document

| pi pattern | Document says | Code does | Basis |
|---|---|---|---|
| `exceeded request buffer limit while retrying upstream` | `stop` | `ignore` | semantics |
| `reset before headers` | `stop` | `ignore` | semantics |
| `connection to the provider was reset` | `stop` | `ignore` | semantics |
| `unable to forward upstream` | `report` | `ignore` | semantics |
| `upstream.?request.?failed` | `report` | `ignore` | semantics |
| `upstream_stream_read_error` | `report` | `ignore` | semantics |
| `stream was interrupted` | `report` | `ignore` | semantics |
| `http/?2 stream failed` | `report` | `ignore` | semantics |
| `upstream.?sse.?stream.?failed` | `report` | `ignore` | semantics |
| `connection.?closed` | `report` | `ignore` | semantics |
| `other side closed` | `report` | `ignore` | semantics |
| `connection.?lost` | `report` | `ignore` | semantics |
| `socket hang up` | `report` | `stop` | semantics |
| `socket connection was closed` | `report` | `stop` | semantics |
| `upstream.?connect` | `report` | `ignore` | semantics |
| `ended without` | `report` | `ignore` | semantics |
| `stream ended before message_stop` | `report` | `ignore` | semantics |
| `stream ended before a terminal response event` | `report` | `ignore` | semantics |
| `http2 request did not get a response` | `report` | `ignore` | semantics |
| `provider finish_reason: error` | `report` | `ignore` | semantics |
| `provider stopped with: error` | `report` | `ignore` | semantics |
| `returned an empty response` | `report` | `ignore` | semantics |
| `stopped before completing the response` | `report` | `ignore` | semantics |
| `stream disconnected before completion` | `report` | `ignore` | semantics |
| `cut short after the reply had begun` | `report` | `ignore` | semantics |
| `ended the response before it was complete` | `report` | `ignore` | semantics |
| `reported a failure while generating the response` | `report` | `ignore` | semantics |
| `pending stream has been canceled` | `report` | `ignore` | semantics |
| `websocket.?closed` | `report` | `ignore` | semantics |
| `websocket.?error` | `report` | `ignore` | semantics |
| `EAI_AGAIN` | `report` | `stop` | semantics |
| `network.?error` | `report` | `ignore` | none |
| `connection.?error` | `report` | `ignore` | none |
| `fetch failed` | `report` | `stop` | none |
| `request to \S+ failed, reason:` | `report` | `ignore` | none |
| `terminated` | `report` | `ignore` | none |

Each row is a decision already made in this document and not yet made in
`extensions/retry-sentinel.ts`.

## Keeping this true

```bash
npm run classification -- --check   # fails when pi adds or removes a pattern
npm run classification              # regenerate this file
npm run provenance                  # check the evidence strings still exist
```

The drift check reads the pattern list from the installed `pi-ai` at check
time, not from a copy. When pi adds a pattern, CI fails until someone writes a
verdict for it — which is the failure mode that produced 0.1.2.

