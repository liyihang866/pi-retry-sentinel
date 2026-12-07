/**
 * Read pi's own retry classifier out of the installed `@earendil-works/pi-ai`.
 *
 * Not from the source repository, and not from memory: from the package we
 * declare a peer dependency on, which is the one that will actually run.
 *
 * The arrays are module-private, so they are read from the published build.
 * Every failure mode here throws rather than returning an empty list — an
 * empty list would silently make the drift check pass.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function retryFile() {
	return fileURLToPath(import.meta.resolve("@earendil-works/pi-ai/utils/retry"));
}

export function piAiVersion() {
	let dir = dirname(retryFile());
	for (let i = 0; i < 4; i++) {
		const candidate = join(dir, "package.json");
		try {
			const pkg = JSON.parse(readFileSync(candidate, "utf8"));
			if (pkg.name === "@earendil-works/pi-ai") return pkg.version;
		} catch {
			/* keep walking up */
		}
		dir = dirname(dir);
	}
	return "unknown";
}

function patternsIn(source, constName) {
	const start = source.indexOf(constName);
	if (start < 0) {
		throw new Error(
			`${constName} is gone from pi-ai's retry.js — the drift check must be updated`,
		);
	}
	const end = source.indexOf("]);", start);
	if (end < 0) throw new Error(`${constName}: array does not terminate`);
	const out = [];
	for (const m of source
		.slice(start, end)
		.matchAll(/^\s*"((?:[^"\\]|\\.)*)",\s*$/gm)) {
		out.push(m[1].replace(/\\(.)/g, "$1"));
	}
	if (out.length === 0) {
		throw new Error(
			`${constName}: parsed zero patterns — pi-ai changed shape, not content`,
		);
	}
	return out;
}

export function piPatterns() {
	const source = readFileSync(retryFile(), "utf8");
	return {
		nonRetryable: patternsIn(
			source,
			"NON_RETRYABLE_PROVIDER_LIMIT_ERROR_PATTERN",
		),
		retryable: patternsIn(source, "RETRYABLE_PROVIDER_ERROR_PATTERN"),
	};
}
