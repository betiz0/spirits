/**
 * Where the cell child's program text comes from.
 *
 * The child is started with `bun run -`: its body arrives on standard input, so the parent has to hold that
 * text. Distribution stays a single extension bundle because the body is embedded in it as a build-time
 * constant (design D1), the same way the version string is embedded.
 *
 * Without that constant — a development run, or a test that starts a child from the source tree — the body is a
 * single import of the entry file on disk. It cannot be the entry file's own text: a body read from standard
 * input has no directory of its own, and the child starts in a neutral one so that a `.env` and a preload of the
 * session's project do not reach it. An absolute import is the one form that resolves the entry's own
 * `./cell.ts`-style imports next to the entry, wherever the child happens to be running.
 */

/** The body the build embedded, or `undefined` when this file was not built as part of a bundle. */
declare const SPIRITS_TSREPL_CHILD_BODY: string | undefined;

/** The child's entry point, next to this file in the source tree. */
const CHILD_ENTRY_FILE = "./child-entry.ts";

export interface ChildSourceOptions {
	/** Overrides the embedded body. Tests use it to check that an embedded body is passed through unchanged. */
	embedded?: string | undefined;
}

/**
 * The text to feed the child's standard input.
 *
 * An embedded body is returned exactly as it was built. Rewrapping or reformatting it here would make what runs
 * differ from what the build checked.
 */
export function childSource(options: ChildSourceOptions = {}): string {
	const embedded = options.embedded ?? readEmbedded();
	if (embedded !== undefined && embedded.length > 0) {
		return embedded;
	}
	return developmentBody();
}

/**
 * A body that loads the entry file from disk.
 *
 * The path is a `file:` URL rather than a plain path so it stays correct on a Windows-style separator and for a
 * source tree whose directory contains characters a string literal would have to escape.
 */
function developmentBody(): string {
	const entry = new URL(CHILD_ENTRY_FILE, import.meta.url);
	return `import ${JSON.stringify(entry.href)};\n`;
}

/**
 * Read the build-time constant.
 *
 * `typeof` is what makes this safe to evaluate when nothing defined the name: a bare reference would throw.
 */
function readEmbedded(): string | undefined {
	return typeof SPIRITS_TSREPL_CHILD_BODY === "string" ? SPIRITS_TSREPL_CHILD_BODY : undefined;
}
