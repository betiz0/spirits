/**
 * The `/spirits-apply` command surface: the line a person types, and what it takes to start a loop.
 *
 * The orchestrator behind the command is exercised in `spirits-apply-run.test.ts`; here the subject is the
 * wiring — that the command exists, that the argument line is cut into a change and its instructions
 * before anything else happens, that a target which cannot be named stops with a notice and no run, and
 * that `/spirits-clear` reaches the same object to end it.
 */

import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	APPLY_BUSY_REASON,
	APPLY_COMPLETED_NOTICE,
	APPLY_LIST_UNAVAILABLE_NOTICE,
	APPLY_NOT_WIRED_NOTICE,
	APPLY_PICK_TITLE,
	APPLY_RUN_IN_FLIGHT_NOTICE,
	CLEAR_ENTRY_TYPE,
	COMMAND_SPIRITS_APPLY,
	COMMAND_SPIRITS_CLEAR,
} from "../src/constants.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import type { ApplyOrchestrator, ApplyRequest, ApplyStartResult } from "../src/commands/apply-run.ts";
import { asExtensionApi } from "./host/fake-pi.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { FakePi, fakeCommandContext } from "./routing/fake-pi.ts";

const dirs: string[] = [];
afterAll(() => {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A loop the command can be wired to, recording what it was asked to do. */
class FakeOrchestrator implements Pick<ApplyOrchestrator, "state" | "occupied" | "briefing" | "start" | "release"> {
	readonly started: ApplyRequest[] = [];
	releases = 0;
	private busy: boolean;
	/** What a `start` answers, which is how a test stands in for "nothing left to do". */
	answer: ApplyStartResult = { kind: "started" };

	constructor(busy = false) {
		this.busy = busy;
	}

	state(): undefined {
		return undefined;
	}
	occupied(): boolean {
		return this.busy;
	}
	/** The section gate reads this; the command's own tests never put a prompt on this host. */
	briefing(): undefined {
		return undefined;
	}
	async start(request: ApplyRequest): Promise<ApplyStartResult> {
		this.started.push(request);
		this.busy = true;
		return this.answer;
	}
	release(): void {
		this.releases += 1;
		this.busy = false;
	}
}

/** The command surface on a host that answers `openspec list --json` with these names. */
function wire(options: { names?: string[] | undefined; apply?: FakeOrchestrator | null; selectValue?: string; idle?: boolean } = {}) {
	const cwd = mkdtempSync(join(tmpdir(), "spirits-apply-command-"));
	dirs.push(cwd);
	const pi = new FakePi();
	// One queued answer per list read: a name list, or nothing at all for a CLI that is not there.
	pi.execAnswers.push({
		stdout: options.names === undefined ? "" : JSON.stringify({ changes: options.names.map((name) => ({ name })) }),
		stderr: "",
		code: options.names === undefined ? 1 : 0,
		killed: false,
		truncated: false,
	});
	const orchestrator = options.apply === null ? undefined : (options.apply ?? new FakeOrchestrator());
	registerManagedCommands(asExtensionApi(pi), { phase: createRoutingPhase(), ...(orchestrator ? { apply: orchestrator as ApplyOrchestrator } : {}) });
	const command = fakeCommandContext({
		cwd,
		...(options.idle === undefined ? {} : { idle: options.idle }),
		...(options.selectValue === undefined ? {} : { select: { value: options.selectValue } }),
	});
	return {
		pi,
		orchestrator,
		command,
		notifications: command.notifications,
		run: (args: string) => pi.commands.get(COMMAND_SPIRITS_APPLY)!.handler(args, command.ctx),
	};
}

test("the command is registered with the rest of the surface", async () => {
	const { pi } = wire();
	expect(pi.commands.get(COMMAND_SPIRITS_APPLY)).toBeDefined();
	expect(pi.commands.get(COMMAND_SPIRITS_APPLY)?.description).toContain("task group");
});

test("a bare name starts that change with no instructions", async () => {
	const harness = wire({ names: ["add-example", "add-other"], selectValue: undefined });
	await expect(harness.run("add-example")).resolves.toBeUndefined();
	// The name matched the list, so nothing was asked of a dialog.
	expect(harness.command.selects ?? []).toEqual([]);
	expect(harness.orchestrator?.started).toEqual([{ changeName: "add-example", cwd: harness.command.ctx.cwd }]);
});

test("the words behind the name travel as the instructions, newlines and all", async () => {
	const harness = wire({ names: ["add-example"] });
	await harness.run("add-example テストは最後にまとめて\n2 行目も残す");
	expect(harness.orchestrator?.started).toEqual([
		{ changeName: "add-example", extraInstructions: "テストは最後にまとめて\n2 行目も残す", cwd: harness.command.ctx.cwd },
	]);
});

test("a line whose first word is not a name is all instruction", async () => {
	const harness = wire({ names: ["add-example"] });
	await harness.run("#1 のグループを先にやる");
	// No name was cut, and the one change on the list is still taken — the sentence rode along with it.
	expect(harness.orchestrator?.started).toEqual([
		{ changeName: "add-example", extraInstructions: "#1 のグループを先にやる", cwd: harness.command.ctx.cwd },
	]);
});

test("a name that is not on the list starts nothing and adopts nothing in its place", async () => {
	const harness = wire({ names: ["add-example"] });
	await harness.run("Fix_v2");
	expect(harness.orchestrator?.started).toEqual([]);
	const [notice] = harness.notifications;
	// The notice names what was looked for, which is the only way to see why nothing happened.
	expect(notice?.message).toContain("Fix_v2");
	expect(notice?.type).toBe("warning");
});

test("several changes are asked of the session, and a withdrawn answer starts nothing", async () => {
	const chosen = wire({ names: ["add-one", "add-two"], selectValue: "add-two" });
	await chosen.run("");
	expect(chosen.command.selects?.[0]).toMatchObject({ title: APPLY_PICK_TITLE, options: ["add-one", "add-two"] });
	expect(chosen.orchestrator?.started).toEqual([{ changeName: "add-two", cwd: chosen.command.ctx.cwd }]);

	// No dialog in the wiring at all: the list of several is not a licence to pick one.
	const silent = wire({ names: ["add-one", "add-two"] });
	await silent.run("");
	expect(silent.orchestrator?.started).toEqual([]);
	expect(silent.notifications.at(-1)?.message).toContain("no OpenSpec change was chosen");
});

test("a list that cannot be read is not a project with no changes", async () => {
	const harness = wire({});
	await harness.run("");
	expect(harness.orchestrator?.started).toEqual([]);
	expect(harness.notifications.at(-1)).toEqual({ message: APPLY_LIST_UNAVAILABLE_NOTICE, type: "warning" });
});

test("a second line is refused before the list is read", async () => {
	const busy = new FakeOrchestrator(true);
	const harness = wire({ names: ["add-example"], apply: busy });
	await harness.run("add-other");
	expect(harness.pi.execs).toEqual([]);
	expect(harness.notifications.at(-1)).toEqual({ message: APPLY_BUSY_REASON, type: "warning" });
	expect(busy.started).toEqual([]);
});

// A command typed while a run streams is the one case where a second loop could still slip a boundary
// into somebody else's conversation, so the gate is closed before the list is read.
test("a session that is still working is turned away before the change is looked up", async () => {
	const harness = wire({ names: ["add-example"], idle: false });
	await harness.run("add-other");
	expect(harness.pi.execs).toEqual([]);
	expect(harness.orchestrator?.started).toEqual([]);
	expect(harness.notifications.at(-1)).toEqual({ message: APPLY_RUN_IN_FLIGHT_NOTICE, type: "warning" });
});

test("a wiring with no orchestrator says so instead of starting an empty loop", async () => {
	const harness = wire({ names: ["add-example"], apply: null });
	await harness.run("add-example");
	expect(harness.notifications.at(-1)).toEqual({ message: APPLY_NOT_WIRED_NOTICE, type: "warning" });
});

test("a change with nothing left to do is reported once, as information", async () => {
	const done = new FakeOrchestrator();
	done.answer = { kind: "done" };
	const harness = wire({ names: ["add-example"], apply: done });
	await harness.run("add-example");
	expect(harness.notifications.at(-1)).toEqual({ message: APPLY_COMPLETED_NOTICE, type: "info" });
});

// spec /spirits-clear で待機も解除: the boundary the chunks were cut against is gone, so the loop goes with
// it — and it is released without being re-started, which is all `/spirits-clear` ever does to it.
test("/spirits-clear releases the orchestration", async () => {
	const harness = wire({ names: ["add-example"] });
	await harness.run("add-example");
	expect(harness.orchestrator?.started).toHaveLength(1);
	harness.pi.commands.get(COMMAND_SPIRITS_CLEAR)!.handler("", harness.command.ctx);
	expect(harness.orchestrator?.releases).toBe(1);
	// The clear boundary itself is the entry `/spirits-clear` has always written.
	expect(harness.pi.entries.map((entry) => entry.customType)).toContain(CLEAR_ENTRY_TYPE);
});

test("a refusal leaves an orchestration that exists alone", async () => {
	const busy = new FakeOrchestrator(true);
	const harness = wire({ names: ["add-example"], apply: busy });
	await harness.run("add-other 追記");
	// The busy notice is the whole answer: no start, no release, and the state in flight untouched.
	expect(busy.started).toEqual([]);
	expect(busy.releases).toBe(0);
	expect(harness.orchestrator?.occupied()).toBe(true);
});
