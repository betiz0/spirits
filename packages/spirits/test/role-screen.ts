/**
 * The `/spirits-role` settings list, driven the way a terminal drives it.
 *
 * `managed-role-panel.test.ts` owns the list itself. This module holds the screen driver, the two models and
 * the routing entry every screen case resolves against, and the way to ask the same host for the `status`
 * report afterwards. A case in another file — the report an edit through the list leaves behind — opens the
 * real screen with these rather than rebuilding the wiring, so both surfaces are read off one host.
 */

import { asExtensionApi, fakeModel } from "./host/fake-pi.ts";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { Component, ExtensionMode, PiModel } from "../src/types/host.ts";
import { COMMAND_SPIRITS_ROLE, ROLE_ENTRY_TYPE } from "../src/constants.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import type { SettingsPath } from "../src/commands/settings-store.ts";
import { holdsSettingsPath, writePathValue } from "../src/commands/settings-store.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { fakeCommandContext, FakePi } from "./routing/fake-pi.ts";
import { mergeSettingsPatch } from "./support.ts";

export const FAKE_MODEL: PiModel = fakeModel("compat-fake", "fake-model", { api: "openai" });
export const FAKE_STRONG: PiModel = fakeModel("compat-fake", "fake-strong", { api: "openai" });
/** pi lists the routing entry among the available models, so every candidate list has to drop it. */
export const AUTO: PiModel = fakeModel("spirits", "auto", { api: "pi-virtual" });

/** Keys a terminal sends, matched through pi's own keybindings rather than compared as literals. */
export const ENTER = "\r";
export const ESCAPE = "\x1b";
export const UP = "\x1b[A";
export const DOWN = "\x1b[B";

/**
 * The list screen as the terminal sees it: the component `ctx.ui.custom()` was built with.
 *
 * The members a test drives, widened out of the host's own `Component`. The screen's contract itself is the
 * host's (design D2 of `upgrade-pi-host-1-6-0`), which {@link driveScreen} records as a `Component`.
 */
export interface ScreenList extends Component {
	selectItem(id: string): void;
	handleInput(data: string): void;
}

/** What a screen run left behind: the host, the writes, the badge, the reload count, and the screen. */
export interface ScreenRun {
	/** The host the screen ran on, so a test can ask the same command something else afterwards. */
	readonly pi: FakePi;
	written: Array<{ path: SettingsPath; value: unknown }>;
	notices: string[];
	/** The notices with the type each was sent as, which is what the close-time information reads. */
	notifications: Array<{ message: string; type: "info" | "warning" | "error" | undefined }>;
	statuses: Map<string, string | undefined>;
	reloads: number;
	/** How many times the screen asked the host to close it. */
	closes: () => number;
	text: () => string;
}

/** Settings with a strong target, for a screen whose lock is expected to show on the badge. */
export const LOCKABLE = { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } };

/**
 * Open the list the way the command does — `/spirits-role` with no arguments on a terminal — and drive
 * the screen with keys.
 *
 * Everything the test needs to observe is what the user can observe: the screen, the notices, the badge,
 * and whether a reload followed. `fail` names the settings path a write refuses, the way a read-only
 * file does.
 */
export async function driveScreen(
	keystrokes: (list: ScreenList) => void,
	options: {
		settings?: Record<string, unknown>;
		available?: readonly PiModel[];
		/**
		 * Everything the catalog holds, as `getAll()` reports it, for a model that is registered but cannot
		 * answer — a provider the session has no credentials for. Defaults to {@link available}.
		 */
		registered?: readonly PiModel[];
		authed?: readonly string[];
		fail?: (path: readonly string[]) => boolean;
		failLock?: boolean;
		/**
		 * What the settings file holds, which is what an `unset` asks before it deletes. Absent means an empty
		 * file, so nothing stands there to clear until an edit puts it there.
		 */
		file?: Record<string, unknown>;
		/** Refuse the session record write, the one outside the settings file's own guard. */
		failAppend?: boolean;
		/**
		 * Make the close-time `ctx.reload()` raise, the way a host that is answering does. The panel still
		 * reports the writes that landed and says the reload did not finish.
		 */
		reloadError?: string;
		/**
		 * Raise from this `pi.getSettings()` call on, which is how a settings file that goes unreadable
		 * mid-screen behaves. The rows are read once to build the screen and again after every edit, so 2 is
		 * the redraw that follows the first change (d-verify5 W-1).
		 */
		failRead?: number;
		mode?: ExtensionMode;
		model?: PiModel;
		/** Run the screen with no model selected, rather than the routing model by default. */
		noModel?: boolean;
		/** Limit the session to these models, the way the host's own model scope does. */
		scoped?: readonly PiModel[];
		/**
		 * Start the runtime on this branch before the command runs, the way a reload or a reopen does.
		 *
		 * A session's lock comes back from its own record rather than from the settings, so a case that reads
		 * what a reloaded screen shows has to hand the screen the records the first screen wrote.
		 */
		branch?: readonly SessionEntry[];
	} = {},
): Promise<ScreenRun & { phase: ReturnType<typeof createRoutingPhase> }> {
	const pi = new FakePi();
	pi.settings = options.settings ?? { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	if (options.failRead !== undefined) {
		const settings = pi.getSettings.bind(pi);
		let reads = 0;
		pi.getSettings = () => {
			reads += 1;
			if (reads >= options.failRead!) throw new Error("the settings file went unreadable");
			return settings();
		};
	}
	if (options.failAppend) {
		const record = pi.appendEntry.bind(pi);
		pi.appendEntry = (type: string, data?: unknown) => {
			if (type === ROLE_ENTRY_TYPE) throw new Error("the session file is on a read-only volume");
			record(type, data);
		};
	}
	const written: Array<{ path: SettingsPath; value: unknown }> = [];
	// The settings file, as a plain object. `managed-commands.test.ts` drives the same writes against a real
	// file, where the lock and the merge are what is under test; the screen only needs the content an `unset`
	// asks about.
	let file: Record<string, unknown> = options.file ?? {};
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettings: (patch) => {
			if (options.failLock) throw new Error("EACCES: the settings file is read-only");
			// The file carries what the lock row writes, because the rows below read the same content back.
			file = mergeSettingsPatch(file, patch);
		},
		patchSettingsPath: (path, value) => {
			if (options.fail?.(path)) throw new Error("EACCES: the settings file is read-only");
			written.push({ path, value });
			// The same object answers the unset's question about what the file holds, so a write that landed has
			// to be visible in it — and one the file refused is not.
			file = writePathValue(file, path, value);
		},
		// The unset's question about what the file holds goes to the same stand-in, so a case says there was
		// something to clear by putting the key in `file`, and says the project holds it by leaving it out.
		settingsPathExists: (path) => holdsSettingsPath(file, path),
		// The delete re-asks the same stand-in and only writes when the key is there, which is the pair the
		// real store closes inside one lock.
		deleteSettingsPathIfPresent: (path) => {
			if (!holdsSettingsPath(file, path)) return false;
			if (options.fail?.(path)) throw new Error("EACCES: the settings file is read-only");
			written.push({ path, value: undefined });
			file = writePathValue(file, path, undefined);
			return true;
		},
	});
	// One set of host facts for both the start and the command, so a branch the case handed over is read by the
	// same session that then opens the screen.
	const host = {
		available: options.available ?? [AUTO, FAKE_MODEL, FAKE_STRONG],
		...(options.reloadError !== undefined ? { reloadError: options.reloadError } : {}),
		...(options.registered ? { registered: options.registered } : {}),
		authedProviders: options.authed ?? ["compat-fake"],
		model: options.noModel ? undefined : (options.model ?? AUTO),
		mode: options.mode ?? "tui",
		...(options.scoped ? { scopedModels: options.scoped.map((model) => ({ model })) } : {}),
	};
	if (options.branch) {
		const started = fakeCommandContext({ ...host, branch: options.branch });
		await pi.fire("session_start", { type: "session_start", reason: "reload" }, started.ctx);
	}
	const context = fakeCommandContext({ ...host, onCustom: (component) => keystrokes(component as ScreenList) });

	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("", context.ctx);

	return {
		pi,
		phase,
		written,
		notices: context.notices,
		notifications: context.notifications,
		statuses: context.statuses,
		reloads: context.reloads(),
		closes: () => context.custom.closes.length,
		text: () => (context.custom.components[0] as ScreenList).render(100).join("\n"),
	};
}

/**
 * Run one `/spirits-role` argument line on a host the list already ran on.
 *
 * The list and the report are two surfaces of one command, and the point of comparing them is that they read
 * one resolution, so they have to be read off one wiring.
 */
export async function statusLine(pi: FakePi, options: Parameters<typeof fakeCommandContext>[0] = {}): Promise<string> {
	const context = fakeCommandContext({ available: [AUTO, FAKE_MODEL, FAKE_STRONG], authedProviders: ["compat-fake"], model: AUTO, ...options });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("status", context.ctx);
	return context.notices.join("\n");
}

/**
 * The screen text while the keys are still being sent.
 *
 * The component is the only thing a keystroke callback holds, so the text has to be read off it rather
 * than off the run the callback is building.
 */
export function screenText(list: ScreenList): string {
	return list.render(100).join("\n");
}

/**
 * The value column of one row of the settings list, read off a rendered screen.
 *
 * A row is drawn as its label, padded, and then its value, with the theme's escape codes around both. A test
 * that wants the value rather than any text near it takes the word after the label.
 */
export function rowValueOn(text: string, label: string): string {
	const line = text.split("\n").find((candidate) => candidate.includes(label));
	if (!line) throw new Error(`the screen shows no ${label} row`);
	return line.slice(line.indexOf(label) + label.length).replace(/\u001b\[[0-9;]*m/g, "").trim();
}
