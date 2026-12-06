/**
 * The step window around the save tool, and the pin it carries.
 *
 * The routing layer owns the step; this file registers after it, so the assertions here are exactly
 * the ordering the verify header claims: the `input` handler reads the step the routing just
 * updated, `agent_settled` sees a closed step for the non-continuing deep verification (abort
 * included), and the continuing `opsx-verify` stays open (spec `verification-report-saving` /
 * 検証ステップのあいだだけ保存手段を有効にする).
 */

import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { TOOL_NAME_VERIFY_REPORT_SAVE, VERIFY_REPORT_UNPINNED_NOTICE, VERIFY_TARGET_PROMPT_SECTION } from "../src/constants.ts";
import { parseCommandInput } from "../src/routing/phase.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerVerifyReportSaving } from "../src/verify/register.ts";
import type { ChangeNameList, ChangeRootResolver } from "../src/verify/change-root.ts";
import { asExtensionApi, erasedToolContext, fakeBeforeAgentStartEvent, fakeModel, fakeSystemPromptOptions, slashCommandInfo } from "./host/fake-pi.ts";
import { AUTO_SELECTION, FakePi, fakeCatalog, makeInputEvent, makeRequest, makeSettledEvent } from "./routing/fake-pi.ts";

interface Setup {
	pi: FakePi;
	dir: string;
	ctx: ExtensionContext;
	/** The mode this session runs in; the tool's failure display branches on it. */
	mode: "tui" | "rpc" | "print" | "json";
	notices: string[];
	stderrLines: string[];
	/** The registered save tool, driven the way the host would. */
	saveTool: FakePi["tools"][number];
	/** Route one request so the step counts as resolved, the way a real run does. */
	resolved(): void;
}

async function setup(
	mode: "tui" | "rpc" | "print" | "json" = "tui",
	overrides: {
		resolveChangeRoot?: ChangeRootResolver;
		listChangeNames?: (storeId: string | undefined) => Promise<ChangeNameList>;
	} = {},
): Promise<Setup & { dispose(): Promise<void> }> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-register-"));
	const pi = new FakePi();
	const routing = registerDualModelRouting(asExtensionApi(pi));
	const stderrLines: string[] = [];
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: routing.phase,
		// Several changes by default: an omitted name then asks instead of auto-selecting, which is
		// the state most of these cases drive (the auto-select cases override the list).
		listChangeNames: overrides.listChangeNames ?? (async () => ({ kind: "ok", names: ["alpha", "beta"] })),
		resolveChangeRoot: overrides.resolveChangeRoot ?? (async () => ({ kind: "ok", changeRoot: dir })),
		writeStderr: (line) => void stderrLines.push(line),
	});
	// The starters have to be commands pi would really expand (routing phase, design Decision 9).
	pi.slashCommands = [
		slashCommandInfo("opsx-verify", "prompt"),
		slashCommandInfo("skill:sprt-opsx-verify-deep", "skill"),
		slashCommandInfo("opsx-apply", "prompt"),
	];
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const catalog = fakeCatalog({
		mode,
		available: [fakeModel("anthropic", "claude-sonnet-4-5")],
		authedProviders: ["anthropic"],
		model: AUTO_SELECTION,
	});
	const saveTool = pi.tools.find((tool) => tool.name === TOOL_NAME_VERIFY_REPORT_SAVE);
	if (!saveTool) throw new Error("the verify layer did not register its tool");
	return {
		pi,
		dir,
		ctx: catalog.ctx,
		mode,
		notices: catalog.notices,
		stderrLines,
		saveTool,
		/** Stand for the run's request having really resolved, the way the route records it. */
		resolved: () => void pi.route()(makeRequest(), catalog.ctx),
		dispose: async () => void (await rm(dir, { recursive: true, force: true })),
	};
}

/** One run's `before_agent_start`, fired against this session and read back after the handlers ran. */
async function runStarted(setup: Setup): Promise<string | undefined> {
	const event = fakeBeforeAgentStartEvent({ systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }) });
	await setup.pi.fire("before_agent_start", event, setup.ctx);
	return event.systemPromptOptions.sections[VERIFY_TARGET_PROMPT_SECTION];
}

/** Save through the registered tool, the way the model's call reaches it. */
async function saveThrough(setup: Setup, body: string) {
	return await setup.saveTool.execute(
		"call-0",
		{ body },
		undefined,
		undefined,
		erasedToolContext(setup.saveTool, { mode: setup.mode }),
	);
}

test("the starter opens the window and its argument pins the target", async () => {
	const s = await setup();
	try {
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		// The pinned target is what the save writes under; an unpinned save would refuse.
		const result = await saveThrough(s, "report body");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("report body");
	} finally {
		await s.dispose();
	}
});

for (const [starter, filename] of [
	["/opsx-verify", "verify1.md"],
	["/skill:sprt-opsx-verify-deep", "d-verify1.md"],
] as const) {
	test(`reopening with ${starter} announces the unpinned close once and saves the new report`, async () => {
		const targets: string[] = [];
		const s = await setup("tui", {
			resolveChangeRoot: async (name) => {
				targets.push(name);
				return { kind: "ok", changeRoot: s.dir };
			},
		});
		try {
			await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
			expect(s.notices).not.toContain(VERIFY_REPORT_UNPINNED_NOTICE);
			await s.pi.fire("input", makeInputEvent(`${starter} beta`), s.ctx);
			expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
			expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
			expect((await saveThrough(s, "replacement report")).isError).toBeUndefined();
			expect(targets).toEqual(["beta"]);
			expect(await Bun.file(join(s.dir, filename)).text()).toBe("replacement report");
			await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
			await s.pi.fire("input", makeInputEvent("/opsx-apply beta"), s.ctx);
			expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
		} finally {
			await s.dispose();
		}
	});
}

test("leaving the workflow closes the window", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("input", makeInputEvent("/opsx-apply alpha"), s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("the deep verification closes its window at settle, abort included", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("the continuing verify keeps its window open across an aborted settle", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		// The answer to the step's question arrives on the next run; the tool has to be visible there.
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("a save keeps the window open for the continuing step", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await saveThrough(s, "first");
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("the window only ever touches this tool's name in the active set", async () => {
	const s = await setup();
	try {
		s.pi.setActiveTools(["other-extension-tool"]);
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect(s.pi.getActiveTools().sort()).toEqual(["other-extension-tool", TOOL_NAME_VERIFY_REPORT_SAVE]);
		await s.pi.fire("input", makeInputEvent("/opsx-apply alpha"), s.ctx);
		expect(s.pi.getActiveTools()).toEqual(["other-extension-tool"]);
	} finally {
		await s.dispose();
	}
});

test("a session start takes the tool back out", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("session_start", { reason: "resume" }, s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("a plain answer pins only when it names a listed change exactly", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		// Unpinned: the save refuses, nothing is written.
		expect((await saveThrough(s, "body")).isError).toBe(true);

		await s.pi.fire("input", makeInputEvent("それ"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);

		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
	} finally {
		await s.dispose();
	}
});

test("a steering input changes neither the window nor the pin", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("input", makeInputEvent("mid-run steer", "steer"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// d-verify1 W-5: the verify layer reads the line through the routing's one split, so "is this a
// command pi expands" and "where is its first argument" can never disagree between the layers.
test("the command line is read once, the routing's way", () => {
	expect(parseCommandInput("/opsx-verify alpha")).toMatchObject({
		commandName: "opsx-verify",
		firstArgument: "alpha",
		rest: "alpha",
	});
	expect(parseCommandInput("/skill:sprt-opsx-verify-deep beta --store s")).toMatchObject({
		commandName: "skill:sprt-opsx-verify-deep",
		firstArgument: "beta",
		rest: "beta --store s",
	});
	expect(parseCommandInput("/opsx-verify")).toMatchObject({ firstArgument: "", rest: "" });
	expect(parseCommandInput("/skill:sprt-opsx-verify-deep")).toMatchObject({ firstArgument: "", rest: "" });
	expect(parseCommandInput("alpha")).toBeUndefined();
	// pi reads a skill name to the first space only: a tab there is nobody's argument boundary, and
	// the name pi would read matches no starter, so no step opens either way.
	expect(parseCommandInput("/skill:foo\tbar")).toMatchObject({ commandName: "skill:foo\tbar", firstArgument: "" });
});

test("a later input naming another change does not move the save destination (d-verify1 C-1)", async () => {
	const dirs: Record<string, string> = {};
	for (const name of ["alpha", "beta"]) dirs[name] = await mkdtemp(join(tmpdir(), `spirits-verify-${name}-`));
	const s = await setup("tui", {
		resolveChangeRoot: async (changeName) => ({ kind: "ok", changeRoot: dirs[changeName]! }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		s.resolved();
		// The user answers a clarification with another listed change's name: the pin is frozen at
		// alpha, so the report still lands in alpha's directory and beta's stays empty.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		const result = await saveThrough(s, "alpha's report");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(dirs.alpha!, "verify1.md")).text()).toBe("alpha's report");
		expect(await readdir(dirs.beta!)).toEqual([]);
	} finally {
		await s.dispose();
		for (const dir of Object.values(dirs)) await rm(dir, { recursive: true, force: true });
	}
});

test("the opening line's --store reaches the resolver; a bare answer carries none (d-verify1 W-1)", async () => {
	const seen: Array<{ changeName: string; storeId: string | undefined }> = [];
	const s = await setup("tui", {
		resolveChangeRoot: async (changeName, storeId) => {
			seen.push({ changeName, storeId });
			return { kind: "ok", changeRoot: s.dir };
		},
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha --store s1"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "alpha", storeId: "s1" }]);

		// A clarification answer names the change but carries no store: the resolver is asked to
		// resolve nearest, and the flag form `--store=s2` travels the same way as the spaced form.
		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		s.resolved();
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "beta", storeId: undefined }]);

		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta --store=s2"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "beta", storeId: "s2" }]);

		// d-verify2 C-1: an opening line that carries the store but no change name — the answer
		// names it, and the resolution must still go through the opening line's store.
		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		s.resolved();
		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "alpha", storeId: "s1" }]);
	} finally {
		await s.dispose();
	}
});

// d-verify3 C-1: the product wiring reads the pin's name list through the same store the save
// resolves against. A change that lives only in the named store pins; a change the store does not
// have stays un-pinned instead of pinning against a different change set. The store holds several
// changes so the opening line's omitted name asks instead of auto-selecting (the auto-select
// boundaries are their own cases below).
test("pinning and saving read the same store (d-verify3 C-1)", async () => {
	const listedStores: Array<string | undefined> = [];
	const resolved: Array<{ changeName: string; storeId: string | undefined }> = [];
	const s = await setup("tui", {
		listChangeNames: async (storeId) => {
			listedStores.push(storeId);
			// The store holds `in-store` (and a twin); the nearest root holds `local-only`.
			return storeId === "s1" ? { kind: "ok", names: ["in-store", "in-store-twin"] } : { kind: "ok", names: ["local-only"] };
		},
		resolveChangeRoot: async (changeName, storeId) => {
			resolved.push({ changeName, storeId });
			return storeId === "s1" && changeName === "in-store"
				? { kind: "ok", changeRoot: s.dir }
				: { kind: "error", reason: `no change ${changeName} in ${storeId ?? "the nearest root"}` };
		},
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		s.resolved();

		// A local-only name does not pin while the verification carries a store: the save is refused
		// before anything is written, and nothing reached the resolver.
		await s.pi.fire("input", makeInputEvent("local-only"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		expect(resolved).toEqual([]);

		// The store's own change pins through the same store, and the save resolves against it.
		await s.pi.fire("input", makeInputEvent("in-store"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
		// Every read — the opening line's auto-select included — goes through the store's list.
		expect(listedStores).toEqual(["s1", "s1", "s1"]);
		expect(resolved).toEqual([{ changeName: "in-store", storeId: "s1" }]);
	} finally {
		await s.dispose();
	}
});

// The omitted-name boundaries of the auto-select change (tasks 1.2 and 1.3): one active change
// pins without a confirmation round and the choice is displayed once; several leave the choice to
// the answer; an invalid explicit name does not fall back; a failed read stops without a candidate.

test("an omitted name auto-selects the single active change and displays it once", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		// The target is pinned without a confirmation round: the save writes under it right away.
		const result = await saveThrough(s, "report body");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("report body");
		// The one-time display names the choice; a second input does not repeat it.
		const said = s.notices.filter((line) => line.includes("alpha"));
		expect(said).toHaveLength(1);
		await s.pi.fire("input", makeInputEvent("and now?"), s.ctx);
		expect(s.notices.filter((line) => line.includes("alpha"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("the auto-select display goes to stderr in stdout modes", async () => {
	const s = await setup("print", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify", undefined, "interactive"), s.ctx);
		// stdout's shape does not change: no ui notice, the fact rides stderr like the other notices.
		expect(s.notices).toEqual([]);
		expect(s.stderrLines.filter((line) => line.includes("alpha"))).toHaveLength(1);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 対象が一意に決まらない run では、候補または理由を検証の本体が
// 始まる前に表示し (d-verify1 C-1): the candidates are what the user is shown when spirits did not
// choose, and the verification starts on none of them until an answer names one.
test("an omitted name with several changes shows the candidates and pins nothing", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		// The choice belongs to the answer, not to spirits: the save is refused until one arrives.
		expect((await saveThrough(s, "body")).isError).toBe(true);
		// Both candidates are named once, and no target was chosen for the user.
		const said = s.notices.filter((line) => line.includes("alpha") && line.includes("beta"));
		expect(said).toHaveLength(1);
		expect(s.stderrLines).toEqual([]);
		// The exact answer still pins, the way the clarification always did.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

test("the candidates go to stderr in stdout modes, once", async () => {
	const s = await setup("print");
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify", undefined, "interactive"), s.ctx);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines.filter((line) => line.includes("alpha") && line.includes("beta"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("an invalid explicit name does not fall back to the auto-select", async () => {
	// The list holds one change, but the name was explicit: an unresolvable one stops instead of
	// choosing the single active change (spec 解決できない対象は停止する).
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify nope"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		// d-verify2 C-1: the failure is no longer silent — the reason is told once, below.
		expect(s.notices.filter((line) => line.includes("could not be resolved"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// d-verify2 C-1: an explicit name that does not resolve is told once with its reason, on the same
// notify/stderr branch the omitted name's unresolved outcome uses, and the reason rides the run's
// prompt section — the verification starts knowing the target is not fixed.
test("an invalid explicit name says why once and puts the reason in the run's section", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify nope"), s.ctx);
		const said = s.notices.filter((line) => line.includes("nope"));
		expect(said).toHaveLength(1);
		expect(said[0]).toContain("could not be resolved");
		expect(said[0]).toContain("the change list does not hold the name");
		const section = await runStarted(s);
		expect(section).toContain("nope");
		expect(section).toContain("対象が確定するまで検証の本体を進めない");
	} finally {
		await s.dispose();
	}
});

test("a failed list read on an explicit name says why once", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "error", reason: "the openspec CLI is down" }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		const said = s.notices.filter((line) => line.includes("the openspec CLI is down"));
		expect(said).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// d-verify2 C-6: the names are external output — `openspec list --json` carries directory names
// with control characters as is, and a typed candidate is a line the user pasted. The display
// escapes them; the terminal must not read data as operations.
test("a candidate name with control characters is displayed escaped", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "ok", names: ["al\npha\u001b[31m", "beta"] }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		const said = s.notices.filter((line) => line.includes("which change should this verification target"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\n");
		expect(said[0]).not.toContain("\u001b");
		expect(said[0]).toContain("\\x0a");
		expect(said[0]).toContain("\\x1b");
	} finally {
		await s.dispose();
	}
});

test("an auto-selected name with control characters is displayed escaped", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["al\tpa"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		const said = s.notices.filter((line) => line.includes("auto-selected"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\t");
		expect(said[0]).toContain("\\x09");
	} finally {
		await s.dispose();
	}
});

test("a typed candidate with control characters is escaped in the failure reason", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify al\u001bpha"), s.ctx);
		const said = s.notices.filter((line) => line.includes("could not be resolved"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\u001b");
		expect(said[0]).toContain("\\x1b");
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 解決できない対象は停止する: the reason is shown instead of a
// candidate being substituted, and the run that follows is told nothing was chosen either.
test("a failed change list leaves an omitted name un-pinned and says why once", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "error", reason: "the openspec CLI is down" }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		// The stop: no candidate is substituted, and the save is refused before any write.
		expect((await saveThrough(s, "body")).isError).toBe(true);
		expect(await readdir(s.dir)).toEqual([]);
		const said = s.notices.filter((line) => line.includes("the openspec CLI is down"));
		expect(said).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("a store-only opening line auto-selects inside the store", async () => {
	const seen: Array<string | undefined> = [];
	const s = await setup("tui", {
		listChangeNames: async (storeId) => {
			seen.push(storeId);
			return storeId === "s1" ? { kind: "ok", names: ["in-store"] } : { kind: "ok", names: ["local-only", "local-two"] };
		},
	});
	try {
		// `--store s1` is the first argument pi's split reads, but it is a flag, not a name: the
		// line is a name omission and the choice happens inside the store's change set.
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual(["s1"]);
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
	} finally {
		await s.dispose();
	}
});

// Design Decision 6: the target the opening line decided reaches the verification itself through the
// `before_agent_start` section, and the answer that fixes it replaces the candidates there.
test("the run's prompt carries the target the opening line decided", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		const asked = await runStarted(s);
		expect(asked).toContain("alpha");
		expect(asked).toContain("beta");
		expect(asked).toContain("対象が確定するまで検証の本体を進めない");

		// The answer fixes the target: the next run is told the name instead of the candidates.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		const pinnedSection = await runStarted(s);
		expect(pinnedSection).toContain("beta");
		expect(pinnedSection).toContain("この検証のレポートはその変更を対象とする");
	} finally {
		await s.dispose();
	}
});

test("no verification section outside a verifying step", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		await s.pi.fire("input", makeInputEvent("/opsx-apply"), s.ctx);
		expect(await runStarted(s)).toBeUndefined();
	} finally {
		await s.dispose();
	}
});
