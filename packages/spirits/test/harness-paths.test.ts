import { expect, test } from "bun:test";
import path from "node:path";
import { ENV_AGENT_DIR, MEMORY_ARCHIVE_TIME_PATTERN } from "../src/constants.ts";
import {
	getAgentDir,
	memoryArchiveDir,
	memoryDir,
	notesArchiveFileName,
	notesArchivePath,
	notesPath,
	promptBackupPath,
	promptOverridePath,
	skillsDir,
} from "../src/harness/paths.ts";

const AGENT_DIR = "/tmp/spirits-agent-paths-test";

function withAgentDir(dir: string, run: () => void): void {
	const previous = process.env[ENV_AGENT_DIR];
	process.env[ENV_AGENT_DIR] = dir;
	try {
		run();
	} finally {
		if (previous === undefined) {
			delete process.env[ENV_AGENT_DIR];
		} else {
			process.env[ENV_AGENT_DIR] = previous;
		}
	}
}

test("paths follow SPIRITS_CODING_AGENT_DIR", () => {
	withAgentDir(AGENT_DIR, () => {
		expect(getAgentDir()).toBe(AGENT_DIR);
		expect(memoryDir(getAgentDir())).toBe(path.join(AGENT_DIR, "memory"));
		expect(notesPath(AGENT_DIR)).toBe(path.join(AGENT_DIR, "memory", "notes.md"));
		expect(skillsDir(AGENT_DIR)).toBe(path.join(AGENT_DIR, "skills"));
	});
});

test("note archive lives under memory/archive with a basic-form name", () => {
	expect(memoryArchiveDir(AGENT_DIR)).toBe(path.join(AGENT_DIR, "memory", "archive"));
	const time = new Date("2026-12-18T11:40:43.123Z");
	expect(notesArchiveFileName(time)).toBe("notes-20261218T114043.123Z.md");
	expect(MEMORY_ARCHIVE_TIME_PATTERN.test("20261218T114043.123Z")).toBe(true);
	expect(notesArchivePath(AGENT_DIR, time)).toBe(
		path.join(AGENT_DIR, "memory", "archive", "notes-20261218T114043.123Z.md"),
	);
});

test("override lives in prompts subdir", () => {
	expect(promptOverridePath(AGENT_DIR)).toBe(
		path.join(AGENT_DIR, "prompts", "spirits", "code-mode.md"),
	);
	expect(promptBackupPath(AGENT_DIR)).toBe(
		path.join(AGENT_DIR, "prompts", "spirits", "code-mode.md.bak"),
	);
});
