/**
 * Which spirits-owned first argument one invocation carries: `update`, or `openspec install`.
 *
 * Decide whether `update` arguments ask for the program self-update.
 *
 * The launcher does not know the host's `update` grammar and does not try to: it accepts the
 * self-update forms and refuses everything else with the two commands that do the remaining jobs.
 * Nothing is forwarded and nothing is ignored silently, so a flag the launcher does not accept can
 * never look like a successful update.
 */

import { OPENSPEC_INSTALL_SUBCOMMAND, OPENSPEC_LAUNCHER_WORD } from "../constants.ts";

/** Positional arguments that name the program itself. */
const SELF_SOURCE_WORDS = new Set(["self", "pi"]);

/** Flags that select the program itself (`--self`) or re-download it (`--force`). */
const SELF_UPDATE_FLAGS = new Set(["--self", "--force"]);

/**
 * Project trust flags, accepted so an existing call keeps working.
 *
 * The launcher updates no extensions, so the flag changes nothing; it is not forwarded anywhere.
 */
const TRUST_FLAGS = new Set(["-a", "--approve", "-na", "--no-approve"]);

/** Result of classifying one `update` invocation. */
export type UpdateClassification =
	/** Not an `update` invocation at all. */
	| { kind: "not-update" }
	/** Replace the executable, optionally re-downloading the current version. */
	| { kind: "self-update"; force: boolean }
	/** Not a self-update form: refuse with the two commands that do the rest. */
	| { kind: "refusal"; /** The arguments as the caller typed them after `update`. */ args: string[] };

/**
 * Classify one launcher invocation.
 *
 * Accepted forms are `update`, `update self`, `update pi`, and `update --self`, each with `--force`
 * and at most one trust flag. Anything else that starts with `update` — `--extensions`, `--models`,
 * `--extension <source>`, `--all`, `-h` / `--help`, an unknown option, a positional other than
 * `self` / `pi` — is a refusal, including in combination with a self-update form.
 */
export function classifyUpdateArgs(argv: readonly string[]): UpdateClassification {
	if (argv[0] !== "update") return { kind: "not-update" };

	const args = argv.slice(1);
	let force = false;
	let source: string | undefined;
	for (const arg of args) {
		if (arg === "--force") {
			force = true;
			continue;
		}
		if (arg === "--self" || TRUST_FLAGS.has(arg)) continue;
		if (arg.startsWith("-") || source !== undefined || !SELF_SOURCE_WORDS.has(arg)) {
			return { kind: "refusal", args };
		}
		source = arg;
	}
	return { kind: "self-update", force };
}

/** Result of classifying one `openspec` invocation. */
export type OpenspecClassification =
	/** Not an `openspec` invocation at all. */
	| { kind: "not-openspec" }
	/** Place the standalone OpenSpec CLI next to the launcher. */
	| { kind: "install" }
	/** `openspec` followed by anything else: there is one subcommand, so say so and run nothing. */
	| { kind: "unknown"; /** The words typed after `openspec`. */ args: string[] };

/**
 * Classify one launcher invocation that starts with `openspec`.
 *
 * `install` is the only form (design Decision 5). Every other word is answered here rather than run,
 * downloaded, or handed to the host, which is also why the install directory has to be checked before
 * anything is fetched.
 */
export function classifyOpenspecArgs(argv: readonly string[]): OpenspecClassification {
	if (argv[0] !== OPENSPEC_LAUNCHER_WORD) return { kind: "not-openspec" };
	const args = argv.slice(1);
	// Only the bare form places a file. `openspec install <extra>` and `openspec --force` are unknown too:
	// a flag that changes nothing here would read as an install that took it.
	if (args.length === 1 && args[0] === OPENSPEC_INSTALL_SUBCOMMAND) return { kind: "install" };
	return { kind: "unknown", args };
}
