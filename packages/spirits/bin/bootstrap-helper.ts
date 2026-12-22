/**
 * Entry point for the migration-only Bootstrap helper.
 *
 * The helper is intentionally not the normal launcher: it accepts only an internal `prepare`
 * operation (with the installer's explicit `--install-current` mode) and the exact
 * `managed-pi repair` form. Downloading and checksum verification of this asset belong to the
 * shell/installer path, not to this file.
 */

import { homedir } from "node:os";
import { prepareManagedSetForBootstrap, repairManagedSetForBootstrap } from "../src/managed-pi/bootstrap.ts";
import type { ManagedIo } from "../src/managed-pi/install.ts";
import { managedRoot } from "../src/managed-pi/layout.ts";
import { resolveIdleTimeoutMs } from "../src/update/timeout.ts";
import type { EnvLike, FetchLike } from "../src/update/types.ts";
import { resolveSpiritsVersion } from "../src/version.ts";

/** Process dependencies, replaceable by tests without spawning a helper. */
export interface BootstrapHelperRuntime {
	argv: readonly string[];
	env: EnvLike;
	home: string;
	root: string;
	version: string;
	fetch: FetchLike;
	io: ManagedIo;
}

const DEFAULT_IO: ManagedIo = {
	out: (line) => console.log(line),
	err: (line) => console.error(line),
};

/** Run one internal Bootstrap operation and return its exit code. */
export async function runBootstrapHelper(runtime: Partial<BootstrapHelperRuntime> = {}): Promise<number> {
	const argv = runtime.argv ?? process.argv.slice(2);
	const env = runtime.env ?? process.env;
	const io = runtime.io ?? DEFAULT_IO;
	const home = runtime.home ?? homedir();
	const root = runtime.root ?? managedRoot(home);
	const fetchImpl = runtime.fetch ?? fetch;
	const timeoutMs = resolveIdleTimeoutMs(env);

	try {
		const isPrepare =
			(argv.length === 1 && argv[0] === "prepare") ||
			(argv.length === 2 && argv[0] === "prepare" && argv[1] === "--install-current");
		if (isPrepare) {
			await prepareManagedSetForBootstrap({
				root,
				env,
				fetch: fetchImpl,
				version: runtime.version ?? resolveSpiritsVersion(),
				...(argv.length === 2 ? { installCurrent: true } : {}),
				timeoutMs,
				io,
			});
			return 0;
		}
		if (argv.length === 2 && argv[0] === "managed-pi" && argv[1] === "repair") {
			const result = await repairManagedSetForBootstrap({ root, fetch: fetchImpl, timeoutMs, io });
			return result.exitCode;
		}
		io.err("Bootstrap helper accepts only `prepare [--install-current]` and exact `managed-pi repair`.");
		return 1;
	} catch (error) {
		io.err(`Managed Pi Bootstrap failed: ${error instanceof Error ? error.message : String(error)}`);
		return 1;
	}
}

if (import.meta.main) {
	process.exit(await runBootstrapHelper());
}
