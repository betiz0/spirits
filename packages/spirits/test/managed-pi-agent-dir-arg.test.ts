/**
 * The `--agent-dir` resolution table.
 *
 * Every expectation here is written independently of the host's source, from the rule the change
 * specifies, so that the measurement against the official host binary (`docs/spirits-host-upgrade.md`
 * procedure 7) can disagree with it. The eleven rules of `src/managed-pi/agent-dir-arg.ts` are one
 * `test(...)` each, and the last case pins that the old variable name is still not a storage choice.
 */
import { expect, test } from "bun:test";
import { join } from "node:path";
import { resolveLaunchAgentDir } from "../src/managed-pi/agent-dir-arg.ts";

/** A home that is not the runner's, so a leaked `homedir()` cannot pass by accident. */
const HOME = "/home/spirits-tester";
/** A working directory that is not the runner's, for the relative-value rule. */
const CWD = "/work/project";

function resolveAgentDir(
	args: readonly string[],
	env: Record<string, string | undefined> = {},
): ReturnType<typeof resolveLaunchAgentDir> {
	return resolveLaunchAgentDir({ args, env, home: HOME, cwd: CWD });
}

test("(1) --agent-dir beats SPIRITS_CODING_AGENT_DIR", () => {
	const selection = resolveAgentDir(["--agent-dir", "/tmp/from-flag"], {
		SPIRITS_CODING_AGENT_DIR: "/tmp/from-env",
	});
	expect(selection.agentDir).toBe("/tmp/from-flag");
	expect(selection.source).toBe("agent-dir-arg");
});

test("(2) the last --agent-dir wins", () => {
	const selection = resolveAgentDir(["--agent-dir", "/tmp/first", "-e", "bundle.js", "--agent-dir", "/tmp/second"]);
	expect(selection.agentDir).toBe("/tmp/second");
	expect(selection.source).toBe("agent-dir-arg");
});

test("(3) scanning stops at the first -- in the list handed to the host", () => {
	const selection = resolveAgentDir(["--model", "spirits/auto", "--", "--agent-dir", "/tmp/prompt-only"]);
	expect(selection.agentDir).toBe(join(HOME, ".spirits", "agent"));
	expect(selection.source).toBe("default");
});

test("(4) ~ and ~/... expand to the home directory", () => {
	expect(resolveAgentDir(["--agent-dir", "~/work/agent"]).agentDir).toBe(join(HOME, "work/agent"));
	expect(resolveAgentDir(["--agent-dir", "~"]).agentDir).toBe(HOME);
});

test("(5) a file:// value becomes a path", () => {
	expect(resolveAgentDir(["--agent-dir", "file:///tmp/url-agent"]).agentDir).toBe("/tmp/url-agent");
});

test("(6) a relative flag value resolves against the launch working directory", () => {
	expect(resolveAgentDir(["--agent-dir", "rel-agent"]).agentDir).toBe(join(CWD, "rel-agent"));
});

test("(7) --agent-dir without a value names no directory", () => {
	const missing = resolveAgentDir(["--agent-dir"], { SPIRITS_CODING_AGENT_DIR: "/tmp/from-env" });
	expect(missing.agentDir).toBeUndefined();
	expect(missing.source).toBe("agent-dir-arg-without-value");

	// An empty value is no value to the host either.
	const empty = resolveAgentDir(["--model", "spirits/auto", "--agent-dir", ""]);
	expect(empty.agentDir).toBeUndefined();
	expect(empty.source).toBe("agent-dir-arg-without-value");

	// The host takes the next token as the value whatever it is, so this one names that token. It is a
	// directory the host will try to use, which is why it is a value here too rather than an error.
	const followingFlag = resolveAgentDir(["--agent-dir", "--continue"]);
	expect(followingFlag.agentDir).toBe(join(CWD, "--continue"));
});

test("(8) --agent-dir=<dir> is not read", () => {
	const selection = resolveAgentDir(["--agent-dir=/tmp/eq-agent", "hello"]);
	expect(selection.agentDir).toBe(join(HOME, ".spirits", "agent"));
	expect(selection.source).toBe("default");
});

test("(9) SPIRITS_CODING_AGENT_DIR is expanded the way the host reads it", () => {
	expect(resolveAgentDir([], { SPIRITS_CODING_AGENT_DIR: "~/from-env-agent" }).agentDir).toBe(
		join(HOME, "from-env-agent"),
	);
	expect(resolveAgentDir([], { SPIRITS_CODING_AGENT_DIR: "file:///tmp/from-url-agent" }).agentDir).toBe(
		"/tmp/from-url-agent",
	);
	// The host's `getAgentDir()` expands and never resolves, so a relative value stays relative here.
	const relative = resolveAgentDir([], { SPIRITS_CODING_AGENT_DIR: "rel-env-agent" });
	expect(relative.agentDir).toBe("rel-env-agent");
	expect(relative.source).toBe("env");
});

test("(10) a list that opens with -- is not scanned", () => {
	const selection = resolveAgentDir(["--", "--agent-dir", "/tmp/not-an-option"], {
		SPIRITS_CODING_AGENT_DIR: "/tmp/from-env",
	});
	expect(selection.agentDir).toBe("/tmp/from-env");
	expect(selection.source).toBe("env");
});

test("(11) a list that opens with --agent-dir is scanned", () => {
	const selection = resolveAgentDir(["--agent-dir", "/tmp/passed-agent"]);
	expect(selection.agentDir).toBe("/tmp/passed-agent");
	expect(selection.source).toBe("agent-dir-arg");
});

test("PI_CODING_AGENT_DIR is still not read as a storage choice", () => {
	const selection = resolveAgentDir([], { PI_CODING_AGENT_DIR: "/tmp/old-agent" });
	expect(selection.agentDir).toBe(join(HOME, ".spirits", "agent"));
	expect(selection.source).toBe("default");
});
