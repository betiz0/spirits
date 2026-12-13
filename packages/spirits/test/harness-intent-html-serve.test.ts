/**
 * The read-only server behind `intent.html`: what it answers, what it refuses, and when it listens.
 *
 * Every case drives the real listener on a port it allocated and handed over through the environment, so
 * what is measured is an HTTP exchange and not a pair of stubs agreeing. The `openspec` CLI is never run:
 * the resolver is a map from a change name to the directory the case made, and the address list is
 * injected so no case depends on the interfaces of the machine running it.
 */

import { expect, test } from "bun:test";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { createConnection, createServer, type Server as NetServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	DEFAULT_INTENT_HTML_ADDRESS,
	ENV_INTENT_HTML_ADDRESS,
	ENV_INTENT_HTML_PORT,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_LISTEN_FAILED_NOTICE,
	REVIEW_HTML_FILE_NAME,
} from "../src/constants.ts";
import {
	type IntentHtmlServer,
	createIntentHtmlServer,
	registerIntentHtmlServing,
} from "../src/harness/intent/serve.ts";
import type { IntentHtmlPage } from "../src/shared/intent-html-serving.ts";
import { asExtensionApi } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";

/** A port nothing is listening on right now: take one, read it, let it go. */
async function freePort(): Promise<number> {
	const probe = createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const address = probe.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	await new Promise<void>((resolve) => probe.close(() => resolve()));
	return port;
}

/** Whether something accepts a TCP connection on the port. */
async function reachable(port: number): Promise<boolean> {
	return await new Promise<boolean>((resolve) => {
		const socket = createConnection({ host: "127.0.0.1", port });
		socket.once("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});
}

/** One HTTP/1.1 request, and the whole response as text. Raw so a path a URL client would normalise survives. */
async function rawExchange(port: number, method: string, target: string): Promise<string> {
	return await new Promise<string>((resolve, reject) => {
		const chunks: Buffer[] = [];
		const socket = createConnection({ host: "127.0.0.1", port }, () => {
			socket.write(`${method} ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
		});
		socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
		socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		socket.on("error", reject);
		socket.setTimeout(2_000, () => {
			socket.destroy(new Error("HTTP exchange timed out"));
		});
	});
}

/** The status code of a raw response. */
function statusOf(response: string): number {
	return Number(response.split("\r\n")[0]?.split(" ")[1] ?? "0");
}

/** The body of a raw response, after the blank line that ends the headers. */
function bodyOf(response: string): string {
	const split = response.indexOf("\r\n\r\n");
	return split < 0 ? "" : response.slice(split + 4);
}

/** A change directory the resolver names, with whatever `intent.html` the case wants there. */
async function makeChange(options: {
	root: string;
	change: string;
	html?: string | undefined;
	/** The review page's body, written beside the intent page when the case wants one. */
	review?: string | undefined;
	/** What `intent.html` is instead of a regular file, when the case wants something else. */
	kind?: "directory" | "symlink" | "fifo";
}): Promise<{ changeRoot: string; page: string }> {
	const changeRoot = path.join(options.root, "openspec", "changes", options.change);
	const page = path.join(changeRoot, INTENT_HTML_FILE_NAME);
	await mkdir(changeRoot, { recursive: true });
	if (options.review !== undefined) await writeFile(path.join(changeRoot, REVIEW_HTML_FILE_NAME), options.review, "utf8");
	if (options.kind === "directory") {
		await mkdir(page, { recursive: true });
	} else if (options.kind === "symlink") {
		const target = path.join(options.root, "outside.html");
		await writeFile(target, "<!doctype html><p>outside</p>", "utf8");
		await symlink(target, page);
	} else if (options.kind === "fifo") {
		const created = Bun.spawn(["mkfifo", page], { stdout: "ignore", stderr: "pipe" });
		const exitCode = await created.exited;
		if (exitCode !== 0) throw new Error(`mkfifo exited with ${exitCode}: ${await new Response(created.stderr).text()}`);
	} else if (options.html !== undefined) {
		await writeFile(page, options.html, "utf8");
	}
	return { changeRoot, page };
}

/** A change name the resolver knows, mapped to its directory. */
type DirectoryMap = Readonly<Record<string, string>>;

function resolverFor(directories: DirectoryMap) {
	return async (changeName: string) => {
		const changeRoot = directories[changeName];
		return changeRoot === undefined
			? ({ kind: "error" as const, reason: `no change named ${changeName}` } satisfies { kind: "error"; reason: string })
			: ({ kind: "ok" as const, changeRoot } satisfies { kind: "ok"; changeRoot: string });
	};
}

/** The server under test, on a port it allocated, with the addresses the case names. */
async function serveHarness(options: {
	directories: DirectoryMap;
	port?: number;
	address?: string;
	addresses?: readonly string[];
}): Promise<{
	server: IntentHtmlServer;
	port: number;
	notices: Array<{ message: string; type: string | undefined }>;
	start: (changeName: string, mode?: string, page?: IntentHtmlPage) => Promise<readonly string[]>;
}> {
	const port = options.port ?? (await freePort());
	const notices: Array<{ message: string; type: string | undefined }> = [];
	const server = createIntentHtmlServer({
		resolveChangeRoot: resolverFor(options.directories),
		env: {
			[ENV_INTENT_HTML_ADDRESS]: options.address ?? DEFAULT_INTENT_HTML_ADDRESS,
			[ENV_INTENT_HTML_PORT]: String(port),
		},
		listAddresses: () => options.addresses ?? ["192.0.2.10"],
	});
	const start = (changeName: string, mode = "tui", page: IntentHtmlPage = "intent") =>
		server.ensureStarted({
			mode,
			changeName,
			page,
			notify: (message, type) => void notices.push({ message, type }),
		});
	return { server, port, notices, start };
}

test("GET returns the change intent.html", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });

	expect(await start("add-one")).toEqual([`http://192.0.2.10:${port}/add-one/intent.html`]);
	const response = await rawExchange(port, "GET", "/add-one/intent.html");

	expect(statusOf(response)).toBe(200);
	expect(response.toLowerCase()).toContain("content-type: text/html; charset=utf-8");
	expect(response.toLowerCase()).toContain("cache-control: no-store");
	expect(bodyOf(response)).toBe("<!doctype html><p>one</p>");
	await server.close();
});

test("HEAD has the same status and no body", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-head-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
	await start("add-one");

	const get = await rawExchange(port, "GET", "/add-one/intent.html");
	const head = await rawExchange(port, "HEAD", "/add-one/intent.html");

	expect(statusOf(head)).toBe(statusOf(get));
	expect(head.toLowerCase()).toContain("content-type: text/html; charset=utf-8");
	expect(bodyOf(head)).toBe("");
	await server.close();
});

test("a query string still returns the file", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-query-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>query</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
	await start("add-one");

	const response = await rawExchange(port, "GET", "/add-one/intent.html?x=1");

	expect(statusOf(response)).toBe(200);
	expect(bodyOf(response)).toBe("<!doctype html><p>query</p>");
	await server.close();
});

test("a rewritten file is what the next GET returns", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-rewrite-"));
	const { changeRoot, page } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>first</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
	await start("add-one");
	expect(bodyOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toContain("first");

	await writeFile(page, "<!doctype html><p>second</p>", "utf8");

	expect(bodyOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toContain("second");
	await server.close();
});

test("two changes share one server", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-two-"));
	const one = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const two = await makeChange({ root, change: "add-two", html: "<!doctype html><p>two</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": one.changeRoot, "add-two": two.changeRoot } });

	const first = await start("add-one");
	const second = await start("add-two");

	expect(first).toEqual([`http://192.0.2.10:${port}/add-one/intent.html`]);
	expect(second).toEqual([`http://192.0.2.10:${port}/add-two/intent.html`]);
	expect(bodyOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toContain("one");
	expect(bodyOf(await rawExchange(port, "GET", "/add-two/intent.html"))).toContain("two");
	await server.close();
});

test("writes that overlap during startup each get their own change URL", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-overlap-"));
	const one = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const two = await makeChange({ root, change: "add-two", html: "<!doctype html><p>two</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": one.changeRoot, "add-two": two.changeRoot } });

	const [first, second] = await Promise.all([start("add-one"), start("add-two")]);

	expect(first).toEqual([`http://192.0.2.10:${port}/add-one/intent.html`]);
	expect(second).toEqual([`http://192.0.2.10:${port}/add-two/intent.html`]);
	expect(bodyOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toContain("one");
	expect(bodyOf(await rawExchange(port, "GET", "/add-two/intent.html"))).toContain("two");
	await server.close();
});

test("GET does not change the file", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-readonly-"));
	const { changeRoot, page } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>still</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
	await start("add-one");
	const before = await Bun.file(page).text();

	await rawExchange(port, "GET", "/add-one/intent.html");

	expect(await Bun.file(page).text()).toBe(before);
	await server.close();
});

test("the notice lists each non-loopback ipv4", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-hosts-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({
		directories: { "add-one": changeRoot },
		addresses: ["192.0.2.10", "198.51.100.7"],
	});

	const urls = await start("add-one");

	expect(urls).toEqual([
		`http://192.0.2.10:${port}/add-one/intent.html`,
		`http://198.51.100.7:${port}/add-one/intent.html`,
	]);
	expect(urls.join(" ")).not.toContain("localhost");
	await server.close();
});

// 特定の IP で待つときは、そのアドレスだけが URL のホストになる (spec 意図編集 HTML の URL のホスト).
test("a specific listen address is the only url host", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-one-host-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({
		directories: { "add-one": changeRoot },
		address: "127.0.0.1",
		addresses: ["192.0.2.10"],
	});

	expect(await start("add-one")).toEqual([`http://127.0.0.1:${port}/add-one/intent.html`]);
	await server.close();
});

test("no non-loopback ipv4 means no url", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-no-host-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot }, addresses: [] });

	// The server still starts and answers; it has no address to name in a notice.
	expect(await start("add-one")).toEqual([]);
	expect(statusOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toBe(200);
	await server.close();
});

test("missing change, other path, and dotdot are 404", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-404-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { changeRoot: emptyChangeRoot } = await makeChange({ root, change: "empty-change" });
	await writeFile(path.join(root, "outside.html"), "<!doctype html><p>outside</p>", "utf8");
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot, "empty-change": emptyChangeRoot } });
	await start("add-one");

	const cases = [
		"/missing/intent.html",
		"/empty-change/intent.html",
		"/add-one/intent.md",
		"/add-one/",
		"/add-one",
		"/",
		"/add-one/../outside.html",
		"/add-one/%2e%2e/intent.html",
		"/add-one%2f..%2foutside.html/intent.html",
		"/add-one/intent.html/",
		"/add-one\\..\\outside.html",
	];
	for (const target of cases) {
		const response = await rawExchange(port, "GET", target);
		expect(statusOf(response), target).toBe(404);
		// No listing: the refusal names no change and no directory.
		expect(bodyOf(response), target).not.toContain("add-one");
	}
	await server.close();
});

test("a non-regular intent.html is 404", async () => {
	for (const kind of ["directory", "symlink", "fifo"] as const) {
		const root = await mkdtemp(path.join(tmpdir(), `spirits-intent-serve-${kind}-`));
		const { changeRoot } = await makeChange({ root, change: "add-one", kind });
		const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
		await start("add-one");

		expect(statusOf(await rawExchange(port, "GET", "/add-one/intent.html")), kind).toBe(404);
		await server.close();
	}
});

test("POST and OPTIONS are 405 and do not change the file", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-405-"));
	const { changeRoot, page } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>keep</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });
	await start("add-one");
	await writeFile(path.join(changeRoot, "intent.md"), "## Anchor\n", "utf8");
	const pageBefore = await Bun.file(page).text();
	const intentBefore = await Bun.file(path.join(changeRoot, "intent.md")).text();

	for (const method of ["POST", "OPTIONS"]) {
		const response = await rawExchange(port, method, "/add-one/intent.html");
		expect(statusOf(response), method).toBe(405);
	}

	expect(await Bun.file(page).text()).toBe(pageBefore);
	expect(await Bun.file(path.join(changeRoot, "intent.md")).text()).toBe(intentBefore);
	await server.close();
});

test("the port is not listening before the first write", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-idle-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });

	expect(await reachable(port)).toBe(false);

	await start("add-one");
	expect(await reachable(port)).toBe(true);
	await server.close();
});

test("a non-tui mode does not start the server", async () => {
	for (const mode of ["rpc", "print", "json"]) {
		const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-mode-"));
		const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
		const { server, port, notices, start } = await serveHarness({ directories: { "add-one": changeRoot } });

		expect(await start("add-one", mode), mode).toEqual([]);
		expect(await reachable(port), mode).toBe(false);
		expect(notices, mode).toEqual([]);
		await server.close();
	}
});

/** A server already bound to a port, standing in for whatever else on the machine holds the pair. */
async function holderOn(port: number): Promise<NetServer> {
	const holder = createServer((socket) => {
		socket.end("HTTP/1.1 418 I'm a teapot\r\nConnection: close\r\nContent-Length: 0\r\n\r\n", () => {
			socket.destroy();
		});
	});
	await new Promise<void>((resolve) => holder.listen(port, "127.0.0.1", resolve));
	return holder;
}

test("a taken port notifies once and does not serve", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-taken-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const port = await freePort();
	const holder = await holderOn(port);
	try {
		const { server, notices, start } = await serveHarness({
			directories: { "add-one": changeRoot },
			port,
			address: "127.0.0.1",
		});

		expect(await start("add-one")).toEqual([]);
		// The one notice names the pair that would not listen, and the holder is what answers.
		expect(notices).toEqual([
			{
				message: INTENT_HTML_LISTEN_FAILED_NOTICE.replace("{address}", "127.0.0.1").replace("{port}", String(port)),
				type: "warning",
			},
		]);
		expect(statusOf(await rawExchange(port, "GET", "/add-one/intent.html"))).toBe(418);
		await server.close();
	} finally {
		await new Promise<void>((resolve) => holder.close(() => resolve()));
	}
});

test("a failed server does not retry after the port is released", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-released-port-"));
	const one = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const two = await makeChange({ root, change: "add-two", html: "<!doctype html><p>two</p>" });
	const port = await freePort();
	const holder = await holderOn(port);
	const { server, notices, start } = await serveHarness({
		directories: { "add-one": one.changeRoot, "add-two": two.changeRoot },
		port,
		address: "127.0.0.1",
	});
	try {
		expect(await start("add-one")).toEqual([]);
		await new Promise<void>((resolve) => holder.close(() => resolve()));

		expect(await start("add-two")).toEqual([]);
		expect(notices).toHaveLength(1);
		expect(await reachable(port)).toBe(false);
	} finally {
		await server.close();
	}
});

test("a bind failure does not widen to the default address", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-unavailable-address-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const port = await freePort();
	const { server, notices, start } = await serveHarness({
		directories: { "add-one": changeRoot },
		port,
		address: "203.0.113.254",
	});

	expect(await start("add-one")).toEqual([]);
	expect(notices).toEqual([
		{
			message: INTENT_HTML_LISTEN_FAILED_NOTICE.replace("{address}", "203.0.113.254").replace("{port}", String(port)),
			type: "warning",
		},
	]);
	// A successful fallback on 0.0.0.0 would make this reachable; the configured address is never widened.
	expect(await reachable(port)).toBe(false);
	await server.close();
});

test("a second write does not repeat the taken-port notice", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-taken-twice-"));
	const one = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const two = await makeChange({ root, change: "add-two", html: "<!doctype html><p>two</p>" });
	const port = await freePort();
	const holder = await holderOn(port);
	try {
		const { server, notices, start } = await serveHarness({
			directories: { "add-one": one.changeRoot, "add-two": two.changeRoot },
			port,
			address: "127.0.0.1",
		});

		expect(await start("add-one")).toEqual([]);
		expect(await start("add-two")).toEqual([]);

		expect(notices).toHaveLength(1);
		// The second write is still served nothing: the first failure is final for this server.
		expect(statusOf(await rawExchange(port, "GET", "/add-two/intent.html"))).toBe(418);
		await server.close();
	} finally {
		await new Promise<void>((resolve) => holder.close(() => resolve()));
	}
});

test("session shutdown closes the server", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-shutdown-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const port = await freePort();
	const pi = new FakePi();
	const served = registerIntentHtmlServing(asExtensionApi(pi), {
		resolveChangeRoot: resolverFor({ "add-one": changeRoot }),
		env: {
			[ENV_INTENT_HTML_ADDRESS]: "127.0.0.1",
			[ENV_INTENT_HTML_PORT]: String(port),
		},
		listAddresses: () => [],
	});
	await served.ensureStarted({ mode: "tui", changeName: "add-one", page: "intent", notify: () => {} });

	expect(await reachable(port)).toBe(true);
	// pi hands `session_shutdown` its own event and a context; the subscription reads neither.
	for (const handler of pi.handlers.get("session_shutdown") ?? []) {
		await handler({ type: "session_shutdown" } as never, undefined as never);
	}

	expect(await reachable(port)).toBe(false);
});

test("the listening server does not keep the process alive", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-serve-unref-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>one</p>" });
	const port = await freePort();
	const serveModule = path.join(import.meta.dir, "..", "src", "harness", "intent", "serve.ts");
	const child = path.join(root, "child.ts");
	// The child starts a real listener and then runs out of work. Nothing closes it: only `unref` can let
	// the process return.
	await writeFile(
		child,
		[
			`import { registerIntentHtmlServing } from ${JSON.stringify(serveModule)};`,
			"const server = registerIntentHtmlServing({ on: () => {} }, {",
			`  resolveChangeRoot: async () => ({ kind: "ok", changeRoot: ${JSON.stringify(changeRoot)} }),`,
			`  env: { SPIRITS_INTENT_HTML_ADDRESS: "127.0.0.1", SPIRITS_INTENT_HTML_PORT: ${JSON.stringify(String(port))} },`,
			"  listAddresses: () => [],",
			"});",
			'const urls = await server.ensureStarted({ mode: "tui", changeName: "add-one", page: "intent", notify: () => {} });',
			'if (urls.length !== 1) throw new Error("the child did not start the server");',
			"",
		].join("\n"),
		"utf8",
	);

	const running = Bun.spawn([process.execPath, child], {
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	const exited = await Promise.race([
		running.exited,
		new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 10_000)),
	]);
	if (exited === undefined) {
		running.kill();
		throw new Error("the listening server kept the child alive");
	}

	expect(exited).toBe(0);
});

// ---------------------------------------------------------------------------
// 2.2 the second page: `review.html`, answered by the same listener as `intent.html` (design Decision 2)
// ---------------------------------------------------------------------------

test("the default settings answer the review page", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-serve-review-"));
	const { changeRoot } = await makeChange({
		root,
		change: "add-one",
		html: "<!doctype html><p>intent</p>",
		review: "<!doctype html><p>review body</p>",
	});
	// Nothing named by the case but a port: the default address `0.0.0.0`, which is what a session that set
	// neither `SPIRITS_INTENT_HTML_ADDRESS` nor `SPIRITS_INTENT_HTML_PORT` binds (spec 既定の設定で返る).
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot } });

	expect(await start("add-one", "tui", "review")).toEqual([`http://192.0.2.10:${port}/add-one/review.html`]);
	const response = await rawExchange(port, "GET", "/add-one/review.html");

	expect(statusOf(response)).toBe(200);
	expect(response.toLowerCase()).toContain("content-type: text/html; charset=utf-8");
	expect(response.toLowerCase()).toContain("cache-control: no-store");
	expect(bodyOf(response)).toBe("<!doctype html><p>review body</p>");
	await server.close();
});

test("the review page answers HEAD and a query string like the intent page", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-serve-review-head-"));
	const { changeRoot, page } = await makeChange({
		root,
		change: "add-one",
		html: "<!doctype html><p>intent</p>",
		review: "<!doctype html><p>first</p>",
	});
	const review = path.join(path.dirname(page), REVIEW_HTML_FILE_NAME);
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot }, address: "127.0.0.1" });
	await start("add-one", "tui", "review");

	const got = await rawExchange(port, "GET", "/add-one/review.html?x=1");
	const head = await rawExchange(port, "HEAD", "/add-one/review.html");

	expect(statusOf(got)).toBe(200);
	expect(bodyOf(got)).toBe("<!doctype html><p>first</p>");
	expect(statusOf(head)).toBe(200);
	expect(bodyOf(head)).toBe("");

	// A rewrite is what the next read returns: the page is a view of the file, not a copy of a response.
	await writeFile(review, "<!doctype html><p>second</p>", "utf8");
	expect(bodyOf(await rawExchange(port, "GET", "/add-one/review.html"))).toContain("second");
	await server.close();
});

test("one listener answers both pages of a change", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-serve-review-both-"));
	const { changeRoot } = await makeChange({
		root,
		change: "add-one",
		html: "<!doctype html><p>intent</p>",
		review: "<!doctype html><p>review</p>",
	});
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot }, address: "127.0.0.1" });

	expect(await start("add-one")).toEqual([`http://127.0.0.1:${port}/add-one/intent.html`]);

	// One rule for both pages: the same listener, the same path shape, and the same headers.
	const intent = await rawExchange(port, "GET", "/add-one/intent.html");
	const review = await rawExchange(port, "GET", "/add-one/review.html");

	expect(bodyOf(intent)).toContain("intent");
	expect(bodyOf(review)).toContain("review");
	for (const response of [intent, review]) {
		expect(statusOf(response)).toBe(200);
		expect(response.toLowerCase()).toContain("content-type: text/html; charset=utf-8");
		expect(response.toLowerCase()).toContain("cache-control: no-store");
	}
	await server.close();
});

test("a missing or non-regular review page is 404 and the other names still are", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-serve-review-kinds-"));
	const { changeRoot } = await makeChange({ root, change: "add-one", html: "<!doctype html><p>intent</p>", review: "<!doctype html><p>review</p>" });
	await symlink(path.join(root, "outside.html"), path.join(changeRoot, "linked.html"));
	await writeFile(path.join(root, "outside.html"), "<!doctype html><p>outside</p>", "utf8");
	const { server, port, start } = await serveHarness({ directories: { "add-one": changeRoot }, address: "127.0.0.1" });
	await start("add-one", "tui", "review");

	for (const target of ["/gone/review.html", "/add-one/nope.html", "/add-one/intent.md", "/add-one/proposal.md", "/add-one/", "/add-one/"] ) {
		expect(statusOf(await rawExchange(port, "GET", target)), target).toBe(404);
	}
	// A directory is not a page either: the change name itself answers nothing.
	expect(statusOf(await rawExchange(port, "GET", "/add-one"))).toBe(404);
	await server.close();
});

test("servedUrls reads a listening server and starts nothing", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-serve-review-read-only-"));
	const { changeRoot } = await makeChange({
		root,
		change: "add-one",
		html: "<!doctype html><p>intent</p>",
		review: "<!doctype html><p>review</p>",
	});
	// Nothing is bound, and reading the URLs does not bind it.
	const idle = await serveHarness({ directories: { "add-one": changeRoot }, address: "127.0.0.1" });
	expect(idle.server.servedUrls("add-one", "intent")).toEqual([]);
	expect(idle.server.servedUrls("add-one", "review")).toEqual([]);
	expect(await reachable(idle.port)).toBe(false);
	await idle.server.close();

	const listening = await serveHarness({ directories: { "add-one": changeRoot }, address: "127.0.0.1" });
	await listening.start("add-one");
	// A listener that bound answers both pages, and reading them started nothing new.
	expect(listening.server.servedUrls("add-one", "review")).toEqual([`http://127.0.0.1:${listening.port}/add-one/review.html`]);
	expect(listening.server.servedUrls("add-one", "intent")).toEqual([`http://127.0.0.1:${listening.port}/add-one/intent.html`]);
	await listening.server.close();
});
