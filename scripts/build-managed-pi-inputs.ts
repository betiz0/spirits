/**
 * Build the managed Pi extension bundle and its manifest.
 *
 * The bundle keeps the host packages external so the extension uses the managed Pi's SDK instance,
 * and inlines Markdown assets as strings so the official Pi's jiti loader never has to understand
 * `with { type: "text" }`.
 *
 * The version is embedded twice on purpose: as `extension.version` in the manifest, and as the
 * `SPIRITS_VERSION` build-time constant inside the bundle. The bundle is what the managed route
 * loads, so the startup header and the `bundled-skills/<version>/` directory it writes come from the
 * same value the manifest records. Without the define the bundle reports `0.0.0-dev` and writes its
 * skills into a development directory next to the released one.
 *
 * The build has two stages because distribution stays one bundle: the cell child's program is built first
 * as a module of its own, and its text is handed to the extension build as the `SPIRITS_TSREPL_CHILD_BODY`
 * constant (design D1). The child is then started with `run -` from that text, so no second asset exists
 * to install, checksum, or leave behind. The child body gets the same version define: a body that still
 * carried the bare identifier would ask a process that has no version for one.
 *
 * Usage:
 *   bun scripts/build-managed-pi-inputs.ts --version 0.1.0 [--out dist]
 */

import { mkdir, readFile, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
	MANAGED_PI_EXTENSION_ASSET_NAME,
	MANAGED_PI_FIRST_PI_VERSION,
	MANAGED_PI_MANIFEST_ASSET_NAME,
} from "../packages/spirits/src/constants.ts";

/** The name `packages/spirits/src/repl/child-source.ts` reads the embedded child body from. */
const CHILD_BODY_DEFINE = "SPIRITS_TSREPL_CHILD_BODY";
/**
 * A message only the child says, used to prove the body is inside the bundle.
 *
 * The body is embedded as a string literal, so its text is escaped and cannot be searched for directly.
 * This phrase has nothing to escape, and no other module says it.
 */
export const CHILD_BODY_MARKER = "the cell process has not been initialised";

import { hostDescriptor } from "../packages/spirits/src/managed-pi/host.ts";
import { firstSupportedManifest, type ManagedManifest } from "../packages/spirits/src/managed-pi/manifest.ts";
import { sha256Hex } from "../packages/spirits/src/managed-pi/overlay.ts";

const ROOT = resolve(import.meta.dir, "..");
const ENTRYPOINT = resolve(ROOT, "packages/spirits/src/index.ts");
/** The cell child's entry point, built on its own and embedded in the bundle below. */
const CHILD_ENTRYPOINT = resolve(ROOT, "packages/spirits/src/repl/child-entry.ts");
/**
 * The package's own config. The root config mapped the host specifiers onto this checkout's copy of
 * Pi, which is not what the managed route loads: the extension is typed and built against the host
 * packages pinned in `packages/spirits`.
 */
const TSCONFIG = resolve(ROOT, "packages/spirits/tsconfig.json");
/** Modules the host resolves for the bundle. Named by the host descriptor, not by this script. */
const HOST_EXTERNALS: string[] = [...hostDescriptor().extensionExternals];

/** Inputs of one build. */
export interface BuildManagedInputsOptions {
	/** spirits version recorded in the manifest. */
	version: string;
	/** Output directory. */
	outDir: string;
}

/** Output paths and manifest produced by a build. */
export interface BuildManagedInputsResult {
	bundlePath: string;
	manifestPath: string;
	manifest: ManagedManifest;
	bundleSha256: string;
	/** The child's program text that went into the bundle, for a check that runs it. */
	childBody: string;
}

function parseArg(args: readonly string[], name: string): string | undefined {
	const inline = args.find((arg) => arg.startsWith(`${name}=`));
	if (inline) return inline.slice(name.length + 1);
	const index = args.indexOf(name);
	if (index === -1) return undefined;
	return args[index + 1];
}

/**
 * Check that the define reached the bundle.
 *
 * A define that silently did not apply leaves the bare `SPIRITS_VERSION` identifier behind and the
 * bundle falls back to the development version, so the identifier is the thing being tested for. The
 * version string itself is checked in the same place: a bundle built for another version would
 * otherwise still pass.
 */
export function assertEmbeddedVersion(bundle: string, version: string): void {
	if (bundle.includes("SPIRITS_VERSION")) {
		throw new Error("The bundle still references SPIRITS_VERSION, so the version define was not applied.");
	}
	if (!bundle.includes(JSON.stringify(version))) {
		throw new Error(`The bundle does not embed the version ${version}.`);
	}
}

/**
 * Build the cell child's program on its own.
 *
 * The child is started from a text body by a process whose working directory is a temporary one, so the
 * body has to carry everything it needs. Nothing is externalized here on purpose: the child never imports
 * the host packages, and a build that quietly turned one of them into a runtime import would produce a body
 * that cannot be resolved anywhere. `assertSelfContainedChildBody` is what keeps that from being a
 * runtime discovery.
 */
export async function buildChildBody(version: string): Promise<string> {
	const result = await Bun.build({
		entrypoints: [CHILD_ENTRYPOINT],
		target: "bun",
		format: "esm",
		loader: { ".md": "text" },
		tsconfig: TSCONFIG,
		define: { SPIRITS_VERSION: JSON.stringify(version) },
		throw: false,
	});
	if (!result.success) {
		for (const log of result.logs) console.error(log.message);
		throw new Error("The cell child bundle failed to build.");
	}
	const output = result.outputs.find((entry) => entry.path.endsWith(".js"));
	if (output === undefined) throw new Error("The cell child build produced no JavaScript output.");
	const body = await output.text();
	assertSelfContainedChildBody(body);
	return body;
}

/**
 * Check the child body can run on its own.
 *
 * The two ways it cannot are an unresolved import of something the child was supposed to carry, and a
 * host package that became a runtime import: a body read from standard input in a temporary directory has
 * no node_modules to look in, and the managed Pi's own copy is not on its path either.
 */
export function assertSelfContainedChildBody(body: string): void {
	if (body.includes("SPIRITS_VERSION")) {
		throw new Error("The cell child body still references SPIRITS_VERSION, so the version define was not applied.");
	}
	if (body.includes(CHILD_BODY_DEFINE)) {
		throw new Error(
			"The cell child body reads the constant it is embedded as, which would make it read its own text.",
		);
	}
	for (const host of HOST_EXTERNALS) {
		if (body.includes(`"${host}"`) || body.includes(`'${host}'`)) {
			throw new Error(`The cell child body imports the host package ${host}, which it cannot resolve at runtime.`);
		}
	}
	if (/from\s+["']\.\//.test(body)) {
		throw new Error("The cell child body still imports a relative path, so it is not self-contained.");
	}
}

function readSpiritsVersion(): string {
	const fromEnv = process.env.SPIRITS_VERSION;
	return fromEnv && fromEnv.length > 0 ? fromEnv : "0.0.0";
}

/** Build the bundle and write the manifest plus both checksum files. */
export async function buildManagedInputs(options: BuildManagedInputsOptions): Promise<BuildManagedInputsResult> {
	const outDir = resolve(options.outDir);
	// Replace only the managed inputs. The release workflow writes the compiled binary and theme
	// assets to the same directory, so clearing `outDir` would delete already-built public artifacts.
	await mkdir(outDir, { recursive: true });
	for (const name of [
		MANAGED_PI_EXTENSION_ASSET_NAME,
		MANAGED_PI_MANIFEST_ASSET_NAME,
		`${MANAGED_PI_EXTENSION_ASSET_NAME}.sha256`,
		`${MANAGED_PI_MANIFEST_ASSET_NAME}.sha256`,
	]) {
		await rm(join(outDir, name), { force: true });
	}
	const childBody = await buildChildBody(options.version);
	const result = await Bun.build({
		entrypoints: [ENTRYPOINT],
		outdir: outDir,
		naming: MANAGED_PI_EXTENSION_ASSET_NAME,
		target: "bun",
		format: "esm",
		external: HOST_EXTERNALS,
		loader: { ".md": "text" },
		tsconfig: TSCONFIG,
		define: {
			SPIRITS_VERSION: JSON.stringify(options.version),
			[CHILD_BODY_DEFINE]: JSON.stringify(childBody),
		},
		throw: false,
	});
	if (!result.success) {
		for (const log of result.logs) console.error(log.message);
		throw new Error("The managed extension bundle failed to build.");
	}
	const bundlePath = join(outDir, MANAGED_PI_EXTENSION_ASSET_NAME);
	const bundle = await readFile(bundlePath, "utf8");
	for (const host of HOST_EXTERNALS) {
		if (!bundle.includes(`"${host}"`) && !bundle.includes(`'${host}'`)) {
			throw new Error(`The bundle does not import the host package ${host}; externalization may have failed.`);
		}
	}
	if (bundle.includes('with { type: "text" }')) {
		throw new Error('The bundle still contains a with { type: "text" } import.');
	}
	assertEmbeddedVersion(bundle, options.version);
	if (bundle.includes(CHILD_BODY_DEFINE)) {
		throw new Error(`The bundle still references ${CHILD_BODY_DEFINE}, so the cell child body was not embedded.`);
	}
	// The body travels as a string literal, so its text is escaped and cannot be searched for as it is.
	// What survives escaping is a piece of text with nothing to escape: a message only the child says.
	if (!bundle.includes(CHILD_BODY_MARKER)) {
		throw new Error("The bundle does not carry the cell child body it was built with.");
	}
	const bundleSha256 = sha256Hex(bundle);
	const manifest = firstSupportedManifest({
		version: options.version,
		url: MANAGED_PI_EXTENSION_ASSET_NAME,
		sha256: bundleSha256,
	});
	const manifestPath = join(outDir, MANAGED_PI_MANIFEST_ASSET_NAME);
	const manifestText = `${JSON.stringify(manifest, null, "\t")}\n`;
	await Bun.write(manifestPath, manifestText);
	await Bun.write(`${bundlePath}.sha256`, `${bundleSha256}  ${basename(bundlePath)}\n`);
	const manifestSha256 = sha256Hex(manifestText);
	await Bun.write(`${manifestPath}.sha256`, `${manifestSha256}  ${basename(manifestPath)}\n`);
	return { bundlePath, manifestPath, manifest, bundleSha256, childBody };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const version = parseArg(args, "--version") ?? readSpiritsVersion();
	const outDir = parseArg(args, "--out") ?? join(ROOT, "dist");
	const built = await buildManagedInputs({ version, outDir });
	console.log(`Built ${built.bundlePath} (${built.bundleSha256})`);
	// The child body is not an asset, so its size is only visible here. It is the part of the bundle that
	// travels as a string, and the first thing to look at when a bundle grows.
	console.log(`Embedded cell child body: ${Buffer.byteLength(built.childBody, "utf8")} bytes`);
	console.log(`Pinned Pi ${MANAGED_PI_FIRST_PI_VERSION} in ${built.manifestPath}`);
}
