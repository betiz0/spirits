/**
 * Shared preparation of the managed set before a launch or a Bootstrap operation.
 *
 * The decision deliberately stays on the existing primitives: `managedSetIsCurrent()` identifies
 * an old id/shape, `installManagedSetFromRelease()` installs the running release, and
 * `verifyManagedSet()` refuses a set that is present but does not verify. In particular, a current
 * set is never reinstalled merely because verification failed.
 */

import { MANAGED_PI_UPDATE_COMMAND } from "../constants.ts";
import { releaseTagForVersion } from "../update/release.ts";
import type { EnvLike, FetchLike } from "../update/types.ts";
import type { ManagedIo } from "./install.ts";
import { installManagedSetFromRelease } from "./release-assets.ts";
import {
	assertSupportedManagedPlatform,
	managedSetIsCurrent,
	ManagedSetError,
	verifyManagedSet,
	type VerifiedManagedSet,
} from "./verify.ts";

/** Inputs for the existing set-preparation policy. */
export interface PrepareManagedSetOptions {
	root: string;
	/** The current set id, or undefined when `current` does not select a set. */
	setId: string | undefined;
	env: EnvLike;
	fetch: FetchLike;
	/** Version embedded in the running release. */
	version?: string;
	/** Whether this invocation can acquire assets from that release. */
	canInstall: boolean;
	/** Allow a missing set to be installed when `canInstall` is true. */
	installMissing?: boolean;
	/**
	 * Verify an existing non-current set when no release can be fetched. The source default route
	 * uses this for its old-form refusal; acquisition-capable routes install instead.
	 */
	verifyNonCurrent?: boolean;
	timeoutMs?: number;
	io?: ManagedIo;
}

const DEFAULT_IO: ManagedIo = {
	out: (line) => console.log(line),
	err: (line) => console.error(line),
};

/**
 * Verify the current set, or install the set of the running release when it is missing/old.
 *
 * A current set that fails verification is returned as an error, never silently replaced. The
 * caller remains responsible for route-specific source guidance and for platform arguments that
 * differ from the process platform; the default process-platform check is kept here for parity
 * with the existing default route.
 */
export async function prepareManagedSet(options: PrepareManagedSetOptions): Promise<VerifiedManagedSet> {
	const io = options.io ?? DEFAULT_IO;
	const install = async (reason: string): Promise<VerifiedManagedSet> => {
		if (!options.canInstall || options.version === undefined) {
			throw new ManagedSetError("This launch cannot fetch a replacement managed Pi set.");
		}
		const tag = releaseTagForVersion(options.version);
		io.out(`${reason} Installing it from ${tag}...`);
		const installed = await installManagedSetFromRelease({
			root: options.root,
			tag,
			env: options.env,
			fetch: options.fetch,
			...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
			io,
		});
		const fresh = await verifyManagedSet(options.root, installed.setId);
		assertSupportedManagedPlatform(fresh.manifest.platform);
		return fresh;
	};

	if (options.setId === undefined) {
		if (options.installMissing && options.canInstall) {
			return await install("The managed Pi set is not installed.");
		}
		throw new ManagedSetError("The managed Pi set is not installed.");
	}

	if (!(await managedSetIsCurrent(options.root, options.setId))) {
		if (options.canInstall) {
			return await install(`The managed Pi set ${options.setId} is not the set this launcher installs.`);
		}
		if (options.verifyNonCurrent) {
			const verified = await verifyManagedSet(options.root, options.setId);
			assertSupportedManagedPlatform(verified.manifest.platform);
			return verified;
		}
		throw new ManagedSetError(
			`The managed Pi set ${options.setId} is not the set this launcher runs, and this launch cannot fetch a replacement.\nRun \`${MANAGED_PI_UPDATE_COMMAND}\` to reinstall it.`,
		);
	}

	const verified = await verifyManagedSet(options.root, options.setId);
	assertSupportedManagedPlatform(verified.manifest.platform);
	return verified;
}
