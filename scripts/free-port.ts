/**
 * Print one TCP port on `127.0.0.1` that nothing is listening on, then release it.
 *
 * Replaces the `python3 -c 'import socket; …'` one-liner the shell suites used to ask for a port. The
 * allocation is the same two steps — bind port 0, read the port back, close — so the same race it had
 * (another process may take the port before the caller binds it) is kept, and no fixture depends on
 * more than that.
 *
 * Usage: bun scripts/free-port.ts
 */
import { createServer } from "node:net";

const server = createServer();
await new Promise<void>((resolve, reject) => {
	server.once("error", reject);
	server.listen(0, "127.0.0.1", resolve);
});

const address = server.address();
if (address === null || typeof address === "string") throw new Error("no port was bound");
process.stdout.write(`${address.port}\n`);

// The caller binds the port next, so this socket has to be gone before the process leaves.
await new Promise<void>((resolve, reject) => {
	server.close((error) => (error === undefined ? resolve() : reject(error)));
});
