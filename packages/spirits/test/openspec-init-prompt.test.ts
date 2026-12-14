/**
 * Tests for the one-time OpenSpec setup offer.
 *
 * Every case hands in its own process runner and its own dialog, so no test runs a real `openspec` and none
 * waits on a real person (tasks 4.2). The canned CLI answers are the missing-root listing and an `init`
 * result; the dialogs answer yes, no, nothing, or throw.
 */

import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { asExtensionApi } from "./host/fake-pi.ts";
import { answersNoRoot, registerOpenspecInitPrompt, type OpenspecProcess } from "../src/harness/openspec/init-prompt.ts";
import { OPENSPEC_INIT_QUESTION, OPENSPEC_TELEMETRY_ENV } from "../src/constants.ts";

/** The staging directory every scenario writes its project, home, and agent directory into. */
let stage = "";

beforeEach(async () => {
	stage = await mkdtemp(join(tmpdir(), "spirits-openspec-init-"));
});

afterAll(async () => {
	await rm(stage, { recursive: true, force: true });
});

/** What a scenario answers. `silence` is a dialog that never replies and must not hang the start. */
type Dialog = "yes" | "no" | "silence" | "throws" | "none";

interface SceneOptions {
	/** The answer of the dialog, or `none` for a host with no `confirm` on its surface. */
	dialog?: Dialog;
	/** What each CLI call answers. Defaults to "no root here" for every call. */
	answer?: (args: readonly string[]) => OpenspecProcess;
	/** Whether OpenSpec is installed, as the shared detection found it. */
	detected?: boolean;
	/** The project directory the session runs in. */
	cwd?: string;
	/** The home directory the shared skill location hangs under. */
	home?: string;
	/** The agent directory holding the refusal record. */
	agentDir?: string;
	/** The run mode the context reports. */
	mode?: string;
	/** Fire more than one start on this load, to show the offer is asked once. */
	starts?: number;
}

/** A staged project holding the given relative paths (a trailing `/` makes a directory). */
async function project(entries: readonly string[] = []): Promise<string> {
	const dir = await mkdtemp(join(stage, "project-"));
	for (const entry of entries) {
		const target = join(dir, entry);
		if (entry.endsWith("/")) {
			await mkdir(target, { recursive: true });
			continue;
		}
		await mkdir(join(target, ".."), { recursive: true });
		await writeFile(target, "leftover\n", "utf8");
	}
	return dir;
}

/** A staged home whose `.agents/skills` already holds a skill another product put there. */
async function homeWithSkills(): Promise<string> {
	const home = await mkdtemp(join(stage, "home-"));
	const dir = join(home, ".agents", "skills");
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, "a-skill.md"), "a skill another product put here\n", "utf8");
	return home;
}

/**
 * The canned answer for a `list --json` call.
 *
 * A missing root comes back as a non-zero exit carrying the machine-readable reason, which is how both
 * CLIs this change was measured against answer (F-9); a present root exits 0.
 */
function listing(hasRoot: boolean): OpenspecProcess {
	const stdout = JSON.stringify(hasRoot ? { root: { path: "/x" }, status: [] } : { root: null, status: [{ code: "no_openspec_root" }] });
	return hasRoot ? { kind: "output", stdout, stderr: "" } : { kind: "exit", code: 1, stdout, stderr: "" };
}

/** The canned answer for `init`. */
function initDone(message = "OpenSpec を初期化しました"): OpenspecProcess {
	return { kind: "output", stdout: message, stderr: "" };
}

/** One scenario: what the CLI and the dialog answered, and what the session saw. */
interface Scene {
	/** Each started process, as `name <args>`. */
	readonly calls: readonly string[];
	/** The environment of each started process, in the same order. */
	readonly childEnvs: readonly (Record<string, string | undefined> | undefined)[];
	/** The notices the session was given. */
	readonly notices: readonly string[];
	/** The questions the dialog was opened with. */
	readonly asks: readonly string[];
}

/** Wire one scenario and fire its handler at a start (or `starts` starts on the same load). */
async function run(options: SceneOptions & { reason?: string } = {}): Promise<Scene> {
	const calls: string[] = [];
	const childEnvs: (Record<string, string | undefined> | undefined)[] = [];
	const notices: string[] = [];
	const asks: string[] = [];

	const handlers: Array<(event: unknown, ctx: unknown) => Promise<void>> = [];
	registerOpenspecInitPrompt(
		{
			on: (_event: string, handler: (e: never, c: never) => Promise<void>) => {
				handlers.push(handler as (event: unknown, ctx: unknown) => Promise<void>);
			},
			registerCommand: () => {},
		} as unknown as ExtensionAPI,
		{
			agentDir: options.agentDir ?? join(stage, "agent"),
			detected: async () => options.detected ?? true,
			cwd: () => options.cwd ?? join(stage, "project"),
			home: options.home ?? join(stage, "home"),
			timeoutMs: 50,
			confirmTimeoutMs: 25,
			run: async (args, runOptions) => {
				calls.push(args.join(" "));
				childEnvs.push(runOptions.env);
				return options.answer ? options.answer(args) : listing(false);
			},
		},
	);

	const confirm = (): Promise<boolean | undefined> => {
		if (options.dialog === "silence") return new Promise<undefined>(() => {});
		if (options.dialog === "throws") throw new Error("no dialog on this host");
		return Promise.resolve(options.dialog !== "no");
	};
	const ui: Record<string, unknown> = {
		notify: (message: string) => {
			notices.push(message);
		},
		close: () => {},
	};
	if (options.dialog !== "none") {
		ui.confirm = (_title: string, message: string) => {
			asks.push(message);
			return confirm();
		};
	}

	const ctx = { mode: options.mode ?? "tui", ui } as unknown as ExtensionContext;
	for (let start = 0; start < (options.starts ?? 1); start += 1) {
		for (const handler of handlers) await handler({ reason: options.reason ?? "startup" }, ctx);
	}

	return { calls, childEnvs, notices, asks };
}

describe("the offer asks only where it should", () => {
	test("a directory with no root is asked, in the words the change records", async () => {
		const scene = await run({ dialog: "yes" });
		expect(scene.asks).toEqual([OPENSPEC_INIT_QUESTION]);
		expect(scene.calls[0]).toBe("list --json");
		expect(scene.calls[1]?.startsWith("init ")).toBe(true);
	});

	test("the question states what is written where, before consent", async () => {
		const scene = await run({ dialog: "yes" });
		expect(scene.asks[0]).toContain("~/.agents/skills");
		expect(scene.asks[0]).toContain("openspec init --scope global --tools pi");
	});

	test("the consent puts the telemetry switch on the child only", async () => {
		const scene = await run({ dialog: "yes" });
		const init = scene.calls.findIndex((call) => call.startsWith("init"));
		expect(scene.childEnvs[init]?.[OPENSPEC_TELEMETRY_ENV]).toBe("0");
		expect(process.env[OPENSPEC_TELEMETRY_ENV]).toBeUndefined();
	});

	test("a directory that already has a root is never asked", async () => {
		const scene = await run({ dialog: "yes", answer: () => listing(true) });
		expect(scene.asks).toHaveLength(0);
		expect(scene.calls).toHaveLength(1);
	});

	test("no OpenSpec, no question and no CLI call at all", async () => {
		const scene = await run({ dialog: "yes", detected: false });
		expect(scene.asks).toHaveLength(0);
		expect(scene.calls).toHaveLength(0);
	});

	test("a start that is not the opening of a conversation asks nothing", async () => {
		const scene = await run({ dialog: "yes", reason: "resume" });
		expect(scene.asks).toHaveLength(0);
		expect(scene.calls).toHaveLength(0);
	});

	test("a run whose host runs no conversation asks nothing", async () => {
		const scene = await run({ dialog: "yes", mode: "rpc" });
		expect(scene.asks).toHaveLength(0);
		expect(scene.calls).toHaveLength(0);
	});

	test("a host with no confirm on its surface asks nothing and stays silent", async () => {
		const scene = await run({ dialog: "none" });
		expect(scene.asks).toHaveLength(0);
		expect(scene.notices).toHaveLength(0);
	});

});

describe("the offer runs nothing where existing files are at stake", () => {
	test("a project holding generated prompts is left alone, with the manual path shown", async () => {
		const cwd = await project([".pi/prompts/opsx-propose.md"]);
		const scene = await run({ dialog: "yes", cwd });
		expect(scene.calls).toHaveLength(1);
		expect(scene.notices.join("\n")).toContain("openspec init --scope global --tools pi");
	});

	// The migrate step of the CLI writes into the project's shared skill tree and into another product's
	// skills, so either one is an existing file that would not survive an `init` (F-12).
	test("a project holding shared or foreign skills is left alone, with the manual path shown", async () => {
		for (const entry of [".agents/skills/a-skill/SKILL.md", ".claude/skills/openspec-propose"]) {
			const cwd = await project([entry]);
			const scene = await run({ dialog: "yes", cwd });
			expect(scene.calls).toHaveLength(1);
			expect(scene.notices.join("\n")).toContain("openspec init --scope global --tools pi");
		}
	});

	// A directory this check cannot read is not an empty one: the offer cannot claim the files would stay.
	test("a protection directory it cannot read stops the run", async () => {
		const cwd = await project();
		await writeFile(join(cwd, ".pi"), "not a directory\n", "utf8");
		const scene = await run({ dialog: "yes", cwd });
		expect(scene.calls).toHaveLength(1);
		expect(scene.notices.join("\n")).toContain("could not be read");
	});

	test("a shared skill directory that already holds skills is not written into", async () => {
		const scene = await run({ dialog: "yes", home: await homeWithSkills() });
		expect(scene.calls).toHaveLength(1);
	});

	// The global install prunes the names it recognises from the folders of the agent products it counts,
	// so a skill already sitting in one of them is an existing file that would not survive an `init` (F-12).
	test("a machine-wide skill folder of another agent product is left alone", async () => {
		const home = await mkdtemp(join(stage, "home-"));
		const dir = join(home, ".gemini", "config", "skills", "openspec-ff-change");
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "SKILL.md"), "a dedicated install of the same skill\n", "utf8");
		const scene = await run({ dialog: "yes", home });
		expect(scene.calls).toHaveLength(1);
		expect(scene.notices.join("\n")).toContain("openspec init --scope global --tools pi");
	});

	// The ancestor walk happens before the dialog opens: a tree that is already set up is not asked about at
	// all, which is what the spec's "ルートがあるプロジェクトでは聞かない" case says.
	test("a root in an ancestor of the session directory is not asked about at all", async () => {
		const parent = await project(["nested/workspace/", "openspec/"]);
		const scene = await run({ dialog: "yes", cwd: join(parent, "nested/workspace") });
		expect(scene.calls).toHaveLength(0);
		expect(scene.asks).toHaveLength(0);
		expect(scene.notices).toHaveLength(0);
	});

	test("a project with nothing in it is asked about and then set up", async () => {
		const scene = await run({ dialog: "yes", answer: (args) => (args[0] === "list" ? listing(false) : initDone()) });
		expect(scene.calls.filter((call) => call.startsWith("init"))).toHaveLength(1);
	});
});

describe("the answer is remembered per directory", () => {
	test("a refusal is recorded, silences that directory, and leaves others alone", async () => {
		const agentDir = await mkdtemp(join(stage, "agent-"));
		const here = await project();
		const there = await project();

		const refused = await run({ dialog: "no", agentDir, cwd: here });
		expect(refused.calls).toHaveLength(1);
		const record = JSON.parse(await readFile(join(agentDir, "openspec-bootstrap.json"), "utf8")) as { refused: string[] };
		expect(record.refused).toHaveLength(1);

		// The same directory again: the record answers, so no dialog and no CLI call.
		// The listing still runs; the record answers before any dialog could open.
		const again = await run({ dialog: "yes", agentDir, cwd: here });
		expect(again.asks).toHaveLength(0);
		expect(again.calls.filter((call) => call.startsWith("init"))).toHaveLength(0);

		const other = await run({ dialog: "yes", agentDir, cwd: there });
		expect(other.asks).toEqual([OPENSPEC_INIT_QUESTION]);
	});

	test("an unanswered dialog counts as no and is recorded", async () => {
		const agentDir = await mkdtemp(join(stage, "agent-"));
		await run({ dialog: "silence", agentDir });
		const record = JSON.parse(await readFile(join(agentDir, "openspec-bootstrap.json"), "utf8")) as { refused: string[] };
		expect(record.refused).toHaveLength(1);
	});

	test("a record that cannot be read is no record, not a failure", async () => {
		const agentDir = await mkdtemp(join(stage, "agent-"));
		await writeFile(join(agentDir, "openspec-bootstrap.json"), "{ not json", "utf8");
		const scene = await run({ dialog: "yes", agentDir });
		expect(scene.asks).toEqual([OPENSPEC_INIT_QUESTION]);
	});

	test("one load asks once, whatever the number of starts", async () => {
		const scene = await run({ dialog: "yes", starts: 3 });
		expect(scene.asks).toHaveLength(1);
	});
});

describe("the outcome is reported once, never retried", () => {
	test("a successful init names the OpenSpec profile command and the reload action", async () => {
		const scene = await run({
			dialog: "yes",
			answer: (args) => (args[0] === "list" ? listing(false) : initDone("initialized in \u001b[31m/some/path\u0007")),
		});
		const notice = scene.notices.join("\n");
		expect(notice).toContain("openspec config profile");
		expect(notice).toContain("/reload");
		// The CLI's own words passed the notice through the display escape, on the branch that succeeded too
		// (spec / 通知は制御文字を防ぐ).
		expect(notice).not.toContain("\u001b[31m");
		expect(notice).toContain("\\x1b[31m");
	});

	test("a non-zero exit is a failure, said once with no retry", async () => {
		const scene = await run({
			dialog: "yes",
			answer: (args) => (args[0] === "list" ? listing(false) : { kind: "exit", code: 1, stdout: "", stderr: "error: unknown option '--scope'" }),
		});
		expect(scene.calls.filter((call) => call.startsWith("init"))).toHaveLength(1);
		expect(scene.notices).toHaveLength(1);
		expect(scene.notices[0]).toContain("failed");
	});

	test("a zero exit that reports a skipped skill reads as a failure too", async () => {
		const scene = await run({
			dialog: "yes",
			answer: (args) => (args[0] === "list" ? listing(false) : initDone("skills: スキップしました 2 件")),
		});
		expect(scene.notices.join("\n")).toContain("failed");
		expect(scene.notices.join("\n")).not.toContain("openspec config profile");
	});

	test("a listing that times out never reaches a dialog", async () => {
		const scene = await run({ dialog: "yes", answer: () => ({ kind: "timeout" }) });
		expect(scene.asks).toHaveLength(0);
		expect(scene.calls).toHaveLength(1);
	});

	test("an init that times out is reported once, in the words of a timeout", async () => {
		const scene = await run({ dialog: "yes", answer: (args) => (args[0] === "list" ? listing(false) : { kind: "timeout" }) });
		expect(scene.notices.join("\n")).toContain("did not answer");
	});

	test("a CLI that cannot be started is reported once, in the words of an unavailable tool", async () => {
		const scene = await run({ dialog: "yes", answer: (args) => (args[0] === "list" ? listing(false) : { kind: "unavailable" }) });
		expect(scene.notices.join("\n")).toContain("could not be executed");
	});
});

describe("the no-root judgement", () => {
	// The real CLI prints this answer and exits 1, so the exit code is not what the judgement reads (F-9).
	test("only a null root with the missing-root code counts", () => {
		const answer = (stdout: string): OpenspecProcess => ({ kind: "exit", code: 1, stdout, stderr: "" });
		expect(answersNoRoot(answer(JSON.stringify({ root: null, status: [{ code: "no_openspec_root" }] })))).toBe(true);
		expect(answersNoRoot({ kind: "output", stdout: JSON.stringify({ root: { path: "/x" }, status: [] }), stderr: "" })).toBe(false);
		expect(answersNoRoot(answer(JSON.stringify({ root: { path: "/x" }, status: [{ code: "no_openspec_root" }] })))).toBe(false);
		expect(answersNoRoot(answer(JSON.stringify({ root: null, status: [] })))).toBe(false);
		expect(answersNoRoot(answer("Usage: openspec list [options] [path]"))).toBe(false);
		// A call that never answered has no verdict at all.
		expect(answersNoRoot({ kind: "timeout" })).toBe(false);
		expect(answersNoRoot({ kind: "unavailable" })).toBe(false);
	});
});
