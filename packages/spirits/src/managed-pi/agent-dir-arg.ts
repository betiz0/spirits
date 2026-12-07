/**
 * The agent directory one launch will store under.
 *
 * The host reads `--agent-dir <dir>` after its modules have loaded and applies it by setting
 * `SPIRITS_CODING_AGENT_DIR` (official `cli/agent-dir-arg.js`), so the flag beats the environment and the
 * directory the host opens is not the one spirits derives from the environment alone. The default route
 * copies that directory once before the first launch, so it has to know the same answer before any process
 * exists. Reading is one-way: the arguments are never rewritten and the resolved value is never injected
 * into the child, which is what keeps a host that changes the flag's meaning from silently following a
 * spirits value of its own.
 *
 * The rules are the host's, reproduced rather than imported (`applyAgentDirArg` is outside the published
 * host surface, and the expectations here are written independently so a measurement can disagree):
 *
 * 1. `--agent-dir <dir>` beats `SPIRITS_CODING_AGENT_DIR`;
 * 2. several flags: the last value wins;
 * 3. scanning stops at the first `--` in the list handed to the dedicated Pi, so anything after it is a
 *    prompt rather than an option;
 * 4. `~` and `~/...` expand to the home directory;
 * 5. `file://...` becomes a path;
 * 6. a flag value that is still relative is resolved against the launch working directory, because the
 *    host resolves it before setting the variable;
 * 7. `--agent-dir` without a value selects nothing (the host reports `--agent-dir requires a directory`
 *    and exits; spirits never repeats that message);
 * 8. `--agent-dir=<dir>` is not the flag the host matches, so it selects nothing either;
 * 9. an environment value gets (4) and (5) as the host's `getAgentDir()` does, and is *not* made absolute:
 *    the host leaves a relative value relative, so resolving it here would name a different directory;
 * 10. a list whose first entry is `--` is not scanned at all, so `spirits -- -- --agent-dir <dir>` keeps
 *     the default;
 * 11. a list whose first entry is `--agent-dir` *is* scanned, so `spirits -- --agent-dir <dir>` follows it.
 *
 * The old `PI_CODING_AGENT_DIR` name is never read as a storage choice.
 */

import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_DIR_ARG, ENV_AGENT_DIR, SPIRITS_AGENT_DIR_NAME, SPIRITS_CONFIG_DIR_NAME } from "../constants.ts";

/** Separator that hands the rest of the list to the model instead of to the host's option parser. */
const ARGUMENTS_SEPARATOR = "--";

/** A `file://` URL is a local path in the host's rule, whatever else a URL scheme means to it. */
const FILE_URL_PREFIX = /^file:\/\//;

/** How the storage choice for one launch was found. */
export type LaunchAgentDirSource =
	/** The `--agent-dir` flag of this launch. */
	| "agent-dir-arg"
	/** `SPIRITS_CODING_AGENT_DIR`. */
	| "env"
	/** `~/.spirits/agent`. */
	| "default"
	/** `--agent-dir` was given without a value, so nothing names a directory and nothing is backed up. */
	| "agent-dir-arg-without-value";

/** The storage choice for one launch. */
export interface LaunchAgentDirSelection {
	readonly source: LaunchAgentDirSource;
	/**
	 * Directory the host will store under, or `undefined` when the launch names none. The distinction is
	 * what keeps `--agent-dir` with no value from backing up a directory this launch never uses.
	 */
	readonly agentDir: string | undefined;
}

/** Inputs for one resolution. */
export interface ResolveLaunchAgentDirOptions {
	/**
	 * Arguments handed to the dedicated Pi: the launcher's own leading `--` is already dropped, and the
	 * user's arguments are in the order they were given.
	 */
	readonly args: readonly string[];
	/** Caller environment taken before the launcher applies its defaults. */
	readonly env: Readonly<Record<string, string | undefined>>;
	/** Home directory the default agent path is built from. */
	readonly home: string;
	/** Working directory the child runs in, which is what a relative flag value resolves against. */
	readonly cwd?: string;
}

/**
 * Apply the host's path expansion: `~`, `~/...`, then a `file://` URL.
 *
 * A malformed `file://` value is returned as given. The host lets the conversion throw; a launcher that
 * crashed on it would stop a launch the host would have answered with its own diagnostic.
 */
function expandAgentDirPath(value: string, home: string): string {
	if (value === "~") return home;
	if (value.startsWith("~/")) return join(home, value.slice(2));
	if (FILE_URL_PREFIX.test(value)) {
		try {
			return fileURLToPath(value);
		} catch {
			return value;
		}
	}
	return value;
}

/** What the scan of the argument list found. */
type AgentDirArgScan =
	/** No `--agent-dir` in the scanned part, so the environment and the default decide. */
	| { kind: "not-given" }
	/**
	 * `--agent-dir` with no value, or with an empty one. The host stops this launch with its own
	 * `--agent-dir requires a directory`, so no directory is in use and nothing is backed up.
	 */
	| { kind: "without-value" }
	/** The last `--agent-dir` value. */
	| { kind: "value"; value: string };

/** Scan the list the way the host does: stop at the first `--`, last value wins. */
function scanAgentDirArg(args: readonly string[]): AgentDirArgScan {
	let selected: AgentDirArgScan = { kind: "not-given" };
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === ARGUMENTS_SEPARATOR) break;
		if (arg !== AGENT_DIR_ARG) continue;
		const value = args[++index];
		if (value === undefined || value === "") return { kind: "without-value" };
		selected = { kind: "value", value };
	}
	return selected;
}

/**
 * Resolve the directory the host will store under for one launch.
 *
 * The flag wins over the environment, the environment wins over `~/.spirits/agent`, and a flag with no
 * value decides nothing at all. Only (a) the one-time backup and (b) the failure guidance use the answer:
 * the child environment keeps the value the launcher already sets.
 */
export function resolveLaunchAgentDir(options: ResolveLaunchAgentDirOptions): LaunchAgentDirSelection {
	const scan = scanAgentDirArg(options.args);
	if (scan.kind === "without-value") return { source: "agent-dir-arg-without-value", agentDir: undefined };
	if (scan.kind === "value") {
		const expanded = expandAgentDirPath(scan.value, options.home);
		// The host resolves unconditionally; `isAbsolute` keeps a `file://` value that failed to convert
		// resolvable against the working directory instead of being handed out as a bare URL.
		const cwd = options.cwd ?? process.cwd();
		return { source: "agent-dir-arg", agentDir: isAbsolute(expanded) ? resolve(expanded) : resolve(cwd, expanded) };
	}
	const fromEnv = options.env[ENV_AGENT_DIR];
	if (fromEnv) {
		// No `resolve` here: the host's `getAgentDir()` only expands, so a relative value stays relative.
		return { source: "env", agentDir: expandAgentDirPath(fromEnv, options.home) };
	}
	return { source: "default", agentDir: join(options.home, SPIRITS_CONFIG_DIR_NAME, SPIRITS_AGENT_DIR_NAME) };
}
