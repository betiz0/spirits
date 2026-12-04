/**
 * One process in the settings write tests, so the lock procedure is measured against a writer that is not
 * the test process.
 *
 * Two modes, named in the third argument:
 *
 * - `write` (the default) merges its own key `count` times through the production writer, so the test
 *   measures the real lock procedure rather than a simplified copy of it.
 * - `hold` takes the settings lock and keeps it until the parent creates the signal path named fourth. The
 *   parent creates it once it has seen the failed write, which is what keeps the case from measuring a
 *   guessed duration: the retry budget is spent because the lock was held, not because a sleep ran long
 *   enough. The holder then puts its own key in the file and only then releases, so the parent never sees a
 *   window where the lock is free and the key is not there yet.
 *
 * The `hold` key goes in with a plain merge and write rather than through the production writer, because
 * that writer would take the lock again and `proper-lockfile` locks are not reentrant. The holder already
 * owns the lock, which is the whole content of the guarantee the write is made under.
 */

import { existsSync, writeFileSync } from "node:fs";
import { lockSync } from "proper-lockfile";
import { patchSettingsFile, readSettingsFile } from "../../src/commands/settings-store.ts";

/** Longest a holder waits for the parent. Far past the retry budget, short of the lock's stale threshold. */
const SIGNAL_WAIT_MS = 5_000;

const [path, key, modeArg, argument] = process.argv.slice(2);
if (!path || !key) {
	console.error("usage: settings-writer-child.ts <settings-path> <key> [write|hold] [count|signal-path]");
	process.exit(2);
}
const mode = modeArg ?? "write";

if (mode === "hold") {
	const signal = argument;
	if (!signal) {
		console.error("the hold mode needs the path the parent will create when it has seen the failure");
		process.exit(2);
	}
	const release = lockSync(path, { realpath: false });
	const start = Date.now();
	while (!existsSync(signal)) {
		if (Date.now() - start > SIGNAL_WAIT_MS) {
			release();
			console.error(`the parent never reported the failed write within ${SIGNAL_WAIT_MS}ms`);
			process.exit(1);
		}
	}
	// Merged, not replaced: the holder is a writer like any other, and the file it lands has to read as the
	// content under its own lock plus one key.
	writeFileSync(path, JSON.stringify({ ...readSettingsFile(path), [key]: "done" }, null, 2), "utf-8");
	release();
	process.exit(0);
}

const count = Number(argument ?? "20");
for (let index = 0; index < count; index++) {
	patchSettingsFile({ settingsPath: path, fields: { [key]: "done" } });
}
process.exit(0);
