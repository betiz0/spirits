/**
 * Isolated child process for the cross-device `commitReleaseDir` tests.
 *
 * The production code binds `rename`, `rm`, and `cp` from `node:fs/promises` when it is imported,
 * and CI cannot create a cross-device filesystem. This process replaces only those three functions
 * with `mock.module`, then runs one scenario and prints its result as JSON. The parent test builds
 * the fixtures, spawns this process, and asserts on the shared filesystem and the printed result.
 *
 * The config file path arrives in `SPIRITS_XDEV_CONFIG`. Every path the mock matches on is absolute
 * and comes from the parent, so the child does not guess the managed layout.
 */

import { mock } from "bun:test";
import * as real from "node:fs/promises";
import { basename, join } from "node:path";

interface CrossDeviceConfig {
	scenario: "commit" | "entry";
	entry?: "install" | "update" | "repair" | "default";
	root: string;
	setId: string;
	/** The prepared directory a direct `commitReleaseDir` call places. */
	preparedDir?: string;
	/** `SPIRITS_MANAGED_PI_MANIFEST_URL` for the install and update entries. */
	manifestUrl?: string;
	/** `SPIRITS_RELEASE_BASE_URL` for the default-route entry. */
	releaseBaseUrl?: string;
	home?: string;
	version?: string;
	failRenameFromTarget?: boolean;
	failRenameFromTemp?: boolean;
	failCopyFromTarget?: boolean;
	failRmTarget?: boolean;
	/** A file the failing target delete removes first, so the restore has a missing part to recover. */
	partialDeleteFile?: string;
	failSwitch?: boolean;
	hostExitCode?: number;
}

interface ChildResult {
	exitCode: number;
	error?: string;
	errorCode?: string;
	out: string[];
	err: string[];
	spawnCommand?: string[];
	/** Every path passed to `rm`, in order, so a parent can tell the target delete from the backup pre-delete. */
	rmCalls: string[];
}

const configPath = process.env.SPIRITS_XDEV_CONFIG;
if (!configPath) {
	console.error("missing SPIRITS_XDEV_CONFIG");
	process.exit(2);
}
const config = JSON.parse(await real.readFile(configPath, "utf8")) as CrossDeviceConfig;
const target = join(config.root, "releases", config.setId);

// `mock.module` replaces the namespace in place, so the original functions are captured before the
// factory runs; calling `real.rename` from inside the mock would recurse into the mock.
const realRename = real.rename;
const realCp = real.cp;
const realRm = real.rm;
const rmCalls: string[] = [];

function errno(code: string, message: string): NodeJS.ErrnoException {
	const error = new Error(message) as NodeJS.ErrnoException;
	error.code = code;
	return error;
}

mock.module("node:fs/promises", () => ({
	...real,
	rename: async (from: string, to: string) => {
		if (config.failSwitch === true && basename(from).startsWith(".current-")) {
			throw errno("EIO", "switch failed");
		}
		if (config.failRenameFromTemp === true && basename(from).startsWith(".spirits-tmp-")) {
			throw errno("EIO", "placement failed");
		}
		if (config.failRenameFromTarget === true && from === target) {
			throw errno("EXDEV", "cross-device link");
		}
		return await realRename(from, to);
	},
	cp: async (from: string, to: string, options?: Parameters<typeof real.cp>[2]) => {
		if (config.failCopyFromTarget === true && from === target) {
			throw errno("EIO", "copy failed");
		}
		return await realCp(from, to, options);
	},
	rm: async (path: string, options?: Parameters<typeof real.rm>[1]) => {
		rmCalls.push(path);
		if (config.failRmTarget === true && path === target) {
			if (config.partialDeleteFile !== undefined) {
				await realRm(join(target, config.partialDeleteFile), { force: true });
			}
			throw errno("EIO", "delete failed");
		}
		return await realRm(path, options);
	},
}));

const result: ChildResult = { exitCode: 0, out: [], err: [], rmCalls };
const io = {
	out: (line: string) => result.out.push(line),
	err: (line: string) => result.err.push(line),
};

async function run(): Promise<void> {
	if (config.scenario === "commit") {
		if (!config.preparedDir) throw new Error("commit scenario needs preparedDir");
		const { commitReleaseDir } = await import("../../src/managed-pi/layout.ts");
		await commitReleaseDir(config.root, config.setId, config.preparedDir);
		return;
	}
	const { ENV_MANAGED_PI_MANIFEST_URL } = await import("../../src/constants.ts");
	if (config.entry === "default") {
		const { runDefaultManagedStartup } = await import("../../src/managed-pi/default-route.ts");
		const outcome = await runDefaultManagedStartup({
			root: config.root,
			home: config.home ?? config.root,
			version: config.version ?? "0.1.0",
			compiled: true,
			fetch,
			args: [],
			io,
			env: {
				PATH: process.env.PATH ?? "/usr/bin:/bin",
				SPIRITS_RELEASE_BASE_URL: config.releaseBaseUrl,
			},
			spawn: async (request) => {
				result.spawnCommand = request.command;
				return config.hostExitCode ?? 0;
			},
		});
		result.exitCode = outcome.exitCode;
		return;
	}
	const { runManagedCommand } = await import("../../src/managed-pi/command.ts");
	const action =
		config.entry === "install"
			? { kind: "install" as const }
			: config.entry === "update"
				? { kind: "update" as const }
				: { kind: "repair" as const };
	result.exitCode = await runManagedCommand({
		root: config.root,
		action,
		env: {
			PATH: process.env.PATH ?? "/usr/bin:/bin",
			...(config.manifestUrl === undefined ? {} : { [ENV_MANAGED_PI_MANIFEST_URL]: config.manifestUrl }),
		},
		fetch,
		home: config.home ?? config.root,
		version: config.version ?? "0.1.0",
		compiled: true,
		io,
	});
}

try {
	await run();
} catch (error) {
	result.error = error instanceof Error ? error.message : String(error);
	result.errorCode = (error as NodeJS.ErrnoException | undefined)?.code;
	process.exitCode = 1;
}
process.stdout.write(`${JSON.stringify(result)}\n`);