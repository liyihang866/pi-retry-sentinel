/**
 * Per-layer coverage floors, checked in CI.
 *
 * A single aggregate floor lies in both directions: classification.ts is
 * pure and fully unit-tested, while the extension body is wired up by pi's
 * loader and driven by the e2e run — its unit coverage is structurally
 * partial, not a defect. The floors say what each layer owes.
 */

import { readFileSync } from "node:fs";

const FLOORS = {
	"extensions/classification.ts": 95,
	"extensions/observe.ts": 80,
	"extensions/retry-sentinel.ts": 30, // the extension body; e2e covers the rest
	"scripts/pi-drift.mjs": 50,
	"scripts/pi-patterns.mjs": 50,
};

const text = readFileSync("coverage.lcov", "utf8");
// The lcov lists a file once per import site (dynamic imports with query
// strings show up as distinct SF entries), so merge by canonical name before
// comparing — otherwise one low segment fails a file whose other segments
// are covered.
const perFile = new Map();
let file = "";
let hit = 0;
let total = 0;
function flush() {
	if (!file) return;
	const name = file.replace(/[?#].*$/, "");
	const prev = perFile.get(name) ?? { hit: 0, total: 0 };
	perFile.set(name, { hit: prev.hit + hit, total: prev.total + total });
}

for (const line of text.split("\n")) {
	if (line.startsWith("SF:")) {
		flush();
		file = line.slice(3).replace(/^.*\/pi-retry-sentinel\//, "");
		hit = 0;
		total = 0;
	} else if (line.startsWith("DA:")) {
		total++;
		if (Number(line.split(",")[1]) > 0) hit++;
	}
}
flush();

const results = [...perFile].map(([file, { hit, total }]) => ({
	file,
	pct: total ? Math.round((hit / total) * 100) : 0,
}));

let failed = false;
for (const { file: f, pct } of results) {
	const floor = Object.entries(FLOORS).find(([name]) => f.endsWith(name))?.[1];
	if (floor === undefined) continue;
	const ok = pct >= floor;
	console.log(`${ok ? "PASS" : "FAIL"}  ${f}  ${pct}% (floor ${floor}%)`);
	if (!ok) failed = true;
}

if (failed) {
	console.error("coverage floor breached — see FAIL rows above");
	process.exit(1);
}
console.log("coverage floors: ok");
