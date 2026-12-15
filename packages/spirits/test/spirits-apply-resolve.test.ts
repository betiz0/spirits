/**
 * How one `/spirits-apply` line is read, and which change it names.
 *
 * Two halves again, kept apart the way `commands-intent-apply.test.ts` keeps them: the grammar is a pure
 * reading of the text pi hands a command handler, and the target choice is the same reading against a list
 * the caller supplies. The list itself comes from `commands/change-completion.ts`, so the last group of
 * cases drives that read through the fake host's `exec()` rather than feeding the picker a name array — the
 * two ends of the wire are the completion and this command, and a hand-written list would prove nothing
 * about a CLI that is not installed.
 */

import { expect, test } from "bun:test";
import { chooseChange, parseApplyArguments, changeListReader } from "../src/commands/apply-resolve.ts";
import { escapeTerminalControlChars } from "../src/constants.ts";
import { asExtensionApi } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";

// ---------------------------------------------------------------------------
// The grammar: where the name stops and the instructions begin
// ---------------------------------------------------------------------------

test("cuts the first word as the name and keeps the rest of the line", () => {
	const parsed = parseApplyArguments("add-example 注記の行\n2 行目");
	expect(parsed.changeName).toBe("add-example");
	// Both lines, in order: a newline is part of the instruction, not a second field.
	expect(parsed.extraInstructions).toBe("注記の行\n2 行目");
});

// The alphabet is the completion's, so `#`, `、` and a quote put the whole line on the instructions side.
// A word made only of digits does qualify — `2 番を先に` cuts `2` as a candidate — and a candidate that is
// not on the list refuses (spec 未アーカイブに無い名前では実行しない), which the case below shows.
test("a first word with anything outside the completion alphabet is instructions", () => {
	for (const line of ["#1 を先にやる", "、あとでやる", "\"quoted\""]) {
		// spec /spirits-apply の入力文法: no name is cut, so the whole line is what the person said.
		const parsed = parseApplyArguments(line);
		expect(parsed.changeName).toBeUndefined();
		expect(parsed.extraInstructions).toBe(line);
	}
});

/** The list one round answers with, in the two forms every entry carries. */
function entries(...names: string[]): { name: string; label: string }[] {
	return names.map((name) => ({ name, label: escapeTerminalControlChars(name) }));
}

test("a first word of digits alone is a candidate, and an unknown one still refuses", async () => {
	const parsed = parseApplyArguments("2 番のグループは後でやる");
	expect(parsed.changeName).toBe("2");
	expect(parsed.extraInstructions).toBe("番のグループは後でやる");
	// Qualifying is not existing: the list decides, and here it does not hold `2`.
	await expect(chooseChange(parsed.changeName, async () => entries("add-example"))).resolves.toEqual({
		kind: "not-found",
		candidate: "2",
	});
});

test("a bare name carries no instructions, and an empty line carries nothing", () => {
	expect(parseApplyArguments("add-example")).toEqual({ changeName: "add-example", extraInstructions: "" });
	expect(parseApplyArguments("")).toEqual({ extraInstructions: "" });
});

// ---------------------------------------------------------------------------
// The target: exact equality with the un-archived list, and nothing else
// ---------------------------------------------------------------------------

test("a name on the list is adopted, and a name off it adopts nothing in its place", async () => {
	const list = async () => entries("add-example");
	// The spec's own case: `Fix_v2` is a well-formed name that is simply not on the list.
	await expect(chooseChange("Fix_v2", list)).resolves.toEqual({ kind: "not-found", candidate: "Fix_v2" });
	await expect(chooseChange("add-example", list)).resolves.toEqual({ kind: "typed", changeName: "add-example" });
});

test("an omitted name is taken when it is the only one, and offered when there are several", async () => {
	await expect(chooseChange(undefined, async () => entries("only-one"))).resolves.toEqual({
		kind: "sole",
		changeName: "only-one",
	});
	const seen: string[][] = [];
	const choice = await chooseChange(undefined, async () => entries("a-change", "b-change"), async (list) => {
		seen.push(list.map((entry) => entry.name));
		return list[1];
	});
	expect(choice).toEqual({ kind: "selected", changeName: "b-change" });
	// The chooser saw the whole list, which is the only thing it can choose among.
	expect(seen).toEqual([["a-change", "b-change"]]);
});

// d-verify4 C-7: what a dialog may show and what a run is started with are two different strings. A name
// carrying a control character is shown escaped and adopted whole, and the picker is handed the entries so
// it can keep the two apart instead of guessing from the rendered text.
test("the label a screen shows is screened and the name adopted is the CLI's own", async () => {
	const risky = "manual-\u001b[31m";
	const list = async () => entries("add-example", risky);
	const picked: { name: string; label: string }[] = [];
	const choice = await chooseChange(undefined, list, async (list) => {
		picked.push(...list);
		return list[1];
	});
	expect(choice).toEqual({ kind: "selected", changeName: risky });
	// The shown form has no live escape; the name does, and it is the one that was adopted.
	expect(picked[1]?.label).toBe("manual-\\x1b[31m");
	expect(picked[1]?.name).toBe(risky);
	// A name typed in full is matched whole, whatever its label looks like.
	await expect(chooseChange(risky, list)).resolves.toEqual({ kind: "typed", changeName: risky });
});

test("nothing is chosen when the list is empty, the chooser is absent, or the choice is withdrawn", async () => {
	await expect(chooseChange(undefined, async () => [])).resolves.toEqual({ kind: "none" });
	// Several names and no dialog to ask with: no silent pick.
	await expect(chooseChange(undefined, async () => entries("a", "b"))).resolves.toEqual({ kind: "cancelled" });
	const cancelled = await chooseChange(undefined, async () => entries("a", "b"), async () => undefined);
	expect(cancelled).toEqual({ kind: "cancelled" });
});

test("an unreadable list is not an empty one", async () => {
	// `undefined` from the reader is the round that failed; a `[]` would be a project with no changes.
	await expect(chooseChange(undefined, async () => undefined)).resolves.toEqual({ kind: "unavailable" });
	await expect(chooseChange("add-example", async () => undefined)).resolves.toEqual({ kind: "unavailable" });
});

// ---------------------------------------------------------------------------
// The list the command actually reads: the completion's CLI round
// ---------------------------------------------------------------------------

/** A host whose `openspec list --json` answers with one of these. */
function hostAnswering(answer: { stdout: string; code: number }): FakePi {
	const pi = new FakePi();
	pi.execAnswers.push({ stdout: answer.stdout, stderr: "", code: answer.code, killed: false, truncated: false });
	return pi;
}

test("the reader hands back the completion's names in order, each with its screen form", async () => {
	const pi = hostAnswering({ stdout: JSON.stringify({ changes: [{ name: "add-one" }, { name: "add-two" }] }), code: 0 });
	await expect(changeListReader(asExtensionApi(pi), "/work")()).resolves.toEqual([
		{ name: "add-one", label: "add-one" },
		{ name: "add-two", label: "add-two" },
	]);
	// The CLI, the arguments, and the session's directory — the completion's own call.
	expect(pi.execs).toEqual([
		{ command: "openspec", args: ["list", "--json"], options: { cwd: "/work", timeout: 15_000, signal: expect.any(AbortSignal) } },
	]);
});

// The two screens read the same round and keep different tests. This command takes every name the CLI
// named, so a name the completion would never offer is still a target here; the completion keeps its own
// narrower shape for what may go into a line (`change-completion.test.ts`). One shared filter would make a
// real change exist in one of the two and not the other (d-verify4 C-7).
test("a name the completion would hide is still on the list and still a target", async () => {
	const pi = hostAnswering({ stdout: JSON.stringify({ changes: [{ name: "add-one" }, { name: "Fix_v2" }, { name: "manual-\u4f8b" }] }), code: 0 });
	await expect(changeListReader(asExtensionApi(pi), "/work")()).resolves.toEqual([
		{ name: "add-one", label: "add-one" },
		{ name: "Fix_v2", label: "Fix_v2" },
		{ name: "manual-\u4f8b", label: "manual-\u4f8b" },
	]);
	await expect(
		chooseChange("Fix_v2", changeListReader(asExtensionApi(hostAnswering({ stdout: JSON.stringify({ changes: [{ name: "Fix_v2" }] }), code: 0 })), "/work")),
	).resolves.toEqual({ kind: "typed", changeName: "Fix_v2" });
	// Several of them and no filter applied: the chooser is offered all three, not a screened subset.
	const seen: string[][] = [];
	const several = hostAnswering({ stdout: JSON.stringify({ changes: [{ name: "add-one" }, { name: "Fix_v2" }, { name: "manual-\u4f8b" }] }), code: 0 });
	await chooseChange(undefined, changeListReader(asExtensionApi(several), "/work"), async (list) => {
		seen.push(list.map((entry) => entry.name));
		return list[0];
	});
	expect(seen).toEqual([["add-one", "Fix_v2", "manual-\u4f8b"]]);
});

test("a CLI that is not installed answers with no list at all", async () => {
	// The fake rejects when nothing is queued, which is how a missing binary looks to the caller.
	await expect(changeListReader(asExtensionApi(new FakePi()), "/work")()).resolves.toBeUndefined();

	const failed = hostAnswering({ stdout: "", code: 0 });
	failed.execAnswers[0] = new Error("spawn openspec failed");
	await expect(changeListReader(asExtensionApi(failed), "/work")()).resolves.toBeUndefined();
});

// A directory with no root and an answer that is not JSON are both "no list": neither says *nothing exists*,
// which is the difference between refusing and offering an empty choice.
test("no root, and an answer that is not JSON, are both no list", async () => {
	await expect(changeListReader(asExtensionApi(hostAnswering({ stdout: "not json at all", code: 0 })), "/work")()).resolves.toBeUndefined();
	await expect(
		changeListReader(asExtensionApi(hostAnswering({ stdout: JSON.stringify({ status: [{ code: "no_openspec_root" }] }), code: 1 })), "/work")(),
	).resolves.toBeUndefined();
});
