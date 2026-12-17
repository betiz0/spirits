/**
 * The openspec CLI readers: change-root resolution and the exact change-name list.
 *
 * Every failure shape the CLI can produce has to come back as a reason, not a write and not a
 * throw (spec `verification-report-saving` / 保存の受理と応答). The runner is the injected seam of
 * design Decision 13, so the shapes are handed over directly; the store flag pass-through is read
 * off the arguments the fake was called with.
 */

import { expect, test } from "bun:test";
import {
	OPENSPEC_CLI_TIMEOUT_REASON,
	OPENSPEC_CLI_UNAVAILABLE_REASON,
} from "../src/constants.ts";
import {
	createOpenspecChangeNameLister,
	createOpenspecChangeRootResolver,
	createOpenspecProjectRootReader,
	parseChangeNames,
	parseChangeRoot,
	parseProjectRoot,
	type OpenspecRun,
	type OpenspecRunner,
} from "../src/verify/change-root.ts";

/** A runner that answers with one canned result and records every argument list. */
function recordingRunner(answer: OpenspecRun): { runner: OpenspecRunner; calls: string[][] } {
	const calls: string[][] = [];
	return {
		calls,
		runner: async (args) => {
			calls.push([...args]);
			return answer;
		},
	};
}

test("status resolves changeRoot and passes --store only when one is named", async () => {
	const { runner, calls } = recordingRunner({
		kind: "output",
		stdout: JSON.stringify({ changeName: "alpha", changeRoot: "/plan/changes/alpha" }),
	});
	const resolve = createOpenspecChangeRootResolver({ run: runner });

	expect(await resolve("alpha")).toEqual({ kind: "ok", changeRoot: "/plan/changes/alpha" });
	expect(calls[0]).toEqual(["status", "--change", "alpha", "--json"]);

	expect(await resolve("alpha", "store-1")).toEqual({ kind: "ok", changeRoot: "/plan/changes/alpha" });
	expect(calls[1]).toEqual(["status", "--change", "alpha", "--json", "--store", "store-1"]);
});

test("every CLI failure shape is a reason, not a write", async () => {
	const cases: Array<{ answer: OpenspecRun; expectText: string }> = [
		{ answer: { kind: "exit", code: 1, stderr: "change not found" }, expectText: "exit 1" },
		{ answer: { kind: "output", stdout: "not json" }, expectText: "readable JSON" },
		{ answer: { kind: "output", stdout: JSON.stringify({ changeName: "alpha" }) }, expectText: "changeRoot" },
		{ answer: { kind: "output", stdout: JSON.stringify({ changeRoot: "" }) }, expectText: "changeRoot" },
		{ answer: { kind: "timeout" }, expectText: OPENSPEC_CLI_TIMEOUT_REASON },
		{ answer: { kind: "unavailable" }, expectText: OPENSPEC_CLI_UNAVAILABLE_REASON },
	];
	for (const testCase of cases) {
		const resolve = createOpenspecChangeRootResolver({ run: recordingRunner(testCase.answer).runner });
		const result = await resolve("alpha");
		expect(result.kind).toBe("error");
		if (result.kind === "error") expect(result.reason).toContain(testCase.expectText);
	}
});

test("list reads exact change names, and a failed CLI run is a reason", async () => {
	const { runner, calls } = recordingRunner({
		kind: "output",
		stdout: JSON.stringify({
			changes: [{ name: "alpha" }, { name: "beta" }, { note: "no name" }, "not an object"],
			root: { path: "/plan" },
		}),
	});
	const list = createOpenspecChangeNameLister({ run: runner });
	expect(await list()).toEqual({ kind: "ok", names: ["alpha", "beta"] });
	expect(calls[0]).toEqual(["list", "--json"]);

	// The auto-select has to stop on a failed run instead of reading it as "no change to choose"
	// (design Decision 1 of the auto-select change), so every failure shape is a reason.
	for (const testCase of [
		{ answer: { kind: "exit", code: 1, stderr: "no store" } satisfies OpenspecRun, expectText: "exit 1" },
		{ answer: { kind: "timeout" } satisfies OpenspecRun, expectText: OPENSPEC_CLI_TIMEOUT_REASON },
		{ answer: { kind: "unavailable" } satisfies OpenspecRun, expectText: OPENSPEC_CLI_UNAVAILABLE_REASON },
	]) {
		const failed = createOpenspecChangeNameLister({ run: recordingRunner(testCase.answer).runner });
		const result = await failed();
		expect(result.kind).toBe("error");
		if (result.kind === "error") expect(result.reason).toContain(testCase.expectText);
	}

	// The CLI answered but nothing parseable came back: an empty list, not a failure. The auto-select
	// stops on it the same way it stops on an error, and an exact-name offer finds no match either way.
	const quiet = createOpenspecChangeNameLister({ run: recordingRunner({ kind: "output", stdout: "{" }).runner });
	expect(await quiet()).toEqual({ kind: "ok", names: [] });
});

// d-verify3 C-1: the pin's name list has to come from the store the verification carries, or a
// change that lives only in that store can never pin while a local-only one wrongly can.
test("list passes --store when one is named, and answers from that store's changes", async () => {
	const storeChanges = JSON.stringify({ changes: [{ name: "in-store" }] });
	const localChanges = JSON.stringify({ changes: [{ name: "local-only" }] });
	const calls: string[][] = [];
	const list = createOpenspecChangeNameLister({
		run: async (args) => {
			calls.push([...args]);
			return { kind: "output", stdout: args.includes("--store") ? storeChanges : localChanges };
		},
	});

	expect(await list("store-1")).toEqual({ kind: "ok", names: ["in-store"] });
	expect(calls[0]).toEqual(["list", "--json", "--store", "store-1"]);

	expect(await list()).toEqual({ kind: "ok", names: ["local-only"] });
	expect(calls[1]).toEqual(["list", "--json"]);
});

test("the parsers stand on their own", () => {
	expect(parseChangeRoot('{"changeRoot":"/x"}')).toEqual({ kind: "ok", changeRoot: "/x" });
	expect(parseChangeRoot("[]").kind).toBe("error");
	expect(parseChangeNames('{"changes":[]}')).toEqual([]);
	expect(parseChangeNames("nope")).toEqual([]);
});

// The failure-pattern store sits under the project root this listing names, so the supply side has a place
// to read from without inventing a walk-up of its own (design Decision 3 of `add-failure-patterns`).
test("the project root comes from the listing's own root, and a tree with none has nothing", () => {
	expect(parseProjectRoot('{"changes":[],"root":{"path":"/plan","source":"nearest"}}')).toBe("/plan");
	// The no-root answer the setup offer also tests for, and the shapes that carry no location at all.
	expect(parseProjectRoot('{"changes":[],"root":null}')).toBeUndefined();
	expect(parseProjectRoot('{"changes":[]}')).toBeUndefined();
	expect(parseProjectRoot('{"root":{"path":""}}')).toBeUndefined();
	expect(parseProjectRoot("nope")).toBeUndefined();
});

test("the project root reader asks the listing once and keeps the answer", async () => {
	const { runner, calls } = recordingRunner({ kind: "output", stdout: '{"root":{"path":"/plan"}}' });
	const readRoot = createOpenspecProjectRootReader({ run: runner });

	expect(await readRoot()).toBe("/plan");
	expect(await readRoot()).toBe("/plan");
	expect(calls).toEqual([["list", "--json"]]);
});

// An answer that named nothing is not kept for the life of the reader (`add-failure-patterns` C-6): the one
// listing that timed out would cost every later step of the session its pattern section, and a finished
// deep verification whose record could not find the root would say nothing while being unable to ask again.
// Only a root that was actually named is kept.
test("a project root that cannot be read is asked again, and one that is named keeps its answer", async () => {
	let unavailable = 0;
	const missing = createOpenspecProjectRootReader({
		run: async () => {
			unavailable += 1;
			return { kind: "unavailable" };
		},
	});
	expect(await missing()).toBeUndefined();
	expect(await missing()).toBeUndefined();
	expect(unavailable).toBe(2);

	// A reader whose first listing names no root asks again, and the answer it then gets is the kept one.
	let calls = 0;
	const silent = createOpenspecProjectRootReader({
		run: async () => {
			calls += 1;
			return calls === 1 ? { kind: "output", stdout: '{"root":null}' } : { kind: "output", stdout: '{"root":{"path":"/late"}}' };
		},
	});
	expect(await silent()).toBeUndefined();
	expect(await silent()).toBe("/late");
	expect(await silent()).toBe("/late");
	expect(calls).toBe(2);
});
