/**
 * Launch the managed Pi by absolute path.
 *
 * There is no PATH lookup, no `Bun.which`, and no fallback to the default spirits binary. The
 * managed set is verified before spawn, stdio is inherited, and the child exit code is returned.
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { MANAGED_PI_SET_BUNFIG_NAME, MANAGED_PI_SET_EXTENSION_NAME, MANAGED_PI_UPDATE_COMMAND } from "../constants.ts";
import {
	assertManagedLaunchArgs,
	ensureManagedAgentDir,
	ManagedAgentGuardError,
	resolveManagedAgentPaths,
} from "./agent-dir.ts";
import { applyChildEnv, computeManagedEnv, type ManagedEnv } from "./environment.ts";
import { hostExecutablePath, hostPackageDir, OFFICIAL_PI_HOST, type HostDescriptor } from "./host.ts";
import { managedCurrentPath, managedRoot, readCurrentSet } from "./layout.ts";
import { installManagedSetFromRelease } from "./release-assets.ts";
import { releaseTagForVersion } from "../update/release.ts";
import type { FetchLike } from "../update/types.ts";
import {
	assertSupportedManagedPlatform,
	managedSetFailureMessage,
	ManagedSetError,
	managedSetIsCurrent,
	verifyManagedSet,
	type VerifiedManagedSet,
} from "./verify.ts";

/** Spawn request handed to the test seam. */
export interface ManagedSpawnRequest {
	command: string[];
	cwd: string;
	env: Record<string, string | undefined>;
	stdin: "inherit";
	stdout: "inherit";
	stderr: "inherit";
}

/** Spawn seam; returns the child exit code. */
export type ManagedSpawn = (request: ManagedSpawnRequest) => Promise<number>;

/** Options for launching the managed route. */
export interface LaunchManagedPiOptions {
	root?: string;
	setId?: string;
	args: readonly string[];
	env?: ManagedEnv;
	home?: string;
	cwd?: string;
	spawn?: ManagedSpawn;
	io?: { out(line: string): void; err(line: string): void };
	/** Runtime platform and arch, injectable for tests. */
	platform?: NodeJS.Platform;
	arch?: string;
	/** Host the set runs. Defaults to the official Pi. */
	host?: HostDescriptor;
	/**
	 * True for the compiled launcher. Only it knows the release its set comes from, so only it
	 * migrates a set this build does not install; a source run refuses it with the install guidance
	 * (design D6).
	 */
	compiled?: boolean;
	/** Version embedded in the running binary; with {@link fetch} it names the release to migrate from. */
	version?: string;
	fetch?: FetchLike;
}

/** Result of a launch attempt. */
export interface LaunchManagedPiResult {
	exitCode: number;
	launched: boolean;
}

/** Default spawn: absolute command, inherited stdio. */
export function spawnManagedProcess(request: ManagedSpawnRequest): Promise<number> {
	const child = Bun.spawn(request.command, {
		cwd: request.cwd,
		env: request.env,
		stdin: request.stdin,
		stdout: request.stdout,
		stderr: request.stderr,
	});
	return child.exited;
}

const DEFAULT_IO = {
	out: (line: string) => console.log(line),
	err: (line: string) => console.error(line),
};

/** Resolve the current set id or fail with an install hint. */
async function resolveLaunchSetId(root: string, explicitSetId?: string): Promise<string> {
	const setId = explicitSetId ?? (await readCurrentSet(root));
	if (!setId) {
		throw new ManagedSetError("The managed Pi set is not installed.");
	}
	return setId;
}

/**
 * Launch the managed Pi. A failure prints the reason and returns non-zero without fallback.
 *
 * The isolated agent dir is resolved, guarded, and created after the set and platform checks and
 * before the environment is computed, so a path or explicit-directory rejection never spawns Pi and
 * never creates the directory.
 */
export async function launchManagedPi(options: LaunchManagedPiOptions): Promise<LaunchManagedPiResult> {
	const io = options.io ?? DEFAULT_IO;
	const home = options.home ?? homedir();
	const root = options.root ?? managedRoot(home);
	const env = options.env ?? process.env;
	try {
		const host = options.host ?? OFFICIAL_PI_HOST;
		const setId = await resolveLaunchSetId(root, options.setId);
		// The isolated route migrates exactly as the default route does (design D6): a set this build
		// does not install — another id, or the pre-Bun shape — is reinstalled from the running
		// binary's own release before the spawn. A set that exists under the right id but fails
		// verification is left alone and refused below.
		let verified: VerifiedManagedSet;
		if (await managedSetIsCurrent(root, setId)) {
			verified = await verifyManagedSet(root, setId, host);
		} else if (!options.compiled || options.version === undefined || options.fetch === undefined) {
			throw new ManagedSetError(
				`The managed Pi set ${setId} is not the set this launcher runs, and this launch cannot fetch a replacement.\nRun \`${MANAGED_PI_UPDATE_COMMAND}\` to reinstall it.`,
			);
		} else {
			const tag = releaseTagForVersion(options.version);
			io.out(`The managed Pi set ${setId} does not belong to this launcher. Reinstalling it from ${tag}...`);
			const installed = await installManagedSetFromRelease({
				root,
				tag,
				env,
				fetch: options.fetch,
				io,
			});
			verified = await verifyManagedSet(root, installed.setId, host);
		}
		assertSupportedManagedPlatform(
			verified.manifest.platform,
			options.platform ?? process.platform,
			options.arch ?? process.arch,
		);
		const paths = await resolveManagedAgentPaths({ home, root, env });
		assertManagedLaunchArgs(options.args, paths);
		await ensureManagedAgentDir(paths);
		const exitCode = await spawnManagedSet({
			root,
			args: options.args,
			env,
			agentDir: paths.agentDir,
			sessionDir: paths.sessionDir,
			cwd: options.cwd,
			spawn: options.spawn,
			host,
			bunExecutable: verified.bunExecutable,
		});
		return { exitCode, launched: true };
	} catch (error) {
		if (error instanceof ManagedAgentGuardError) {
			io.err(error.message);
			return { exitCode: 1, launched: false };
		}
		const reason = error instanceof Error ? error.message : String(error);
		io.err(managedSetFailureMessage(reason));
		return { exitCode: 1, launched: false };
	}
}

/** Inputs for the shared spawn of a verified managed set. */
export interface SpawnManagedSetOptions {
	root: string;
	args: readonly string[];
	env: ManagedEnv;
	/** Agent directory the child stores under. */
	agentDir: string;
	/** Session directory to pin. Omitted, the inherited value and pi's own default are kept. */
	sessionDir?: string;
	cwd?: string;
	spawn?: ManagedSpawn;
	/** Host to spawn. Defaults to the official Pi. */
	host?: HostDescriptor;
	/**
	 * Load the spirits extension bundle into the host. Defaults to true. A host command launch sets it
	 * false: the host dispatches a command only from its own first argument and rejects the bundle flag
	 * after one, so the command launch carries no extension argument (design D1).
	 */
	loadBundle?: boolean;
	/**
	 * The set's bundled Bun, as `verifyManagedSet()` reported it. It starts the host and the tsrepl
	 * cell children; a set without the recorded Bun digest is refused before this is read (design D6),
	 * so every caller that reaches the spawn has one.
	 */
	bunExecutable: string;
}

/**
 * Spawn the verified managed set through the `current` link.
 *
 * `current` is used so the launched path is exactly the selected set and a concurrent update cannot
 * leave the wrapper using a path that is no longer current. Every route reaches the host through
 * here, so the command form, the environment sanitize, and the inherited stdio cannot drift apart.
 * The command itself comes from the host descriptor: the set's bundled Bun, the flags that keep the
 * user's project `.env` and `bunfig.toml` out, the host entry point, and — unless `loadBundle` is
 * false — the arguments that load the spirits bundle.
 */
export async function spawnManagedSet(options: SpawnManagedSetOptions): Promise<number> {
	const host = options.host ?? OFFICIAL_PI_HOST;
	const currentDir = managedCurrentPath(options.root);
	const packageDir = hostPackageDir(currentDir, host);
	const childEnv: Record<string, string | undefined> = {};
	applyChildEnv(childEnv, computeManagedEnv({
		env: options.env,
		packageDir,
		agentDir: options.agentDir,
		sessionDir: options.sessionDir,
		host,
		cellBunPath: options.bunExecutable,
	}));
	const bundle = join(currentDir, MANAGED_PI_SET_EXTENSION_NAME);
	// The launch prefix comes from the host descriptor (design D3): the set's bundled Bun, the flags
	// that keep the user's project `.env` and `bunfig.toml` out, and the host entry point. The
	// extension arguments (absent when `loadBundle` is false, so a host command word stays the host's
	// own first argument) and the caller's arguments follow. The empty set `bunfig.toml` is read
	// through `current`, the same directory the entry point and the bundle are read from.
	const command = [
		...host.launchCommand({
			bun: options.bunExecutable,
			bunfig: join(currentDir, MANAGED_PI_SET_BUNFIG_NAME),
			cli: hostExecutablePath(currentDir, host),
		}),
		...(options.loadBundle === false ? [] : host.extensionArgs(bundle)),
		...options.args,
	];
	const spawn = options.spawn ?? spawnManagedProcess;
	return await spawn({
		command,
		cwd: options.cwd ?? process.cwd(),
		env: childEnv,
		stdin: "inherit",
		stdout: "inherit",
		stderr: "inherit",
	});
}

/** User-facing help for the explicit experimental route. */
export const MANAGED_PI_HELP = [
	"spirits managed-pi - experimental route using a pinned official Pi artifact",
	"",
	"Usage:",
	"  spirits managed-pi install [--version <pi-version>]",
	"  spirits managed-pi update",
	"  spirits managed-pi repair",
	"  spirits managed-pi -- [pi args...]",
	"",
	"This route is experimental and is not the default spirits launch path.",
	"It never falls back to the system pi or the compiled spirits binary.",
	"It writes only to the isolated agent directory under the managed root, never to ~/.spirits/agent.",
].join("\n");
