/**
 * Fast local type check.
 *
 * The canonical check is `bun run check` (Biome plus `tsc`). This entry is a local-development
 * shortcut: it runs the same Biome check and the same two projects through Bun 1.5.0's built-in type
 * checker, which is much faster. It is not a replacement. CI and releases keep using `bun run check`,
 * and `package.json`'s `engines.bun` stays at `>=1.4.0`.
 *
 * Bun 1.5.0 is the first version with the built-in checker. Below it the entry refuses before running
 * anything, so a lower Bun reports the requirement instead of failing opaquely. The canonical check
 * still works there.
 *
 * Usage:
 *   bun run check:fast
 */

/** The first Bun version with the built-in type checker. */
export const MINIMUM_BUN_VERSION = "1.5.0";

/** One command the entry runs, in order. */
export type CheckCommand = {
	command: string;
	args: readonly string[];
};

/** The version gate's outcome. */
export type BunVersionDecision = { ok: true } | { ok: false; message: string };

/**
 * Decide whether the running Bun can use the fast entry.
 *
 * `Bun.semver.order` keeps prerelease ordering correct: `1.5.0-beta.1` is below `1.5.0`, so a
 * prerelease of the minimum is refused rather than treated as the release.
 */
export function decideBunVersion(version: string): BunVersionDecision {
	if (Bun.semver.order(version, MINIMUM_BUN_VERSION) >= 0) return { ok: true };
	return {
		ok: false,
		message: `check:fast needs Bun ${MINIMUM_BUN_VERSION} or newer (running ${version}). Use \`bun run check\` on this Bun.`,
	};
}

/**
 * The commands the entry runs, in order: Biome, then the scripts project, then the spirits project.
 *
 * `--no-script` keeps `bun check` from running the package.json `check` script, which would recurse
 * into the canonical check. `--error-on-warnings` matches the canonical Biome invocation so a warning
 * fails here too.
 */
export function buildCheckCommands(execPath: string): CheckCommand[] {
	return [
		{ command: "biome", args: ["check", "--error-on-warnings", "."] },
		{ command: execPath, args: ["check", "--no-script", "--noEmit", "-p", "tsconfig.scripts.json"] },
		{
			command: execPath,
			args: ["check", "--no-script", "--noEmit", "-p", "packages/spirits/tsconfig.json"],
		},
	];
}

/** Run the commands in order, inheriting the terminal, stopping at the first failure. */
async function runCommands(commands: readonly CheckCommand[]): Promise<number> {
	for (const { command, args } of commands) {
		let process: Bun.Subprocess;
		try {
			process = Bun.spawn({
				cmd: [command, ...args],
				stdin: "inherit",
				stdout: "inherit",
				stderr: "inherit",
			});
		} catch (error) {
			console.error(
				`check:fast: could not start ${command}: ${error instanceof Error ? error.message : String(error)}`,
			);
			return 1;
		}
		const exitCode = await process.exited;
		if (process.signalCode !== null) {
			console.error(`check:fast: ${command} was terminated by ${process.signalCode}.`);
			return 1;
		}
		if (exitCode !== 0) return exitCode;
	}
	return 0;
}

if (import.meta.main) {
	const decision = decideBunVersion(Bun.version);
	if (!decision.ok) {
		console.error(decision.message);
		process.exit(1);
	}
	process.exit(await runCommands(buildCheckCommands(process.execPath)));
}
