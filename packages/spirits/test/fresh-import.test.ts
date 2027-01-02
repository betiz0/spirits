import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { importCwdModule } from "../src/repl/fresh-import.ts";

function tempDir(): string {
	return mkdtempSync(path.join(tmpdir(), "spirits-fresh-import-"));
}

function urlOf(dir: string, name: string): string {
	return pathToFileURL(path.join(dir, name)).href;
}

function write(dir: string, name: string, source: string): void {
	writeFileSync(path.join(dir, name), source);
}

function signal(): AbortSignal {
	return new AbortController().signal;
}

async function read(target: string, fresh: boolean, abort: AbortSignal = signal()): Promise<Record<string, unknown>> {
	return (await importCwdModule(target, fresh, abort)) as Record<string, unknown>;
}

function remove(dir: string): void {
	rmSync(dir, { recursive: true, force: true });
}

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() > deadline) throw new Error("timed out waiting for the module to start");
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

test("fresh re-reads the entry, its direct dependency, and its indirect dependency", async () => {
	const dir = tempDir();
	try {
		write(dir, "b.ts", "export const value = 1;\n");
		write(dir, "a.ts", 'import { value } from "./b.ts";\nexport const v = value;\n');
		write(dir, "main.ts", 'import { v } from "./a.ts";\nexport const value = v;\n');

		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(1);

		write(dir, "b.ts", "export const value = 2;\n");
		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(2);

		write(dir, "a.ts", 'import { value } from "./b.ts";\nexport const v = value + 10;\n');
		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(12);

		write(dir, "main.ts", 'import { v } from "./a.ts";\nexport const value = v + 100;\n');
		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(112);
	} finally {
		remove(dir);
	}
});

test("import.meta.dir stays the module's directory", async () => {
	const dir = tempDir();
	try {
		write(dir, "meta.ts", "export const dir = import.meta.dir;\n");
		expect((await read(urlOf(dir, "meta.ts"), true)).dir).toBe(realpathSync(dir));
	} finally {
		remove(dir);
	}
});

test("plain imports stay cached and fresh does not replace the cache", async () => {
	const dir = tempDir();
	try {
		write(dir, "m.ts", "export const v = 1;\n");
		expect((await read(urlOf(dir, "m.ts"), false)).v).toBe(1);
		write(dir, "m.ts", "export const v = 2;\n");
		expect((await read(urlOf(dir, "m.ts"), true)).v).toBe(2);
		expect((await read(urlOf(dir, "m.ts"), false)).v).toBe(1);
	} finally {
		remove(dir);
	}
});

test("concurrent fresh imports and a plain import return their own values", async () => {
	const dir = tempDir();
	try {
		write(dir, "a-dep.ts", "export const dep = 1;\n");
		write(dir, "b-dep.ts", "export const dep = 1;\n");
		write(dir, "a.ts", 'import { dep } from "./a-dep.ts";\nexport const v = dep;\n');
		write(dir, "b.ts", 'import { dep } from "./b-dep.ts";\nexport const v = dep;\n');
		expect((await read(urlOf(dir, "a.ts"), false)).v).toBe(1);
		expect((await read(urlOf(dir, "b.ts"), false)).v).toBe(1);

		write(dir, "a-dep.ts", "export const dep = 2;\n");
		write(dir, "b-dep.ts", "export const dep = 2;\n");
		const [a, b, plain] = await Promise.all([
			read(urlOf(dir, "a.ts"), true),
			read(urlOf(dir, "b.ts"), true),
			read(urlOf(dir, "a.ts"), false),
		]);
		expect(a.v).toBe(2);
		expect(b.v).toBe(2);
		expect(plain.v).toBe(1);
	} finally {
		remove(dir);
	}
});

test("a short fresh import does not end the generation of a deeper concurrent one", async () => {
	const dir = tempDir();
	const depth = 30;
	try {
		// The single-file module would finish first and clear the generation while the chain still resolves.
		for (let i = 0; i < depth; i++) {
			write(dir, `deep${i}.ts`, `import { v as next } from "./deep${i + 1}.ts";\nexport const v = next;\n`);
		}
		write(dir, `deep${depth}.ts`, "export const v = 1;\n");
		write(dir, "short.ts", "export const v = 1;\n");
		expect((await read(urlOf(dir, "deep0.ts"), false)).v).toBe(1);
		expect((await read(urlOf(dir, "short.ts"), false)).v).toBe(1);

		write(dir, `deep${depth}.ts`, "export const v = 2;\n");
		write(dir, "short.ts", "export const v = 2;\n");
		const [deep, short] = await Promise.all([
			read(urlOf(dir, "deep0.ts"), true),
			read(urlOf(dir, "short.ts"), true),
		]);
		expect(deep.v).toBe(2);
		expect(short.v).toBe(2);
	} finally {
		remove(dir);
	}
});

test("a fresh import that never settles does not block the next one after abort", async () => {
	const dir = tempDir();
	const key = "__spiritsFreshHangStarted";
	try {
		write(
			dir,
			"hang.ts",
			`globalThis[${JSON.stringify(key)}] = true;\nawait new Promise(() => {});\nexport const v = 1;\n`,
		);
		write(dir, "m.ts", "export const v = 5;\n");
		const hold = new AbortController();
		const hanging = importCwdModule(urlOf(dir, "hang.ts"), true, hold.signal);
		// Abort only after the module's top level has started, so the test covers a real in-flight import.
		await waitFor(() => (globalThis as Record<string, unknown>)[key] === true);
		hold.abort();
		await expect(hanging).rejects.toBeDefined();
		expect((await read(urlOf(dir, "m.ts"), true)).v).toBe(5);
	} finally {
		delete (globalThis as Record<string, unknown>)[key];
		remove(dir);
	}
});

test("a plain import that never settles does not block another plain import", async () => {
	const dir = tempDir();
	try {
		write(dir, "hang.ts", "await new Promise(() => {});\nexport const v = 1;\n");
		write(dir, "m.ts", "export const v = 7;\n");
		const hold = new AbortController();
		// A plain import is not raced with the signal, so the hanging one is left pending on purpose.
		void importCwdModule(urlOf(dir, "hang.ts"), false, hold.signal);
		expect((await read(urlOf(dir, "m.ts"), false)).v).toBe(7);
		hold.abort();
	} finally {
		remove(dir);
	}
});

test("a call aborted while waiting throws and does not import", async () => {
	const dir = tempDir();
	const key = "__spiritsFreshWaiterCount";
	try {
		write(dir, "hang.ts", "await new Promise(() => {});\nexport const v = 1;\n");
		write(
			dir,
			"m.ts",
			`globalThis[${JSON.stringify(key)}] = (globalThis[${JSON.stringify(key)}] ?? 0) + 1;\nexport const v = 9;\n`,
		);
		write(dir, "other.ts", "export const v = 1;\n");
		const hold = new AbortController();
		const holding = importCwdModule(urlOf(dir, "hang.ts"), true, hold.signal);
		const waiter = new AbortController();
		const waiting = importCwdModule(urlOf(dir, "m.ts"), true, waiter.signal);
		waiter.abort();
		await expect(waiting).rejects.toBeDefined();
		// Release the prior fresh and finish another fresh before checking the target was never imported.
		hold.abort();
		await holding.catch(() => {});
		expect((await read(urlOf(dir, "other.ts"), true)).v).toBe(1);
		expect((globalThis as Record<string, unknown>)[key]).toBeUndefined();
	} finally {
		delete (globalThis as Record<string, unknown>)[key];
		remove(dir);
	}
});

test("a syntax error is followed by the fixed value", async () => {
	const dir = tempDir();
	try {
		write(dir, "m.ts", "export const v = ;\n");
		await expect(read(urlOf(dir, "m.ts"), true)).rejects.toThrow();
		write(dir, "m.ts", "export const v = 3;\n");
		expect((await read(urlOf(dir, "m.ts"), true)).v).toBe(3);
	} finally {
		remove(dir);
	}
});

test("a bare package keeps its module instances across fresh imports", async () => {
	const dir = tempDir();
	const key = "__spiritsFreshPackageCount";
	try {
		mkdirSync(path.join(dir, "node_modules", "p"), { recursive: true });
		write(dir, "node_modules/p/package.json", JSON.stringify({ name: "p", version: "1.0.0", main: "index.js" }));
		write(
			dir,
			"node_modules/p/state.js",
			`globalThis[${JSON.stringify(key)}] = (globalThis[${JSON.stringify(key)}] ?? 0) + 1;\nexport const n = globalThis[${JSON.stringify(key)}];\n`,
		);
		write(dir, "node_modules/p/index.js", 'import { n } from "./state.js";\nexport const value = n;\n');
		write(dir, "main.ts", 'import { value as pkg } from "p";\nexport const value = pkg;\n');

		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(1);
		expect((await read(urlOf(dir, "main.ts"), true)).value).toBe(1);
		// A plain read of the package's own file must not evaluate it again either.
		await read(urlOf(dir, "node_modules/p/state.js"), false);
		expect((globalThis as Record<string, unknown>)[key]).toBe(1);
	} finally {
		delete (globalThis as Record<string, unknown>)[key];
		remove(dir);
	}
});

test("a fresh import of a node_modules module does not re-read its dependencies", async () => {
	const dir = tempDir();
	try {
		mkdirSync(path.join(dir, "node_modules", "p"), { recursive: true });
		write(dir, "node_modules/p/package.json", JSON.stringify({ name: "p", version: "1.0.0", main: "index.js" }));
		write(dir, "node_modules/p/dep.js", "export const d = 1;\n");
		write(dir, "node_modules/p/index.js", 'import { d } from "./dep.js";\nexport const v = d;\n');
		const target = urlOf(dir, "node_modules/p/index.js");
		expect((await read(target, false)).v).toBe(1);
		write(dir, "node_modules/p/dep.js", "export const d = 2;\n");
		expect((await read(target, true)).v).toBe(1);
	} finally {
		remove(dir);
	}
});
