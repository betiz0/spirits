/**
 * A static file server for the shell suites' fixtures.
 *
 * It replaces `python3 -m http.server <port> --bind 127.0.0.1 --directory <dir>`, which the suites
 * used for two jobs: serving a fixture release tree (releases list, executable, checksum, managed
 * manifest) to `scripts/install.sh` and to a compiled binary's `update`, and holding a declared port
 * open while `scripts/tmux-verify.test.sh` measures whether the verification runner notices and
 * releases it.
 *
 * Two behaviors are load-bearing beyond "serves files":
 *
 * - **One log line per request, with the path.** `install.test.sh` reads the server's log to prove the
 *   installer never requested an asset it is supposed to skip (`assert_not_contains … "dark.json"`).
 *   A silent server would turn that assertion into a tautology.
 * - **A busy port is an error, not a rebind.** The caller picks the port with `scripts/free-port.ts`
 *   and builds a URL out of it, so a server that quietly moved would make the suite hang instead of
 *   failing.
 *
 * No directory listing is served: every fixture asks for an explicit path, and a listing would be a
 * second way to enumerate files the assertions do not model.
 *
 * Usage: bun scripts/serve-static.ts --port <n> [--dir <dir>] [--bind <address>]
 */
import { resolve, sep } from "node:path";
import {
	HTTP_METHOD_GET,
	HTTP_METHOD_HEAD,
	HTTP_STATUS_METHOD_NOT_ALLOWED,
	HTTP_STATUS_NOT_FOUND,
	HTTP_STATUS_OK,
} from "../packages/spirits/src/constants.ts";

interface Options {
	/** The port to bind. A port already in use makes this process fail. */
	port: number;
	/** The directory whose tree is served. */
	dir: string;
	/** The address to bind. Local by default because the fixtures are loopback-only. */
	bind: string;
}

function parseArgs(argv: readonly string[]): Options {
	const values: Record<string, string> = {};
	for (let index = 0; index < argv.length; index += 2) {
		const flag = argv[index] as string;
		if (!flag.startsWith("--")) throw new Error(`unexpected argument: ${flag}`);
		const value = argv[index + 1];
		if (value === undefined) throw new Error(`${flag} requires a value`);
		values[flag.slice(2)] = value;
	}
	if (values.port === undefined) throw new Error("--port is required");
	const port = Number(values.port);
	if (!Number.isInteger(port) || port <= 0) throw new Error(`--port must be a positive integer: ${values.port}`);
	return { port, dir: resolve(values.dir ?? process.cwd()), bind: values.bind ?? "127.0.0.1" };
}

const options = parseArgs(process.argv.slice(2));

/** One request, one line. `install.test.sh` greps these for the paths the installer asked for. */
function log(line: string): void {
	process.stdout.write(`${line}\n`);
}

/**
 * The file a request path selects, or null when the path leaves the served tree.
 *
 * The path is decoded first (`%20` in a fixture name is a legal request), then resolved against the
 * served directory, so `..` cannot climb out of it.
 */
async function servedFile(pathname: string): Promise<ReturnType<typeof Bun.file> | null> {
	const target = resolve(options.dir, `.${decodeURIComponent(pathname)}`);
	if (target !== options.dir && !target.startsWith(options.dir + sep)) return null;
	const file = Bun.file(target);
	return (await file.exists()) ? file : null;
}

const server = Bun.serve({
	hostname: options.bind,
	port: options.port,
	async fetch(request) {
		const url = new URL(request.url);
		if (request.method !== HTTP_METHOD_GET && request.method !== HTTP_METHOD_HEAD) {
			log(`${request.method} ${url.pathname} ${HTTP_STATUS_METHOD_NOT_ALLOWED}`);
			return new Response("method not allowed", { status: HTTP_STATUS_METHOD_NOT_ALLOWED });
		}
		const file = await servedFile(url.pathname);
		if (file === null) {
			log(`${request.method} ${url.pathname} ${HTTP_STATUS_NOT_FOUND}`);
			return new Response("not found", { status: HTTP_STATUS_NOT_FOUND });
		}
		log(`${request.method} ${url.pathname} ${HTTP_STATUS_OK}`);
		if (request.method === HTTP_METHOD_HEAD) {
			return new Response(null, {
				status: HTTP_STATUS_OK,
				headers: { "content-length": String(file.size), "content-type": file.type },
			});
		}
		return new Response(file);
	},
});

log(`listening http://${options.bind}:${server.port} for ${options.dir}`);
