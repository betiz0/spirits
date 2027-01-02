import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	buildCheckCommands,
	decideBunVersion,
	MINIMUM_BUN_VERSION,
} from "../../../scripts/check-fast.ts";

/** The checkout root, so the entry and the canonical tools are found whatever the test cwd is. */
const REPO_ROOT = resolve(import.meta.dir, "..", "..", "..");
const ENTRY = join(REPO_ROOT, "scripts", "check-fast.ts");
const BIOME = join(REPO_ROOT, "node_modules", ".bin", "biome");
const TSC = join(REPO_ROOT, "node_modules", ".bin", "tsc");

type RunResult = { exitCode: number; stdout: string; stderr: string };

async function run(command: string, args: readonly string[], cwd: string, env?: Record<string, string | undefined>) {
	const process = Bun.spawn({ cmd: [command, ...args], cwd, stdout: "pipe", stderr: "pipe", env });
	const [stdout, stderr] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text()]);
	const exitCode = await process.exited;
	return { exitCode, stdout, stderr };
}

/** The entry's own command, run from the fixture so its relative project paths resolve there. */
async function runEntry(cwd: string): Promise<RunResult> {
	const env = { ...process.env, PATH: `${join(REPO_ROOT, "node_modules", ".bin")}:${process.env.PATH ?? ""}` };
	const result = await run(process.execPath, [ENTRY], cwd, env);
	return { ...result, stdout: result.stdout, stderr: result.stderr };
}

/** The canonical check's three commands, in order, stopping at the first failure. */
async function runCanonical(cwd: string): Promise<RunResult> {
	const commands: [string, string[]][] = [
		[BIOME, ["check", "--error-on-warnings", "."]],
		[TSC, ["-p", "tsconfig.scripts.json", "--noEmit"]],
		[TSC, ["-p", "packages/spirits/tsconfig.json", "--noEmit"]],
	];
	let combined = "";
	for (const [command, args] of commands) {
		const result = await run(command, args, cwd);
		combined += result.stdout + result.stderr;
		if (result.exitCode !== 0) return { exitCode: result.exitCode, stdout: combined, stderr: "" };
	}
	return { exitCode: 0, stdout: combined, stderr: "" };
}

const TSCONFIG = `${JSON.stringify(
	{
		compilerOptions: {
			noEmit: true,
			strict: true,
			target: "ESNext",
			module: "ESNext",
			moduleResolution: "bundler",
			skipLibCheck: true,
			types: [],
		},
		include: ["scripts/**/*.ts"],
	},
	null,
	"\t",
)}\n`;

const SPIRITS_TSCONFIG = `${JSON.stringify(
	{
		compilerOptions: {
			noEmit: true,
			strict: true,
			target: "ESNext",
			module: "ESNext",
			moduleResolution: "bundler",
			skipLibCheck: true,
			types: [],
		},
		include: ["src/**/*.ts"],
	},
	null,
	"\t",
)}\n`;

/** A fixture with both projects clean and Biome-formatted, plus a snapshot of its files. */
async function makeFixture(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-check-fast-"));
	await mkdir(join(dir, "scripts"), { recursive: true });
	await mkdir(join(dir, "packages", "spirits", "src"), { recursive: true });
	await writeFile(join(dir, "tsconfig.scripts.json"), TSCONFIG);
	await writeFile(join(dir, "packages", "spirits", "tsconfig.json"), SPIRITS_TSCONFIG);
	await writeFile(join(dir, "scripts", "ok.ts"), "export const scriptsValue: number = 1;\n");
	await writeFile(join(dir, "packages", "spirits", "src", "ok.ts"), 'export const spiritsValue: string = "a";\n');
	await run(BIOME, ["check", "--write", "."], dir);
	return dir;
}

async function snapshot(dir: string): Promise<Record<string, string>> {
	const files: Record<string, string> = {};
	const walk = async (current: string, prefix: string) => {
		for (const entry of await readdir(current, { withFileTypes: true })) {
			const name = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
			if (entry.isDirectory()) await walk(join(current, entry.name), name);
			else files[name] = await readFile(join(current, entry.name), "utf8");
		}
	};
	await walk(dir, "");
	return files;
}

/** Whether the running Bun can use the fast entry. */
const SUPPORTED = decideBunVersion(Bun.version).ok;

/**
 * Assert the entry refuses on a Bun below the minimum.
 *
 * The entry must not start either check, must name the required version, and must leave the sources
 * alone. This is the branch the four real-entry tests take when the suite runs on an older Bun.
 */
async function expectRefusal(dir: string): Promise<void> {
	const before = await snapshot(dir);
	const entry = await runEntry(dir);
	expect(entry.exitCode).not.toBe(0);
	expect(entry.stderr).toContain(MINIMUM_BUN_VERSION);
	expect(entry.stdout.trim()).toBe("");
	expect(await snapshot(dir)).toEqual(before);
}

test("the version gate accepts 1.5.0 and newer and refuses older Buns", () => {
	expect(MINIMUM_BUN_VERSION).toBe("1.5.0");
	for (const version of ["1.4.0", "1.4.99", "1.5.0-beta.1"]) {
		const decision = decideBunVersion(version);
		expect(decision.ok).toBe(false);
		if (!decision.ok) {
			expect(decision.message).toContain("1.5.0");
			expect(decision.message).toContain(version);
		}
	}
	for (const version of ["1.5.0", "1.5.1"]) {
		expect(decideBunVersion(version).ok).toBe(true);
	}
});

test("the command list is Biome then the scripts project then the spirits project", () => {
	const commands = buildCheckCommands("/exec/bun");
	expect(commands).toEqual([
		{ command: "biome", args: ["check", "--error-on-warnings", "."] },
		{ command: "/exec/bun", args: ["check", "--no-script", "--noEmit", "-p", "tsconfig.scripts.json"] },
		{ command: "/exec/bun", args: ["check", "--no-script", "--noEmit", "-p", "packages/spirits/tsconfig.json"] },
	]);
});

test("the entry succeeds on a clean fixture, like the canonical check", async () => {
	const dir = await makeFixture();
	try {
		if (!SUPPORTED) {
			await expectRefusal(dir);
			return;
		}
		const entry = await runEntry(dir);
		const canonical = await runCanonical(dir);
		expect(entry.exitCode).toBe(0);
		expect(canonical.exitCode).toBe(0);
		expect(entry.stdout + entry.stderr).toContain("No type errors");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the entry reports a scripts type error and stops before the spirits project", async () => {
	const dir = await makeFixture();
	try {
		await writeFile(join(dir, "scripts", "ok.ts"), "export const scriptsValue: string = 1;\n");
		// The spirits project has its own error too, so a check that did not stop would report it.
		await writeFile(join(dir, "packages", "spirits", "src", "ok.ts"), "export const spiritsValue: string = 1;\n");
		if (!SUPPORTED) {
			await expectRefusal(dir);
			return;
		}
		const before = await snapshot(dir);
		const entry = await runEntry(dir);
		const canonical = await runCanonical(dir);
		const output = entry.stdout + entry.stderr;
		expect(entry.exitCode).not.toBe(0);
		expect(canonical.exitCode).not.toBe(0);
		expect(output).toContain("scripts/ok.ts");
		expect(output).toContain("TS2322");
		// The first failure stops the run: the spirits project is never checked.
		expect(output).not.toContain("spiritsValue");
		expect(await snapshot(dir)).toEqual(before);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the entry reports a spirits type error after the scripts project passes", async () => {
	const dir = await makeFixture();
	try {
		await writeFile(join(dir, "packages", "spirits", "src", "ok.ts"), "export const spiritsValue: string = 1;\n");
		if (!SUPPORTED) {
			await expectRefusal(dir);
			return;
		}
		const entry = await runEntry(dir);
		const canonical = await runCanonical(dir);
		const output = entry.stdout + entry.stderr;
		expect(entry.exitCode).not.toBe(0);
		expect(canonical.exitCode).not.toBe(0);
		expect(output).toContain("packages/spirits/src/ok.ts");
		expect(output).toContain("TS2322");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the entry treats a Biome warning as a failure and does not check types", async () => {
	const dir = await makeFixture();
	try {
		// `any` is a Biome warning; `--error-on-warnings` is what turns it into a failure.
		await writeFile(join(dir, "scripts", "ok.ts"), "export const scriptsValue: any = 1;\n");
		// Both projects also have type errors, so a run that reached them would report them.
		await writeFile(join(dir, "packages", "spirits", "src", "ok.ts"), "export const spiritsValue: string = 1;\n");
		if (!SUPPORTED) {
			await expectRefusal(dir);
			return;
		}
		const before = await snapshot(dir);
		const entry = await runEntry(dir);
		const output = entry.stdout + entry.stderr;
		expect(entry.exitCode).not.toBe(0);
		expect(output).toContain("warning");
		expect(output).not.toContain("TS2322");
		expect(await snapshot(dir)).toEqual(before);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the real entry matches the running Bun's version gate", async () => {
	const dir = await makeFixture();
	try {
		const entry = await runEntry(dir);
		if (decideBunVersion(Bun.version).ok) {
			expect(entry.exitCode).toBe(0);
		} else {
			expect(entry.exitCode).not.toBe(0);
			expect(entry.stderr).toContain(MINIMUM_BUN_VERSION);
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
