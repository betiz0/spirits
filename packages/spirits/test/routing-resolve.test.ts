import type { PiModel } from "../src/types/host.ts";
import { fakeModel } from "./host/fake-pi.ts";
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PI_VIRTUAL_MODEL_API } from "../src/constants.ts";
import { readIgnoredSettings, readLayeredRoleSettings } from "../src/config.ts";
import { approveRoleSettings, readProjectContent } from "../src/commands/role-approvals.ts";
import { createRoleSettingsReader } from "../src/commands/role-settings.ts";
import { projectSettingsPath } from "../src/commands/settings-store.ts";
import type { ModelLookup } from "../src/routing/resolve.ts";
import { resolveNormalTarget, resolveStrongTarget } from "../src/routing/resolve.ts";

const SONNET: PiModel = fakeModel("anthropic", "claude-sonnet-4-5");
const OPUS: PiModel = fakeModel("anthropic", "claude-opus-4-7");
const LUNA: PiModel = fakeModel("openai", "gpt-5.6-luna");
/** The routing model itself, which pi lists as available without any credentials. */
const AUTO: PiModel = fakeModel("spirits", "auto", { api: PI_VIRTUAL_MODEL_API });

/** Catalog whose listing and credentials are set apart, so both failure modes are reachable. */
function fakeLookup(options: { available: readonly PiModel[]; authedProviders?: readonly string[] }): ModelLookup {
	const authed = new Set(options.authedProviders ?? []);
	return {
		getAvailable: () => [...options.available],
		hasConfiguredAuth: (model) => authed.has(model.provider),
	};
}

const CATALOG = fakeLookup({ available: [SONNET, OPUS, LUNA], authedProviders: ["anthropic", "openai"] });

test("resolves the default model as normal", () => {
	const target = resolveNormalTarget({
		lookup: CATALOG,
		defaultProvider: "anthropic",
		defaultModelId: "claude-sonnet-4-5",
	});

	expect(target).toEqual({ model: SONNET, source: "default", fellFromSpec: false });
});

// spec "dual-model-routing / normal の対象": `models.normal` が既定モデルより先に来る。`provider/id` と
// 素の id の Both 形、および設定済みだが使えない場合の落ち方をここで pins する。
test("resolves the configured normal target", () => {
	expect(
		resolveNormalTarget({
			lookup: CATALOG,
			spec: { provider: "openai", modelId: "gpt-5.6-luna" },
			defaultProvider: "anthropic",
			defaultModelId: "claude-sonnet-4-5",
		}),
	).toEqual({ model: LUNA, source: "spec", fellFromSpec: false });

	// A bare id resolves against the default provider, the same way a strong target does.
	expect(
		resolveNormalTarget({
			lookup: CATALOG,
			spec: { modelId: "gpt-5.6-luna" },
			defaultProvider: "openai",
			defaultModelId: "claude-sonnet-4-5",
		}),
	).toEqual({ model: LUNA, source: "spec", fellFromSpec: false });

	// A configured target pi cannot answer with is unusable rather than absent: the default model takes
	// the request and reports that it did not come from the setting.
	expect(
		resolveNormalTarget({
			lookup: CATALOG,
			spec: { provider: "google", modelId: "gemini" },
			defaultProvider: "anthropic",
			defaultModelId: "claude-sonnet-4-5",
		}),
	).toEqual({ model: SONNET, source: "default", fellFromSpec: true });

	// The routing entry itself is never a target, so a setting that names it falls through.
	const withAuto = fakeLookup({ available: [AUTO, SONNET], authedProviders: ["anthropic", "spirits"] });
	expect(
		resolveNormalTarget({
			lookup: withAuto,
			spec: { provider: "spirits", modelId: "auto" },
			defaultProvider: "anthropic",
			defaultModelId: "claude-sonnet-4-5",
		}),
	).toEqual({ model: SONNET, source: "default", fellFromSpec: true });
});

test("falls back to the previous model when the default is unresolvable", () => {
	const target = resolveNormalTarget({
		lookup: CATALOG,
		defaultProvider: "anthropic",
		defaultModelId: "claude-haiku-4-5",
		previous: { model: LUNA },
	});

	expect(target).toEqual({ model: LUNA, source: "previous", fellFromSpec: false });
});

test("skips a virtual default and falls back to the previous model", () => {
	const catalog = fakeLookup({ available: [AUTO, SONNET], authedProviders: ["anthropic", "spirits"] });

	const target = resolveNormalTarget({
		lookup: catalog,
		defaultProvider: "spirits",
		defaultModelId: "auto",
		previous: { model: SONNET },
	});

	expect(target).toEqual({ model: SONNET, source: "previous", fellFromSpec: false });
	// Without a previous response there is nothing physical left to route to.
	expect(
		resolveNormalTarget({ lookup: catalog, defaultProvider: "spirits", defaultModelId: "auto" }),
	).toBeUndefined();
});

test("leaves normal unresolved without a default or a previous model", () => {
	expect(resolveNormalTarget({ lookup: CATALOG })).toBeUndefined();
	expect(resolveNormalTarget({ lookup: CATALOG, defaultProvider: "anthropic" })).toBeUndefined();
	expect(resolveNormalTarget({ lookup: CATALOG, defaultModelId: "claude-sonnet-4-5" })).toBeUndefined();
	// A default that is not in the catalog is as good as unset when there is no previous response.
	expect(resolveNormalTarget({ lookup: CATALOG, defaultProvider: "google", defaultModelId: "gemini" })).toBeUndefined();
});

test("resolves a bare strong id against the default provider", () => {
	expect(resolveStrongTarget({ lookup: CATALOG, spec: { modelId: "claude-opus-4-7" }, defaultProvider: "anthropic" })).toBe(
		OPUS,
	);
	expect(resolveStrongTarget({ lookup: CATALOG, spec: { provider: "openai", modelId: "gpt-5.6-luna" } })).toBe(LUNA);
	// The spec's provider wins, so the same id under another provider is not a match.
	expect(
		resolveStrongTarget({ lookup: CATALOG, spec: { provider: "openai", modelId: "claude-opus-4-7" } }),
	).toBeUndefined();
	// A bare id with no default provider has nothing to resolve against.
	expect(resolveStrongTarget({ lookup: CATALOG, spec: { modelId: "claude-opus-4-7" } })).toBeUndefined();
});

test("leaves strong unresolved when it names a virtual model", () => {
	const catalog = fakeLookup({ available: [AUTO, OPUS], authedProviders: ["anthropic", "spirits"] });

	expect(resolveStrongTarget({ lookup: catalog, spec: { provider: "spirits", modelId: "auto" } })).toBeUndefined();
	// A bare id reaches the same virtual entry through the default provider.
	expect(resolveStrongTarget({ lookup: catalog, spec: { modelId: "auto" }, defaultProvider: "spirits" })).toBeUndefined();
});

test("leaves strong unresolved when the provider has no credentials", () => {
	const noCredentials = fakeLookup({ available: [OPUS] });

	expect(resolveStrongTarget({ lookup: noCredentials, spec: { provider: "anthropic", modelId: "claude-opus-4-7" } })).toBeUndefined();
	// Not being in the catalog is unresolved even when the provider is configured.
	expect(
		resolveStrongTarget({
			lookup: fakeLookup({ available: [SONNET], authedProviders: ["anthropic"] }),
			spec: { provider: "anthropic", modelId: "claude-opus-4-7" },
		}),
	).toBeUndefined();
});

// ---------------------------------------------------------------------------
// The two-file overlay (design Decision 2 of `add-project-role-settings`)
// ---------------------------------------------------------------------------

// spec scenario "項目単位でユーザー設定を継承する": the overlay is item by item, so a project that
// sets one item inherits the user's value for every other one, and the provenance says which file
// each effective item came from.
test("the overlay inherits the user's items item by item", () => {
	const layered = readLayeredRoleSettings({
		user: { models: { thinking: { normal: "high" }, strong: "anthropic/claude-opus-4-7" } },
		project: { models: { normal: "openai/gpt-5.6-luna" } },
	});

	expect(layered.settings.normal).toEqual({ provider: "openai", modelId: "gpt-5.6-luna" });
	expect(layered.provenance.normal).toBe("project");
	// The thinking level the project says nothing about is the user's.
	expect(layered.settings.thinking).toEqual({ normal: "high" });
	expect(layered.provenance.thinking?.normal).toBe("user");
	expect(layered.settings.strong).toEqual({ provider: "anthropic", modelId: "claude-opus-4-7" });
	expect(layered.provenance.strong).toBe("user");
	// And the overlaid items resolve through the router's own resolvers.
	expect(resolveNormalTarget({ lookup: CATALOG, spec: layered.settings.normal })).toEqual({
		model: LUNA,
		source: "spec",
		fellFromSpec: false,
	});
});

// spec scenario "プロジェクト設定が未承認ならユーザー設定から読む": an unapproved project file is
// absent from the overlay's inputs, and every item reads from the user file alone.
test("an unapproved project file takes no part in the overlay", () => {
	const layered = readLayeredRoleSettings({
		user: { models: { role: "normal", normal: "openai/gpt-5.6-luna" } },
		// The project content is there on disk but unapproved: the reader hands it over as undefined.
		project: undefined,
	});

	expect(layered.settings.defaultRole).toBe("normal");
	expect(layered.provenance.role).toBe("user");
	expect(layered.settings.strong).toBeUndefined();
});

// spec scenario "プロジェクトの不正な値はユーザー設定に寄せられる": a project value that does not
// read leaves its own item unset, the user's value answers it, and the diagnostics report the
// project's bad value apart from the user's file.
test("an unreadable project value falls to the user's, with scoped diagnostics", () => {
	const layered = readLayeredRoleSettings({
		user: { models: { strong: "anthropic/claude-opus-4-7" } },
		project: { models: { strong: 42 } },
	});

	expect(layered.settings.strong).toEqual({ provider: "anthropic", modelId: "claude-opus-4-7" });
	expect(layered.provenance.strong).toBe("user");

	// The project's unreadable value is reported with its scope, and the user's readable one is not.
	const ignored = readIgnoredSettings({
		user: { state: "content", content: { models: { strong: "anthropic/claude-opus-4-7" } } },
		project: { state: "content", content: { models: { strong: 42 } } },
	});
	expect(ignored).toEqual([{ path: "models.strong", reason: "not a provider/id or model id", scope: "project" }]);
});

// spec scenario "pi の models 配下は読まない": the overlay reads only the two files it is handed.
// A trusted project's `.pi/settings.json` content is not an input, so a value that lives only there
// reaches no item — the reader never puts it in `project`, and nothing else can slip it in either.
test("the overlay reads nothing but its two files", () => {
	// The `.pi`-shaped content below is what a merged `pi.getSettings()` would carry; it is not an input
	// to the overlay, and the resolved view must not show it.
	const piMerge = { models: { role: "strong", strong: "anthropic/claude-opus-4-7" } };
	const layered = readLayeredRoleSettings({ user: {}, project: undefined });
	void piMerge;

	expect(layered.settings.defaultRole).toBeUndefined();
	expect(layered.settings.strong).toBeUndefined();
	expect(layered.provenance).toEqual({});
});

// The two scopes' diagnostics stand apart: the same key wrong in both files is reported twice, once
// per file, because the fix lives in each file that holds it.
test("scoped diagnostics report the same key wrong in both files", () => {
	const ignored = readIgnoredSettings({
		user: { state: "content", content: { models: { strong: 42, role: "banana" } } },
		project: { state: "content", content: { models: { strong: true } } },
	});

	// The project is scanned first, and inside one file the readers' order is the scan's order.
	expect(ignored).toEqual([
		{ path: "models.strong", reason: "not a provider/id or model id", scope: "project" },
		{ path: "models.role", reason: "not a role name", scope: "user" },
		{ path: "models.strong", reason: "not a provider/id or model id", scope: "user" },
	]);
});

// ---------------------------------------------------------------------------
// The reader over two real files (W-1 of `add-project-role-settings`, d-verify1)
// ---------------------------------------------------------------------------

const tempDirs: string[] = [];
afterAll(() => {
	for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

/** A reader over isolated user and project files, the way the entry composes them. */
function layeredReader(options: {
	user?: Record<string, unknown>;
	project?: Record<string, unknown>;
	/** Pi's effective settings: the merged object the entry never reads `models.*` from. */
	pi?: Record<string, unknown>;
}): { reader: ReturnType<typeof createRoleSettingsReader>; cwd: string; projectPath: string; approvalsPath: string } {
	const dir = mkdtempSync(join(tmpdir(), "spirits-resolve-layered-"));
	tempDirs.push(dir);
	const cwd = join(dir, "work");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	const userPath = join(dir, "user-settings.json");
	const approvalsPath = join(dir, "role-approvals.json");
	if (options.user !== undefined) writeFileSync(userPath, JSON.stringify(options.user), "utf8");
	if (options.project !== undefined) writeFileSync(projectSettingsPath(cwd), JSON.stringify(options.project), "utf8");
	const reader = createRoleSettingsReader({
		getPiSettings: () => options.pi ?? {},
		cwd: () => cwd,
		userPath: () => userPath,
		approvalsPath,
	});
	return { reader, cwd, projectPath: projectSettingsPath(cwd), approvalsPath };
}

// W-1 "既定ロールの優先": the approved project file's default role answers over the user's, and
// neither the unapproved nor the expired project file does.
test("the reader resolves the default role project over user once approved", () => {
	const { reader, cwd, projectPath, approvalsPath } = layeredReader({
		user: { models: { role: "normal" } },
		project: { models: { role: "strong" } },
	});

	// Unapproved: the user's default role answers.
	expect(reader.readRouting().defaultRole).toBe("normal");

	approveRoleSettings({ cwd, content: readProjectContent(projectPath), approvalsPath });
	expect(reader.readRouting().defaultRole).toBe("strong");

	// The file changes: the approval no longer covers it, and the user's answers again.
	writeFileSync(projectPath, JSON.stringify({ models: { role: "strong", normal: "compat-fake/fake-strong" } }), "utf8");
	expect(reader.readRouting().defaultRole).toBe("normal");
});

// W-1 "`.pi` 無視": the `.pi`-shaped merge Pi hands out carries `models.*`, and the reader never lets
// them reach resolution: only the two files it reads answer, whatever `pi.getSettings()` merges. Pi's
// own keys still come through, the one thing Pi owns.
test("the reader does not resolve models.* from Pi's merged settings", () => {
	const { reader } = layeredReader({
		user: {},
		pi: {
			models: { role: "strong", strong: "anthropic/claude-opus-4-7" },
			defaultProvider: "anthropic",
			defaultModel: "claude-sonnet-4-5",
		},
	});

	const settings = reader.readRouting();
	expect(settings.defaultRole).toBeUndefined();
	expect(settings.strong).toBeUndefined();
	expect(settings.defaultProvider).toBe("anthropic");
	expect(settings.defaultModelId).toBe("claude-sonnet-4-5");
});
