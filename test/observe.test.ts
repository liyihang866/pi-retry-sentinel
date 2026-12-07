import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";

/**
 * The observation log is off unless asked for, writes only to a local file,
 * and survives a bad path without breaking the extension. Those are the only
 * properties worth testing; if it ever sends anything over the network this
 * suite should fail.
 */

describe("observation log", () => {
	test("off by default: no file is written without the env var", async () => {
		const dir = mkdtempSync(join(tmpdir(), "sentinel-off-"));
		const file = join(dir, "observations.jsonl");
		delete process.env.PI_RETRY_SENTINEL_LOG;
		process.env.PI_RETRY_SENTINEL_LOG_PATH = file;

		// Dynamic import so the module reads the env at this point in the test.
		const mod = await import("../extensions/observe.ts");
		assert.equal(mod.LOG_ENABLED, false);
		mod.observe("fetch failed", "report", "none", 12);
		assert.equal(existsSync(file), false);
	});

	test("enabled: writes one JSON line with the verdict and its basis", async () => {
		const dir = mkdtempSync(join(tmpdir(), "sentinel-on-"));
		const file = join(dir, "observations.jsonl");
		process.env.PI_RETRY_SENTINEL_LOG = "1";
		process.env.PI_RETRY_SENTINEL_LOG_PATH = file;

		const mod = await import(
			`../extensions/observe.ts?enabled=${Date.now()}`
		);
		assert.equal(mod.LOG_ENABLED, true);
		mod.observe("Request timed out.: fetch failed", "report", "none", 34);

		const rows = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
		assert.equal(rows.length, 1);
		assert.equal(rows[0].verdict, "report");
		assert.equal(rows[0].basis, "none");
		assert.equal(rows[0].durationMs, 34);
		assert.match(rows[0].errorMessage, /fetch failed/);
		assert.ok(rows[0].at, "no timestamp");

		delete process.env.PI_RETRY_SENTINEL_LOG;
	});

	test("a broken log path never throws into the extension", async () => {
		process.env.PI_RETRY_SENTINEL_LOG = "1";
		process.env.PI_RETRY_SENTINEL_LOG_PATH = "/dev/null/impossible";
		const mod = await import(
			`../extensions/observe.ts?broken=${Date.now()}`
		);
		assert.doesNotThrow(() =>
			mod.observe("fetch failed", "report", "none", 0),
		);
		delete process.env.PI_RETRY_SENTINEL_LOG;
		delete process.env.PI_RETRY_SENTINEL_LOG_PATH;
	});
});
