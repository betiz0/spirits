import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChildSupervisor } from "../src/repl/supervisor.ts";
import { createBuiltinHostFns } from "../src/repl/hostfns.ts";
import { HostFnRegistry } from "../src/repl/registry.ts";
import { makeToolContext } from "./support.ts";
import {
	MANAGED_PI_BUN_ASSET_NAME,
	MANAGED_PI_EXTENSION_ASSET_NAME,
	MANAGED_PI_MANIFEST_ASSET_NAME,
	MANAGED_PI_PI_ASSET_NAME,
	PINNED_PI,
	RELEASE_ARTIFACT_NAME,
	THEME_ASSET_NAMES,
} from "../src/constants.ts";
import { firstSupportedManifest } from "../src/managed-pi/manifest.ts";
import { createOverlayPackageJson, sha256Hex } from "../src/managed-pi/overlay.ts";
import {
	assertSelfContainedChildBody,
	buildChildBody,
	buildManagedInputs,
	CHILD_BODY_MARKER,
} from "../../../scripts/build-managed-pi-inputs.ts";
import { checkManagedBundleVersion } from "../../../scripts/check-managed-pi-bundle-version.ts";

/** The npm package's metadata, the identity overlay's source (design D4). */
const NPM_PACKAGE_JSON = `${JSON.stringify(
	{ name: "@earendil-works/pi-coding-agent", version: PINNED_PI.version, piConfig: { configDir: ".pi" } },
	null,
	"\t",
)}\n`;

/**
 * The two tarballs the manifest pins, as a build input.
 *
 * They stand in for the artifacts `buildPiNpmArtifact` and `buildBunArtifact` produce, so the bundle
 * build is measured without a registry. They live in their own directory because the build's output
 * directory is what the release attaches.
 */
async function buildFixtureArtifacts(dir: string): Promise<{
	piTarballPath: string;
	bunTarballPath: string;
	packageJson: string;
}> {
	const inputs = join(dir, "inputs");
	await mkdir(inputs, { recursive: true });
	const piTarballPath = join(inputs, MANAGED_PI_PI_ASSET_NAME);
	const bunTarballPath = join(inputs, MANAGED_PI_BUN_ASSET_NAME);
	await writeFile(piTarballPath, "fixture pi npm tree");
	await writeFile(bunTarballPath, "fixture bun tarball");
	return { piTarballPath, bunTarballPath, packageJson: NPM_PACKAGE_JSON };
}

test("build inputs include manifest and bundle checksums", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-"));
	try {
		const result = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		expect(result.bundlePath).toBe(join(dir, MANAGED_PI_EXTENSION_ASSET_NAME));
		expect(result.manifestPath).toBe(join(dir, MANAGED_PI_MANIFEST_ASSET_NAME));
		expect(result.manifest.extension.artifact.sha256).toBe(sha256Hex(await readFile(result.bundlePath, "utf8")));
		expect(await readFile(`${result.manifestPath}.sha256`, "utf8")).toContain(MANAGED_PI_MANIFEST_ASSET_NAME);
		expect(await readFile(`${result.bundlePath}.sha256`, "utf8")).toContain(MANAGED_PI_EXTENSION_ASSET_NAME);
		const bundle = await readFile(result.bundlePath, "utf8");
		for (const host of ["@earendil-works/pi-coding-agent", "@earendil-works/pi-tui", "typebox"]) {
			expect(bundle).toContain(host);
		}
		expect(bundle).not.toContain('with { type: "text" }');
		expect(bundle).toContain("sprt-architecture-guards");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// The manifest is the trust root of the release-computed artifacts (design D1): the digests it records
// are the ones the build read from the tarballs it was handed, and the overlay digest comes from the
// npm package's own package.json. A manifest that named anything else would install a set nothing
// measured.
test("the built manifest records the digests of the build inputs", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-inputs-"));
	try {
		const inputs = await buildFixtureArtifacts(dir);
		const built = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...inputs });
		expect(built.manifest.pi.artifact).toEqual({
			url: MANAGED_PI_PI_ASSET_NAME,
			sha256: sha256Hex(await readFile(inputs.piTarballPath)),
		});
		expect(built.manifest.bun.artifact).toEqual({
			url: MANAGED_PI_BUN_ASSET_NAME,
			sha256: sha256Hex(await readFile(inputs.bunTarballPath)),
		});
		expect(built.manifest.overlay.sha256).toBe(createOverlayPackageJson(inputs.packageJson).sha256);
		expect(built.manifest.overlay.version).toBe(`${PINNED_PI.version}-spirits.1`);
		const written = JSON.parse(await readFile(built.manifestPath, "utf8")) as {
			pi: { artifact: { sha256: string } };
			bun: { artifact: { sha256: string } };
			overlay: { sha256: string };
		};
		expect(written.pi.artifact.sha256).toBe(built.manifest.pi.artifact.sha256);
		expect(written.bun.artifact.sha256).toBe(built.manifest.bun.artifact.sha256);
		expect(written.overlay.sha256).toBe(built.manifest.overlay.sha256);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// The panel imports `SettingsList` and `SelectList` from pi-tui. The managed Pi already loaded both,
// and a bundle that carried its own copy would draw a list whose theme and key handling belong to a
// different module instance than the host's. Externalizing is what keeps them the same instance, and a
// bundler quietly succeeding at inlining is the failure this guards.
test("keeps pi-tui external", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-tui-"));
	try {
		const result = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		const bundle = await readFile(result.bundlePath, "utf8");

		// The host package is named as an import rather than a bundled module.
		expect(bundle).toContain('"@earendil-works/pi-tui"');
		// pi-tui's own implementation is not inlined: its widget classes are the host's, not ours.
		expect(bundle).not.toContain("class SettingsList");
		expect(bundle).not.toContain("class SelectList");
		// The names the bundle pulls in are the ones the panel calls.
		expect(bundle).toContain("SettingsList");
		expect(bundle).toContain("SelectList");
		// The same holds for the host package that owns the list themes.
		expect(bundle).not.toContain("getSettingsListTheme() {");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 60_000);

test("the bundle embeds the version the manifest records", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-version-"));
	try {
		const result = await buildManagedInputs({
			version: "9.9.9-test",
			outDir: dir,
			...(await buildFixtureArtifacts(dir)),
		});
		const bundle = await readFile(result.bundlePath, "utf8");
		expect(result.manifest.extension.version).toBe("9.9.9-test");
		// A define that did not apply leaves the bare identifier behind and the bundle falls back to
		// `0.0.0-dev`, which would name the bundled-skills directory after a development build.
		expect(bundle).not.toContain("SPIRITS_VERSION");
		expect(bundle).not.toContain("0.0.0-dev");
		expect(bundle).toContain('"9.9.9-test"');
		expect(checkManagedBundleVersion(bundle, JSON.parse(await readFile(result.manifestPath, "utf8")), "9.9.9-test").ok).toBe(
			true,
		);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// The paste text is built in the browser, from `harness/intent/paste.js` inlined as a source string
// (design Decision 5). A text loader that stopped applying to `.js` would leave the call to
// `buildPasteText` in the bundle and turn the page's button into a `ReferenceError`, so the check looks at
// the body of one function rather than at a name a call site carries just as well.
test("the bundle carries the paste builder's body, not only its name", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-paste-"));
	try {
		const built = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		const bundle = await readFile(built.bundlePath, "utf8");

		// `fenceFor`'s own arithmetic: one longer than the longest backtick run, never below the floor the
		// caller handed in (d-verify2 W-3).
		expect(bundle).toContain("longest + 1 > min ? longest + 1 : min");
		// A line only the assembler has: the four fields laid down under the template's own headings, with the
		// break a heading needs and no other.
		expect(bundle).toContain("whole = breakBefore(whole) + sectionText(headings[index], fields[index].text);");
		// The payload's first two lines, still inside the function, and built from the caller's own words: the
		// page passes the command name and the marker prefix rather than this file spelling them (d-verify2
		// W-3). Inlined as a template literal, so the page's `${…}` reaches the bundle escaped — the shape
		// this assertion is written in.
		expect(bundle).toContain('/\\${command} \\${input.changeName}');
		expect(bundle).toContain('\\${shaPrefix}\\${input.sha256}');
		// The text loader did its job: the import attribute is gone, the source it stood for is inlined.
		expect(bundle).not.toContain('with { type: "text" }');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 60_000);

// The review page is built the same way (design Decision 5 of `add-review-html`): `harness/review/paste.js`
// travels as a source string and runs in the browser. The two lines below belong to no other file, so their
// presence proves the review builder's body — not merely a call to it — is inside the bundle.
test("the bundle carries the review paste builder's body, not only its name", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-review-paste-"));
	try {
		const built = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		const bundle = await readFile(built.bundlePath, "utf8");

		// The wiring check `reviewForm` does on the template it is handed.
		expect(bundle).toContain('typeof template.ownIdeaLabel !== "string"');
		// The sentence that decides there is nothing to send: an empty page answers no question, lists no
		// mechanical finding, and carries no instruction.
		expect(bundle).toContain(`if (answers.length === 0 && findings.length === 0 && globalInstruction === "") return { kind: "nothing" };`);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 60_000);

// The release manifest is what an install fetches the pinned Bun from, and the build script reaches it
// only through `firstSupportedManifest`. The written file must carry the same pinned version and the
// digest of the tarball the build was handed, or the release would install a runtime nothing pinned.
test("the built manifest carries the pinned bun member", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-bun-"));
	try {
		const inputs = await buildFixtureArtifacts(dir);
		const built = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...inputs });
		const written = JSON.parse(await readFile(built.manifestPath, "utf8")) as {
			bun?: { version?: string; artifact?: { url?: string; sha256?: string } };
		};
		expect(written.bun?.version).toBe(PINNED_PI.bunVersion);
		expect(written.bun?.artifact?.sha256).toBe(sha256Hex(await readFile(inputs.bunTarballPath)));
		expect(written.bun?.artifact?.url).toBe(MANAGED_PI_BUN_ASSET_NAME);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

test("the version check rejects a bundle built for another version", () => {
	const bundle = `const version = "0.7.0"; export const line = () => version;`;
	const manifest = firstSupportedManifest(
		{ version: "0.7.0", url: "spirits-managed-pi-extension.js", sha256: "0".repeat(64) },
		{ url: MANAGED_PI_PI_ASSET_NAME, sha256: "1".repeat(64) },
		{ url: MANAGED_PI_BUN_ASSET_NAME, sha256: "2".repeat(64) },
		{ version: "0.7.0-spirits.1", sha256: "3".repeat(64) },
	);
	expect(checkManagedBundleVersion(bundle, manifest, "0.7.0").ok).toBe(true);
	const mismatch = checkManagedBundleVersion(bundle, manifest, "0.8.0");
	expect(mismatch.ok).toBe(false);
	expect(mismatch.reasons.join("\n")).toContain("0.8.0");
	// The identifier surviving means the define was never applied.
	const undefine = checkManagedBundleVersion(
		'const v = SPIRITS_VERSION ?? "0.0.0-dev";',
		{ ...manifest, extension: { ...manifest.extension, version: "0.8.0" } },
		"0.7.0",
	);
	expect(undefine.ok).toBe(false);
	expect(undefine.reasons.join("\n")).toContain("SPIRITS_VERSION");
});

// The cell child travels inside the extension bundle as a string (design D1), so the built bundle is the
// only place its text can be checked before a machine installs it. Two things are worth an assertion: the
// body is in there, and the body runs with nothing else beside it — no second asset, no module the child
// expected to find on a path.
test("the bundle carries the cell child body, and the body runs alone", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-child-"));
	try {
		const built = await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		const bundle = await readFile(built.bundlePath, "utf8");
		expect(built.childBody.length).toBeGreaterThan(1000);
		// The marker is the build script's own constant: the check and the build cannot drift apart.
		expect(bundle).toContain(CHILD_BODY_MARKER);
		// No second asset: the build's own outputs are the bundle, the manifest, and their checksums. The
		// tarballs are inputs here, so they sit in their own directory and do not count.
		const files = (await readdir(dir, { withFileTypes: true }))
			.filter((entry) => entry.isFile())
			.map((entry) => entry.name)
			.sort();
		expect(files).toEqual(
			[
				`${MANAGED_PI_EXTENSION_ASSET_NAME}.sha256`,
				MANAGED_PI_EXTENSION_ASSET_NAME,
				`${MANAGED_PI_MANIFEST_ASSET_NAME}.sha256`,
				MANAGED_PI_MANIFEST_ASSET_NAME,
			].sort(),
		);

		// The body a build produced is what a child runs. This is the one check that the text is complete:
		// a body with a dangling import starts and fails, and only running it says so.
		const supervisor = new ChildSupervisor({
			registry: new HostFnRegistry(createBuiltinHostFns()),
			source: () => built.childBody,
		});
		try {
			const cell = await supervisor.run({
				code: "return 6 * 7;",
				cwd: dir,
				toolContext: makeToolContext({ cwd: dir }),
			});
			expect(cell.result.text).toContain("42");
			expect(cell.metrics.outcome).toBe("ok");
		} finally {
			await supervisor.close();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 60_000);

test("the child body check rejects a body that cannot run on its own", async () => {
	const body = await buildChildBody("9.9.9");
	expect(() => assertSelfContainedChildBody(body)).not.toThrow();
	expect(body).not.toContain("SPIRITS_VERSION");

	// Each of the three ways a body stops being a program on its own.
	expect(() => assertSelfContainedChildBody(`import { x } from "SPIRITS_VERSION";`)).toThrow("SPIRITS_VERSION");
	expect(() => assertSelfContainedChildBody(`import { x } from "./cell.ts";`)).toThrow("relative path");
	expect(() => assertSelfContainedChildBody(`import { x } from "@earendil-works/pi-coding-agent";`)).toThrow(
		"host package",
	);
});

test("existing binary outputs are unchanged", () => {
	expect(RELEASE_ARTIFACT_NAME).toBe("spirits-linux-x64");
	expect(THEME_ASSET_NAMES).toEqual(["dark.json", "light.json"]);
});

test("build inputs preserve existing release assets", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-build-preserve-"));
	try {
		await mkdir(join(dir, "theme"), { recursive: true });
		await writeFile(join(dir, RELEASE_ARTIFACT_NAME), "compiled-binary");
		await writeFile(join(dir, "theme", "dark.json"), "{}");
		await writeFile(join(dir, "theme", "light.json"), "{}");
		await buildManagedInputs({ version: "9.9.9", outDir: dir, ...(await buildFixtureArtifacts(dir)) });
		expect(await readFile(join(dir, RELEASE_ARTIFACT_NAME), "utf8")).toBe("compiled-binary");
		expect(await readFile(join(dir, "theme", "dark.json"), "utf8")).toBe("{}");
		expect(await readFile(join(dir, "theme", "light.json"), "utf8")).toBe("{}");
		expect(await Bun.file(join(dir, MANAGED_PI_EXTENSION_ASSET_NAME)).exists()).toBe(true);
		expect(await Bun.file(join(dir, MANAGED_PI_MANIFEST_ASSET_NAME)).exists()).toBe(true);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

test("release workflow attaches the managed inputs without dropping defaults", async () => {
	// Anchored to this file: the repository layout is what the assertion is about, and a cwd-relative
	// path only resolves when the suite is started from `packages/spirits`.
	const workflow = await readFile(
		join(import.meta.dir, "..", "..", "..", ".github", "workflows", "spirits-release.yml"),
		"utf8",
	);
	for (const artifact of [
		MANAGED_PI_EXTENSION_ASSET_NAME,
		MANAGED_PI_MANIFEST_ASSET_NAME,
		MANAGED_PI_PI_ASSET_NAME,
		MANAGED_PI_BUN_ASSET_NAME,
		RELEASE_ARTIFACT_NAME,
	]) {
		expect(workflow).toContain(`dist/${artifact}`);
	}
	expect(workflow).toContain("dist/theme/dark.json");
	expect(workflow).toContain("dist/theme/light.json");
	expect(workflow).toContain("bun scripts/build-managed-pi-inputs.ts");
	expect(workflow).toContain("bun scripts/check-managed-pi-bundle-version.ts");
	expect(workflow).toContain('--version "${GITHUB_REF_NAME#spirits-v}"');
});
