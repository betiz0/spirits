/**
 * Detection of an OpenSpec CLI on `PATH` (spec `openspec-integration` / OpenSpec CLI の検出).
 *
 * Every case hands in a runner, so no test starts a real `openspec`: the verdict is the reading of one
 * answer, and the answer shapes are exactly the ones the real CLI produces or fails to produce.
 */

import { expect, test } from "bun:test";
import {
	createOpenspecDetector,
	isOpenspecInstalled,
	openspecChildEnv,
	sharedOpenspecDetector,
	OPENSPEC_DETECTION_SLOT,
	type OpenspecCliRun,
	type OpenspecCliRunner,
} from "../src/harness/openspec/detect.ts";

/** A runner that answers every call with the same result. */
function runnerFor(result: OpenspecCliRun): OpenspecCliRunner {
	return async () => result;
}

/** Clear the process's held verdict for one test, and put back whatever it held. */
async function holdVerdict(run: () => Promise<void>): Promise<void> {
	const holder = globalThis as Record<symbol, unknown>;
	const previous = holder[OPENSPEC_DETECTION_SLOT];
	delete holder[OPENSPEC_DETECTION_SLOT];
	try {
		await run();
	} finally {
		if (previous === undefined) delete holder[OPENSPEC_DETECTION_SLOT];
		else holder[OPENSPEC_DETECTION_SLOT] = previous;
	}
}

/** A runner whose answer is an `output` line of exactly this text. */
function versionRunner(stdout: string): OpenspecCliRunner {
	return runnerFor({ kind: "output", stdout });
}

// spec scenario 「fork 由来のインストールを検出する」 and the boundary of the minimum version.
test("a bare version at or above the minimum is installed", async () => {
	expect(await isOpenspecInstalled({ spawn: versionRunner("2.3.0\n") })).toBe(true);
	expect(await isOpenspecInstalled({ spawn: versionRunner("2.1.0\n") })).toBe(true);
});

// spec scenario 「旧版は未導入として扱う」: `--scope` is what the init procedure needs (design F-8).
test("a version below the minimum is not installed", async () => {
	expect(await isOpenspecInstalled({ spawn: versionRunner("2.0.4\n") })).toBe(false);
});

// spec Decision 1: only a bare version can be read, so decorated output reads as no OpenSpec at all.
test("a version that is not a bare semver cannot be read", async () => {
	expect(await isOpenspecInstalled({ spawn: versionRunner("2.3.0 (something)\n") })).toBe(false);
	expect(await isOpenspecInstalled({ spawn: versionRunner("openspec version 2.3.0\n") })).toBe(false);
	expect(await isOpenspecInstalled({ spawn: versionRunner("") })).toBe(false);
});

// spec scenario 「実行できなければ未導入」, including a process that exits non-zero.
test("a CLI that cannot be run or fails to answer is not installed", async () => {
	expect(await isOpenspecInstalled({ spawn: runnerFor({ kind: "unavailable" }) })).toBe(false);
	expect(await isOpenspecInstalled({ spawn: runnerFor({ kind: "exit", code: 1, stderr: "boom" }) })).toBe(false);
});

// spec scenario 「検出が上限時間を超えた場合」: the wait ends as not installed, and the same detector
// does not start a second process when asked again.
test("a timeout reads as not installed and is not retried", async () => {
	let calls = 0;
	const detector = createOpenspecDetector({
		spawn: async () => {
			calls += 1;
			return { kind: "timeout" };
		},
	});

	expect(await detector()).toBe(false);
	expect(await detector()).toBe(false);
	expect(calls).toBe(1);
});

// spec scenario 「検出を繰り返さない」 across a reload: the host re-imports the bundle, so a verdict held
// inside one evaluation would be asked again. The process's slot answers instead (C-5).
test("a second acquisition in the same process shares the first verdict", async () => {
	await holdVerdict(async () => {
		let calls = 0;
		const probe: OpenspecCliRunner = async () => {
			calls += 1;
			return { kind: "output", stdout: "2.4.1\n" };
		};
		const first = sharedOpenspecDetector({ spawn: probe });
		// A reload asks for the detector again; it gets the one this process already made, and asking twice
		// still starts no second process.
		expect(sharedOpenspecDetector({ spawn: probe })).toBe(first);
		await expect(first()).resolves.toBe(true);
		await expect(first()).resolves.toBe(true);
		expect(calls).toBe(1);
	});
});

// One process read per process: the answer is taken once, whatever number of callers ask for it.
test("the detector evaluates one call for every caller", async () => {
	const seen: string[][] = [];
	const detector = createOpenspecDetector({
		spawn: async (args) => {
			seen.push([...args]);
			return { kind: "output", stdout: "2.4.1\n" };
		},
	});

	const [first, second] = await Promise.all([detector(), detector()]);
	expect(first).toBe(true);
	expect(second).toBe(true);
	expect(seen).toEqual([["--version"]]);
});

// spec `openspec-integration` / OpenSpec の呼び出しは利用統計を送らない: the switch goes on the child's own
// copy, so a background call reports nothing while the process's environment keeps what it had.
test("the child environment carries the telemetry switch and leaves the base alone", () => {
	const base = { PATH: "/usr/bin", OPENSPEC_TELEMETRY: "1" };
	const child = openspecChildEnv(base);
	expect(child.OPENSPEC_TELEMETRY).toBe("0");
	expect(base.OPENSPEC_TELEMETRY).toBe("1");
	expect(Object.keys(child).sort()).toEqual(["OPENSPEC_TELEMETRY", "PATH"]);
});
