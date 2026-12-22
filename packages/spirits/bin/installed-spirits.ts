/**
 * Entry point embedded in the installed shell launcher.
 *
 * The shell has already verified the managed runtime before starting this file. Supplying the
 * installed-release context here lets the launcher use release-scoped operations without treating
 * every JS bundle with `SPIRITS_VERSION` as a compiled binary.
 */

import { runLauncher } from "./bootstrap.ts";
import { resolveSpiritsVersion } from "./version.ts";

process.exit(
	await runLauncher({
		context: { kind: "installed", version: resolveSpiritsVersion() },
	}),
);
