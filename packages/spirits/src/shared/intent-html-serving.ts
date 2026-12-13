/**
 * The seam between the two layers that write `intent.html` and the server that serves it.
 *
 * The page is written by `harness/intent/html.ts` after a propose run and rebuilt by
 * `commands/intent-apply.ts` after an apply, and `harness` and `commands` are sibling layers: neither
 * may import the other. The server lives in `harness`, so what crosses to the command surface is this
 * shape and a notice composer, and not an import of the server (design Decision 1).
 *
 * The server is injected rather than reached for, for the same reason: the entry builds one server per
 * load and hands the same function to both call sites, so the two writes share one listener.
 */

import { INTENT_HTML_URL_NOTICE } from "../constants.ts";

/** The notice levels the host's `ui.notify` accepts. */
export type IntentHtmlNoticeLevel = "info" | "warning" | "error";

/**
 * Which of the two pages of a change directory a call is about: the intent page and the review page.
 *
 * The server answers both from one listener under the same rule (design Decision 2), so a request names
 * the page rather than a file path, which is the thing that would have to be guarded if it arrived from
 * outside.
 */
export type IntentHtmlPage = "intent" | "review";

/** What a caller tells the server when a page has just been written. */
export interface IntentHtmlServeRequest {
	/** The host's session mode. Only the interactive terminal is served. */
	mode: string;
	/** The change whose page the write just made, which is the only path the server answers. */
	changeName: string;
	/** Which page of that directory was written, which decides the URL handed back. */
	page: IntentHtmlPage;
	/**
	 * Where the one-per-server listen notice goes.
	 *
	 * The server owns the memory of having said it: the write path that meets a taken port twice must not
	 * repeat the notice, and the page and the apply command are two callers of one server.
	 */
	notify: (text: string, type?: IntentHtmlNoticeLevel) => void;
}

/**
 * Start serving if this runtime may, and answer with the URLs the page can now be opened at.
 *
 * An empty list means the runtime is not serving, whether because the mode is not the terminal, the
 * listen failed, or no non-loopback IPv4 exists to name. The caller adds the URLs to its notice and
 * never reads a reason from here: the server says what it needs to say through `notify`.
 */
export type ServeIntentHtml = (request: IntentHtmlServeRequest) => Promise<readonly string[]>;

/**
 * Add the served URLs to a notice, one per line, or leave the notice untouched.
 *
 * The two call sites compose the same words (`INTENT_HTML_URL_NOTICE`) around the same list, and a
 * runtime that is not serving keeps exactly the notice it has always sent.
 */
export function intentHtmlNoticeWithUrls(message: string, urls: readonly string[]): string {
	if (urls.length === 0) return message;
	return `${message}\n${INTENT_HTML_URL_NOTICE.replace("{urls}", urls.join("\n"))}`;
}
