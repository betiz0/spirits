/**
 * The read-only server that puts a change directory's pages in a browser on another machine.
 *
 * Both pages are written into the change directory, so a browser on this machine could open them. A person
 * who is SSH'd in from their own PC, and an Android phone on a VPN, cannot: `localhost` is their own
 * loopback. This server binds an address and port on the machine spirits runs on and answers two paths,
 * `GET /<change>/intent.html` and `GET /<change>/review.html`, with the file as it stands at that moment
 * (spec `opsx-intent` / 意図編集 HTML の取得, `opsx-review-html` / レビュー結果 HTML の取得).
 *
 * Five rules shape the file:
 *
 * - one server per extension load, started on the first intent page written after it was constructed,
 *   never before, and only for the interactive terminal. The entry builds it once and hands the same
 *   `ensureStarted` to the page layer and to the command surface, so a second write reuses the listener;
 * - both pages are answered by the same rule, and a review never starts a listener of its own. The review
 *   page borrows the listener an intent write opened, which is the only place either page is served
 *   (design Decision 2);
 * - the URL never becomes a file path. The path is split into two segments, the second has to be one of
 *   those two names, and the only file read is the one joined onto the directory the `openspec` CLI named
 *   for the change. `.`, `..`, a decoded separator, and a backslash are refused before the CLI is asked,
 *   and a page that is not a regular file (a directory, a symlink) is a 404;
 * - the CLI is asked on every request and its answer is never kept, so a change that moved or was
 *   archived stops being served rather than continuing to answer from a remembered directory;
 * - the listen pair is read once, when the first write starts the server, and a pair that would not bind
 *   is said once and not retried. The session's shutdown closes the listener, and `unref` keeps the
 *   listener from holding the process open on its own.
 */

import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type EnvLike, readIntentHtmlListen } from "../../config.ts";
import {
	DEFAULT_INTENT_HTML_ADDRESS,
	EXTENSION_MODE_TUI,
	HTTP_METHOD_GET,
	HTTP_METHOD_HEAD,
	HTTP_STATUS_INTERNAL_SERVER_ERROR,
	HTTP_STATUS_METHOD_NOT_ALLOWED,
	HTTP_STATUS_NOT_FOUND,
	HTTP_STATUS_OK,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_LISTEN_FAILED_NOTICE,
	REVIEW_HTML_FILE_NAME,
} from "../../constants.ts";
import { readRegularFile } from "../../shared/regular-file.ts";
import type { ChangeRootAnswer } from "../../shared/change-root-answer.ts";
import type { IntentHtmlPage, IntentHtmlServeRequest, ServeIntentHtml } from "../../shared/intent-html-serving.ts";

/** What the server needs to answer a request and to say where it listens. */
export interface IntentHtmlServerOptions {
	/** Where the `openspec` CLI says a change lives. Injected: verify is a sibling layer. */
	resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer>;
	/** Environment snapshot read when the first write starts the server. Defaults to `process.env`. */
	env?: EnvLike;
	/**
	 * The IPv4 addresses this process can see, as URL hosts.
	 *
	 * Injected so a test names the addresses instead of measuring the machine's interfaces. Production
	 * reads the non-loopback IPv4 set of `os.networkInterfaces()`.
	 */
	listAddresses?: () => readonly string[];
}

/** The listener one extension load owns, from the first write to the session's end. */
export interface IntentHtmlServer {
	/** The seam the two write paths call: start if needed, then answer with the URLs for this change. */
	ensureStarted: ServeIntentHtml;
	/**
	 * The URLs this listener already answers a page at, or an empty list.
	 *
	 * The read-only half of the seam, for a write that must not be the reason a port opens: the review page
	 * is served by a listener the intent page started, and a server that never bound has no URL to give
	 * (design Decision 2).
	 */
	servedUrls: (changeName: string, page: IntentHtmlPage) => readonly string[];
	/** Close the listener. Nothing is started yet, or already closed, means nothing to do. */
	close: () => Promise<void>;
}

/** The two pages of a change directory this listener answers, each by its own file name. */
const SERVED_PAGES: Readonly<Record<IntentHtmlPage, string>> = {
	intent: INTENT_HTML_FILE_NAME,
	review: REVIEW_HTML_FILE_NAME,
};

/** The file names a request may ask for, which are the only paths this server answers. */
const SERVED_FILE_NAMES: readonly string[] = [SERVED_PAGES.intent, SERVED_PAGES.review];

/** The loopback range, which is never a URL host: a remote browser would open its own loopback. */
const LOOPBACK_PREFIX = "127.";

/** The only method pair this server answers, in the `Allow` header of a refusal. */
const ALLOWED_METHODS = `${HTTP_METHOD_GET}, ${HTTP_METHOD_HEAD}`;

/** The segments of a served URL: the empty root before the first `/`, the change name, the page name. */
const URL_PATH_SEGMENT_COUNT = 3;

/** The response header that keeps a rewritten page from being answered out of a cache. */
const NO_STORE = "no-store";

/** The content type of the page, with the charset `intent.html` is written in. */
const HTML_CONTENT_TYPE = "text/html; charset=utf-8";

/** The plain-text type of the short bodies this server sends for its refusals. */
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";

/** The body of a 404. It names nothing: no change list, no directory listing. */
const NOT_FOUND_BODY = "not found\n";

/** The body of a 500. It says even less. */
const SERVER_ERROR_BODY = "server error\n";

/**
 * Create the listener an extension load owns.
 *
 * Nothing is bound here. The first `ensureStarted` from an interactive terminal binds the pair the
 * environment names; every later call reuses it. `close` is what the entry subscribes to
 * `session_shutdown` with.
 */
export function createIntentHtmlServer(options: IntentHtmlServerOptions): IntentHtmlServer {
	const listAddresses = options.listAddresses ?? nonLoopbackIpv4;
	/** `idle` before the first write, `listening` while serving, `failed` or `closed` for good. */
	let state: "idle" | "listening" | "failed" | "closed" = "idle";
	let listener: Server | undefined;
	/** The port the listener actually bound, which is what the URLs carry. */
	let boundPort = 0;
	/** The URL hosts one listener answers on, decided once at listen time. */
	let urlHosts: readonly string[] = [];
	/** The first start, shared by writes that arrive while it is still binding. */
	let starting: Promise<readonly string[]> | undefined;

	/** Whether the one-per-server listen failure has already been said. */
	let listenFailureNotified = false;

	const isListening = (): boolean => state === "listening";

	/** The file name a page of a change directory is served under. */
	const fileNameOf = (page: IntentHtmlPage): string => SERVED_PAGES[page];

	const urlsFor = (changeName: string, fileName: string): readonly string[] =>
		urlHosts.map((host) => `http://${urlHost(host)}:${boundPort}/${encodeURIComponent(changeName)}/${fileName}`);

	async function start(request: IntentHtmlServeRequest): Promise<readonly string[]> {
		const listen = readIntentHtmlListen(options.env ?? process.env);
		const created = createServer((incoming, outgoing) => {
			void handle(incoming, outgoing);
		});

		const listening = await new Promise<boolean>((resolve) => {
			let settled = false;
			const settle = (value: boolean): void => {
				if (settled) return;
				settled = true;
				resolve(value);
			};
			// One listener for the life of this server: the failure that decides anything is the first one,
			// and a later `error` (an aborted keep-alive connection, a file descriptor limit) is no reason to
			// take the session down.
			created.on("error", () => settle(false));
			try {
				created.listen({ host: listen.address, port: listen.port }, () => settle(true));
			} catch {
				// A bind the OS refuses before the event loop sees it is the same failure as `EADDRINUSE`:
				// one notice, no retry, no second port.
				settle(false);
			}
		});

		if (!listening) {
			state = "failed";
			// The write has already happened; only the serving was lost. One notice, in the server's own
			// words, and the same server never tries again (spec ポートが使われているときの配信).
			if (!listenFailureNotified) {
				listenFailureNotified = true;
				request.notify(
					INTENT_HTML_LISTEN_FAILED_NOTICE.replace("{address}", listen.address).replace("{port}", String(listen.port)),
					"warning",
				);
			}
			return [];
		}

		// `unref` is what keeps a listener that is nobody's work from holding the process open (spec
		// 意図編集 HTML の配信の終了). The explicit close still happens on `session_shutdown`.
		created.unref();
		// A shutdown that arrived while this was binding wins: nothing is left listening for a session that
		// is already gone.
		if (state === "closed") {
			await closeListener(created);
			return [];
		}

		listener = created;
		boundPort = boundPortOf(created, listen.port);
		urlHosts = listen.address === DEFAULT_INTENT_HTML_ADDRESS ? [...listAddresses()] : [listen.address];
		state = "listening";
		return urlsFor(request.changeName, fileNameOf(request.page));
	}

	const ensureStarted: ServeIntentHtml = async (request) => {
		// Only a terminal is served, and the check is here as well as in the callers: a caller that forgot
		// would otherwise bind a port for a session nobody can open a browser from.
		if (request.mode !== EXTENSION_MODE_TUI) return [];
		if (state === "failed" || state === "closed") return [];
		if (state === "listening") return urlsFor(request.changeName, fileNameOf(request.page));
		// A start that throws is a server that will not serve. It is remembered like a failed bind, so the
		// write that asked still finishes and no later write retries it.
		starting ??= start(request).catch(() => {
			state = "failed";
			return [] as readonly string[];
		});
		await starting;
		return isListening() ? urlsFor(request.changeName, fileNameOf(request.page)) : [];
	};

	/** The read-only half: URLs of a page this listener already answers, and nothing else. */
	function servedUrls(changeName: string, page: IntentHtmlPage): readonly string[] {
		// No start, no retry of a failed bind, no wake-up of a closed server: a write that reads its URLs
		// here is not the event that opens a port (design Decision 2). A server that never bound answers
		// nothing, which is how a review ends up with a path-only notice.
		if (!isListening()) return [];
		return urlsFor(changeName, fileNameOf(page));
	}

	async function handle(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
		try {
			const method = incoming.method ?? "";
			if (method !== HTTP_METHOD_GET && method !== HTTP_METHOD_HEAD) {
				// The method is refused before anything is read: no POST, no OPTIONS, and no file touched.
				outgoing.writeHead(HTTP_STATUS_METHOD_NOT_ALLOWED, { Allow: ALLOWED_METHODS, "Cache-Control": NO_STORE });
				outgoing.end();
				return;
			}

			const asked = requestOf(incoming.url);
			if (asked === undefined) {
				notFound(outgoing);
				return;
			}
			const { changeName, fileName } = asked;
			const answer = await options.resolveChangeRoot(changeName);
			if (answer.kind !== "ok") {
				notFound(outgoing);
				return;
			}

			// The only file this server reads, joined onto the directory the CLI named. The request's own
			// path never reaches `path.join` — it is matched against the two names above first — and the open
			// is one that will not follow a final symlink.
			const body = await readRegularFile(path.join(answer.changeRoot, fileName));
			if (body === undefined) {
				notFound(outgoing);
				return;
			}

			outgoing.writeHead(HTTP_STATUS_OK, {
				"Content-Type": HTML_CONTENT_TYPE,
				"Cache-Control": NO_STORE,
				"Content-Length": String(body.byteLength),
			});
			// HEAD answers the same headers and writes no body.
			outgoing.end(method === HTTP_METHOD_HEAD ? undefined : body);
		} catch {
			if (!outgoing.headersSent) {
				outgoing.writeHead(HTTP_STATUS_INTERNAL_SERVER_ERROR, {
					"Content-Type": TEXT_CONTENT_TYPE,
					"Cache-Control": NO_STORE,
				});
			}
			outgoing.end(SERVER_ERROR_BODY);
		}
	}

	async function close(): Promise<void> {
		const active = listener;
		listener = undefined;
		state = "closed";
		if (active === undefined) return;
		await closeListener(active);
	}

	return { ensureStarted, servedUrls, close };
}

/**
 * Register the listener and its `session_shutdown` subscription, and hand back the seam to call.
 *
 * The entry substitutes a dormant function when the host refuses the subscription, so a write still
 * finishes and only the serving is lost (design Decision 3).
 */
export function registerIntentHtmlServing(pi: ExtensionAPI, options: IntentHtmlServerOptions): IntentHtmlServer {
	const server = createIntentHtmlServer(options);
	pi.on("session_shutdown", async () => {
		await server.close();
	});
	return server;
}

/** A listener that never answers: the entry's substitute when the subscription was refused. */
export const DORMANT_INTENT_HTML_SERVER: IntentHtmlServer = {
	ensureStarted: async () => [],
	servedUrls: () => [],
	close: async () => {},
};

/** The change and page a URL asks for, or undefined for anything this server does not answer. */
function requestOf(rawUrl: string | undefined): { changeName: string; fileName: string } | undefined {
	if (rawUrl === undefined) return undefined;
	// The target is an origin-form path; a query string is dropped and changes nothing (spec クエリ文字列).
	const pathname = rawUrl.split("?")[0] ?? "";
	const segments = pathname.split("/");
	if (segments.length !== URL_PATH_SEGMENT_COUNT || segments[0] !== "") return undefined;
	const changeName = decodeOneSegment(segments[1] ?? "");
	const fileName = decodeOneSegment(segments[2] ?? "");
	if (changeName === undefined || fileName === undefined) return undefined;
	// Only the two names of a change directory, matched exactly. Anything else is refused before the CLI is
	// asked, so no request reaches a file it was not pointed at.
	if (!SERVED_FILE_NAMES.includes(fileName)) return undefined;
	// `.`, `..`, and anything that decodes into a separator are refused before the CLI is asked. The file
	// is joined onto the resolved directory rather than onto the request, so this is the second guard.
	if (changeName === "." || changeName === "..") return undefined;
	if (changeName.includes("/") || changeName.includes("\\")) return undefined;
	return { changeName, fileName };
}

/** One percent-decode of a segment. A malformed escape is not a name. */
function decodeOneSegment(segment: string): string | undefined {
	if (segment === "") return undefined;
	try {
		return decodeURIComponent(segment);
	} catch {
		return undefined;
	}
}

/** A refusal that names nothing: no change list, no directory listing, no path (spec 取得の拒否). */
function notFound(outgoing: ServerResponse): void {
	outgoing.writeHead(HTTP_STATUS_NOT_FOUND, { "Content-Type": TEXT_CONTENT_TYPE, "Cache-Control": NO_STORE });
	outgoing.end(NOT_FOUND_BODY);
}

/** Close a listener and wait for the handle to be released. */
async function closeListener(listener: Server): Promise<void> {
	await new Promise<void>((resolve) => {
		listener.close(() => resolve());
	});
}

/** The bound port, falling back to the requested one when the host cannot say. */
function boundPortOf(listener: Server, requested: number): number {
	const address = listener.address();
	if (typeof address === "object" && address !== null) return address.port;
	return requested;
}

/** The URLs carry an IPv6 literal inside brackets; an IPv4 address as written. */
function urlHost(address: string): string {
	return address.includes(":") ? `[${address}]` : address;
}

/** The non-loopback IPv4 addresses of this process's network namespace, deduplicated and in order. */
function nonLoopbackIpv4(): readonly string[] {
	const interfaces = networkInterfaces();
	const addresses = new Set<string>();
	for (const entries of Object.values(interfaces)) {
		for (const entry of entries ?? []) {
			if (entry.family !== "IPv4" || entry.internal) continue;
			if (entry.address.startsWith(LOOPBACK_PREFIX)) continue;
			addresses.add(entry.address);
		}
	}
	return [...addresses];
}
