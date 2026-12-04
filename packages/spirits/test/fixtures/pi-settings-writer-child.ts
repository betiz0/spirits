/**
 * Pi itself as a second writer of the global settings file.
 *
 * The coexistence cases need the other hand on the file to be the host's, not a stand-in for it: this child
 * calls the published API — `SettingsManager.create(cwd, agentDir)`, a Pi setter, `flush()` — so the lock
 * procedure, the read under the lock, and the field merge are Pi's own code, in a process of its own.
 *
 * The third argument names the Pi key to write, so a case gives every round a key of its own and a lost key
 * cannot hide behind a key the other side holds: `thinking` (`defaultThinkingLevel`), `theme`, `steering`
 * (`steeringMode`), `followUp` (`followUpMode`), `shellPath`, `hideThinking` (`hideThinkingBlock`).
 *
 * The child answers for Pi's own diagnostics. After `flush()` it drains `SettingsManager.drainErrors()` and,
 * when Pi reported anything, writes the drained messages to stderr and exits 1. A round whose Pi write failed
 * is then a failed round for the parent, not a file comparison that happens to look right.
 *
 * `--wait <ready-file> <go-file>` makes the child raise its readiness once the settings are loaded and park on
 * the parent's go signal before it writes. That is how a case races the two writers on one shared signal
 * instead of guessing how long each of them takes.
 */

import { SettingsManager } from "@earendil-works/pi-coding-agent";
import { existsSync, writeFileSync } from "node:fs";
import type { ThinkingLevel } from "../../src/types/host.ts";

/** Longest a parked child waits for the go signal, far past any real race and short of a hung test. */
const GO_WAIT_MS = 10_000;
const GO_POLL_MS = 1;

const [cwd, agentDir, key, ...rest] = process.argv.slice(2);
if (!cwd || !agentDir || !key) {
	console.error("usage: pi-settings-writer-child.ts <cwd> <agent-dir> <key> [--wait <ready-file> <go-file>]");
	process.exit(2);
}

const settings = SettingsManager.create(cwd, agentDir);

// Parked on the shared signal: the settings are already loaded, so what follows the flag is the write itself.
if (rest[0] === "--wait") {
	const [ready, go] = rest.slice(1);
	if (!ready || !go) {
		console.error("--wait needs both the ready file to raise and the go file to wait for");
		process.exit(2);
	}
	writeFileSync(ready, "ready", "utf8");
	const start = Date.now();
	while (!existsSync(go)) {
		if (Date.now() - start > GO_WAIT_MS) {
			console.error(`the parent never raised ${go} within ${GO_WAIT_MS}ms`);
			process.exit(1);
		}
		await new Promise((resolve) => setTimeout(resolve, GO_POLL_MS));
	}
}

switch (key) {
	case "thinking":
		settings.setDefaultThinkingLevel("high" as ThinkingLevel);
		break;
	case "theme":
		settings.setTheme("pi-coexistence");
		break;
	case "steering":
		settings.setSteeringMode("one-at-a-time");
		break;
	case "followUp":
		settings.setFollowUpMode("one-at-a-time");
		break;
	case "shellPath":
		settings.setShellPath("/bin/sh");
		break;
	case "hideThinking":
		settings.setHideThinkingBlock(true);
		break;
	default:
		console.error(`unknown Pi key ${key}`);
		process.exit(2);
}

await settings.flush();
// Pi reports a refused or failed write as a drained error rather than a rejected `flush()`, so this is the
// only place a Pi-side failure can be caught.
const errors = settings.drainErrors();
if (errors.length > 0) {
	console.error(`pi's own write reported ${errors.length} error(s): ${errors.map((entry) => `${entry.scope}: ${entry.error.message}`).join("; ")}`);
	process.exit(1);
}
process.exit(0);
