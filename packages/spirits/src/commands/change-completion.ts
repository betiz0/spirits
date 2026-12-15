/**
 * The `%` completion of OpenSpec change names.
 *
 * An `openspec` command needs a change name, and a mistyped one costs the run: `/opsx-apply` and the
 * verification steps find no target and ask again. So the names go into pi's own completion menu — `%`
 * at a word boundary opens the list of un-archived changes, typing narrows it, and choosing replaces
 * only that `%` word (spec `change-name-completion` / `%` で補完の一覧を開く).
 *
 * The host does the rest. `ctx.ui.addAutocompleteProvider` stacks this on pi's own
 * `CombinedAutocompleteProvider`, so `@` and `/` keep working through the same object, and Tab and
 * Enter inside the menu are pi's own (`agent/modes/interactive/interactive-mode.js` hands the wrapped
 * provider to the editor, and an editor submits a line only for a `/` command name, which a `%` prefix
 * never is).
 *
 * Four things the host does not give spirits are handled here:
 *
 * - A `%` counts only at a word boundary, so `達成率 100%` and `変更%` stay prose. The boundary rule
 *   cannot be imported from pi-tui ({@link CHANGE_COMPLETION_WORD_BOUNDARY}), and a `%` inside another
 *   provider's word — `@src/%notes` — is handed back untouched so file completion still owns it
 *   (spec `change-name-completion` / `%` を印と見なす位置).
 * - A `%` inside a file attachment the user has not closed — `@"my folder %fix` — belongs to that
 *   attachment too. pi reads a `@"…"` word as one path, so the whole word goes back to the provider
 *   below and the change name is never inserted into it ({@link insideAtQuoteAttachment}).
 * - A read belongs to the request that asks for it. Every request — the natural open, a typing update,
 *   a Tab — runs `openspec list --json` afresh and nothing is held: pi gives no signal that tells a
 *   reopened list from a narrowing inside one, so a held result is exactly the stale candidate a fast
 *   retype has to flush away
 *   (spec `change-name-completion` / 候補は要求ごとに取得した一覧を使う, design Decision 5).
 * - A completion request is answered one at a time, so a read that outlives its request would stall
 *   every later `@` and `/` too. The request's own abort signal reaches `pi.exec`, so interrupting a
 *   request ends its read; an interrupted run is not a failure and is never noticed
 *   (spec `change-name-completion` / 取得の失敗をほかの操作へ伝えない).
 */

import type { ExecResult, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { fuzzyFilter } from "@earendil-works/pi-tui";
import type { AutocompleteItem, AutocompleteProvider, AutocompleteSuggestions } from "@earendil-works/pi-tui";
import {
	CHANGE_COMPLETION_FAILURE_NOTICE,
	CHANGE_COMPLETION_MARKER,
	CHANGE_COMPLETION_NAME,
	CHANGE_COMPLETION_WORD_BOUNDARY,
	CHANGE_COMPLETION_WORD_CHARS,
	EXTENSION_MODE_TUI,
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
} from "../constants.ts";

/** The one run that lists the changes the names come from. The program's name is shared. */
const OPENSPEC_LIST_ARGS = ["list", "--json"];

/**
 * The status code `openspec` reports for a directory with no OpenSpec root.
 *
 * It comes on stdout with a non-zero exit, so the exit code alone cannot tell "nothing to complete
 * here" from a broken CLI (design Decision 2).
 */
const NO_OPENSPEC_ROOT_STATUS = "no_openspec_root";

/**
 * A `%` word at the caret: the boundary, the marker, and the word typed after it.
 *
 * The boundary is pi's own and the word is `[A-Za-z0-9._-]`, which excludes `%` itself — that is what
 * makes a `%` inside a word prose (spec `change-name-completion` / `%` を印と見なす位置).
 */
const CHANGE_WORD_AT_CARET = new RegExp(
	`${CHANGE_COMPLETION_WORD_BOUNDARY.source}${CHANGE_COMPLETION_MARKER}(${CHANGE_COMPLETION_WORD_CHARS}*)$`,
	"u",
);

/**
 * Whether the text before the caret ends at a word break: the start of the line, or right after the
 * boundary whitespace or full-width punctuation ({@link CHANGE_COMPLETION_WORD_BOUNDARY}'s own rule).
 *
 * This is where "the caret left the `%` word" is decided for closing an open list (design Decision 9):
 * a request whose caret sits mid-word is still a typing update inside the word, and one whose caret
 * sits right after a break is the move out of it. An empty prefix is the line start and ends at a
 * break, which is what makes the move out of the word close the natural list.
 */
const CHANGE_COMPLETION_AT_BREAK = new RegExp(`${CHANGE_COMPLETION_WORD_BOUNDARY.source}$`, "u");

/**
 * pi's own path delimiters and opening wrappers, copied from `pi-tui/dist/autocomplete.js:7,10`.
 *
 * They decide where pi's file attachment starts, and pi does not export the rule: `extractQuotedPrefix`
 * and `isTokenStart` (`pi-tui/dist/autocomplete.js:62-98`) are module-private, and a deep import is
 * forbidden (`docs/architecture/convention-registry.md` ARCH-PI-BOUNDARY). So the question "is this caret
 * inside an attachment the user has not closed?" is answered with a copy, held by the quoted cases of
 * `test/change-completion.test.ts`.
 */
const ATTACHMENT_MARKER = "@";
const ATTACHMENT_DELIMITERS = new Set([" ", "\t", '"', "'", "="]);
const ATTACHMENT_WRAPPERS = new Set(["(", "[", "{", "<", "`"]);

/** pi's `tokenStartRegex` (`pi-tui/dist/autocomplete.js:9`): the text before a token ends at a boundary. */
const ATTACHMENT_TOKEN_START = new RegExp(`${CHANGE_COMPLETION_WORD_BOUNDARY.source}$`, "u");

/** Where a `%` word sits, with the marker position that identifies the list it opened. */
interface ChangeWord {
	/** Line and column of the `%` itself: the site of the list this word opened, which a confirmation is matched against (design Decision 6). */
	markerLine: number;
	markerCol: number;
	/** What the user typed after the `%`. */
	word: string;
}

/** What one `openspec list --json` round answered, in the readings of design Decision 2. */
export type ChangeList =
	| { kind: "names"; names: string[] }
	| { kind: "no-root" }
	| { kind: "failed" }
	| { kind: "interrupted" };

/** One request for candidates: where the `%` sits and how the editor asked. */
interface ChangeNamesRequest {
	/** The `%` word at the caret. */
	word: ChangeWord;
	/** Tab with the list closed: the editor marks it `force`, and it opens a list of its own. */
	force: boolean;
	/** The request's own interruption, which also ends the read this request starts. */
	signal: AbortSignal;
}

/** The candidate names for a `%` word, or `undefined` when this round has none to show. */
interface ChangeNameSource {
	names(request: ChangeNamesRequest): Promise<string[] | undefined>;
}

/** The `%` site a list was offered for, which is the only place its chosen name may be written. */
interface OfferedAt {
	line: number;
	markerCol: number;
}

/**
 * The `%` word the caret sits in, or nothing when the caret is not in one.
 *
 * The marker's column is the caret moved back over the word and the marker, which is where the list
 * opened and what a later keystroke has to match to reuse it.
 */
export function changeWordAt(lines: string[], cursorLine: number, cursorCol: number): ChangeWord | undefined {
	const beforeCaret = (lines[cursorLine] ?? "").slice(0, cursorCol);
	const match = CHANGE_WORD_AT_CARET.exec(beforeCaret);
	if (match === null) return undefined;
	const word = match[1] ?? "";
	return {
		markerLine: cursorLine,
		markerCol: cursorCol - word.length - CHANGE_COMPLETION_MARKER.length,
		word,
	};
}

/**
 * Register the completion for the life of one session.
 *
 * It registers once per `session_start` because pi drops the stacked providers when it replaces a
 * session, and only on a terminal, where there is an input field to complete
 * (spec `change-name-completion` / 補完の登録).
 */
export function registerChangeNameCompletion(pi: ExtensionAPI): void {
	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== EXTENSION_MODE_TUI) return;
		const changes = createChangeNameSource(pi, ctx);
		ctx.ui.addAutocompleteProvider((current) => {
			try {
				return changeNameProvider(current, changes);
			} catch {
				// The host builds this provider on every reload and session swap and hands the result
				// straight to the editor, so a throw here would cost `@` and `/` as well. The provider
				// it was given still completes.
				return current;
			}
		});
	});
}

/**
 * The names and the notice counter of one registration.
 *
 * Every request reads afresh (design Decision 5), so there is no held result to isolate — and the
 * counter and the working directory stay in this closure and not at module scope, because pi drops the
 * stacked providers on a session swap: a module-level slot would answer a session resumed in another
 * project with the previous project's directory
 * (spec `change-name-completion` / 候補は要求ごとに取得した一覧を使う, design Decision 10).
 */
function createChangeNameSource(pi: ExtensionAPI, ctx: ExtensionContext): ChangeNameSource {
	let noticed = false;

	return {
		async names(request) {
			const result = await readChangeList(pi, ctx.cwd, request.signal);
			// The list is the CLI's; what may be *inserted into a line* is this layer's decision, so the shape
			// a name has to pass to become a candidate lives here and not in the shared read
			// (`CHANGE_COMPLETION_NAME`, spec 安全な change 名だけを画面に出す).
			if (result.kind === "names") return result.names.filter((name) => CHANGE_COMPLETION_NAME.test(name));
			// A directory with no OpenSpec root is not a broken completion, and an interrupted read is the
			// editor ending its own request, so only a round that could not read the list is noticed, and
			// only once (spec 取得の失敗をほかの操作へ伝えない).
			if (result.kind === "failed" && !noticed) {
				noticed = true;
				ctx.ui.notify(CHANGE_COMPLETION_FAILURE_NOTICE, "warning");
			}
			return undefined;
		},
	};
}

/**
 * One `openspec list --json` round, read for what to complete.
 *
 * The command is the whole interface: no `--store` and no root search of our own, because the nearest
 * `openspec/` root, the config pointer, and what counts as archived are the CLI's rules. `cwd` is the
 * session's, so the list is the one the user is standing in. The request's own signal reaches the run,
 * so a superseded request's CLI ends with the request instead of stalling the next one
 * (design Decision 5).
 *
 * It is exported because `/spirits-apply` picks its target out of the same list (`commands/apply-resolve.ts`):
 * two readings of "the un-archived changes" is how a name stops being a candidate in one of them while the
 * other still starts it (design Decision 8 of `add-spirits-apply`).
 */
export async function readChangeList(pi: ExtensionAPI, cwd: string, signal: AbortSignal): Promise<ChangeList> {
	let answer: ExecResult;
	try {
		answer = await pi.exec(OPENSPEC_CLI_NAME, OPENSPEC_LIST_ARGS, { cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS, signal });
	} catch {
		return { kind: "failed" };
	}
	// `killed` with the request's signal already aborted is the interruption the editor just made for a
	// newer request: the host ended that run on purpose, so it is neither a broken CLI nor worth a
	// notice. A `killed` without the abort is the timeout, which is a failure like any other.
	if (answer.killed) return signal.aborted ? { kind: "interrupted" } : { kind: "failed" };
	if (answer.code !== 0) return reportsNoRoot(answer.stdout) ? { kind: "no-root" } : { kind: "failed" };
	const names = changeNames(answer.stdout);
	return names === undefined ? { kind: "failed" } : { kind: "names", names };
}

/**
 * The change names the CLI offers, every one of them (design Decision 8).
 *
 * An unreadable answer is `undefined` — a broken round — which is not the same as a project with no
 * changes. Nothing here decides which of those names a screen may show or a command may start: the
 * completion keeps its own shape test ({@link CHANGE_COMPLETION_NAME}) for what may be inserted into a
 * line, and `/spirits-apply` reads this whole list and screens only what it puts on a screen
 * (`commands/apply-resolve.ts`, `CHANGE_NAME_WORD` there). A read that filtered for one of the two would
 * silently decide the other's business — which is how a real change stops being a candidate in exactly one
 * of them (d-verify4 C-7).
 */
function changeNames(stdout: string): string[] | undefined {
	const listed = readJsonObject(stdout);
	if (listed === undefined) return undefined;
	const changes = listed.changes;
	if (!Array.isArray(changes)) return undefined;
	const names: string[] = [];
	for (const entry of changes) {
		const name = typeof entry === "object" && entry !== null ? (entry as { name?: unknown }).name : undefined;
		if (typeof name === "string") names.push(name);
	}
	return names;
}

/** The CLI's own reason list, which is how it says this directory has no OpenSpec root. */
function reportsNoRoot(stdout: string): boolean {
	const status = readJsonObject(stdout)?.status;
	if (!Array.isArray(status)) return false;
	return status.some(
		(entry) => typeof entry === "object" && entry !== null && (entry as { code?: unknown }).code === NO_OPENSPEC_ROOT_STATUS,
	);
}

/** A JSON object, or nothing when the answer is not one. */
function readJsonObject(stdout: string): Record<string, unknown> | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
}

/**
 * Whether the caret sits inside a file attachment the user has not closed, which pi's own provider owns.
 *
 * pi reads `@"my folder %fix` as one path: `extractAtPrefix` hands an unclosed `@"` prefix to the fuzzy
 * file reader (`pi-tui/dist/autocomplete.js:359-370`), and that reader does not stop at the spaces
 * inside the quotes. The same rule is copied here ({@link ATTACHMENT_DELIMITERS}), and a `%` inside such
 * a word goes back whole to the provider below, so a change name never lands in an attachment.
 *
 * An unclosed plain `"` is not an attachment — pi treats it as the start of a quoted path, not as a
 * change-name position — so it stays a `%` word for this layer.
 */
function insideAtQuoteAttachment(lines: string[], cursorLine: number, cursorCol: number): boolean {
	const beforeCaret = (lines[cursorLine] ?? "").slice(0, cursorCol);
	const quote = unclosedQuoteStart(beforeCaret);
	if (quote === undefined) return false;
	const marker = quote - 1;
	return beforeCaret[marker] === ATTACHMENT_MARKER && isAttachmentTokenStart(beforeCaret, marker);
}

/** The opening `"` of the quote the text ends inside, or nothing when it is closed or absent. */
function unclosedQuoteStart(text: string): number | undefined {
	let open = false;
	let start = -1;
	for (let index = 0; index < text.length; index += 1) {
		if (text[index] !== '"') continue;
		open = !open;
		if (open) start = index;
	}
	return open ? start : undefined;
}

/** pi's `isTokenStart`: a wrapper before the token does not stop it from starting here.
 *
 * pi's copy skips a run of {@link ATTACHMENT_WRAPPERS} before the token, then accepts a delimiter
 * (`pi-tui/dist/autocomplete.js:75-80`) or a boundary.
 */
function isAttachmentTokenStart(text: string, index: number): boolean {
	let start = index;
	while (start > 0 && ATTACHMENT_WRAPPERS.has(text[start - 1] ?? "")) start -= 1;
	return ATTACHMENT_DELIMITERS.has(text[start - 1] ?? "") || ATTACHMENT_TOKEN_START.test(text.slice(0, start));
}

/**
 * The provider spirits stacks on pi's own, answering only the `%` words it owns (design Decision 9).
 *
 * Everything else — `@`, `/`, and a `%` that is not a marker — goes to the provider below with the
 * arguments as the host passed them, so pi's completion keeps its own behaviour.
 */
function changeNameProvider(base: AutocompleteProvider, changes: ChangeNameSource): AutocompleteProvider {
	// The site of the list this wrapper last offered. It ties a confirmation to the place the candidate
	// was typed (design Decision 6), and its presence marks "the last answer was this wrapper's `%`
	// list" — the one request that leaving the word may close (design Decision 9). Every request clears
	// it on entry and only an offer sets it again, so a request handed to the provider below forgets
	// the mark too, and Esc — which tells no one — leaves it standing.
	let offered: OfferedAt | undefined;
	// The items this wrapper handed out. A confirmation is routed by where its item came from, not by
	// where the caret happens to be: the wrapper's own items are replaced only at the offered site and
	// never reach the provider below, so a stale `%` list cannot rewrite an `@"…"` attachment the caret
	// moved into (design Decision 6, d-verify2 C-3).
	const ownItems = new WeakSet<AutocompleteItem>();
	return {
		// pi adds these to its own trigger set and opens the list when one is typed at a word boundary,
		// so the list opens on the `%` itself and not on a Tab.
		triggerCharacters: [CHANGE_COMPLETION_MARKER],
		async getSuggestions(lines, cursorLine, cursorCol, options): Promise<AutocompleteSuggestions | null> {
			const previousOffer = offered;
			offered = undefined;
			if (insideAtQuoteAttachment(lines, cursorLine, cursorCol)) {
				return base.getSuggestions(lines, cursorLine, cursorCol, options);
			}
			const word = changeWordAt(lines, cursorLine, cursorCol);
			if (word === undefined) {
				// One close only for the list this wrapper offered: a non-forced request whose caret now
				// sits at the start of the line or right after a boundary break, which is the move out of
				// the `%` word. Closing is this wrapper's job: pi's own provider answers an empty prefix
				// after whitespace with the file names of the directory
				// (`pi-tui/dist/autocomplete.js:372-393`), so handing the request over would swap the open
				// list for a file list and turn the next Enter into an insertion instead of a send
				// (spec `%` で補完の一覧を開く). A forced request is never closed here: pi re-asks a list
				// a Tab opened with `force` on every update
				// (`pi-tui/dist/components/editor.js:2057`), and that list handing over to pi's file list
				// past the word is the accepted exception (design Decision 9).
				const leavesTheList =
					previousOffer !== undefined &&
					options.force !== true &&
					CHANGE_COMPLETION_AT_BREAK.test((lines[cursorLine] ?? "").slice(0, cursorCol));
				if (leavesTheList) return null;
				return base.getSuggestions(lines, cursorLine, cursorCol, options);
			}
			// `force` is not refused: the editor asks with it when Tab is pressed with the list closed,
			// and it inserts a lone candidate only because a candidate came back
			// (spec `%` で補完の一覧を開く: `force` の要求にも候補を返す).
			const names = await changes.names({ word, force: options.force === true, signal: options.signal });
			if (names === undefined || names.length === 0) return null;
			// The same filter and score order the `/` command names use, so `%dm` reaches
			// `add-dark-mode` and the list is ordered the way a `/` list is (design Decision 4).
			const matches = fuzzyFilter(names, word.word, (name) => name);
			if (matches.length === 0) return null;
			const items = matches.map((name) => ({ value: name, label: name }));
			for (const item of items) ownItems.add(item);
			offered = { line: word.markerLine, markerCol: word.markerCol };
			return {
				items,
				prefix: `${CHANGE_COMPLETION_MARKER}${word.word}`,
			};
		},
		applyCompletion(lines, cursorLine, cursorCol, item, prefix) {
			if (!ownItems.has(item)) {
				// Not this wrapper's candidate — pi's own list, an `@"…"` attachment included — so the
				// provider below writes it, exactly as it would without this layer.
				return base.applyCompletion(lines, cursorLine, cursorCol, item, prefix);
			}
			const site = offered;
			offered = undefined;
			// `End`, `Home`, and the word moves leave the list open without rechecking it, so a
			// confirmation can land somewhere the chosen candidate was never typed — including inside an
			// `@"…"` attachment the caret moved into, which the text alone cannot tell apart from the
			// offered `%` word (d-verify2 C-3). The replacement is this wrapper's own string, guarded by
			// the offered site: line, marker column, and the `%` word and prefix at the caret all have to
			// match, and anything else leaves the input exactly as it is (design Decision 6).
			const word = changeWordAt(lines, cursorLine, cursorCol);
			if (
				site === undefined ||
				word === undefined ||
				word.markerLine !== site.line ||
				word.markerCol !== site.markerCol ||
				`${CHANGE_COMPLETION_MARKER}${word.word}` !== prefix
			) {
				return { lines, cursorLine, cursorCol };
			}
			const line = lines[cursorLine] ?? "";
			const nextLines = [...lines];
			nextLines[cursorLine] = `${line.slice(0, word.markerCol)}${item.value}${line.slice(cursorCol)}`;
			return { lines: nextLines, cursorLine, cursorCol: word.markerCol + item.value.length };
		},
		// The answer the provider below gives, unchanged: `%` needs no rule of its own here, and
		// replacing it would change when the host asks for a file list at all.
		shouldTriggerFileCompletion(lines, cursorLine, cursorCol) {
			return base.shouldTriggerFileCompletion?.(lines, cursorLine, cursorCol) ?? true;
		},
	};
}
