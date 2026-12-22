/**
 * Build the release launcher assets.
 *
 * The normal launcher is a POSIX sh entry with a self-contained JavaScript payload. It is not a
 * compiled executable: the payload runs on the Bun in the verified managed set. The only compiled
 * asset is the migration-only Bootstrap helper, which can prepare or repair a set before that Bun
 * exists. Host sources and packages are never inputs to either asset.
 *
 * Build the managed inputs first. `bun.tgz` is both a managed-set member and the source of the
 * executable digest embedded in the shell entry; the empty config digest comes from the same
 * content that installation writes.
 *
 * Usage:
 *   bun scripts/build-managed-pi-inputs.ts --version 0.1.0 --out dist
 *   bun scripts/build-binaries.ts --version 0.1.0 --inputs dist
 *
 * Version resolution order: `--version <value>` (or `--version=<value>`), `SPIRITS_VERSION`, then
 * `git describe --tags --match 'spirits-v*'`.
 */

import { chmod, copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import {
	DEFAULT_GITHUB_RELEASE_BASE_URL,
	GITHUB_OWNER,
	GITHUB_REPO,
	HOST_UPDATE_PASSTHROUGH_WARNING,
	MANAGED_PI_BUN_ASSET_NAME,
	MANAGED_PI_BUN_TARBALL_EXECUTABLE,
	MANAGED_PI_CURRENT_LINK_NAME,
	MANAGED_PI_INSTALL_COMMAND,
	MANAGED_PI_REPAIR_COMMAND,
	MANAGED_PI_ROLLBACK_HINT,
	MANAGED_PI_ROOT_NAME,
	MANAGED_PI_SET_BUN_NAME,
	MANAGED_PI_SET_BUNFIG_CONTENT,
	MANAGED_PI_SET_BUNFIG_NAME,
	MANAGED_PI_UPDATE_COMMAND,
	managedSetId,
	RELEASE_ARTIFACT_NAME,
	RELEASE_BOOTSTRAP_ARTIFACT_NAME,
	RELEASE_TAG_PREFIX,
	SPIRITS_CONFIG_DIR_NAME,
	SUPPORTED_ARCH,
	SUPPORTED_PLATFORM,
	THEME_ASSET_NAMES,
	THEME_ASSETS_DIR_NAME,
} from "../packages/spirits/src/constants.ts";
import { hostDescriptor } from "../packages/spirits/src/managed-pi/host.ts";
import { extractTarGz } from "../packages/spirits/src/managed-pi/install.ts";
import {
	formatInstallerGuidance,
	formatNotWritableMessage,
	formatOfflineMessage,
	formatUnsupportedPlatformMessage,
} from "../packages/spirits/src/update/guards.ts";

/** Repository root. */
const ROOT = resolve(import.meta.dir, "..");

/** Compile target for the migration helper; only linux-x64 ships. */
const COMPILE_TARGET = "bun-linux-x64";

/** Default output directory and the managed-input directory used when `--inputs` is omitted. */
const DIST_DIR = resolve(ROOT, "dist");

/** The normal launcher and the migration helper have separate entry points. */
const LAUNCHER_ENTRYPOINT = resolve(ROOT, "packages/spirits/bin/installed-spirits.ts");
const BOOTSTRAP_ENTRYPOINT = resolve(ROOT, "packages/spirits/bin/bootstrap-helper.ts");
const TSCONFIG = resolve(ROOT, "packages/spirits/tsconfig.json");

/** The pinned copy of pi's built-in themes, retained for old updaters. */
const THEME_SOURCE_DIR = resolve(ROOT, "scripts/compat-theme");

/** Release tag pattern and describe suffix used to resolve a version. */
const GIT_TAG_PATTERN = `${RELEASE_TAG_PREFIX}*`;
const GIT_DESCRIBE_DISTANCE_SUFFIX = /-\d+-g[0-9a-f]+$/;

/** A quoted here-document delimiter; the payload is checked not to contain a line equal to it. */
const LAUNCHER_PAYLOAD_DELIMITER = "SPIRITS_LAUNCHER_JS_PAYLOAD";

/** Host packages must remain outside the launcher payload, not become runtime imports. */
const HOST_EXTERNALS: string[] = [...hostDescriptor().extensionExternals];

/** Inputs and outputs of one release-asset build. */
interface BuildReleaseAssetsOptions {
	version: string;
	outDir?: string;
	/** Directory containing the already-built managed inputs. Defaults to `outDir`. */
	inputsDir?: string;
}

/** Paths, payload, and release-generated runtime metadata from one build. */
interface BuiltReleaseAssets {
	launcherPath: string;
	launcherSha256: string;
	bootstrapPath: string;
	bootstrapSha256: string;
	payload: string;
	setId: string;
	bunExecutableSha256: string;
	bunfigSha256: string;
}

/** Metadata embedded in the generated shell entry. */
interface LauncherEntryMetadata {
	payload: string;
	version: string;
	setId: string;
	bunExecutableSha256: string;
	bunfigSha256: string;
}

function parseOption(args: readonly string[], name: string): string | undefined {
	const inline = args.find((arg) => arg.startsWith(`${name}=`));
	if (inline !== undefined) {
		const value = inline.slice(name.length + 1);
		if (!value) throw new Error(`${name} requires a value`);
		return value;
	}
	const index = args.indexOf(name);
	if (index === -1) return undefined;
	const value = args[index + 1];
	if (!value || value.startsWith("--")) throw new Error(`${name} requires a value`);
	return value;
}

function describeFromGit(): string {
	const proc = Bun.spawnSync({
		cmd: ["git", "describe", "--tags", "--match", GIT_TAG_PATTERN],
		stdout: "pipe",
		stderr: "pipe",
	});
	if (proc.exitCode !== 0) {
		throw new Error("Cannot determine version: pass --version, set SPIRITS_VERSION, or create a spirits-v* tag");
	}
	const described = proc.stdout.toString().trim();
	if (!described.startsWith(RELEASE_TAG_PREFIX)) {
		throw new Error(`Unexpected git describe output: ${described}`);
	}
	return described.slice(RELEASE_TAG_PREFIX.length).replace(GIT_DESCRIBE_DISTANCE_SUFFIX, "");
}

function resolveVersion(args: readonly string[]): string {
	const fromArg = parseOption(args, "--version");
	if (fromArg !== undefined) return fromArg;
	const fromEnv = process.env.SPIRITS_VERSION;
	if (fromEnv) return fromEnv;
	return describeFromGit();
}

/** SHA256 hex digest of text or bytes. */
function sha256Hex(content: string | Uint8Array): string {
	const hasher = new Bun.CryptoHasher("sha256");
	hasher.update(content);
	return hasher.digest("hex");
}

async function writeChecksum(path: string): Promise<string> {
	const sha256 = sha256Hex(await readFile(path));
	await Bun.write(`${path}.sha256`, `${sha256}  ${basename(path)}\n`);
	return sha256;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Check that the launcher payload is a program, not a bundle with host runtime imports.
 *
 * Host package names can legitimately occur as strings in launcher guidance. The check therefore
 * looks at import/export/require positions, while also rejecting relative runtime imports.
 */
function assertSelfContainedLauncherPayload(payload: string): void {
	if (payload.includes("SPIRITS_VERSION")) {
		throw new Error("The launcher payload still references SPIRITS_VERSION; the version define was not applied.");
	}
	for (const host of HOST_EXTERNALS) {
		const pattern = new RegExp(`(?:from\\s*|import\\s*\\(\\s*|require\\s*\\(\\s*)["']${escapeRegExp(host)}["']`, "u");
		if (pattern.test(payload)) {
			throw new Error(`The launcher payload imports the host package ${host}.`);
		}
	}
	if (/(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']\.\//.test(payload)) {
		throw new Error("The launcher payload still has a relative runtime import.");
	}
}

/** Build the normal launcher as JavaScript only; there is deliberately no `compile` option here. */
async function buildLauncherPayload(version: string): Promise<string> {
	const result = await Bun.build({
		entrypoints: [LAUNCHER_ENTRYPOINT],
		target: "bun",
		format: "esm",
		external: HOST_EXTERNALS,
		tsconfig: TSCONFIG,
		define: { SPIRITS_VERSION: JSON.stringify(version) },
		throw: false,
	});
	if (!result.success) {
		for (const log of result.logs) console.error(log.message);
		throw new Error("The launcher JavaScript build failed");
	}
	const output = result.outputs.find((entry) => entry.path.endsWith(".js"));
	if (output === undefined) throw new Error("The launcher JavaScript build produced no output.");
	const payload = await output.text();
	assertSelfContainedLauncherPayload(payload);
	return payload;
}

/** Compile only the migration helper. It never starts the normal launcher or Pi. */
async function buildBootstrapHelper(version: string, outfile: string): Promise<void> {
	const result = await Bun.build({
		entrypoints: [BOOTSTRAP_ENTRYPOINT],
		tsconfig: TSCONFIG,
		define: { SPIRITS_VERSION: JSON.stringify(version) },
		compile: {
			target: COMPILE_TARGET,
			outfile,
			autoloadBunfig: false,
			autoloadDotenv: false,
		},
		throw: false,
	});
	if (!result.success) {
		for (const log of result.logs) console.error(log.message);
		throw new Error("The Bootstrap helper build failed");
	}
	await chmod(outfile, 0o755);
}

/** Extract the pinned Bun archive and hash the executable exactly where installation finds it. */
async function readBunExecutableSha256(bunTarballPath: string): Promise<string> {
	const archivePath = resolve(bunTarballPath);
	if (!(await Bun.file(archivePath).exists())) {
		throw new Error(
			`Managed inputs must be built first: ${archivePath} is missing. Run scripts/build-managed-pi-inputs.ts first or pass --inputs.`,
		);
	}
	const work = await mkdtemp(join(tmpdir(), "spirits-launcher-bun-"));
	try {
		await extractTarGz(archivePath, work);
		return sha256Hex(await readFile(join(work, ...MANAGED_PI_BUN_TARBALL_EXECUTABLE)));
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

/** Quote one value for a POSIX shell assignment without evaluating its contents. */
function shellQuote(value: string): string {
	return `'${value.replaceAll("'", "'\"'\"'")}'`;
}

/** Render the shell entry, including the payload and the release-generated verification metadata. */
function renderLauncherEntry(metadata: LauncherEntryMetadata): string {
	if (metadata.payload.split(/\r?\n/u).includes(LAUNCHER_PAYLOAD_DELIMITER)) {
		throw new Error("The launcher payload contains the here-document delimiter.");
	}
	const assignments = [
		`SPIRITS_MANAGED_SET_ID=${shellQuote(metadata.setId)}`,
		`SPIRITS_MANAGED_BUN_SHA256=${shellQuote(metadata.bunExecutableSha256)}`,
		`SPIRITS_MANAGED_BUNFIG_SHA256=${shellQuote(metadata.bunfigSha256)}`,
		`SPIRITS_RELEASE_VERSION=${shellQuote(metadata.version)}`,
		`SPIRITS_RELEASE_TAG=${shellQuote(`${RELEASE_TAG_PREFIX}${metadata.version}`)}`,
		`SPIRITS_BOOTSTRAP_ARTIFACT=${shellQuote(RELEASE_BOOTSTRAP_ARTIFACT_NAME)}`,
		`SPIRITS_RELEASE_BASE_URL_DEFAULT=${shellQuote(DEFAULT_GITHUB_RELEASE_BASE_URL)}`,
		`SPIRITS_RELEASE_OWNER=${shellQuote(GITHUB_OWNER)}`,
		`SPIRITS_RELEASE_REPO=${shellQuote(GITHUB_REPO)}`,
		`SPIRITS_MANAGED_PI_INSTALL_COMMAND=${shellQuote(MANAGED_PI_INSTALL_COMMAND)}`,
		`SPIRITS_MANAGED_PI_REPAIR_COMMAND=${shellQuote(MANAGED_PI_REPAIR_COMMAND)}`,
		`SPIRITS_MANAGED_PI_ROLLBACK_HINT=${shellQuote(MANAGED_PI_ROLLBACK_HINT)}`,
		`SPIRITS_MANAGED_PI_UPDATE_COMMAND=${shellQuote(MANAGED_PI_UPDATE_COMMAND)}`,
		`SPIRITS_HOST_UPDATE_PASSTHROUGH_WARNING=${shellQuote(HOST_UPDATE_PASSTHROUGH_WARNING)}`,
		`SPIRITS_OFFLINE_MESSAGE=${shellQuote(formatOfflineMessage())}`,
		`SPIRITS_SUPPORTED_PLATFORM=${shellQuote(SUPPORTED_PLATFORM)}`,
		`SPIRITS_SUPPORTED_ARCH=${shellQuote(SUPPORTED_ARCH)}`,
		`SPIRITS_UNSUPPORTED_PLATFORM_FORMAT=${shellQuote(formatUnsupportedPlatformMessage("%s", "%s"))}`,
		`SPIRITS_NOT_WRITABLE_FORMAT=${shellQuote(formatNotWritableMessage("%s"))}`,
		`SPIRITS_INSTALLER_GUIDANCE=${shellQuote(formatInstallerGuidance())}`,
	].join("\n");
	// Keep the generated shell readable while deriving every path from the product constants.
	const rootPath = `\${HOME:?}/${SPIRITS_CONFIG_DIR_NAME}/${MANAGED_PI_ROOT_NAME}`;
	const currentPath = `\${managed_root}/${MANAGED_PI_CURRENT_LINK_NAME}`;
	const bunPath = `\${current}/${MANAGED_PI_SET_BUN_NAME}`;
	const bunfigPath = `\${current}/${MANAGED_PI_SET_BUNFIG_NAME}`;
	const launcherCli = "$tmp_dir/launcher.js";
	const host = hostDescriptor();
	// Reuse the host descriptor's prefix so the launcher and Pi cannot drift in Bun flags.
	const launchCommand = host.launchCommand({ bun: bunPath, bunfig: bunfigPath, cli: launcherCli });
	const commandLine = launchCommand
		.map((argument) => {
			if (argument === launcherCli) return `"${launcherCli}"`;
			if (argument.includes("${")) return `"${argument}"`;
			return argument;
		})
		.join(" ");
	const hostCli = `\${current}/${host.packageDir}/${host.executableName}`;
	const directCommandLine = host.launchCommand({ bun: bunPath, bunfig: bunfigPath, cli: hostCli }).join(" ");
	const stateSetIdPattern = escapeRegExp(metadata.setId);
	return `#!/bin/sh
# Generated by scripts/build-binaries.ts. Do not edit.
# Expected managed set: ${metadata.setId}
# Bun executable SHA256: ${metadata.bunExecutableSha256}
# Empty Bun config SHA256: ${metadata.bunfigSha256}

${assignments}

managed_root="${rootPath}"
current="${currentPath}"
bunPath="${bunPath}"
bunfigPath="${bunfigPath}"
host_launch_command="${directCommandLine}"

# This file cannot run its JS classifier until a verified set Bun exists. Classify only
# leading --, update self-update versus refusal, and exact managed-pi repair here. Repair
# with extra arguments stays with JS; bootstrap.ts remains the full classifier.
spirits_file_digest() {
	spirits_digest_output=$(sha256sum "$1" 2>/dev/null) || return 1
	printf '%s\\n' "\${spirits_digest_output%% *}"
}

spirits_preflight() {
	spirits_state=unknown
	if [ ! -e "$current" ] && [ ! -L "$current" ]; then
		spirits_state=missing
		return 0
	fi
	# An existing non-link is not a missing set. Passing it to the default route would
	# make the JS mistake it for a missing set and start an acquisition, so refuse the
	# invalid layout locally. An unreadable link is refused for the same reason.
	if [ ! -L "$current" ]; then
		spirits_state=invalid
		return 0
	fi
	spirits_target=$(readlink "$current" 2>/dev/null) || {
		spirits_state=invalid
		return 0
	}
	if [ -z "$spirits_target" ]; then
		spirits_state=invalid
		return 0
	fi
	case "$spirits_target" in
		"releases/$SPIRITS_MANAGED_SET_ID") ;;
		releases/[a-z0-9]*)
			spirits_old_set_id=\${spirits_target#releases/}
			case "$spirits_old_set_id" in
				*[!a-z0-9._-]*|*/*)
					spirits_state=invalid
					return 0
					;;
				*)
					spirits_state=old
					return 0
					;;
			esac
			;;
		*)
			spirits_state=invalid
			return 0
			;;
	esac
	spirits_state_file="$current/installed.json"
	if [ -f "$spirits_state_file" ] && [ -r "$spirits_state_file" ]; then
		# Only the exact serialization written by an old installer is old: neither digest,
		# Bun only, or Bun config only. Both digests, extra or duplicate keys, escaped keys,
		# and malformed or non-JSON bytes remain unknown; never infer old form from key searches.
		if LC_ALL=C tr '\\t\\r\\n' '   ' < "$spirits_state_file" 2>/dev/null |
			LC_ALL=C grep -aEq '^ *[{] *"schemaVersion" *: *1 *, *"setId" *: *"${stateSetIdPattern}" *, *"piExecutableSha256" *: *"[0-9a-fA-F]{64}" *, *"extensionSha256" *: *"[0-9a-fA-F]{64}" *, *"overlaySha256" *: *"[0-9a-fA-F]{64}"( *, *"bunSha256" *: *"[0-9a-fA-F]{64}" *| *, *"bunfigSha256" *: *"[0-9a-fA-F]{64}" *| *)[}] *$'; then
			spirits_state=old
			return 0
		fi
	fi
	# Unknown state never causes a helper download. A matching runtime goes to the
	# existing JS verification; a missing or altered runtime is refused before JS.
	if [ ! -x "$bunPath" ] || [ ! -f "$bunfigPath" ]; then
		spirits_state=invalid
		return 0
	fi
	spirits_bun_actual=$(spirits_file_digest "$bunPath") || {
		spirits_state=invalid
		return 0
	}
	spirits_bunfig_actual=$(spirits_file_digest "$bunfigPath") || {
		spirits_state=invalid
		return 0
	}
	if [ "$spirits_bun_actual" != "$SPIRITS_MANAGED_BUN_SHA256" ] || [ "$spirits_bunfig_actual" != "$SPIRITS_MANAGED_BUNFIG_SHA256" ]; then
		spirits_state=invalid
		return 0
	fi
	spirits_state=valid
}

spirits_recovery_hint() {
	printf '%s\\n' \\
		"Repair: $SPIRITS_MANAGED_PI_REPAIR_COMMAND" \\
		"$SPIRITS_MANAGED_PI_ROLLBACK_HINT" >&2
	if [ "\${spirits_state:-unknown}" = missing ]; then
		printf '%s\\n' "Install: $SPIRITS_MANAGED_PI_INSTALL_COMMAND" >&2
	elif [ "\${spirits_state:-unknown}" = old ]; then
		printf '%s\\n' "Run $SPIRITS_MANAGED_PI_UPDATE_COMMAND to reinstall the set from this release." >&2
	fi
	if [ "$spirits_route" = update ]; then
		printf '%s\\n' "$SPIRITS_INSTALLER_GUIDANCE" >&2
	fi
}

spirits_refuse() {
	printf '%s\\n' "The managed Pi runtime or state failed verification; launcher JS and Pi were not started." >&2
	spirits_recovery_hint
	if [ "\${spirits_state:-unknown}" != old ] && [ "\${spirits_state:-unknown}" != missing ]; then
		printf '%s\\n' "Run $SPIRITS_MANAGED_PI_UPDATE_COMMAND to reinstall the set from this release." >&2
	fi
	exit 1
}

spirits_bootstrap_failed() {
	printf '%s\\n' "$1" >&2
	spirits_recovery_hint
	return 1
}

spirits_bootstrap() {
	spirits_operation=$1
	spirits_release_base=\${SPIRITS_RELEASE_BASE_URL:-$SPIRITS_RELEASE_BASE_URL_DEFAULT}
	spirits_bootstrap_url="$spirits_release_base/$SPIRITS_RELEASE_OWNER/$SPIRITS_RELEASE_REPO/releases/download/$SPIRITS_RELEASE_TAG/$SPIRITS_BOOTSTRAP_ARTIFACT"
	if ! curl -fsSL "$spirits_bootstrap_url.sha256" -o "$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT.sha256" 2>/dev/null; then
		spirits_bootstrap_failed "Bootstrap download failed; the managed set was not changed."
		return 1
	fi
	if ! curl -fsSL "$spirits_bootstrap_url" -o "$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT" 2>/dev/null; then
		spirits_bootstrap_failed "Bootstrap download failed; the managed set was not changed."
		return 1
	fi
	if [ ! -r "$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT.sha256" ]; then
		spirits_bootstrap_failed "Bootstrap checksum verification failed; the managed set was not changed."
		return 1
	fi
	spirits_expected=
	spirits_name=
	while read -r spirits_expected spirits_name; do
		break
	done < "$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT.sha256"
	if [ "$spirits_name" != "$SPIRITS_BOOTSTRAP_ARTIFACT" ] ||
		! (cd "$tmp_dir" && sha256sum -c "$SPIRITS_BOOTSTRAP_ARTIFACT.sha256" >/dev/null 2>&1); then
		spirits_bootstrap_failed "Bootstrap checksum verification failed; the managed set was not changed."
		return 1
	fi
	if ! chmod 755 "$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT"; then
		spirits_bootstrap_failed "Bootstrap could not be made executable; the managed set was not changed."
		return 1
	fi
	if [ "$spirits_operation" = repair ]; then
		"$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT" managed-pi repair
	else
		"$tmp_dir/$SPIRITS_BOOTSTRAP_ARTIFACT" prepare
	fi
	status=$?
	if [ "$status" -ne 0 ]; then
		printf '%s\\n' "Bootstrap $spirits_operation failed." >&2
		spirits_recovery_hint
	fi
	return "$status"
}

spirits_classify_update() {
	spirits_update_route=self
	spirits_update_source=
	spirits_update_seen=0
	for spirits_update_arg in "$@"; do
		spirits_update_seen=$((spirits_update_seen + 1))
		if [ "$spirits_update_seen" -eq 1 ]; then
			continue
		fi
		case "$spirits_update_arg" in
			--force|--self|-a|--approve|-na|--no-approve) ;;
			self|pi)
				if [ -n "$spirits_update_source" ]; then
					spirits_update_route=refusal
					return 0
				fi
				spirits_update_source=$spirits_update_arg
				;;
			*)
				spirits_update_route=refusal
				return 0
				;;
		esac
	done
}

spirits_offline_enabled() {
	case \${PI_OFFLINE:-} in
		1|[tT][rR][uU][eE]|[yY][eE][sS]) return 0 ;;
		*) return 1 ;;
	esac
}

print_update_refusal() {
	shift
	spirits_update_args=$*
	if [ "$#" -eq 0 ]; then
		spirits_update_args='<arguments>'
	fi
	printf '%s\\n' \\
		"spirits update only replaces the spirits executable; it does not take $spirits_update_args." \\
		"Update the host and the spirits extension bundle with:" \\
		"  $SPIRITS_MANAGED_PI_UPDATE_COMMAND" \\
		"Update installed host packages and model catalogs with the host's own command:" \\
		"  $host_launch_command update $spirits_update_args" \\
		"$SPIRITS_HOST_UPDATE_PASSTHROUGH_WARNING" >&2
	exit 1
}

spirits_state=unknown
spirits_route=prepare
if [ "$#" -eq 2 ] && [ "\${1:-}" = managed-pi ] && [ "\${2:-}" = repair ]; then
	spirits_route=repair
elif [ "\${1:-}" = "--" ]; then
	spirits_route=passthrough
elif [ "\${1:-}" = update ]; then
	spirits_classify_update "$@"
	if [ "$spirits_update_route" = refusal ]; then
		print_update_refusal "$@"
	fi
	if spirits_offline_enabled; then
		printf '%s\\n' "$SPIRITS_OFFLINE_MESSAGE" >&2
		exit 1
	fi
	spirits_route=update
fi

# A valid self-update must pass the existing environment and placement guards before
# any Bootstrap request. The offline refusal above remains the first network guard.
if [ "$spirits_route" = update ]; then
	spirits_platform=$(uname -s 2>/dev/null) || spirits_platform=unknown
	spirits_arch=$(uname -m 2>/dev/null) || spirits_arch=unknown
	if [ "$spirits_platform" = Linux ]; then spirits_platform=linux; fi
	if [ "$spirits_arch" = x86_64 ]; then spirits_arch=x64; fi
	if [ "$spirits_platform" != "$SPIRITS_SUPPORTED_PLATFORM" ] || [ "$spirits_arch" != "$SPIRITS_SUPPORTED_ARCH" ]; then
		printf "$SPIRITS_UNSUPPORTED_PLATFORM_FORMAT" "$spirits_platform" "$spirits_arch" >&2
		exit 1
	fi
	spirits_install_dir=\${HOME:?}/.spirits/bin
	if [ ! -d "$spirits_install_dir" ] || [ ! -w "$spirits_install_dir" ] || [ ! -x "$spirits_install_dir" ]; then
		printf "$SPIRITS_NOT_WRITABLE_FORMAT" "$spirits_install_dir" >&2
		exit 1
	fi
fi

tmp_dir=$(mktemp -d "\${TMPDIR:-/tmp}/spirits-launcher.XXXXXX") || exit 1
cleanup() {
\trm -rf "$tmp_dir"
}
trap cleanup 0
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$spirits_route" = repair ]; then
	if [ ! -e "$current" ] && [ ! -L "$current" ]; then
		spirits_state=missing
	fi
	spirits_bootstrap repair
	status=$?
	exit "$status"
fi

spirits_preflight
case "$spirits_state" in
	missing|old)
		spirits_bootstrap prepare
		status=$?
		if [ "$status" -ne 0 ]; then
			exit "$status"
		fi
		spirits_preflight
		if [ "$spirits_state" != valid ]; then
			spirits_refuse
		fi
		;;
	valid) ;;
	*) spirits_refuse ;;
esac

cat > "$tmp_dir/launcher.js" <<'${LAUNCHER_PAYLOAD_DELIMITER}' || exit 1
${metadata.payload}
${LAUNCHER_PAYLOAD_DELIMITER}
# Bun consumes one separator after the script; add it so the caller's leading -- survives.
${commandLine} -- "$@"
status=$?
exit "$status"
`;
}

/** Copy the compatibility theme assets and write each checksum, replacing stale files. */
async function writeThemeAssets(outDir: string): Promise<void> {
	const themeDistDir = resolve(outDir, THEME_ASSETS_DIR_NAME);
	await rm(themeDistDir, { recursive: true, force: true });
	await mkdir(themeDistDir, { recursive: true });
	for (const name of THEME_ASSET_NAMES) {
		const destination = resolve(themeDistDir, name);
		await copyFile(resolve(THEME_SOURCE_DIR, name), destination);
		await writeChecksum(destination);
	}
}

/** Build all release launcher assets from an already-generated managed-input directory. */
async function buildReleaseAssets(options: BuildReleaseAssetsOptions): Promise<BuiltReleaseAssets> {
	const outDir = resolve(options.outDir ?? DIST_DIR);
	const inputsDir = resolve(options.inputsDir ?? outDir);
	const bunTarballPath = resolve(join(inputsDir, MANAGED_PI_BUN_ASSET_NAME));
	await mkdir(outDir, { recursive: true });

	const payload = await buildLauncherPayload(options.version);
	const bunExecutableSha256 = await readBunExecutableSha256(bunTarballPath);
	const bunfigSha256 = sha256Hex(MANAGED_PI_SET_BUNFIG_CONTENT);
	const setId = managedSetId();
	const launcherPath = join(outDir, RELEASE_ARTIFACT_NAME);
	const bootstrapPath = join(outDir, RELEASE_BOOTSTRAP_ARTIFACT_NAME);

	// Build the helper before replacing the public entry, so a helper build failure leaves the old
	// launcher in place. The helper is a separate release asset, never a companion JS file.
	await buildBootstrapHelper(options.version, bootstrapPath);
	const bootstrapSha256 = await writeChecksum(bootstrapPath);

	const entry = renderLauncherEntry({
		payload,
		version: options.version,
		setId,
		bunExecutableSha256,
		bunfigSha256,
	});
	await Bun.write(launcherPath, entry);
	await chmod(launcherPath, 0o755);
	const launcherSha256 = await writeChecksum(launcherPath);
	await writeThemeAssets(outDir);

	return {
		launcherPath,
		launcherSha256,
		bootstrapPath,
		bootstrapSha256,
		payload,
		setId,
		bunExecutableSha256,
		bunfigSha256,
	};
}

async function main(): Promise<void> {
	const args = process.argv.slice(2);
	const version = resolveVersion(args);
	const outDir = resolve(parseOption(args, "--out") ?? DIST_DIR);
	const inputsDir = resolve(parseOption(args, "--inputs") ?? outDir);
	const built = await buildReleaseAssets({
		version,
		outDir,
		inputsDir,
	});
	console.log(`Built ${built.launcherPath} and ${built.launcherPath}.sha256`);
	console.log(`Built ${built.bootstrapPath} and ${built.bootstrapPath}.sha256`);
	console.log(
		`Embedded managed set ${built.setId}; Bun ${built.bunExecutableSha256}; empty config ${built.bunfigSha256}`,
	);
	console.log(`Copied compatibility theme assets to ${resolve(outDir, THEME_ASSETS_DIR_NAME)}`);
}

if (import.meta.main) await main();
