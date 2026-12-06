/**
 * The approval a routing-model selection records.
 *
 * Choosing `spirits/auto` on a terminal is one of the two moments a project's settings get approved:
 * the user asked for the resolution the project file feeds, so the content in front of them is the
 * content they approved (design Decision 4 of `add-project-role-settings`). The other half of the
 * file's cases — the record itself — lives in `role-approvals.test.ts`; the list's close-time
 * approval lives in `managed-role-panel.test.ts`.
 *
 * These cases drive the command surface with the approvals reader replaced by a recorder, so what is
 * under test is which `model_select` events count as the choice and which do not.
 */

import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asExtensionApi, fakeModel } from "./host/fake-pi.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import { COMMAND_SPIRITS_ROLE, ROLE_MODEL_STATUS_KEY, ROLE_STATUS_KEY } from "../src/constants.ts";
import { createRoleSettingsReader } from "../src/commands/role-settings.ts";
import type { RoleSettingsReader } from "../src/commands/role-settings.ts";
import type { RoleSettingsView } from "../src/commands/role-settings.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { fakeCommandContext, FakePi, makeModelSelectEvent } from "./routing/fake-pi.ts";
import type { PiModel } from "../src/types/host.ts";

const PHYSICAL: PiModel = fakeModel("compat-fake", "fake-model", { api: "openai" });
const AUTO: PiModel = fakeModel("spirits", "auto", { api: "pi-virtual" });

/** The view a layered reader answers with: settings enough for a badge, and a project to approve. */
function view(): RoleSettingsView {
	return {
		settings: { defaultProvider: "compat-fake", defaultModelId: "fake-model" },
		provenance: {},
		ignored: [],
		project: { path: "/work/.spirits/settings.json", present: true, approval: { state: "unapproved" } },
	};
}

/** The command surface with the approvals reader recorded instead of run. */
function wire(approve: () => { ok: boolean; reason?: string }) {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	const calls: number[] = [];
	const reader: RoleSettingsReader = {
		readRouting: () => view().settings,
		read: view,
		approve: () => {
			calls.push(1);
			return approve();
		},
	};
	registerManagedCommands(asExtensionApi(pi), { phase: createRoutingPhase(), roleSettings: reader, patchSettings: () => {} });
	return { pi, calls };
}

// spec scenario "spirits/auto の明示的な選択で承認される": `/model` picking the routing model on a
// terminal is the choice, and it records.
test("choosing the routing model on a terminal approves", async () => {
	const { pi, calls } = wire(() => ({ ok: true }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: PHYSICAL });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "set"), ctx.ctx);

	expect(calls).toHaveLength(1);
});

// The cycle shortcut is the same choice by another key: `cycle` records too.
test("cycling to the routing model approves", async () => {
	const { pi, calls } = wire(() => ({ ok: true }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: PHYSICAL });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "cycle"), ctx.ctx);

	expect(calls).toHaveLength(1);
});

// spec requirement "プロジェクトの role 設定の適用には承認が要る": a selection the session took back is
// not a choice. Restores, startup model restores, and branch moves record nothing.
test("a restored selection does not approve", async () => {
	const { pi, calls } = wire(() => ({ ok: true }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: AUTO });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "restore"), ctx.ctx);

	expect(calls).toHaveLength(0);
});

// Choosing a physical model is leaving the resolution, not asking for it: nothing to approve.
test("choosing a physical model does not approve", async () => {
	const { pi, calls } = wire(() => ({ ok: true }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: AUTO });

	await pi.fire("model_select", makeModelSelectEvent(PHYSICAL, AUTO, "set"), ctx.ctx);

	expect(calls).toHaveLength(0);
});

// spec scenario "RPC モードでは承認しない": RPC's `set_model` drives the same event, and a session
// nobody is sitting at makes no choice. print is silent for the same reason.
for (const mode of ["rpc", "print"] as const) {
	test(`a ${mode} selection does not approve`, async () => {
		const { pi, calls } = wire(() => ({ ok: true }));
		const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: PHYSICAL, mode });

		await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "set"), ctx.ctx);

		expect(calls).toHaveLength(0);
	});
}

// spec requirement "承認記録は内容の不一致で上書きされ、読み書き不能のときは未承認": a record that will
// not write is told as unapproved, at the moment it fails.
test("a failed approval record is told as unapproved", async () => {
	const { pi } = wire(() => ({ ok: false, reason: "the approvals file is read-only" }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: PHYSICAL });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "set"), ctx.ctx);

	expect(ctx.notifications.at(-1)?.type).toBe("warning");
	expect(ctx.notices.at(-1)).toContain("project settings were not approved");
	expect(ctx.notices.at(-1)).toContain("the approvals file is read-only");
});

// The badge still follows the selection when the approval records: the two are separate outcomes of
// one event, and neither takes the other down.
test("the badge follows the selection even when the approval fails", async () => {
	const { pi } = wire(() => ({ ok: false, reason: "no" }));
	// The host rebuilds the context it emits with, so the event's context carries the new selection.
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], authedProviders: ["compat-fake"], model: AUTO });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "set"), ctx.ctx);

	expect(ctx.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");
});

// d-verify1 C-4: the approval lands before the badge is drawn, so the line the selection earns shows
// the resolution the approval left — the next request's — and never the state before it. A draw before
// the approval would show `[!]` here: nothing resolved yet, because the project settings the badge
// needs were unapproved a moment ago.
//
// The badge draws from the command's `readSettings`, which the entry wires to the reader's
// `readRouting` (`src/index.ts`); this test wires it the same way (d-verify2 W-1). Without the wiring
// the draw would fall back to `pi.getSettings()`, which holds the default model whether or not the
// approval happened, and the case would pass on draw order alone.
test("the badge after the approval shows the new resolution", async () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	let approved = false;
	const reader: RoleSettingsReader = {
		readRouting: () => (approved ? { defaultProvider: "compat-fake", defaultModelId: "fake-model" } : {}),
		read: view,
		approve: () => {
			approved = true;
			return { ok: true };
		},
	};
	registerManagedCommands(asExtensionApi(pi), {
		phase: createRoutingPhase(),
		readSettings: reader.readRouting,
		roleSettings: reader,
		patchSettings: () => {},
	});
	// The host rebuilds the context it emits with, so the event's context carries the new selection.
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], authedProviders: ["compat-fake"], model: AUTO });

	await pi.fire("model_select", makeModelSelectEvent(AUTO, PHYSICAL, "set"), ctx.ctx);

	expect(ctx.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");
	expect(ctx.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-model");
});

// spec requirement "承認記録は内容の不一致で上書きされ、読み書き不能のときは未承認" on the close path:
// the list's close runs the one callback, and a record that will not write is told as unapproved there
// in the same voice the model selection's refusal uses (d-verify1 W-2).
test("a refused approval record is told as unapproved when the list closes", async () => {
	const { pi, calls } = wire(() => ({ ok: false, reason: "the approvals file is read-only" }));
	const ctx = fakeCommandContext({ available: [AUTO, PHYSICAL], model: AUTO });

	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("", ctx.ctx);

	expect(calls).toHaveLength(1);
	expect(ctx.notifications.at(-1)?.type).toBe("warning");
	expect(ctx.notices.at(-1)).toContain("project settings were not approved");
	expect(ctx.notices.at(-1)).toContain("the approvals file is read-only");
});

// ---------------------------------------------------------------------------
// The one read the approval and the resolution share (d-verify1 C-1)
// ---------------------------------------------------------------------------

const tempDirs: string[] = [];
afterAll(() => {
	for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

// 2 回の読みでファイルが変わっても、解決は承認と照合された内容だけ、または何も使う: the reader reads
// the project file once per call, so the content a resolution uses is exactly the content the approval
// record covered — never a second read's content. Approve C1, change the file to C2, and the next read
// resolves from the user settings alone; a fresh approval lands C2.
test("the resolution uses only the content the approval covered", () => {
	const dir = mkdtempSync(join(tmpdir(), "spirits-approval-reader-"));
	tempDirs.push(dir);
	const cwd = join(dir, "work");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	const projectPath = join(cwd, ".spirits", "settings.json");
	const userPath = join(dir, "user-settings.json");
	writeFileSync(userPath, JSON.stringify({ models: { normal: "compat-fake/fake-model" } }), "utf8");
	writeFileSync(projectPath, JSON.stringify({ models: { strong: "compat-fake/fake-strong" } }), "utf8");
	const reader = createRoleSettingsReader({
		getPiSettings: () => ({}),
		cwd: () => cwd,
		userPath: () => userPath,
		approvalsPath: join(dir, "role-approvals.json"),
	});

	// Unapproved: the project's strong takes no part, and the user's normal answers.
	expect(reader.readRouting().strong).toBeUndefined();
	expect(reader.readRouting().normal).toEqual({ provider: "compat-fake", modelId: "fake-model" });

	expect(reader.approve().ok).toBe(true);
	// Approved: the content the approval covered is the content resolution uses.
	expect(reader.readRouting().strong).toEqual({ provider: "compat-fake", modelId: "fake-strong" });

	// The file changes after the approval. The next read sees different content: neither the old
	// approved content nor the new one takes part — only the user's.
	writeFileSync(projectPath, JSON.stringify({ models: { strong: "compat-fake/fake-model" } }), "utf8");
	const expired = reader.readRouting();
	expect(expired.strong).toBeUndefined();
	expect(expired.normal).toEqual({ provider: "compat-fake", modelId: "fake-model" });

	// A fresh approval lands the new content, and it is what resolution uses from then on.
	expect(reader.approve().ok).toBe(true);
	expect(reader.readRouting().strong).toEqual({ provider: "compat-fake", modelId: "fake-model" });
});