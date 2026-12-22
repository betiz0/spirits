/**
 * Internal operations of the migration-only Bootstrap helper.
 *
 * These operations prepare or repair a managed set; they never launch the normal launcher JS or
 * Pi and never resolve an agent directory. The release asset and its download are separate
 * concerns handled by the distribution chunks.
 */

import { ENV_MANAGED_PI_MANIFEST_URL } from "../constants.ts";
import { releaseTagForVersion } from "../update/release.ts";
import { resolveIdleTimeoutMs } from "../update/timeout.ts";
import type { EnvLike, FetchLike } from "../update/types.ts";
import { fetchManagedJson } from "./artifact.ts";
import { installManagedSet, type ManagedInstallResult, type ManagedIo } from "./install.ts";
import { readCurrentSet } from "./layout.ts";
import { parseManagedManifest } from "./manifest.ts";
import { prepareManagedSet } from "./prepare.ts";
import { repairManagedSet } from "./repair.ts";
import { fetchManagedManifestOfRelease } from "./release-assets.ts";
import {
	assertSupportedManagedPlatform,
	ManagedSetError,
	type VerifiedManagedSet,
	verifyManagedSet,
} from "./verify.ts";

/** Prepare a missing or old-form set from the running release, or verify the current set. */
export interface BootstrapPrepareOptions {
	root: string;
	env: EnvLike;
	fetch: FetchLike;
	/** Version embedded in the running release. */
	version: string;
	/** Explicit installer replacement, including a current set from another release with the same id. */
	installCurrent?: boolean;
	timeoutMs?: number;
	io?: ManagedIo;
}

/**
 * Install the running release even when the current set has the same id. This is the explicit
 * installer path: it fetches the target manifest (including the existing fixture/mirror override),
 * installs it, and verifies the fresh set instead of accepting the old set's stored manifest.
 */
async function installManagedSetForBootstrap(options: BootstrapPrepareOptions): Promise<VerifiedManagedSet> {
	const timeoutMs = options.timeoutMs ?? resolveIdleTimeoutMs(options.env);
	const override = options.env[ENV_MANAGED_PI_MANIFEST_URL];
	const source =
		override === undefined || override === ""
			? await fetchManagedManifestOfRelease({
					tag: releaseTagForVersion(options.version),
					env: options.env,
					fetch: options.fetch,
					timeoutMs,
				})
			: {
					manifest: parseManagedManifest(await fetchManagedJson(options.fetch, override, timeoutMs)),
					baseUrl: new URL(".", override).toString(),
				};
	const installed = await installManagedSet({
		root: options.root,
		manifest: source.manifest,
		baseUrl: source.baseUrl,
		fetch: options.fetch,
		env: options.env,
		timeoutMs,
		...(options.io === undefined ? {} : { io: options.io }),
	});
	const fresh = await verifyManagedSet(options.root, installed.setId);
	assertSupportedManagedPlatform(fresh.manifest.platform);
	return fresh;
}

/**
 * Run the same preparation policy as the default route without starting a host or touching an
 * agent directory. A current set that fails verification is refused; only a missing set or an
 * old id/shape is installed from the running release. The explicit installer option alone can
 * replace a current set from another release with the same id.
 */
export async function prepareManagedSetForBootstrap(
	options: BootstrapPrepareOptions,
): Promise<VerifiedManagedSet> {
	if (options.installCurrent === true) {
		return await installManagedSetForBootstrap(options);
	}
	const setId = await readCurrentSet(options.root);
	return await prepareManagedSet({
		root: options.root,
		setId,
		env: options.env,
		fetch: options.fetch,
		version: options.version,
		canInstall: true,
		installMissing: true,
		...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
		...(options.io === undefined ? {} : { io: options.io }),
	});
}

/** Repair options for the explicit, argument-free `managed-pi repair` operation. */
export interface BootstrapRepairOptions {
	root: string;
	fetch: FetchLike;
	timeoutMs: number;
	io?: ManagedIo;
}

/**
 * Repair the current set from its stored manifest, even when its bundled Bun is damaged.
 *
 * The CLI accepts this operation only for the exact `managed-pi repair` form. This function does
 * not perform an ordinary launch preparation and therefore never turns that launch into an
 * automatic repair.
 */
export async function repairManagedSetForBootstrap(
	options: BootstrapRepairOptions,
): Promise<ManagedInstallResult> {
	const setId = await readCurrentSet(options.root);
	if (setId === undefined) {
		throw new ManagedSetError("The managed Pi set is not installed. Run `spirits managed-pi install`.");
	}
	return await repairManagedSet({
		root: options.root,
		setId,
		fetch: options.fetch,
		timeoutMs: options.timeoutMs,
		...(options.io === undefined ? {} : { io: options.io }),
	});
}
