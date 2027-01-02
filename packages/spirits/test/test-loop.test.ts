import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	buildLaunchCommands,
	combineTestExitCodes,
	resolveParallelism,
	runConcurrently,
	type ProcessOutcome,
} from "../../../scripts/test-loop.ts";

const REPO_ROOT = resolve(import.meta.dir, "../../..");
const SCRIPT = join(REPO_ROOT, "scripts/test-loop.ts");

test("both successful processes combine to zero", () => {
	const outcomes: ProcessOutcome[] = [
		{ exitCode: 0, signal: null },
		{ exitCode: 0, signal: null },
	];
	expect(combineTestExitCodes(outcomes)).toBe(0);
});

test("one non-zero process makes the full run fail", () => {
	expect(combineTestExitCodes([{ exitCode: 0, signal: null }, { exitCode: 1, signal: null }])).toBe(1);
	expect(combineTestExitCodes([{ exitCode: 1, signal: null }, { exitCode: 0, signal: null }])).toBe(1);
});

test("a signalled process makes the full run fail even with a zero exit code", () => {
	expect(combineTestExitCodes([{ exitCode: 0, signal: "SIGTERM" }, { exitCode: 0, signal: null }])).toBe(1);
});

test("the default parallelism is min(cpuCount, 4)", () => {
	expect(resolveParallelism(32, undefined)).toBe(4);
	expect(resolveParallelism(2, undefined)).toBe(2);
});

test("an in-range override is used verbatim", () => {
	expect(resolveParallelism(32, "1")).toBe(1);
	expect(resolveParallelism(32, "8")).toBe(8);
	expect(resolveParallelism(32, "32")).toBe(32);
});

test("an out-of-range or malformed override is rejected", () => {
	for (const value of ["0", "abc", "33"]) {
		expect(() => resolveParallelism(32, value)).toThrow(/1 to 32/u);
	}
	expect(() => resolveParallelism(2, "3")).toThrow(/1 to 2/u);
});

test("runConcurrently waits for the slow child while the fast one has already failed", async () => {
	const startedAt = Date.now();
	const run = await runConcurrently([
		{ label: "fast", command: process.execPath, args: ["-e", "process.exit(3)"] },
		{ label: "slow", command: process.execPath, args: ["-e", "await new Promise((resolve) => setTimeout(resolve, 250))"] },
	]);

	expect(Date.now() - startedAt).toBeGreaterThanOrEqual(200);
	expect(run.stopped).toBeUndefined();
	const [fast, slow] = run.results;
	expect(fast?.label).toBe("fast");
	expect(fast?.outcome).toEqual({ exitCode: 3, signal: null });
	expect(fast?.reportLine).toContain("[fast]");
	expect(fast?.reportLine).toContain("exitCode=3");
	expect(slow?.outcome).toEqual({ exitCode: 0, signal: null });
});

test("runConcurrently reports the child that a signal killed", async () => {
	const run = await runConcurrently([
		{ label: "dying", command: process.execPath, args: ["-e", "process.kill(process.pid, 'SIGTERM')"] },
		{ label: "waiting", command: process.execPath, args: ["-e", "await new Promise((resolve) => setTimeout(resolve, 80))"] },
	]);

	const dying = run.results.find((result) => result.label === "dying");
	expect(dying?.outcome.signal).toBe("SIGTERM");
	expect(dying?.reportLine).toContain("[dying]");
	expect(dying?.reportLine).toContain("signal=SIGTERM");
	expect(run.results.find((result) => result.label === "waiting")?.outcome.signal).toBeNull();
});

test("an invalid TEST_PARALLEL refuses before any test process starts", async () => {
	const child = Bun.spawn([process.execPath, SCRIPT, "--fast"], {
		cwd: REPO_ROOT,
		stdout: "pipe",
		stderr: "pipe",
		env: { ...process.env, TEST_PARALLEL: "0" },
	});
	const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
	const exitCode = await child.exited;

	expect(exitCode).toBe(2);
	expect(stderr).toContain("1 to");
	expect(stdout).not.toContain("[parallel]");
});

test("a stop signal reaches every child of the entry point", async () => {
	const dir = await mkdtemp(join(tmpdir(), "test-loop-signal-"));
	try {
		const wrapper = join(dir, "wrapper.ts");
		for (const label of ["a", "b"]) {
			const childSource = `import { writeFileSync } from "node:fs";
process.on("SIGTERM", () => {
	writeFileSync(${JSON.stringify(join(dir, `${label}.stopped`))}, "stopped");
	process.exit(0);
});
writeFileSync(${JSON.stringify(join(dir, `${label}.started`))}, "started");
setTimeout(() => process.exit(0), 10_000);
`;
			await writeFile(join(dir, `child-${label}.ts`), childSource);
		}
		const wrapperSource = [
			`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
			`const run = await runConcurrently([`,
			`\t{ label: "a", command: process.execPath, args: [${JSON.stringify(join(dir, "child-a.ts"))}] },`,
			`\t{ label: "b", command: process.execPath, args: [${JSON.stringify(join(dir, "child-b.ts"))}] },`,
			`]);`,
			`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
			`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
			"",
		].join("\n");
		await writeFile(wrapper, wrapperSource);

		const child = Bun.spawn([process.execPath, wrapper], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
			env: process.env,
		});
		await waitForFile(join(dir, "a.started"));
		await waitForFile(join(dir, "b.started"));
		child.kill("SIGTERM");

		const output = await new Response(child.stdout).text();
		const exitCode = await child.exited;
		expect(exitCode).toBe(143);

		const reported = JSON.parse(output.trim());
		expect(reported.stopped).toEqual({ signal: "SIGTERM", code: 143 });
		expect(reported.results.map((result: { label: string }) => result.label)).toEqual(["a", "b"]);
		expect(await waitUntil(() => existsSync(join(dir, "a.stopped")))).toBe(true);
		expect(await waitUntil(() => existsSync(join(dir, "b.stopped")))).toBe(true);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("fast builds one command with the integration ignore pattern", () => {
	const commands = buildLaunchCommands("fast", 4, "/tmp/spirits");
	expect(commands).toHaveLength(1);
	expect(commands[0]?.label).toBe("parallel");
	expect(commands[0]?.cwd).toBe("/tmp/spirits");
	expect(commands[0]?.args).toEqual([
		"test",
		"--parallel=4",
		"--path-ignore-patterns",
		"**/managed-pi-integration.test.ts",
	]);
});

test("all builds the parallel command plus the integration command", () => {
	const commands = buildLaunchCommands("all", 2, "/tmp/spirits");
	expect(commands.map((command) => command.label)).toEqual(["parallel", "integration"]);
	expect(commands[0]?.args).toEqual([
		"test",
		"--parallel=2",
		"--path-ignore-patterns",
		"**/managed-pi-integration.test.ts",
	]);
	expect(commands[1]?.args).toEqual(["test", "test/managed-pi-integration.test.ts"]);
	expect(commands[1]?.cwd).toBe("/tmp/spirits");
});

test("a child that reports 3 tests over 2 files yields a full reportLine", async () => {
	const run = await runConcurrently([
		{
			label: "counter",
			command: process.execPath,
			args: ["-e", "console.log('3 pass'); console.log('0 fail'); console.log('Ran 3 tests across 2 files.');"],
		},
	]);
	const line = run.results[0]?.reportLine ?? "";
	expect(line).toContain("files=2 pass=3 fail=0");
	expect(line).toContain("duration=");
});

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

function isGoneOrZombie(pid: number): boolean {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		const close = stat.lastIndexOf(")");
		return close !== -1 && stat.slice(close + 2).trim().split(" ")[0] === "Z";
	} catch {
		return true;
	}
}

test("a stop signal reaches a grandchild that exits on SIGTERM", async () => {
	const dir = await mkdtemp(join(tmpdir(), "test-loop-grand-exit-"));
	try {
		const grand = join(dir, "grand-exit.ts");
		const child = join(dir, "child-exit.ts");
		const marker = join(dir, "grand.stopped");
		const pidFile = join(dir, "grand.pid");
		const started = join(dir, "child.started");
		await writeFile(
			grand,
			`import { writeFileSync } from "node:fs";
process.on("SIGTERM", () => {
	writeFileSync(${JSON.stringify(marker)}, "stopped");
	process.exit(0);
});
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
setTimeout(() => process.exit(0), 20_000);
`,
		);
		await writeFile(
			child,
			`import { writeFileSync } from "node:fs";
Bun.spawn([process.execPath, ${JSON.stringify(grand)}], { stdout: "ignore", stderr: "ignore" });
writeFileSync(${JSON.stringify(started)}, "started");
setTimeout(() => process.exit(0), 20_000);
`,
		);
		const wrapper = join(dir, "wrapper.ts");
		await writeFile(
			wrapper,
			[
				`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
				`const run = await runConcurrently([{ label: "a", command: process.execPath, args: [${JSON.stringify(child)}] }]);`,
				`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
				`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
				"",
			].join("\n"),
		);

		const spawned = Bun.spawn([process.execPath, wrapper], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
			env: process.env,
		});
		await waitForFile(started);
		await waitForFile(pidFile);
		const pid = Number(await Bun.file(pidFile).text());
		spawned.kill("SIGTERM");
		const exitCode = await spawned.exited;

		expect(exitCode).toBe(143);
		expect(isAlive(pid)).toBe(false);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test(
	"a stop signal kills a grandchild that ignores SIGTERM",
	async () => {
		const dir = await mkdtemp(join(tmpdir(), "test-loop-grand-ignore-"));
		try {
			const grand = join(dir, "grand-ignore.ts");
			const child = join(dir, "child-ignore.ts");
			const pidFile = join(dir, "grand.pid");
			const started = join(dir, "child.started");
			await writeFile(
				grand,
				`import { writeFileSync } from "node:fs";
process.on("SIGTERM", () => {});
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
setTimeout(() => process.exit(0), 60_000);
`,
			);
			await writeFile(
				child,
				`import { writeFileSync } from "node:fs";
Bun.spawn([process.execPath, ${JSON.stringify(grand)}], { stdout: "ignore", stderr: "ignore" });
writeFileSync(${JSON.stringify(started)}, "started");
setTimeout(() => process.exit(0), 60_000);
`,
			);
			const wrapper = join(dir, "wrapper.ts");
			await writeFile(
				wrapper,
				[
					`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
					`const run = await runConcurrently([{ label: "a", command: process.execPath, args: [${JSON.stringify(child)}] }]);`,
					`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
					`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
					"",
				].join("\n"),
			);

			const spawned = Bun.spawn([process.execPath, wrapper], {
				cwd: dir,
				stdout: "pipe",
				stderr: "pipe",
				env: process.env,
			});
			await waitForFile(started);
			await waitForFile(pidFile);
			const pid = Number(await Bun.file(pidFile).text());
			spawned.kill("SIGTERM");
			const exitCode = await spawned.exited;

			expect(exitCode).toBe(143);
			expect(isAlive(pid)).toBe(false);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	},
	30_000,
);

test(
	"a group stop signal reaches a grandchild whose parent already exited",
	async () => {
		const dir = await mkdtemp(join(tmpdir(), "test-loop-grand-orphan-"));
		try {
			const grand = join(dir, "grand-orphan.ts");
			const child = join(dir, "child-orphan.ts");
			const grandPidFile = join(dir, "grand.pid");
			const childPidFile = join(dir, "child.pid");
			const started = join(dir, "child.started");
			const childReady = join(dir, "child.ready");
			const wrapperReady = join(dir, "wrapper.ready");
			const release = join(dir, "release");
			const sleeper = join(dir, "sleeper.ts");
			await writeFile(
				grand,
				`import { writeFileSync } from "node:fs";
process.on("SIGINT", () => {});
process.on("SIGTERM", () => {});
writeFileSync(${JSON.stringify(grandPidFile)}, String(process.pid));
setTimeout(() => process.exit(0), 60_000);
`,
			);
			await writeFile(
				child,
				`import { existsSync, writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(childReady)}, "ready");
while (!existsSync(${JSON.stringify(release)})) await new Promise((resolve) => setTimeout(resolve, 10));
Bun.spawn([process.execPath, ${JSON.stringify(grand)}], { stdout: "ignore", stderr: "ignore" });
writeFileSync(${JSON.stringify(childPidFile)}, String(process.pid));
writeFileSync(${JSON.stringify(started)}, "started");
setTimeout(() => process.exit(0), 50);
`,
			);
			await writeFile(sleeper, `setTimeout(() => process.exit(0), 20_000);\n`);
			const wrapper = join(dir, "wrapper.ts");
			await writeFile(
				wrapper,
				[
					`import { writeFileSync } from "node:fs";`,
					`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
					`const pending = runConcurrently([`,
					`\t{ label: "a", command: process.execPath, args: [${JSON.stringify(child)}] },`,
					`\t{ label: "b", command: process.execPath, args: [${JSON.stringify(sleeper)}] },`,
					`]);`,
					`writeFileSync(${JSON.stringify(wrapperReady)}, "ready");`,
					`const run = await pending;`,
					`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
					`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
					"",
				].join("\n"),
			);

			const spawned = Bun.spawn([process.execPath, wrapper], {
				cwd: dir,
				stdout: "pipe",
				stderr: "pipe",
				env: process.env,
				detached: true,
			});
			await waitForFile(wrapperReady);
			await waitForFile(childReady);
			process.kill(spawned.pid, "SIGSTOP");
			await writeFile(release, "release");
			await waitForFile(started);
			await waitForFile(grandPidFile);
			const childPid = Number(await Bun.file(childPidFile).text());
			const grandPid = Number(await Bun.file(grandPidFile).text());
			expect(await waitUntil(() => isGoneOrZombie(childPid))).toBe(true);
			process.kill(-spawned.pid, "SIGINT");
			process.kill(spawned.pid, "SIGCONT");

			const output = await new Response(spawned.stdout).text();
			const exitCode = await spawned.exited;
			expect(exitCode).toBe(130);
			expect(isAlive(grandPid)).toBe(false);
			const reported = JSON.parse(output.trim());
			expect(reported.stopped).toEqual({ signal: "SIGINT", code: 130 });
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	},
	30_000,
);

test(
	"a stop signal reaches a descendant created while its parent exits",
	async () => {
		const dir = await mkdtemp(join(tmpdir(), "test-loop-grand-new-"));
		try {
			const grand = join(dir, "grand-new.ts");
			const child = join(dir, "child-new.ts");
			const wrapper = join(dir, "wrapper.ts");
			const childReady = join(dir, "child.ready");
			const grandReady = join(dir, "grand.ready");
			const grandPidFile = join(dir, "grand.pid");
			await writeFile(
				grand,
				`import { writeFileSync } from "node:fs";
process.on("SIGTERM", () => {});
writeFileSync(${JSON.stringify(grandReady)}, "ready");
setTimeout(() => process.exit(0), 60_000);
`,
			);
			await writeFile(
				child,
				`import { existsSync, writeFileSync } from "node:fs";
process.once("SIGTERM", async () => {
	const grandchild = Bun.spawn([process.execPath, ${JSON.stringify(grand)}], { stdout: "ignore", stderr: "ignore" });
	writeFileSync(${JSON.stringify(grandPidFile)}, String(grandchild.pid));
	while (!existsSync(${JSON.stringify(grandReady)})) await new Promise((resolve) => setTimeout(resolve, 10));
	process.exit(0);
});
writeFileSync(${JSON.stringify(childReady)}, String(process.pid));
setTimeout(() => process.exit(0), 20_000);
`,
			);
			await writeFile(
				wrapper,
				[
					`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
					`const run = await runConcurrently([{ label: "a", command: process.execPath, args: [${JSON.stringify(child)}] }]);`,
					`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
					`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
					"",
				].join("\n"),
			);

			const spawned = Bun.spawn([process.execPath, wrapper], {
				cwd: dir,
				stdout: "pipe",
				stderr: "pipe",
				env: process.env,
			});
			await waitForFile(childReady);
			const childPid = Number(await Bun.file(childReady).text());
			spawned.kill("SIGTERM");
			await waitForFile(grandPidFile);
			await waitForFile(grandReady);
			const grandPid = Number(await Bun.file(grandPidFile).text());
			expect(await waitUntil(() => isGoneOrZombie(childPid))).toBe(true);

			const output = await new Response(spawned.stdout).text();
			const exitCode = await spawned.exited;
			expect(exitCode).toBe(143);
			expect(isAlive(grandPid)).toBe(false);
			const reported = JSON.parse(output.trim());
			expect(reported.stopped).toEqual({ signal: "SIGTERM", code: 143 });
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	},
	30_000,
);

const stopSignalCases = [
	{ signal: "SIGINT", code: 130 },
	{ signal: "SIGTERM", code: 143 },
	{ signal: "SIGHUP", code: 129 },
] as const;

for (const { signal, code } of stopSignalCases) {
	for (const group of [false, true]) {
		test(
			`${group ? "group" : "entry-only"} ${signal} stops the child and grandchild`,
			async () => {
				await checkStopSignal(signal, code, group);
			},
			30_000,
		);
	}
}

async function checkStopSignal(
	signal: (typeof stopSignalCases)[number]["signal"],
	code: number,
	group: boolean,
): Promise<void> {
	const dir = await mkdtemp(join(tmpdir(), "test-loop-signal-matrix-"));
	try {
		const child = join(dir, "child.ts");
		const grand = join(dir, "grand.ts");
		const wrapper = join(dir, "wrapper.ts");
		const started = join(dir, "child.started");
		const grandPidFile = join(dir, "grand.pid");
		const childStopped = join(dir, "child.stopped");
		const grandStopped = join(dir, "grand.stopped");
		const wrapperReady = join(dir, "wrapper.ready");
		const handlers = (marker: string) => `
for (const name of ["SIGINT", "SIGTERM", "SIGHUP"]) {
	process.on(name, () => {
		writeFileSync(${JSON.stringify(marker)}, name);
		process.exit(0);
	});
}`;
		await writeFile(
			grand,
			`import { writeFileSync } from "node:fs";
${handlers(grandStopped)}
writeFileSync(${JSON.stringify(grandPidFile)}, String(process.pid));
setTimeout(() => process.exit(0), 60_000);
`,
		);
		await writeFile(
			child,
			`import { writeFileSync } from "node:fs";
${handlers(childStopped)}
Bun.spawn([process.execPath, ${JSON.stringify(grand)}], { stdout: "ignore", stderr: "ignore" });
writeFileSync(${JSON.stringify(started)}, "started");
setTimeout(() => process.exit(0), 20_000);
`,
		);
		await writeFile(
			wrapper,
			[
				`import { writeFileSync } from "node:fs";`,
				`import { runConcurrently } from ${JSON.stringify(SCRIPT)};`,
				`const pending = runConcurrently([{ label: "a", command: process.execPath, args: [${JSON.stringify(child)}] }]);`,
				`writeFileSync(${JSON.stringify(wrapperReady)}, "ready");`,
				`const run = await pending;`,
				`process.stdout.write(JSON.stringify({ stopped: run.stopped, results: run.results }) + "\\n");`,
				`if (run.stopped !== undefined) process.exitCode = run.stopped.code;`,
				"",
			].join("\n"),
		);

		const spawned = Bun.spawn([process.execPath, wrapper], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
			env: process.env,
			detached: group,
		});
		await waitForFile(wrapperReady);
		await waitForFile(started);
		await waitForFile(grandPidFile);
		const grandPid = Number(await Bun.file(grandPidFile).text());
		if (group) process.kill(-spawned.pid, signal);
		else spawned.kill(signal);

		const output = await new Response(spawned.stdout).text();
		const exitCode = await spawned.exited;
		expect(exitCode).toBe(code);
		expect(existsSync(grandStopped)).toBe(true);
		expect(isAlive(grandPid)).toBe(false);
		const reported = JSON.parse(output.trim());
		expect(reported.stopped).toEqual({ signal, code });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

async function waitForFile(path: string): Promise<void> {
	if (await waitUntil(() => existsSync(path))) return;
	throw new Error(`expected ${path} to exist`);
}

async function waitUntil(check: () => boolean, timeoutMs = 10_000): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (check()) return true;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	return check();
}