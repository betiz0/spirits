import { expect, test } from "bun:test";
import { join } from "node:path";
import { computeManagedEnv, managedSessionDir, MANAGED_CELL_BUN_ENV } from "../src/managed-pi/environment.ts";
import { CHILD_CELL_BUN_ENV } from "../src/repl/protocol.ts";

const SET_DIR = "/managed/current";
const PACKAGE_DIR = join(SET_DIR, "pi", "node_modules", "@earendil-works", "pi-coding-agent");
const AGENT_DIR = "/home/tester/.spirits/managed-pi/agent";

const SESSION_DIR = join(AGENT_DIR, "sessions");

function compute(env: Record<string, string | undefined>) {
	// The isolated route hands in its fixed session directory.
	return computeManagedEnv({ env, packageDir: PACKAGE_DIR, agentDir: AGENT_DIR, sessionDir: SESSION_DIR });
}

/** The default route passes no session directory. */
function computeDefault(env: Record<string, string | undefined>) {
	return computeManagedEnv({ env, packageDir: PACKAGE_DIR, agentDir: AGENT_DIR });
}

test("uses the resolved isolated agent directory", () => {
	expect(compute({})[ "SPIRITS_CODING_AGENT_DIR"]).toBe(AGENT_DIR);
	// A caller value is not a storage choice: the resolved isolated dir always wins.
	expect(compute({ SPIRITS_CODING_AGENT_DIR: "/home/tester/.spirits/agent" }).SPIRITS_CODING_AGENT_DIR).toBe(
		AGENT_DIR,
	);
	expect(compute({ SPIRITS_CODING_AGENT_DIR: "/tmp/managed-agent" }).SPIRITS_CODING_AGENT_DIR).toBe(AGENT_DIR);
});

test("pins session storage and the package directory", () => {
	const env = compute({ PI_PACKAGE_DIR: "/tmp/decoy" });
	expect(env.SPIRITS_CODING_AGENT_SESSION_DIR).toBe(join(AGENT_DIR, "sessions"));
	expect(managedSessionDir(AGENT_DIR)).toBe(join(AGENT_DIR, "sessions"));
	// The npm package root is the directory the host reads its identity and assets from.
	expect(PACKAGE_DIR).toBe(join(SET_DIR, "pi", "node_modules", "@earendil-works", "pi-coding-agent"));
	expect(env.PI_PACKAGE_DIR).toBe(PACKAGE_DIR);
});

test("leaves the session directory alone when the caller pins none", () => {
	// Pi reads the session directory as the directory itself, not as a parent of the per-project
	// directory it derives from the working directory. Pinning the default route's agent directory
	// here would move new sessions out of the `<agent dir>/sessions/<encoded cwd>/` layout the fork
	// route already wrote, so the default route passes nothing and the inherited value stays.
	expect(computeDefault({}).SPIRITS_CODING_AGENT_SESSION_DIR).toBeUndefined();
	expect(computeDefault({ SPIRITS_CODING_AGENT_SESSION_DIR: "/data/sessions" }).SPIRITS_CODING_AGENT_SESSION_DIR).toBe(
		"/data/sessions",
	);
	// The agent directory is still the resolved one, and the old name is still removed.
	expect(computeDefault({}).SPIRITS_CODING_AGENT_DIR).toBe(AGENT_DIR);
	expect(computeDefault({}).PI_CODING_AGENT_SESSION_DIR).toBeUndefined();
});

test("sets no identity variable, because the official binary reads none", () => {
	// Pi takes the app name and the config directory from `piConfig` in the package.json beside the
	// executable (`APP_NAME = piConfigName || "pi"`), so the overlay is the only thing that can set
	// them. A variable here would be dead on the managed route and would imply a knob that does not
	// exist; the fork route is the one that honors these, and it is not this function's caller.
	const env = compute({ PI_APP_NAME: "elsewhere", PI_CONFIG_DIR: ".elsewhere" });
	expect(env.PI_APP_NAME).toBeUndefined();
	expect(env.PI_CONFIG_DIR).toBeUndefined();
});

test("removes the old agent and session variables", () => {
	const env = compute({ PI_CODING_AGENT_DIR: "/tmp/old-agent", PI_CODING_AGENT_SESSION_DIR: "/tmp/old-sessions" });
	expect(env.PI_CODING_AGENT_DIR).toBeUndefined();
	expect(env.PI_CODING_AGENT_SESSION_DIR).toBeUndefined();
	expect(env.SPIRITS_CODING_AGENT_DIR).toBe(AGENT_DIR);
});

test("preserves api keys and proxy", () => {
	const env = compute({ ANTHROPIC_API_KEY: "secret", HTTPS_PROXY: "http://proxy.test", SPIRITS_API_BASE_URL: "https://api.test" });
	expect(env.ANTHROPIC_API_KEY).toBe("secret");
	expect(env.HTTPS_PROXY).toBe("http://proxy.test");
	expect(env.SPIRITS_API_BASE_URL).toBe("https://api.test");
});

test("pins version check and keeps an explicit telemetry value", () => {
	expect(compute({ PI_SKIP_VERSION_CHECK: "0" }).PI_SKIP_VERSION_CHECK).toBe("1");
	expect(compute({ PI_TELEMETRY: "1" }).PI_TELEMETRY).toBe("1");
});

test("defaults telemetry only when unset", () => {
	expect(compute({}).PI_TELEMETRY).toBe("0");
	expect(compute({ PI_TELEMETRY: "" }).PI_TELEMETRY).toBe("");
});

test("managed の子環境は一式の Bun を名指しする", () => {
	// A set that recorded the Bun digest hands its `<set>/bun` to the environment, and the tsrepl
	// child runs on it (design D5).
	const bunPath = join(SET_DIR, "bun");
	const env = computeManagedEnv({
		env: {},
		packageDir: PACKAGE_DIR,
		agentDir: AGENT_DIR,
		sessionDir: SESSION_DIR,
		cellBunPath: bunPath,
	});
	expect(env[MANAGED_CELL_BUN_ENV]).toBe(bunPath);
});

test("旧形式の set の子環境には cell Bun の変数が入らない", () => {
	// A legacy set recorded no Bun digest, so the launcher names nothing (design D10). A value an
	// outer process left behind is dropped like the `removed` host names: this route verified no
	// runtime, so it must not hand one down.
	expect(compute({})[MANAGED_CELL_BUN_ENV]).toBeUndefined();
	expect(compute({ [MANAGED_CELL_BUN_ENV]: "/elsewhere/bun" })[MANAGED_CELL_BUN_ENV]).toBeUndefined();
});

test("repl 層と managed-pi 層の cell Bun 環境変数名が一致する", () => {
	// The name is declared once per layer because `spirits:repl` may import no other spirits layer
	// and may not reach `constants.ts` (design D6). This is the check that keeps the duplicate from
	// drifting; the duplication itself is registered in docs/architecture/fixed-value-constants.md.
	expect(MANAGED_CELL_BUN_ENV).toBe(CHILD_CELL_BUN_ENV);
});
