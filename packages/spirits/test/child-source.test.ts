/**
 * Where the cell child's program text comes from.
 *
 * The interesting case is the one production never takes: a development run has no embedded body, and the
 * body it feeds the child still has to reach the entry file from a directory that holds none of the source
 * tree.
 */

import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childSource } from "../src/repl/child-source.ts";

test("定数があるときはその文字列をそのまま返す", () => {
	const body = "console.log(1);\n";
	expect(childSource({ embedded: body })).toBe(body);
	// Rewrapping is what would make the running text differ from the text the build checked.
	expect(childSource({ embedded: "  " })).toBe("  ");
});

test("定数が無いときは入口ファイルを絶対パスで読み込む本体を返す", () => {
	const body = childSource();
	// The body is a loader rather than the entry file's own text. A body read from standard input has no
	// directory of its own, and the child starts in a neutral one, so only an absolute specifier reaches the
	// entry's `./cell.ts`-style imports.
	expect(body).toMatch(/^import "file:\/\/.+\/src\/repl\/child-entry\.ts";\n$/);
});

test("開発実行の本体は子の入口に届く", () => {
	// The claim worth testing is that the text arrives: from a directory with nothing in it, the body loads
	// the entry file, and the entry file loads its own relative imports.
	const directory = mkdtempSync(join(tmpdir(), "spirits-child-source-"));
	const run = spawnSync(process.execPath, ["--no-env-file", "run", "-"], {
		cwd: directory,
		input: childSource(),
		encoding: "utf8",
	});
	// The entry point starts the supervisor only when the environment names it, so this run imports the
	// module and leaves. A body that could not resolve anything says so here.
	expect(run.stderr).not.toContain("Cannot find module");
	expect(run.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
	expect(run.status).toBe(0);
});
