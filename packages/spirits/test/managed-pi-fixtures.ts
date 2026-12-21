import { chmod, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOverlayPackageJson, sha256Hex } from "../src/managed-pi/overlay.ts";
import { firstSupportedManifest, type ManagedManifest } from "../src/managed-pi/manifest.ts";
import { managedBunPath, managedInstalledStatePath, managedManifestPath } from "../src/managed-pi/layout.ts";

export const NPM_PACKAGE_NAME = "@earendil-works/pi-coding-agent";

export const OFFICIAL_PACKAGE = `${JSON.stringify(
	{
		name: NPM_PACKAGE_NAME,
		version: "1.10.0",
		type: "module",
		piConfig: { configDir: ".pi" },
		bin: { pi: "dist/bundle/cli.js" },
	},
	null,
	"\t",
)}\n`;

export const PI_SCRIPT = "#!/bin/sh\necho managed-pi \"$@\"\n";

/**
 * Stand-in for the npm tarball's `package/bin/bun`. It is deliberately left non-executable before
 * packing: install must set the mode itself, so a fixture that shipped an executable file could
 * not tell a real chmod from an inherited tarball mode.
 */
export const BUN_SCRIPT = `#!/bin/sh
# bundled-bun fixture: drop the managed launch runtime flags and exec the host entry point.
shift 3
exec "$@"
`;


export interface ManagedFixture {
	root: string;
	work: string;
	manifest: ManagedManifest;
	server: ReturnType<typeof Bun.serve>;
	baseUrl: string;
	/** Paths the fixture server has served, in order. */
	requests: string[];
	/** The body the fixture packed as `package/bin/bun`. */
	bunScript: string;
}

export async function makeManagedFixture(
	options: { setId?: string; extensionBody?: string; piScript?: string } = {},
): Promise<ManagedFixture> {
	const work = await mkdtemp(join(tmpdir(), "spirits-managed-fixture-"));
	// The npm tree the release builds: `pi/package.json` and `pi/pi` beside `pi/node_modules/`, so a
	// launcher built before the npm tree still finds the two files its install touches (design D1).
	const source = join(work, "source");
	const piDir = join(source, "pi");
	const packageDir = join(piDir, "node_modules", NPM_PACKAGE_NAME);
	await mkdir(join(packageDir, "dist", "bundle"), { recursive: true });
	const piScript = options.piScript ?? PI_SCRIPT;
	await writeFile(join(piDir, "package.json"), OFFICIAL_PACKAGE);
	await writeFile(join(piDir, "pi"), piScript);
	await chmod(join(piDir, "pi"), 0o755);
	await writeFile(join(packageDir, "package.json"), OFFICIAL_PACKAGE);
	await writeFile(join(packageDir, "dist", "bundle", "cli.js"), piScript);
	const archive = join(work, "pi.tar.gz");
	const tar = Bun.spawnSync({ cmd: ["tar", "-czf", archive, "-C", source, "pi"] });
	if (tar.exitCode !== 0) throw new Error(tar.stderr.toString());
	const archiveBytes = new Uint8Array(await Bun.file(archive).arrayBuffer());
	// A local stand-in for the npm Bun tarball: `package/bin/bun` inside, served from the fixture,
	// so no test reaches registry.npmjs.org.
	const bunScript = BUN_SCRIPT;
	const bunBin = join(work, "source-bun", "package", "bin");
	await mkdir(bunBin, { recursive: true });
	await writeFile(join(bunBin, "bun"), bunScript);
	const bunArchive = join(work, "bun.tgz");
	const bunTar = Bun.spawnSync({ cmd: ["tar", "-czf", bunArchive, "-C", join(work, "source-bun"), "."] });
	if (bunTar.exitCode !== 0) throw new Error(bunTar.stderr.toString());
	const bunArchiveBytes = new Uint8Array(await Bun.file(bunArchive).arrayBuffer());
	const extensionBody = options.extensionBody ?? "export default function () {}\n";
	const overlay = createOverlayPackageJson(OFFICIAL_PACKAGE);
	const requests: string[] = [];
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			const path = new URL(request.url).pathname;
			requests.push(path);
			if (path === "/pi.tar.gz") return new Response(archiveBytes);
			if (path === "/pi.tar.gz.sha256") return new Response(`${sha256Hex(archiveBytes)}  pi.tar.gz\n`);
			if (path === "/bun.tgz") return new Response(bunArchiveBytes);
			if (path === "/bun.tgz.sha256") return new Response(`${sha256Hex(bunArchiveBytes)}  bun.tgz\n`);
			if (path === "/spirits-extension.js") return new Response(extensionBody);
			return new Response("not found", { status: 404 });
		},
	});
	const baseUrl = `http://127.0.0.1:${server.port}`;
	const base = firstSupportedManifest(
		{ version: "0.1.0", url: `${baseUrl}/spirits-extension.js`, sha256: sha256Hex(extensionBody) },
		{ url: `${baseUrl}/pi.tar.gz`, sha256: sha256Hex(archiveBytes) },
		{ url: `${baseUrl}/bun.tgz`, sha256: sha256Hex(bunArchiveBytes) },
		{ version: "1.10.0-spirits.1", sha256: overlay.sha256 },
	);
	const manifest: ManagedManifest = {
		...base,
		// The release manifest's own id (the npm set, design D5); a test that needs another id — the
		// compiled-binary set a launcher built before the npm tree installed — names it.
		setId: options.setId ?? base.setId,
	};
	const root = join(work, "managed-pi");
	return { root, work, manifest, server, baseUrl, requests, bunScript };
}

/**
 * Rewrite an installed set into the shape a pre-Bun install left behind (design D10): drop the
 * manifest's `bun` member, the state's recorded executable digest, and the placed executable.
 */
export async function stripBunFromInstalledSet(root: string, setId: string): Promise<void> {
	const manifestPath = managedManifestPath(root, setId);
	const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
	delete manifest.bun;
	await writeFile(manifestPath, `${JSON.stringify(manifest, null, "\t")}\n`);
	const statePath = managedInstalledStatePath(root, setId);
	const state = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;
	delete state.bunSha256;
	await writeFile(statePath, `${JSON.stringify(state, null, "\t")}\n`);
	await rm(managedBunPath(root, setId), { force: true });
}

export async function cleanupManagedFixture(fixture: ManagedFixture): Promise<void> {
	fixture.server.stop(true);
	await rm(fixture.work, { recursive: true, force: true });
}

/** True when the path exists as a directory. Used to pin the absence of an agent dir. */
export async function directoryExists(path: string): Promise<boolean> {
	try {
		return (await lstat(path)).isDirectory();
	} catch {
		return false;
	}
}

/** A tiny RPC-speaking stand-in for the official Pi executable. */
export const FAKE_RPC_PI_SCRIPT = `#!/usr/bin/env bun
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const packageDir = process.env.PI_PACKAGE_DIR ?? "";
function packageIdentity() {
	try {
		const pkg = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
		return { name: pkg.piConfig?.name, version: pkg.version };
	} catch {
		return { name: undefined, version: undefined };
	}
}
function writeJson(path, value) {
	if (!path) return;
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value, null, "\\t") + "\\n");
}
if (args.includes("--version")) {
	const identity = packageIdentity();
	console.log(identity.version ?? "0.0.0");
	process.exit(0);
}
if (args.includes("--help")) {
	console.log("fake managed pi help");
	process.exit(0);
}
const statePath = process.env.MANAGED_PI_COMPAT_PROBE_STATE;
const resultPath = process.env.MANAGED_PI_COMPAT_PROBE_RESULT;
const purposePath = process.env.MANAGED_PI_COMPAT_PROBE_PURPOSE;
function readStates(path) {
	try {
		return JSON.parse(readFileSync(path, "utf8")).purposeStates ?? {};
	} catch {
		return {};
	}
}
function respond(id, command, data) {
	process.stdout.write(JSON.stringify({ type: "response", id, command, success: true, data }) + "\\n");
}
function respondError(id, command, error) {
	process.stdout.write(JSON.stringify({ type: "response", id, command, success: false, error }) + "\\n");
}
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
	buffer += chunk;
	for (;;) {
		const newline = buffer.indexOf("\\n");
		if (newline === -1) break;
		const line = buffer.slice(0, newline).trim();
		buffer = buffer.slice(newline + 1);
		if (!line) continue;
		const request = JSON.parse(line);
		if (request.type === "get_state") {
			const identity = packageIdentity();
			writeJson(statePath, {
				sessionStarted: true,
				tools: ["tsrepl", "manage_todos"],
				commands: ["model", "clear", "compat-redacted-command"],
				hostVersion: identity.version,
				hostRuntime: typeof Bun !== "undefined" ? "bun " + Bun.version : "unknown",
				appName: identity.name,
				packageDir: process.env.PI_PACKAGE_DIR,
				agentDir: process.env.SPIRITS_CODING_AGENT_DIR,
				oldAgentDir: process.env.PI_CODING_AGENT_DIR,
				apiKey: process.env.ANTHROPIC_API_KEY,
				proxy: process.env.HTTPS_PROXY,
				settingsKeys: ["defaultProvider", "models"],
				sessionEntries: 0,
				model: { provider: "compat-fake", id: "fake-model" },
				thinkingLevel: "off",
				apis: {
					getSettings: true,
					appendEntry: true,
					setModel: true,
					setThinkingLevel: true,
					sessionManager: true,
					roleApi: false,
				},
			});
			respond(request.id, "get_state", { sessionId: "fake-session", thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", autoCompactionEnabled: true, messageCount: 0, pendingMessageCount: 0 });
		} else if (request.type === "get_commands") {
			respond(request.id, "get_commands", { commands: [{ name: "model" }, { name: "clear" }] });
		} else if (request.type === "set_model") {
			if (request.provider === "spirits" && request.modelId === "auto") {
				respondError(request.id, "set_model", "virtual model unavailable in the fixture");
			} else {
				respond(request.id, "set_model", { provider: request.provider, id: request.modelId });
			}
		} else if (request.type === "abort") {
			writeJson(resultPath, {
				text: "rlm: 呼び出しは中断されました。",
				isError: false,
				bypassedPiHooks: true,
				rlmUsage: [{ type: "custom", customType: "rlm_usage", outcome: "aborted" }],
			});
			respond(request.id, "abort", {});
			process.stdout.write(JSON.stringify({ type: "agent_settled", aborted: true }) + "\\n");
		} else if (request.type === "prompt") {
			const message = String(request.message ?? "");
			if (message.startsWith("/compat-auxiliary")) {
				// The fixture reports the same shape a host with no reachable tool definition gives.
				writeJson(resultPath, { toolRegistered: true, direct: null });
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-data-sources")) {
				writeJson(resultPath, {
					auth: { stored: { configured: true, source: "stored" }, control: { configured: false } },
					externalExtension: { commandName: "compat-redacted-command", commandObserved: true },
					commands: ["compat-redacted-command"],
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-purpose-state")) {
				const label = message.slice("/compat-purpose-state".length).trim() || "current";
				writeJson(purposePath, {
					purposeStates: {
						...readStates(purposePath),
						[label]: { sessionId: "fake-session", messageEntries: 4, todoEntries: 1 },
					},
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-purpose-model")) {
				writeJson(resultPath, {
					before: { level: "off", model: { provider: "compat-fake", id: "fake-model" }, defaults: { defaultProvider: "compat-fake", defaultModel: "fake-model" } },
					after: { level: "low", model: { provider: "compat-fake", id: "fake-model" }, defaults: { defaultProvider: "compat-fake", defaultModel: "fake-model" } },
					levelChanged: true,
					setModelResult: true,
					defaultsChanged: false,
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-data-read")) {
				writeJson(resultPath, {
					settingsKeys: ["defaultProvider", "models"],
					sessionEntries: 1,
					model: { provider: "compat-fake", id: "fake-model" },
					thinkingLevel: "off",
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-data-write")) {
				writeJson(resultPath, { sessionWritten: true, sessionReadBack: true, entries: 1 });
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-model-write")) {
				writeJson(resultPath, {
					modelChanged: true,
					thinkingLevelChanged: true,
					model: { provider: "compat-fake", id: "fake-model" },
					thinkingLevel: "low",
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else if (message.startsWith("/compat-settings-write")) {
				writeJson(resultPath, {
					available: false,
					detail: "the Pi extension API does not expose a persistent settings write",
				});
				respond(request.id, "prompt", { disposition: "handled" });
			} else {
				respond(request.id, "prompt", { disposition: "started" });
				process.stdout.write(JSON.stringify({ type: "tool_execution_start", toolCallId: "fake-tool", toolName: "tsrepl", args: { code: "return 1 + 1" } }) + "\\n");
				process.stdout.write(JSON.stringify({ type: "tool_execution_end", toolCallId: "fake-tool", toolName: "tsrepl", result: { content: [] }, isError: false }) + "\\n");
				process.stdout.write(JSON.stringify({ type: "agent_settled", aborted: false }) + "\\n");
			}
		} else {
			respondError(request.id, String(request.type), "unsupported fixture command");
		}
	}
});
`;
