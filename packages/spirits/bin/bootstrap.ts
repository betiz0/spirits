/**
 * Launcher classification and dispatch.
 *
 * The launcher owns the arguments that are spirits' own (`--version`, `--help`, `update`,
 * `managed-pi`) and starts the verified managed host with everything else. It imports no host code:
 * the host comes from the managed set on disk, so the launcher carries no Pi sources.
 *
 * `runLauncher` returns an exit code instead of calling `process.exit`, so a test drives the same
 * dispatch the entry point does.
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { SPIRITS_APP_NAME } from "../src/constants.ts";
import { classifyManagedPiArgs, type ManagedPiAction } from "../src/managed-pi/classify.ts";
import type { ManagedIo } from "../src/managed-pi/install.ts";
import { hostExecutablePath, OFFICIAL_PI_HOST, type HostDescriptor } from "../src/managed-pi/host.ts";
import { managedCurrentLaunchCommand, managedRoot } from "../src/managed-pi/layout.ts";
import type { ManagedSpawn } from "../src/managed-pi/launch.ts";
import { classifyHostCommandArgs, classifyOpenspecArgs, classifyUpdateArgs } from "../src/update/classify.ts";
import {
	formatHostCommandRefusalMessage,
	formatOpenspecUsage,
	formatUncompiledMessage,
	formatUpdateRefusalMessage,
} from "../src/update/guards.ts";
import { runSelfUpdate, type RunUpdateOptions, type UpdateResult } from "../src/update/run.ts";
import { installOpenspecArtifact, spiritsBinDir } from "../src/update/openspec-artifact.ts";
import type { FetchLike } from "../src/update/types.ts";
import { checkBunVersion } from "./bun-gate.ts";
import { computeEnvDefaults } from "./env-defaults.ts";
import {
	copyCallerEnv,
	installManagedSetAfterUpdate,
	runDefaultManaged,
	runManagedStartup,
} from "./startup.ts";
import { VERSION_FLAGS, formatVersionLine, resolveSpiritsVersion } from "./version.ts";

/** Flags the launcher answers itself, so the host never sees a bare `--help`. */
export const HELP_FLAGS = new Set(["--help", "-h"]);

/** Separator that hands everything after it to the host. */
export const PASSTHROUGH_SEPARATOR = "--";

/** Help the launcher prints for `--help`. The host's own help is behind the separator. */
const SPIRITS_HELP = [
	"spirits - a coding agent that runs on a pinned official Pi host",
	"",
	"Usage:",
	"  spirits <host arguments...>                start the host with the spirits extension",
	"  spirits -- <host arguments...>             same, arguments handed over verbatim",
	"  spirits update [self|pi|--self] [--force]  replace this binary, then the managed set",
	"  spirits managed-pi <command>               manage the pinned host set:",
	"                                               install | update | repair | help",
	"  spirits openspec install                   place the standalone OpenSpec CLI here",
	"",
	"`spirits --version` prints the spirits version. The host reads its own flags behind the",
	"separator, for example `spirits -- --help` or `spirits -- openspec --help`. The host's commands (install, remove, list, config,",
	"auth, mcp, and its own update) are not reachable here: the launcher loads the spirits bundle",
	"first, and the host dispatches a command only from its own first argument. Run them on the host",
	"executable under `~/.spirits/managed-pi/current/`.",
].join("\n");

/** Explicit source or installed-release context supplied by the launcher entry point. */
export type LauncherContext =
	| { readonly kind: "source" }
	| { readonly kind: "installed"; readonly version: string };

/** Runs the self-update; the launcher calls {@link runSelfUpdate} unless a test replaced it. */
export type SelfUpdateRunner = (options: RunUpdateOptions) => Promise<UpdateResult>;

/** What the launcher does with one argument list. */
export type LauncherPlan =
	| { kind: "version" }
	| { kind: "help" }
	| { kind: "managed"; action: ManagedPiAction }
	/** Replace the executable. */
	| { kind: "update"; force: boolean }
	/**
	 * An `update` that is not a self-update form: neither self-update nor host launch. The launcher
	 * prints the two commands that do the rest and exits non-zero, because passing the arguments on
	 * would make an unhandled flag look like a succeeded update.
	 */
	| { kind: "update-refusal"; args: string[] }
	/**
	 * A command the host dispatches only from its own first argument. Refusing it is the only option that
	 * neither runs the host command nor starts a model turn the caller did not ask for.
	 */
	| { kind: "host-command-refusal"; word: string; args: string[] }
	/**
	 * Place the standalone OpenSpec CLI (design Decision 5). Reserved ahead of the host launch, so a leading
	 * `openspec` no longer reaches the host: the pass-through separator does.
	 */
	| { kind: "openspec-install" }
	/**
	 * `openspec` followed by anything other than `install`. Nothing is run and nothing is fetched; the usage
	 * line names the one subcommand that exists.
	 */
	| { kind: "openspec-unknown"; args: string[] }
	/** Hand these arguments to the verified managed host. */
	| { kind: "host"; args: string[] };

/** Arguments the host receives: the launcher's own separator is dropped, nothing else is touched. */
function hostArgs(argv: readonly string[]): string[] {
	return argv[0] === PASSTHROUGH_SEPARATOR ? [...argv.slice(1)] : [...argv];
}

/**
 * Classify one launcher run.
 *
 * The order is the precedence: a spirits flag first, then the `managed-pi` subcommand, then the
 * `update` family (self-update form or refusal), then the `openspec` subcommand, and everything else is a
 * host launch. Because the subcommands are decided here, they never reach the host and never consult the
 * removed fork route.
 *
 * Everything behind the pass-through separator stays a host launch, so host flags and messages reach
 * the host untouched. A host *command* does not: the bundle argument comes first, and the host dispatches
 * `install`, `list`, or `update` only from its own first argument (measured on the pinned host, where
 * `spirits -- update --extensions` reports an unknown option, `spirits -- update` starts a model turn, and
 * `<host> list -e <bundle>` rejects the bundle flag). Both refusals therefore name the host executable.
 */
export function planLauncherArgs(argv: readonly string[], host: HostDescriptor = OFFICIAL_PI_HOST): LauncherPlan {
	const first = argv[0] ?? "";
	if (VERSION_FLAGS.has(first)) return { kind: "version" };
	if (HELP_FLAGS.has(first)) return { kind: "help" };
	const managed = classifyManagedPiArgs(argv);
	if (managed.kind !== "none") return { kind: "managed", action: managed };
	const update = classifyUpdateArgs(argv);
	if (update.kind === "self-update") return { kind: "update", force: update.force };
	if (update.kind === "refusal") return { kind: "update-refusal", args: update.args };
	const openspec = classifyOpenspecArgs(argv);
	if (openspec.kind === "install") return { kind: "openspec-install" };
	if (openspec.kind === "unknown") return { kind: "openspec-unknown", args: openspec.args };
	const command = classifyHostCommandArgs(argv, host.commandWords);
	if (command.kind === "host-command") return { kind: "host-command-refusal", word: command.word, args: command.args };
	return { kind: "host", args: hostArgs(argv) };
}

/** Everything `runLauncher` needs. Each field defaults to the real process; tests replace what they check. */
export interface LauncherRuntime {
	argv: readonly string[];
	/** Environment the launcher applies its defaults to. */
	env: Record<string, string | undefined>;
	home: string;
	root: string;
	/** Explicit source or installed-release context supplied by the entry point. */
	context?: LauncherContext;
	/** Test override for the embedded spirits version. */
	version?: string;
	bunVersion: string;
	fetch: FetchLike;
	io: ManagedIo;
	/** Test-only spawn seam forwarded to the host launch. */
	spawn?: ManagedSpawn;
	/** Test-only seam for the self-update, so a test never replaces the running binary. */
	runUpdate?: SelfUpdateRunner;
	/**
	 * The digest the OpenSpec placement verifies against. Defaults to the pinned one; a test that serves a
	 * fixture archive hands in that fixture's digest, which is the input the check reads.
	 */
	openspecSha256?: string;
}

const DEFAULT_IO: ManagedIo = {
	out: (line) => console.log(line),
	err: (line) => console.error(line),
};

/** Apply the launcher's environment defaults in place, before the host or the update reads them. */
function applyEnvDefaults(env: Record<string, string | undefined>, home: string): void {
	for (const [name, value] of Object.entries(computeEnvDefaults(env, home))) {
		env[name] = value;
	}
}

/**
 * Run one launcher invocation and return the exit code.
 *
 * The caller's environment is copied before the defaults land, so the injected
 * `SPIRITS_CODING_AGENT_DIR` is never read as a selection the user made. Only an installed release
 * can perform release-scoped operations; a source run starts the managed host like any other but
 * cannot fetch a set, update itself, or place OpenSpec.
 */
export async function runLauncher(runtime: Partial<LauncherRuntime> = {}): Promise<number> {
	const io = runtime.io ?? DEFAULT_IO;
	const env = runtime.env ?? process.env;
	const home = runtime.home ?? homedir();
	const root = runtime.root ?? managedRoot(home);
	const context: LauncherContext = runtime.context ?? { kind: "source" };
	const releaseScoped = context.kind === "installed";
	const version = runtime.version ?? (releaseScoped ? context.version : resolveSpiritsVersion());
	const fetchImpl = runtime.fetch ?? fetch;
	const argv = runtime.argv ?? process.argv.slice(2);

	const gate = checkBunVersion(runtime.bunVersion ?? Bun.version, releaseScoped);
	if (gate.decision === "reject") {
		io.err(gate.message);
		return gate.exitCode;
	}
	if (gate.decision === "warn") {
		io.err(gate.message);
	}

	const snapshot = copyCallerEnv(env);
	applyEnvDefaults(env, home);

	const plan = planLauncherArgs(argv);
	switch (plan.kind) {
		case "version":
			io.out(formatVersionLine(version, runtime.bunVersion ?? Bun.version));
			return 0;
		case "help":
			io.out(SPIRITS_HELP);
			return 0;
		case "managed":
			return await runManagedStartup({
				snapshot,
				action: plan.action,
				root,
				fetch: fetchImpl,
				home,
				version,
				compiled: releaseScoped,
				io,
			});
		case "update-refusal":
			io.err(formatUpdateRefusalMessage(plan.args, managedCurrentLaunchCommand(root)));
			return 1;
		case "host-command-refusal":
			io.err(
				formatHostCommandRefusalMessage(
					plan.word,
					plan.args,
					managedCurrentLaunchCommand(root),
				),
			);
			return 1;
		case "openspec-install": {
			// The placement writes next to the launcher, so a source run is refused the same way an
			// uncompiled self-update is: there would be no install directory of its own.
			if (!releaseScoped) {
				io.err(formatUncompiledMessage());
				return 1;
			}
			const placed = await installOpenspecArtifact({
				home,
				fetch: fetchImpl,
				env,
				...(runtime.openspecSha256 === undefined ? {} : { expectedSha256: runtime.openspecSha256 }),
			});
			if (!placed.ok) {
				io.err(placed.message);
				return 1;
			}
			io.out(placed.message);
			return 0;
		}
		case "openspec-unknown":
			io.err(formatOpenspecUsage(plan.args));
			return 1;
		case "update": {
			if (!releaseScoped) {
				io.err(formatUncompiledMessage());
				return 1;
			}
			const update = runtime.runUpdate ?? runSelfUpdate;
			const result = await update({
				force: plan.force,
				env,
				fetch: fetchImpl,
				installedVersion: version,
				execPath: join(spiritsBinDir(home), SPIRITS_APP_NAME),
				compiled: releaseScoped,
				platform: process.platform,
				arch: process.arch,
			});
			if (result.exitCode !== 0) return result.exitCode;
			// The managed set follows the binary it belongs to. A failed install reports the repair
			// command and the rollback lines and turns the exit code non-zero, while the binary the
			// update already placed stays in place.
			return await installManagedSetAfterUpdate({
				snapshot,
				root,
				fetch: fetchImpl,
				installedVersion: version,
				io,
				...(result.releaseTag !== undefined ? { releaseTag: result.releaseTag } : {}),
			});
		}
		case "host":
			return await runDefaultManaged({
				snapshot,
				args: plan.args,
				root,
				home,
				version,
				compiled: releaseScoped,
				fetch: fetchImpl,
				io,
				...(runtime.spawn ? { spawn: runtime.spawn } : {}),
			});
	}
}
