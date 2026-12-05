/**
 * The `%` completion of OpenSpec change names.
 *
 * The provider is stacked under pi's own, so the test drives the three calls the editor makes —
 * `getSuggestions`, `applyCompletion`, `shouldTriggerFileCompletion` — and reads back what the host was
 * asked to run. Two things the host does not decide for us are pinned here: a `%` counts only at a word
 * boundary (spec `change-name-completion` / `%` を印と見なす位置), and a completion request is answered
 * one at a time, so a read that outlived its request would stall the `@` and `/` lists behind it (spec
 * `change-name-completion` / 取得の失敗をほかの操作へ伝えない).
 *
 * `pi.exec` is the layer's only dependency, so the fake host answers it directly. That is also what
 * pins the command: `openspec list --json` in the session's directory, with no argument that names a
 * root or a store, which keeps those rules the CLI's (spec 候補は未アーカイブの change 名だけを並べる).
 *
 * The provider is only half of the feature, so the last block drives pi's own `Editor` with key input and
 * no terminal behind it. Three rules live in the meeting of this provider and pi's editor, not in either
 * one alone — leaving the `%` word closes the list, a confirmation writes only at the site the list was
 * offered for, and an unterminated `@"…"` stays pi's file word — and a call-by-call harness cannot see
 * them.
 */

import { describe, expect, test } from "bun:test";
import type { ExecOptions, ExecResult, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { CombinedAutocompleteProvider, Editor, fuzzyFilter } from "@earendil-works/pi-tui";
import type { AutocompleteItem, AutocompleteProvider, AutocompleteSuggestions, TUI } from "@earendil-works/pi-tui";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionMode } from "../src/types/host.ts";
import {
	CHANGE_COMPLETION_FAILURE_NOTICE,
	EXTENSION_MODE_PRINT,
	EXTENSION_MODE_RPC,
	EXTENSION_MODE_TUI,
	OPENSPEC_CLI_TIMEOUT_MS,
} from "../src/constants.ts";
import { changeWordAt, registerChangeNameCompletion } from "../src/commands/change-completion.ts";
import { asExtensionApi, fakeContext, fakeUi, hostEventRegistrar } from "./host/fake-pi.ts";

/** One `pi.exec()` call, as the completion made it. */
interface ExecCall {
	command: string;
	args: string[];
	options: ExecOptions | undefined;
}

/** A completion request the wrapper handed to the provider below it. */
interface SuggestionCall {
	lines: string[];
	cursorLine: number;
	cursorCol: number;
	force: boolean | undefined;
}

/** A confirmation the wrapper handed to the provider below it. */
interface ApplyCall {
	lines: string[];
	cursorLine: number;
	cursorCol: number;
	item: AutocompleteItem;
	prefix: string;
}

/** A base provider that answers with one fixed list and records everything it was handed. */
interface RecordingBase extends AutocompleteProvider {
	suggestionCalls: SuggestionCall[];
	applyCalls: ApplyCall[];
}

/**
 * The pi a completion session runs on: the event subscription, an `openspec` the test answers, and the
 * autocomplete surface a session start writes into.
 *
 * The real CLI is never run. Each test queues the answers in call order — a list, a missing root, a
 * killed process, a `throw` for a tool that is not installed — and reads the arguments back. An answer
 * can also be a run that never ends, which is the only way to see a wait released.
 */
class CompletionHost {
	readonly handlers = new Map<string, unknown[]>();
	/** Every `pi.exec()` call, in order. */
	readonly execs: ExecCall[] = [];
	/** Every notice the session was sent, in order. */
	readonly notices: string[] = [];
	/** Handler failures, collected the way pi reports them. */
	readonly errors: unknown[] = [];
	/** Every factory `addAutocompleteProvider()` took, in registration order. */
	readonly factories: ((current: AutocompleteProvider) => AutocompleteProvider)[] = [];
	/** When set, `addAutocompleteProvider()` refuses, the way a host without that surface would. */
	refuseRegistration = false;

	private answers: (() => Promise<ExecResult>)[] = [];

	readonly on = hostEventRegistrar(this.handlers);

	/** The host's `exec()`: record the call, then answer with the next queued result. */
	exec = async (command: string, args: string[], options?: ExecOptions): Promise<ExecResult> => {
		this.execs.push({ command, args, options });
		const answer = this.answers.shift();
		// A test that reads more often than it queued an answer gets a failed round, which is the shape
		// that shows up as a wrong expectation rather than as a hung test.
		if (answer === undefined) return Promise.resolve(UNANSWERED);
		// The completion passes the request's own signal to `pi.exec`, so the fake host ends the run the
		// way pi does: a superseded request's exec settles as killed, and the layer reads that as an
		// interruption rather than a failure (design Decision 5).
		const signal = options?.signal;
		if (signal === undefined) return answer();
		if (signal.aborted) return Promise.resolve(INTERRUPTED);
		return new Promise<ExecResult>((resolve, reject) => {
			const onAbort = () => resolve(INTERRUPTED);
			signal.addEventListener("abort", onAbort, { once: true });
			answer().then(
				(result) => {
					signal.removeEventListener("abort", onAbort);
					resolve(result);
				},
				(error: unknown) => {
					signal.removeEventListener("abort", onAbort);
					reject(error);
				},
			);
		});
	};

	/** Queue one answer for the next CLI run. */
	queue(answer: ExecResult): void {
		this.answers.push(() => Promise.resolve(answer));
	}

	/** Queue the same list of change names for every CLI run this test makes. */
	queueList(names: string[], times = 4): void {
		for (let index = 0; index < times; index += 1) this.queue(listResult(names));
	}

	/** Queue a run that never answers. */
	hold(): void {
		this.answers.push(() => new Promise<ExecResult>(() => {}));
	}

	/**
	 * Queue a run the test answers by hand, which is how a late success is told from a fast one.
	 *
	 * The returned function is the CLI finishing; nothing waits for it.
	 */
	queuePending(): (result: ExecResult) => void {
		let finish: (result: ExecResult) => void = () => {};
		this.answers.push(
			() =>
				new Promise<ExecResult>((resolve) => {
					finish = resolve;
				}),
		);
		return finish;
	}

	/** Queue a CLI that is not there: `pi.exec()` throws instead of answering. */
	refuse(): void {
		this.answers.push(() => Promise.reject(new Error("openspec: not found")));
	}

	/** Register the completion layer into this host, once per extension load. */
	register(): void {
		registerChangeNameCompletion(asExtensionApi(this));
	}

	/**
	 * Fire `session_start` and hand back the provider the editor would hold.
	 *
	 * pi drops the stacked providers on a reload or a session switch and rebuilds them from the starts
	 * that follow, so only the factories this start added are folded over `base`. A handler that throws
	 * is collected rather than ending the start, which is how pi reports an extension error: the layer
	 * costs itself and nothing else.
	 */
	async start(
		base: AutocompleteProvider,
		options: { cwd?: string; mode?: ExtensionMode } = {},
	): Promise<AutocompleteProvider | undefined> {
		const from = this.factories.length;
		const ctx = fakeContext({
			cwd: options.cwd ?? "/plan/one",
			mode: options.mode ?? EXTENSION_MODE_TUI,
			ui: fakeUi({
				addAutocompleteProvider: (factory) => {
					if (this.refuseRegistration) throw new Error("this host has no autocomplete surface");
					this.factories.push(factory);
				},
				notify: (message) => {
					this.notices.push(message);
				},
			}),
		});
		for (const handler of [...(this.handlers.get("session_start") ?? [])]) {
			try {
				await (handler as (event: unknown, context: ExtensionContext) => unknown)({}, ctx);
			} catch (error) {
				this.errors.push(error);
			}
		}
		let provider = base;
		for (const factory of this.factories.slice(from)) provider = factory(provider);
		return this.factories.length === from ? undefined : provider;
	}
}

/** A CLI that answered nothing at all, for a test that read more times than it queued. */
const UNANSWERED: ExecResult = { stdout: "", stderr: "no answer queued by this test", code: 1, killed: false, truncated: false };

/** A run pi ended because its request was interrupted: killed, and the request's signal did the aborting. */
const INTERRUPTED: ExecResult = { stdout: "", stderr: "", code: 143, killed: true, truncated: false };

/** `openspec list --json` output naming these changes. */
function listResult(names: string[]): ExecResult {
	return {
		stdout: JSON.stringify({ changes: names.map((name) => ({ name })) }),
		stderr: "",
		code: 0,
		killed: false,
		truncated: false,
	};
}

/** `openspec list --json` output naming these changes exactly as the CLI reported them, unscreened. */
function rawListResult(names: unknown[]): ExecResult {
	return {
		stdout: JSON.stringify({ changes: names.map((name) => ({ name })) }),
		stderr: "",
		code: 0,
		killed: false,
		truncated: false,
	};
}

/** The CLI's own answer for a directory with no OpenSpec root. */
const NO_ROOT: ExecResult = {
	stdout: JSON.stringify({ status: [{ code: "no_openspec_root", message: "no OpenSpec root" }] }),
	stderr: "",
	code: 1,
	killed: false,
	truncated: false,
};

/** A run pi ended at the timeout. */
const TIMED_OUT: ExecResult = { stdout: "", stderr: "", code: 143, killed: true, truncated: false };

/** `openspec list --json` on a project with no changes at all. */
const EMPTY_LIST: ExecResult = { stdout: '{"changes":[]}', stderr: "", code: 0, killed: false, truncated: false };

/** A CLI that exited 0 without JSON, which is a broken round rather than an empty project. */
const BROKEN_JSON: ExecResult = {
	stdout: "reading the changes directory…",
	stderr: "",
	code: 0,
	killed: false,
	truncated: false,
};

/** A CLI that failed with a message of its own, carrying a path and a name. */
const BROKEN: ExecResult = { stdout: "", stderr: "EPERM /home/someone/private/change-name", code: 1, killed: false, truncated: false };

/** pi's own provider with no commands — the thing the wrapper is stacked on. */
function piBase(): AutocompleteProvider {
	return new CombinedAutocompleteProvider([], "/plan/one", null);
}

/** pi's own provider reading a directory that exists, so its file answers are pi's real ones. */
function piBaseAt(directory: string): AutocompleteProvider {
	return new CombinedAutocompleteProvider([], directory, null);
}

/** A directory holding the named files, for a base provider to complete against. */
async function fileFixture(...names: string[]): Promise<string> {
	const directory = await mkdtemp(join(tmpdir(), "spirits-completion-base-"));
	for (const name of names) await writeFile(join(directory, name), "", "utf-8");
	return directory;
}

/** The width the headless editor renders and lays its cursor out at. */
const EDITOR_WIDTH = 200;

/** pi's editor theme without colour: these tests read text, not escapes. */
const EDITOR_THEME = {
	borderColor: (text: string) => text,
	selectList: {
		selectedPrefix: (text: string) => text,
		selectedText: (text: string) => text,
		description: (text: string) => text,
		scrollInfo: (text: string) => text,
		noMatch: (text: string) => text,
	},
};

/** The part of the TUI pi's editor calls: a render request and a terminal size. Nothing is written. */
function headlessTui(): TUI {
	return { requestRender: () => {}, terminal: { rows: 24, columns: EDITOR_WIDTH } } as unknown as TUI;
}

/** The keys the editor reads, as a terminal sends them. */
const KEYS = {
	enter: "\r",
	tab: "\t",
	escape: "\x1b",
	backspace: "\x7f",
	ctrlU: "\x15",
	left: "\x1b[D",
	right: "\x1b[C",
	home: "\x1b[H",
	end: "\x1b[F",
} as const;

/**
 * pi's editor with the stacked provider in it, driven by key input over a fake TUI.
 *
 * A keystroke inside a completion word is re-requested after pi's own 20ms debounce
 * (`pi-tui/dist/components/editor.js:169`), so every key here waits longer than that. The request answers
 * as soon as the fake CLI does, so that wait is the only timing these tests depend on.
 */
function driveEditor(provider: AutocompleteProvider): EditorDriver {
	const editor = new Editor(headlessTui(), EDITOR_THEME);
	// The editor keeps the width of its last render for cursor movement, so it is rendered once first.
	editor.render(EDITOR_WIDTH);
	const submits: string[] = [];
	editor.onSubmit = (text) => {
		submits.push(text);
	};
	editor.setAutocompleteProvider(provider);
	const press = async (data: string): Promise<void> => {
		editor.handleInput(data);
		await new Promise((resolve) => setTimeout(resolve, 60));
	};
	return {
		submits,
		async send(...keys: string[]): Promise<void> {
			for (const data of keys) await press(data);
		},
		async type(text: string): Promise<void> {
			for (const character of text) await press(character);
		},
		async typeFast(text: string): Promise<void> {
			for (const character of text) editor.handleInput(character);
			// One wait after the whole run: pi's 20ms debounce sees the characters as one retype, which is
			// the shape a fast retype of the same word has (d-verify2 C-1).
			await new Promise((resolve) => setTimeout(resolve, 130));
		},
		text: () => editor.getText(),
		listOpen: () => editor.capturesViewportInput,
	};
}

/** pi's own editor driven by key input, with the stacked provider in it and no terminal behind it. */
interface EditorDriver {
	/** The lines the user submitted, in order. */
	readonly submits: string[];
	/** Press keys one at a time, leaving pi's request chain time to settle between them. */
	send(...keys: string[]): Promise<void>;
	/** Type text one character at a time, which is what opens the list on the marker itself. */
	type(text: string): Promise<void>;
	/** Type text with no settle between the characters: a fast retype, which pi's debounce sees as one request. */
	typeFast(text: string): Promise<void>;
	/** What the input field holds. */
	text(): string;
	/** Whether the completion list is open, which is what decides whether Enter inserts or submits. */
	listOpen(): boolean;
}

/** A base provider that answers with one fixed list and records everything it was handed. */
function stubBase(answer: AutocompleteSuggestions | null = null): RecordingBase {
	return {
		suggestionCalls: [],
		applyCalls: [],
		async getSuggestions(lines, cursorLine, cursorCol, options) {
			this.suggestionCalls.push({ lines, cursorLine, cursorCol, force: options.force });
			return answer;
		},
		applyCompletion(lines, cursorLine, cursorCol, item, prefix) {
			this.applyCalls.push({ lines, cursorLine, cursorCol, item, prefix });
			return { lines, cursorLine, cursorCol };
		},
	};
}

/** A completion request, as the editor makes one. */
function request(signal?: AbortSignal, force?: boolean): { signal: AbortSignal; force?: boolean } {
	return { signal: signal ?? new AbortController().signal, ...(force === undefined ? {} : { force }) };
}

/** The candidate names one request returned, in list order. */
async function candidates(
	provider: AutocompleteProvider,
	lines: string[],
	cursorCol: number,
	options = request(),
): Promise<string[]> {
	const suggestions = await provider.getSuggestions(lines, 0, cursorCol, options);
	return suggestions === null ? [] : suggestions.items.map((item) => item.value);
}

/** A session on a host of the test's own, with the provider the editor would hold. */
async function startSession(
	host: CompletionHost,
	options: { base?: AutocompleteProvider; cwd?: string; mode?: ExtensionMode } = {},
): Promise<AutocompleteProvider> {
	const provider = await host.start(options.base ?? stubBase(), { cwd: options.cwd, mode: options.mode });
	if (provider === undefined) throw new Error("the session registered no completion provider");
	return provider;
}

describe("`%` を印と見なす位置", () => {
	test("数字と日本語に直接繋がった `%` は印ではない", () => {
		expect(changeWordAt(["達成率 100%"], 0, 8)).toBeUndefined();
		expect(changeWordAt(["変更%"], 0, 3)).toBeUndefined();
	});

	test("空白と全角句読点の直後の `%` は印になる", () => {
		expect(changeWordAt(["変更 %"], 0, 4)).toEqual({ markerLine: 0, markerCol: 3, word: "" });
		expect(changeWordAt(["変更（%"], 0, 4)).toEqual({ markerLine: 0, markerCol: 3, word: "" });
	});

	test("打ち進めた語と `%` の位置が返る", () => {
		expect(changeWordAt(["%fix"], 0, 4)).toEqual({ markerLine: 0, markerCol: 0, word: "fix" });
		expect(changeWordAt(["/opsx-apply %dark"], 0, 17)).toEqual({ markerLine: 0, markerCol: 12, word: "dark" });
		expect(changeWordAt(["first", "%light"], 1, 6)).toEqual({ markerLine: 1, markerCol: 0, word: "light" });
	});

	test("語の途中の `%` は印ではない", () => {
		expect(changeWordAt(["%fix x%ab"], 0, 9)).toBeUndefined();
	});

	test("パーセント表記と日本語に繋がった `%` は一覧を開かず、CLI も起動しない", async () => {
		const host = new CompletionHost();
		host.queueList(["add-dark-mode"]);
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["達成率 100%"], 8)).toEqual([]);
		expect(await candidates(provider, ["変更%"], 3)).toEqual([]);
		expect(host.execs).toHaveLength(0);
	});

	test("閉じていない `@\"` 引用の中の `%` は印ではなく、その語は base のファイル補完のままだ", async () => {
		const base = stubBase(null);
		const host = new CompletionHost();
		host.queueList(["add-dark-mode"]);
		host.register();
		const provider = await startSession(host, { base });
		const line = '@"my folder %fix';
		expect(await candidates(provider, [line], line.length)).toEqual([]);
		// The CLI is never started for a word pi owns as one quoted path, and the request reaches the
		// provider below with the arguments the editor passed (design Decision 3).
		expect(host.execs).toHaveLength(0);
		expect(base.suggestionCalls).toEqual([{ lines: [line], cursorLine: 0, cursorCol: line.length, force: undefined }]);
	});

	test("閉じていない `\"` だけでは引用ではなく、`%` 語として一覧を開く", async () => {
		const host = new CompletionHost();
		host.queueList(["fix-timeout"]);
		host.register();
		const provider = await startSession(host);
		// pi reads an unclosed `"` as a quoted path, but not as an attachment, so the boundary rule owns
		// the `%` after it and the list opens (spec `%` を印と見なす位置).
		expect(await candidates(provider, ['"読み込んで %fix'], 11)).toEqual(["fix-timeout"]);
	});

	test("`@` の語の中の `%` は印ではなく、その語は base のファイル補完のままだ", async () => {
		const base = stubBase({ items: [{ value: "notes.ts", label: "notes.ts" }], prefix: "@src/%notes" });
		const host = new CompletionHost();
		host.queueList(["add-dark-mode"]);
		host.register();
		const provider = await startSession(host, { base });
		expect(await candidates(provider, ["@src/%notes"], 11)).toEqual(["notes.ts"]);
		expect(host.execs).toHaveLength(0);
		// The arguments reached the base exactly as the editor passed them.
		expect(base.suggestionCalls).toEqual([{ lines: ["@src/%notes"], cursorLine: 0, cursorCol: 11, force: undefined }]);
	});
});

describe("候補は未アーカイブの change 名だけを並べる", () => {
	test("`openspec list --json` をセッションのディレクトリで実行し、解決を名指す引数は渡さない", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual(["add-dark-mode"]);

		expect(host.execs).toHaveLength(1);
		const call = host.execs[0];
		expect(call.command).toBe("openspec");
		expect(call.args).toEqual(["list", "--json"]);
		expect(call.args).not.toContain("--store");
		expect(call.options?.cwd).toBe("/plan/one");
		expect(call.options?.timeout).toBe(OPENSPEC_CLI_TIMEOUT_MS);
		// Design Decision 5: the request's own signal reaches the run, so a superseded request's CLI
		// ends with the request instead of stalling the next one.
		expect(call.options?.signal).toBeDefined();
	});

	test("語で絞り、語が名前に連続しない位置で現れても候補に入る", async () => {
		const host = new CompletionHost();
		host.queueList(["add-dark-mode", "fix-timeout", "rename-store"]);
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%dark"], 5)).toEqual(["add-dark-mode"]);
		expect(await candidates(provider, ["%dm"], 3)).toEqual(["add-dark-mode"]);
	});

	test("並びは `/` のコマンド名補完と同じスコア順で、CLI の返順ではない", async () => {
		const names = ["fix-timeout", "add-dark-mode", "add-dot-mode"];
		const host = new CompletionHost();
		host.queue(listResult(names));
		host.register();
		const provider = await startSession(host);
		const listed = await candidates(provider, ["%dmode"], 6);
		expect(listed).toEqual(fuzzyFilter(names, "dmode", (name) => name));
		expect(listed).not.toEqual(names);
	});

	test("候補の prefix は `%` + 語で、値と表示は change 名だけである", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.register();
		const provider = await startSession(host);
		const suggestions = await provider.getSuggestions(["%dark"], 0, 5, request());
		expect(suggestions?.prefix).toBe("%dark");
		expect(suggestions?.items).toEqual([{ value: "add-dark-mode", label: "add-dark-mode" }]);
		expect(provider.triggerCharacters).toEqual(["%"]);
	});

	test("形に合わない名前は候補にも通知にも出ない", async () => {
		const host = new CompletionHost();
		host.queue(rawListResult(["add-dark-mode", "has space", "-leading", "Upper", "under_score", "", 7]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual(["add-dark-mode"]);
		expect(host.notices.join(" ")).not.toContain("has space");
	});

	test("端末制御文字を含む名前は画面にも挿入値にも通知にも残らない", async () => {
		const host = new CompletionHost();
		host.queue(rawListResult(["\u001b[31mred\u001b[0m", "add-dark-mode", "tab\there"]));
		host.register();
		const provider = await startSession(host);
		const suggestions = await provider.getSuggestions(["%"], 0, 1, request());
		expect(suggestions?.items).toEqual([{ value: "add-dark-mode", label: "add-dark-mode" }]);
		expect(JSON.stringify(suggestions)).not.toContain("\\u001b");
		expect(JSON.stringify(suggestions)).not.toContain("\\t");
		expect(host.notices.join(" ")).not.toContain("red");
	});

	test("変更が 0 件の一覧は候補も通知も無く、一覧は閉じる", async () => {
		const host = new CompletionHost();
		host.queue(EMPTY_LIST);
		host.register();
		const provider = await startSession(host);
		expect(await provider.getSuggestions(["%"], 0, 1, request())).toBeNull();
		expect(host.notices).toEqual([]);
	});

	test("候補に使える名前が無い回は候補が無く、通知もしない", async () => {
		const host = new CompletionHost();
		host.queue(rawListResult(["Hand Made", "_hidden"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual([]);
		expect(host.notices).toEqual([]);
	});
});

describe("候補は要求ごとに取得した一覧を使う", () => {
	test("要求ごとに CLI を起動し直す", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode", "add-light-mode"]));
		host.queue(listResult(["add-dark-mode", "add-light-mode"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual(["add-dark-mode", "add-light-mode"]);
		// Nothing is held between requests (design Decision 5): the narrowing request reads again, so a
		// change made between the two keystrokes shows up instead of being hidden by a held result.
		expect(await candidates(provider, ["%dark"], 5)).toEqual(["add-dark-mode"]);
		expect(host.execs).toHaveLength(2);
	});

	test("新しい `%` 語で一覧を開き直すと、その間に出来た change が現れる", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["fix-timeout"]));
		host.queue(listResult(["fix-timeout", "add-dark-mode"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual(["fix-timeout"]);
		// Every request reads (design Decision 5), so the second `%` further along the line gets the
		// newer list.
		expect(await candidates(provider, ["fix %"], 5)).toEqual(["fix-timeout", "add-dark-mode"]);
		expect(host.execs).toHaveLength(2);
	});

	test("語を短くしても取り直す", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode", "dark-room"]));
		host.queue(listResult(["add-dark-mode", "dark-room", "dark-side"]));
		host.register();
		const provider = await startSession(host);
		expect((await candidates(provider, ["%dark"], 5)).sort()).toEqual(["add-dark-mode", "dark-room"]);
		// The second read answers a third name: a held result would have hidden it (d-verify2 C-1).
		expect((await candidates(provider, ["%dar"], 4)).sort()).toEqual(["add-dark-mode", "dark-room", "dark-side"]);
		expect(host.execs).toHaveLength(2);
	});

	test("要求ごとに取得し直すので、アーカイブされた名前は並ばない", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode", "fix-timeout"]));
		host.queueList(["fix-timeout"], 4);
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%fix"], 4)).toEqual(["fix-timeout"]);
		// `add-dark-mode` was archived between the two reads: every request reads the list as it is now
		// (design Decision 5), so the bare `%` no longer shows it.
		expect(await candidates(provider, ["%"], 1)).toEqual(["fix-timeout"]);
		expect(host.execs).toHaveLength(2);
	});

	test("Tab の `force` の要求も取り直す", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["fix-timeout"]));
		host.queue(listResult(["fix-timeout", "fix-login"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%fix"], 4)).toEqual(["fix-timeout"]);
		// Every request reads (design Decision 5), Tab included: a change made since the last list
		// reaches the user through the forced read too.
		expect((await candidates(provider, ["%fix"], 4, request(undefined, true))).sort()).toEqual([
			"fix-login",
			"fix-timeout",
		]);
		expect(host.execs).toHaveLength(2);
	});

	test("`%` の位置が変わっても、その時点の一覧で絞り込む", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["fix-timeout"]));
		host.queue(listResult(["fix-timeout", "fix-login"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%fix"], 4)).toEqual(["fix-timeout"]);
		// The marker moved to column 2 behind text that was not there; the request reads the current list.
		expect(await candidates(provider, ["a %fix"], 6)).toEqual(["fix-timeout", "fix-login"]);
		expect(host.execs).toHaveLength(2);
	});

	test("取得に失敗した回は以前の一覧を出さず、次の要求は取り直す", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.queue(TIMED_OUT);
		host.queue(listResult(["add-dark-mode", "fix-timeout"]));
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%a"], 2)).toEqual(["add-dark-mode"]);
		// Another `%` on the line reads again, fails, and does not fall back to the names it held.
		expect(await candidates(provider, ["%a %"], 4)).toEqual([]);
		expect(await candidates(provider, ["%a %fix"], 7)).toEqual(["fix-timeout"]);
		expect(host.execs).toHaveLength(3);
	});
});

describe("選んだ名前だけを現在の位置で置き換える", () => {
	/** A session whose base is pi's real provider, so the replacement below is pi's own. */
	async function sessionOnPi(names: string[]): Promise<AutocompleteProvider> {
		const host = new CompletionHost();
		host.queueList(names, 4);
		host.register();
		return startSession(host, { base: piBase() });
	}

	/**
	 * The two calls one choice makes: ask for the list with the caret in the `%` word at `openCol`, then
	 * confirm the candidate the list offered, from wherever the caret has reached.
	 *
	 * The confirmation carries the offered item itself: the wrapper routes a confirmation by the item's
	 * origin, and a fresh object is not one of its candidates (design Decision 6).
	 */
	async function choose(
		provider: AutocompleteProvider,
		lines: string[],
		openCol: number,
		confirm: { col: number; prefix: string },
	) {
		const offered = await provider.getSuggestions(lines, 0, openCol, request());
		if (offered === null || offered.items.length === 0) {
			throw new Error(`the list offered nothing at column ${openCol} of ${lines[0]}`);
		}
		return provider.applyCompletion(lines, 0, confirm.col, offered.items[0], confirm.prefix);
	}

	test("文中の `%` 語だけが置き換わり、前後の文とカーソルが残る", async () => {
		const provider = await sessionOnPi(["fix-login-flow"]);
		const applied = await choose(provider, ["変更 %fix を適用して"], 7, { col: 7, prefix: "%fix" });
		expect(applied.lines).toEqual(["変更 fix-login-flow を適用して"]);
		expect(applied.cursorCol).toBe("変更 fix-login-flow".length);
	});

	test("コマンド行では引数だけが置き換わる", async () => {
		const provider = await sessionOnPi(["add-dark-mode"]);
		const applied = await choose(provider, ["/opsx-apply %dark"], 17, { col: 17, prefix: "%dark" });
		expect(applied.lines).toEqual(["/opsx-apply add-dark-mode"]);
		expect(applied.cursorCol).toBe("/opsx-apply add-dark-mode".length);
	});

	test("行末まで動かした後の確定は入力を一切変えない", async () => {
		const provider = await sessionOnPi(["fix-login-flow"]);
		const lines = ["%fix を適用して"];
		const applied = await choose(provider, lines, 4, { col: lines[0].length, prefix: "%fix" });
		expect(applied).toEqual({ lines: [lines[0]], cursorLine: 0, cursorCol: lines[0].length });
	});

	test("Home で語の先頭へ動かした後の確定は入力を一切変えない", async () => {
		const provider = await sessionOnPi(["fix-login-flow"]);
		const applied = await choose(provider, ["%fix"], 4, { col: 0, prefix: "%fix" });
		expect(applied).toEqual({ lines: ["%fix"], cursorLine: 0, cursorCol: 0 });
	});

	test("同じ綴りの別の `%` 語を確定しても入力は変わらない", async () => {
		const provider = await sessionOnPi(["fix-login-flow"]);
		// The list was offered for the first `%fix`. `End` leaves the list open without rechecking it, and
		// the text alone cannot tell the two words apart, so the offered site is what has to.
		const lines = ["%fix %fix"];
		const applied = await choose(provider, lines, 4, { col: 9, prefix: "%fix" });
		expect(applied).toEqual({ lines: ["%fix %fix"], cursorLine: 0, cursorCol: 9 });
	});

	test("語を編集中の確定は `%` 語以外を変えない", async () => {
		const provider = await sessionOnPi(["fix-login-flow"]);
		// The list was opened at `%fix`; the user has since typed another `x` before the caret, so the
		// chosen candidate no longer belongs to the word under the caret.
		const lines = ["変更 %fixx を適用して"];
		const applied = await choose(provider, lines, 7, { col: 8, prefix: "%fix" });
		expect(applied).toEqual({ lines: [lines[0]], cursorLine: 0, cursorCol: 8 });
	});

	test("base の一覧の確定は base にそのまま渡す", async () => {
		const base = stubBase();
		const host = new CompletionHost();
		host.register();
		const provider = await startSession(host, { base });
		const lines = ["@src/notes"];
		provider.applyCompletion(lines, 0, 10, { value: "notes.ts", label: "notes.ts" }, "@src/notes");
		expect(base.applyCalls).toEqual([
			{ lines, cursorLine: 0, cursorCol: 10, item: { value: "notes.ts", label: "notes.ts" }, prefix: "@src/notes" },
		]);
	});
});

describe("取得の失敗をほかの操作へ伝えない", () => {
	test("タイムアウトと壊れた CLI は候補を出さず、`@` と `/` の補完はそのまま動く", async () => {
		for (const failure of [TIMED_OUT, BROKEN, { ...BROKEN, stdout: "", stderr: "", code: 127 }]) {
			const base = stubBase({ items: [{ value: "src/main.ts", label: "main.ts" }], prefix: "@src/" });
			const host = new CompletionHost();
			host.queue(failure);
			host.register();
			const provider = await startSession(host, { base });
			expect(await candidates(provider, ["%"], 1)).toEqual([]);
			expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE]);
			// pi's own completion still answers on the same provider.
			expect(await candidates(provider, ["@src/"], 5)).toEqual(["src/main.ts"]);
		}
	});

	test("CLI が起動できない回も候補を出さず、通知は 1 回だけである", async () => {
		const host = new CompletionHost();
		host.refuse();
		host.refuse();
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual([]);
		expect(await candidates(provider, ["a %"], 3)).toEqual([]);
		expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE]);
	});

	test("JSON で無い応答は失敗の回として 1 回だけ通知する", async () => {
		const host = new CompletionHost();
		host.queue(BROKEN_JSON);
		host.queue(BROKEN_JSON);
		host.register();
		const provider = await startSession(host);
		expect(await provider.getSuggestions(["%"], 0, 1, request())).toBeNull();
		expect(await provider.getSuggestions(["a %"], 0, 3, request())).toBeNull();
		expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE]);
	});

	test("中断した補完に遅れて返った成功は、候補にも通知にもならない", async () => {
		const host = new CompletionHost();
		const late = host.queuePending();
		host.queue(listResult(["fresh-change"]));
		host.register();
		const provider = await startSession(host);
		const controller = new AbortController();
		const pending = provider.getSuggestions(["%"], 0, 1, request(controller.signal));
		controller.abort();
		expect(await pending).toBeNull();
		// The run was already ended as killed when the request was interrupted; the late answer meets
		// nobody, so it becomes neither a candidate nor a notice.
		late(listResult(["late-change"]));
		await new Promise((resolve) => setTimeout(resolve, 5));
		// A later request reads again; the late names never reach it.
		expect(await candidates(provider, ["notes %ch"], 9)).toEqual(["fresh-change"]);
		expect(host.notices).toEqual([]);
	});

	test("通知は決まった 1 文で、CLI の stderr を写さない", async () => {
		const host = new CompletionHost();
		host.queue(BROKEN);
		host.register();
		const provider = await startSession(host);
		await candidates(provider, ["%"], 1);
		expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE]);
		expect(host.notices.join(" ")).not.toContain("private");
		expect(host.notices.join(" ")).not.toContain("EPERM");
	});

	test("OpenSpec のルートが無い回は候補も通知も無い", async () => {
		const host = new CompletionHost();
		host.queue(NO_ROOT);
		host.queue(NO_ROOT);
		host.register();
		const provider = await startSession(host);
		expect(await candidates(provider, ["%"], 1)).toEqual([]);
		expect(await candidates(provider, ["a %"], 3)).toEqual([]);
		expect(host.notices).toEqual([]);
	});

	test("取得に時間がかかっている補完を中断すると、候補は出ない", async () => {
		const host = new CompletionHost();
		host.hold();
		host.register();
		const provider = await startSession(host);
		const controller = new AbortController();
		const pending = provider.getSuggestions(["%"], 0, 1, request(controller.signal));
		controller.abort();
		expect(await pending).toBeNull();
		expect(host.execs).toHaveLength(1);
	});

	test("中断された取得は、後続の補完を待たせない", async () => {
		const base = stubBase({ items: [{ value: "src/main.ts", label: "main.ts" }], prefix: "@src/" });
		const host = new CompletionHost();
		host.hold();
		host.register();
		const provider = await startSession(host, { base });
		// A read that is still running when the request is interrupted.
		const controller = new AbortController();
		const interrupted = provider.getSuggestions(["%"], 0, 1, request(controller.signal));
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(host.execs).toHaveLength(1);

		const started = Date.now();
		controller.abort();
		expect(await interrupted).toBeNull();
		// The interrupt ended the run as killed, so the next request goes straight to the base provider
		// without waiting for the change list at all (design Decision 5).
		expect(await candidates(provider, ["@src/"], 5)).toEqual(["src/main.ts"]);
		expect(Date.now() - started).toBeLessThan(OPENSPEC_CLI_TIMEOUT_MS);
		expect(host.execs).toHaveLength(1);
	});

	test("通知は登録 1 回につき 1 回で、登録し直すと数え直す", async () => {
		const host = new CompletionHost();
		host.queue(TIMED_OUT);
		host.queue(TIMED_OUT);
		host.register();
		const provider = await startSession(host);
		await candidates(provider, ["%"], 1);
		await candidates(provider, ["a %"], 3);
		expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE]);

		// A reload or a session switch registers again, and that registration counts from zero.
		host.queue(TIMED_OUT);
		const second = await host.start(stubBase(), { cwd: "/plan/two" });
		await candidates(second!, ["%"], 1);
		expect(host.notices).toEqual([CHANGE_COMPLETION_FAILURE_NOTICE, CHANGE_COMPLETION_FAILURE_NOTICE]);
	});
});

describe("補完の登録", () => {
	test("対話端末では登録し、それ以外のモードでは登録しない", async () => {
		// The modes with no input field to complete: `json` has no constant because spirits never branches
		// on it in production, only here.
		const nonTerminal: ExtensionMode[] = [EXTENSION_MODE_PRINT, EXTENSION_MODE_RPC, "json"];
		for (const mode of nonTerminal) {
			const host = new CompletionHost();
			host.queueList(["add-dark-mode"]);
			host.register();
			expect(await host.start(stubBase(), { mode })).toBeUndefined();
			expect(host.errors).toEqual([]);
		}

		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.register();
		const provider = await startSession(host);
		expect(host.factories).toHaveLength(1);
		expect(await candidates(provider, ["%"], 1)).toEqual(["add-dark-mode"]);
	});

	test("ホストが補完の登録を断ってもセッション開始とほかの層は動く", async () => {
		const host = new CompletionHost();
		host.refuseRegistration = true;
		host.register();
		// A layer registered after this one, which the refusal must not reach.
		let witnessRan = false;
		host.handlers.set("session_start", [
			...(host.handlers.get("session_start") ?? []),
			() => {
				witnessRan = true;
			},
		]);
		expect(await host.start(stubBase())).toBeUndefined();
		expect(witnessRan).toBe(true);
		expect(host.errors).toHaveLength(1);
	});

	test("積んだ factory は例外を返さず、base をラップした provider を返す", async () => {
		const base = stubBase({ items: [{ value: "src/main.ts", label: "main.ts" }], prefix: "@src/" });
		const host = new CompletionHost();
		host.queueList(["add-dark-mode"]);
		host.register();
		const provider = await startSession(host, { base });
		expect(provider).not.toBe(base);
		expect(provider.triggerCharacters).toEqual(["%"]);
		// A request outside a `%` word reaches the provider it was stacked on, with its own answer.
		expect(await candidates(provider, ["@src/"], 5)).toEqual(["src/main.ts"]);
		expect(host.errors).toEqual([]);
	});

	test("購読そのものが失敗するのは entry point の `optional` で、この層だけを落とす", () => {
		const refusing = {
			on: (() => {
				throw new Error("this host takes no session_start");
			}) as unknown as CompletionHost["on"],
			exec: new CompletionHost().exec,
		};
		// `optional("change name completion", ...)` in `index.ts` is what catches this, and the notice it
		// holds names only this layer.
		expect(() => registerChangeNameCompletion(asExtensionApi(refusing))).toThrow();
	});

	test("base のファイル補完の判定をそのまま通す", async () => {
		const host = new CompletionHost();
		host.register();
		const provider = await startSession(host, { base: piBase() });
		expect(provider.shouldTriggerFileCompletion?.(["変更 %fix"], 0, 7)).toBe(true);
		expect(provider.shouldTriggerFileCompletion?.(["/spirits-role"], 0, 13)).toBe(false);
	});
});

describe("`%` で一覧を開く", () => {
	test("`force` の要求にも候補を返すので、閉じた状態の Tab が 1 件を挿入できる", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.register();
		const provider = await startSession(host, { base: piBase() });
		const forced = await provider.getSuggestions(["%dark"], 0, 5, request(new AbortController().signal, true));
		expect(forced?.items.map((item) => item.value)).toEqual(["add-dark-mode"]);
		// pi's own single-candidate path applies the one item it was handed, without opening a list.
		// The item is the offered one: the wrapper replaces its own candidates at the offered site.
		const applied = provider.applyCompletion(["%dark"], 0, 5, forced!.items[0], forced!.prefix);
		expect(applied.lines).toEqual(["add-dark-mode"]);
		expect(applied.cursorCol).toBe("add-dark-mode".length);
		expect(host.execs).toHaveLength(1);
	});

	test("どの change 名にも合わない語は候補 0 件で、一覧は閉じる", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["add-dark-mode"]));
		host.register();
		const provider = await startSession(host);
		expect(await provider.getSuggestions(["%zzz"], 0, 4, request())).toBeNull();
	});

	test("別のプロジェクトへ復帰したセッションは、前の候補も前のディレクトリも返さない", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["one-change"]));
		host.queue(listResult(["two-change"]));
		host.register();
		const first = await startSession(host, { cwd: "/plan/one" });
		expect(await candidates(first, ["%"], 1)).toEqual(["one-change"]);

		// The switch: the same `%`, at the same line and column, on another project's session.
		const second = await startSession(host, { cwd: "/plan/two" });
		expect(await candidates(second, ["%"], 1)).toEqual(["two-change"]);
		expect(host.execs.map((call) => call.options?.cwd)).toEqual(["/plan/one", "/plan/two"]);
	});
});

describe("pi の Editor へのキー入力経路", () => {
	const NAMES = ["rename-store", "add-dark-mode", "fix-timeout"];

	test("`%` を打った時点で一覧が開き、Tab と Enter は挿入で送信ではない", async () => {
		const host = new CompletionHost();
		host.queueList(NAMES);
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.type("%");
		expect(keys.listOpen()).toBe(true);

		// The list is pi's own, so Tab and Enter are pi's own selection keys: they write the selected
		// name and the line stays in the input field (spec `%` で補完の一覧を開く).
		await keys.send(KEYS.tab);
		expect(keys.text()).toBe(fuzzyFilter(NAMES, "", (name) => name)[0]);
		expect(keys.submits).toEqual([]);
	});

	test("`%fix` を消して同じ列で `%` を打ち直すと、打ち直した時点の候補が出る", async () => {
		const host = new CompletionHost();
		host.queue(listResult(["fix-old"]));
		host.queueList(["fix-new"], 8);
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.type("%fix");
		expect(keys.listOpen()).toBe(true);
		for (let index = 0; index < 4; index += 1) await keys.send(KEYS.backspace);
		expect(keys.text()).toBe("");

		// The same column, the same line, nothing before the marker: only a fresh read can tell that
		// `fix-old` is gone and `fix-new` was made in the meantime.
		await keys.type("%");
		expect(keys.listOpen()).toBe(true);
		await keys.send(KEYS.enter);
		expect(keys.text()).toBe("fix-new");
		expect(keys.submits).toEqual([]);
		expect(host.execs.length).toBeGreaterThan(1);
	});

	test("語の外へ出ると一覧が閉じ、その Enter は送信になる", async () => {
		const directory = await fileFixture("notes.ts", "other.ts");
		try {
			const base = piBaseAt(directory);
			// pi's own provider does answer a bare position after a word with the directory's files
			// (`pi-tui/dist/autocomplete.js:372-393`), so the list closing here cannot be left to the
			// provider below: it is this wrapper's job.
			expect(await base.getSuggestions(["%fix "], 0, 5, request())).not.toBeNull();

			const host = new CompletionHost();
			host.queueList(["fix-timeout", "fix-login"], 8);
			host.register();
			const keys = driveEditor(await startSession(host, { base }));
			await keys.type("%fix");
			expect(keys.listOpen()).toBe(true);

			// Arrows re-request, and a caret still inside the `%` word keeps the list open.
			await keys.send(KEYS.left, KEYS.right);
			expect(keys.listOpen()).toBe(true);

			// Past the end of the word the list closes and stays closed, so the Enter there is pi's send.
			await keys.type(" ");
			expect(keys.listOpen()).toBe(false);
			await keys.send(KEYS.right, KEYS.enter);
			// pi trims the line it hands to `onSubmit`, so the submitted text is the typed one without it.
			expect(keys.submits).toEqual(["%fix"]);
			expect(keys.text()).toBe("");
			// Every request inside the word read again (design Decision 5): `%`, `f`, `i`, `x`, then the
			// two arrow re-asks. The closing request itself read nothing, and neither did the Enter.
			expect(host.execs).toHaveLength(6);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	test("同じ綴りでも、一覧を出した `%` 語でない位置では確定しない", async () => {
		const host = new CompletionHost();
		host.queueList(["fix-timeout", "fix-login"], 16);
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.type("%fix %fix");
		await keys.send(KEYS.escape);

		// Open the list on the first word: `Home`, four steps back to the end of `%fix`, and Tab, which
		// opens rather than inserts because two names match the word.
		await keys.send(KEYS.home);
		await keys.send(KEYS.right, KEYS.right, KEYS.right, KEYS.right);
		await keys.send(KEYS.tab);
		expect(keys.listOpen()).toBe(true);

		// `End` does not recheck the list, so the confirmation arrives with the caret on the second word
		// of the very same spelling. Neither word's text differs; the offered site does.
		await keys.send(KEYS.end, KEYS.enter);
		expect(keys.text()).toBe("%fix %fix");
		expect(keys.submits).toEqual([]);
	});

	test("閉じていない `@\"…\"` の中では Tab も Pi のファイル補完で、change 名は入らない", async () => {
		const base = stubBase(null);
		const host = new CompletionHost();
		host.queueList(["fix-timeout"]);
		host.register();
		const keys = driveEditor(await startSession(host, { base }));
		const line = '@"my folder %fix';
		await keys.type(line);
		await keys.send(KEYS.tab);

		expect(keys.text()).toBe(line);
		expect(host.execs).toHaveLength(0);
		expect(base.suggestionCalls.length).toBeGreaterThan(0);
		await keys.send(KEYS.enter);
		expect(keys.submits).toEqual([line]);
	});

	test("`%` 語の位置では手動 Tab もファイル補完に切り替えない", async () => {
		const directory = await fileFixture("%nomatch-one.ts", "notes.ts");
		try {
			const base = piBaseAt(directory);
			// Forced, pi completes a file at that position — a `%nomatch-one.ts` sits right there. The `%`
			// word does not fall back to it, the way a `/` command name's position does not
			// (spec `%` で補完の一覧を開く: `%` 語の位置では手動 Tab もファイル補完に切り替えない).
			expect(
				await base.getSuggestions(["%nomatch"], 0, 8, request(new AbortController().signal, true)),
			).not.toBeNull();

			const host = new CompletionHost();
			host.queueList(["add-dark-mode"]);
			host.register();
			const keys = driveEditor(await startSession(host, { base }));
			await keys.type("%nomatch");
			expect(keys.listOpen()).toBe(false);
			await keys.send(KEYS.tab);
			expect(keys.listOpen()).toBe(false);
			expect(keys.text()).toBe("%nomatch");
			expect(keys.submits).toEqual([]);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	test("速い打ち直しでも、その時点の取得した一覧が出る (d-verify2 C-1)", async () => {
		const host = new CompletionHost();
		// Exactly the four reads of the first word, so the retype gets the answer queued after them.
		host.queueList(["fix-old"], 4);
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.type("%fix");
		expect(keys.listOpen()).toBe(true);
		await keys.send(KEYS.escape);
		await keys.send(KEYS.ctrlU);
		// The change list changed while the word was gone. The fast retype is one debounced request, and
		// the held result of the burst this layer used to keep would have answered `fix-old` (d-verify2 C-1).
		host.queueList(["fix-new"], 8);
		await keys.typeFast("%fix");
		expect(keys.listOpen()).toBe(true);
		await keys.send(KEYS.tab);
		expect(keys.text()).toBe("fix-new");
		expect(keys.submits).toEqual([]);
		// The four reads of the first word plus the one read of the retype; the debounce coalesced it.
		expect(host.execs).toHaveLength(5);
	});

	test("Esc で閉じたあとの `/` と `@` は閉じに呑まれず Pi に渡る (d-verify2 C-2)", async () => {
		const directory = await fileFixture("notes.ts");
		try {
			const real = new CombinedAutocompleteProvider([{ name: "model", description: "Choose a model" }], directory, null);
			const baseLines: string[] = [];
			// The wrapper changeNameProvider stacks on this sets its own `%` trigger; the base only has to
			// answer, and recording the lines it is handed is what shows `/` and `@` reaching pi.
			const base: AutocompleteProvider = {
				getSuggestions: (lines, cursorLine, cursorCol, options) => {
					baseLines.push(lines[cursorLine]);
					return real.getSuggestions(lines, cursorLine, cursorCol, options);
				},
				applyCompletion: (lines, cursorLine, cursorCol, item, prefix) =>
					real.applyCompletion(lines, cursorLine, cursorCol, item, prefix),
				shouldTriggerFileCompletion: (lines, cursorLine, cursorCol) =>
					real.shouldTriggerFileCompletion?.(lines, cursorLine, cursorCol),
			};
			const host = new CompletionHost();
			host.queueList(["fix-timeout", "fix-login"]);
			host.register();
			const keys = driveEditor(await startSession(host, { base }));
			await keys.type("%");
			expect(keys.listOpen()).toBe(true);
			await keys.send(KEYS.escape);
			await keys.send(KEYS.ctrlU);
			// Esc tells the wrapper nothing, so the close marker is still standing. The `/` request is not
			// the move out of the word — its caret is not behind a break — so pi's command list answers
			// instead of the close (d-verify2 C-2).
			await keys.type("/");
			expect(keys.listOpen()).toBe(true);
			expect(keys.text()).toBe("/");
			await keys.send(KEYS.escape);
			await keys.send(KEYS.ctrlU);
			// The `@` request likewise reaches pi's provider instead of being swallowed by the close.
			// pi's own file list is empty without its fd helper, so what this pins is that the request
			// arrived: the close did not eat it. With fd, as in the real launcher, the file list shows
			// (tui-verify.md §5).
			await keys.type("@");
			expect(baseLines).toContain("@");
			expect(keys.text()).toBe("@");
			// Neither request read the change list: the close swallowed nothing else, and `/` and `@`
			// stayed pi's own.
			expect(host.execs).toHaveLength(1);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	test("引用付き添付へ移動した後の確定は添付を書き換えない (d-verify2 C-3)", async () => {
		const directory = await fileFixture("notes.ts");
		try {
			const host = new CompletionHost();
			host.queueList(["fix-timeout", "fix-login"]);
			host.register();
			const keys = driveEditor(await startSession(host, { base: piBaseAt(directory) }));
			await keys.type('@"my folder %fix');
			await keys.send(KEYS.home);
			await keys.type("%fix");
			expect(keys.listOpen()).toBe(true);
			// `End` leaves the list open with the caret inside the unterminated `@"…` word. The offered
			// candidate is the wrapper's, so it is replaced only at its own site and never reaches the
			// provider below: the attachment stays as it is (d-verify2 C-3).
			await keys.send(KEYS.end);
			await keys.send(KEYS.tab);
			expect(keys.text()).toBe('%fix@"my folder %fix');
			expect(keys.submits).toEqual([]);
			// The four reads of the retype at the line start; the quote never reached the CLI.
			expect(host.execs).toHaveLength(4);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	test("手動 Tab で開いた一覧は語の外へ出すと Pi のファイル一覧に切り替わる (d-verify2 C-4、受け入れた例外)", async () => {
		const directory = await fileFixture("notes.ts");
		try {
			const host = new CompletionHost();
			host.queueList(["fix-timeout", "fix-login"]);
			host.register();
			const keys = driveEditor(await startSession(host, { base: piBaseAt(directory) }));
			await keys.send(" ");
			await keys.send(KEYS.home);
			await keys.type("%");
			await keys.send(KEYS.escape);
			await keys.send(KEYS.tab);
			expect(keys.listOpen()).toBe(true);
			// pi re-asks a Tab-opened list with `force` on every update, and a forced request outside the
			// `%` word always goes to the provider below: past the word the list is pi's file list, and
			// the Enter that follows inserts instead of sending (spec: accepted exception).
			await keys.send(KEYS.right);
			expect(keys.listOpen()).toBe(true);
			await keys.send(KEYS.enter);
			// pi's file-path completion writes the name without a trailing space.
			expect(keys.text()).toBe("% notes.ts");
			expect(keys.submits).toEqual([]);
			// The natural `%` read and the Tab read; the Right's forced request read nothing.
			expect(host.execs).toHaveLength(2);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	test("一覧を開いたまま Right で語の外へ出すと閉じ、Enter は 1 回送信される (d-verify2 W-2)", async () => {
		const host = new CompletionHost();
		host.queueList(["fix-timeout", "fix-login"]);
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.send(" ");
		await keys.send(KEYS.home);
		await keys.type("%fix");
		// The list state around Right is the point of this case: open before it, closed by it.
		expect(keys.listOpen()).toBe(true);
		await keys.send(KEYS.right);
		expect(keys.listOpen()).toBe(false);
		await keys.send(KEYS.enter);
		expect(keys.submits).toEqual(["%fix"]);
		expect(keys.text()).toBe("");
		// `%`, `f`, `i`, `x` each read; the closing request and the Enter read nothing.
		expect(host.execs).toHaveLength(4);
	});

	test("遅い取得の途中で次の要求を出すと、前の実行は止まり後の結果だけが出る", async () => {
		const host = new CompletionHost();
		const late = host.queuePending();
		host.queue(listResult(["fix-new"]));
		host.register();
		const keys = driveEditor(await startSession(host, { base: piBase() }));
		await keys.type("%");
		// The next character interrupts the pending request: its run ends as killed, which the layer
		// reads as an interruption — no notice, no candidates — and the new request answers on its own.
		await keys.type("f");
		expect(keys.listOpen()).toBe(true);
		await keys.send(KEYS.tab);
		expect(keys.text()).toBe("fix-new");
		expect(keys.submits).toEqual([]);
		expect(host.notices).toEqual([]);
		expect(host.execs).toHaveLength(2);
		// The CLI that finished late meets nobody: its answer is not shown and not noticed.
		late(listResult(["late-change"]));
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(host.notices).toEqual([]);
	});
});
