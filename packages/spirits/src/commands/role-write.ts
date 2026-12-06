/**
 * The writes behind `/spirits-role` and behind the settings list.
 *
 * Both surfaces change the same settings, and the spec makes that an identity rather than a
 * coincidence: a list edit must be the same write the command performs (spec `managed-commands` /
 * 一覧での編集は コマンドと同じ書き込みを行う). So both call the functions here, and neither holds a
 * write of its own.
 *
 * Two operations live here, and each changes one setting: the lock, and a role or step item. What the
 * session *selects* — pi's own defaults — belongs to Pi and is written by Pi's `/model` and `/thinking`
 * screens, not here.
 *
 * What belongs here is one change and whether the settings file took it. The notice text, the
 * warnings, and `ctx.reload()` stay with the caller: the command reports every line as it lands, while
 * the list waits until it closes, which is the one difference the spec allows between them.
 */

import type { RoutingSettings } from "../config.ts";
import { SETTINGS_KEY_MODELS, SETTINGS_KEY_ROLE } from "../constants.ts";
import { settingPath, type SettingItem } from "./role.ts";
import { resolveStrongTarget, type ModelLookup } from "../routing/resolve.ts";
import type { SettingsPatch, SettingsPath, SettingsWriteScope } from "./settings-store.ts";

/** Where a change landed and what went there (`undefined` deleted it). */
export interface SettingChange {
	readonly path: SettingsPath;
	readonly value: unknown;
}

/** One change and whether the settings file took it. */
export interface RoleWrite {
	/** What changed, in the words shown back. */
	message: string;
	/** True when the file holds the change, which is what makes a reload worth doing. */
	saved: boolean;
	/** Why the file refused, when it refused. */
	failure?: string;
	/**
	 * Where the change landed and what went there (`undefined` deleted it).
	 *
	 * A list rather than one change because the caller folds it into the settings it judges with, and an
	 * unset that cleared nothing hands it empty. The caller needs it because pi's settings keep their
	 * pre-write values until the reload, and a notice about what was just written cannot read them without
	 * it (design Decision 4).
	 */
	wrote: readonly SettingChange[];
}

/**
 * The side effects one change needs. Both surfaces inject these; neither writes a file itself.
 *
 * Every file member carries the write scope: the project file by default, the user's global file
 * when the line said `global` or the list's save row chose the user (design Decision 6 of
 * `add-project-role-settings`). One change lands in one scope's file, and a write to one scope never
 * touches the other's file (spec `managed-commands` / 設定の書き込みは Pi と同じロック手順で行う).
 */
export interface RoleWriteDeps {
	/** Lock the session role: the phase, plus the session record a resume reads back. */
	lockRole(role: string): void;
	/** Merge a flat patch into the scope's settings file. */
	patchSettings(patch: SettingsPatch, scope: SettingsWriteScope): void;
	/** Change one nested key of the scope's settings file. `undefined` deletes it. */
	patchSettingsPath(path: SettingsPath, value: unknown, scope: SettingsWriteScope): void;
	/**
	 * Whether the scope's settings file holds the key this path names, whatever value sits under it.
	 *
	 * The question an `unset` asks before it deletes: the effective settings cannot answer it, because they
	 * merge files this write never touches and drop a value pi will not read — while the key stays in the
	 * file the delete is meant to clear. Read under the same lock the writers take, so the answer and the
	 * write describe one content (spec `managed-commands` / 書き込み先にキーが実在しなければ解除は何もしない).
	 */
	settingsPathExists(path: SettingsPath, scope: SettingsWriteScope): boolean;
	/**
	 * Delete one key of the scope's settings file when that file still holds it, answering whether it deleted.
	 *
	 * The list's `unset` writes through here rather than through {@link patchSettingsPath}, because the
	 * answer above and the delete below have to describe one content: this re-asks inside the lock the delete
	 * takes, so a key another process removed in between leaves the file alone instead of rewriting it
	 * (spec `managed-commands` / 書き込み先にキーが実在しなければ解除は何もしない). The command line keeps
	 * {@link patchSettingsPath}, which deletes whether or not the key is there (design Decision 8).
	 */
	deleteSettingsPathIfPresent(path: SettingsPath, scope: SettingsWriteScope): boolean;
}

/** Lock the role and save it as the default role, the way `/spirits-role <role>` does. */
export function applyRoleLock(deps: RoleWriteDeps, scope: SettingsWriteScope, role: string): RoleWrite {
	// The session takes the lock first: a file that refuses must not take the lock the user just asked
	// for back out from under them.
	deps.lockRole(role);
	const write = saveFile(() => deps.patchSettings({ models: { role } }, scope), `role locked to ${role}`, "the default role");
	return { ...write, wrote: [{ path: [SETTINGS_KEY_MODELS, SETTINGS_KEY_ROLE], value: role }] };
}

/**
 * Change one role or step setting.
 *
 * `value` of `undefined` is the `unset` word, and it deletes the key — which is what makes an unset of
 * a step's thinking level leave that step's role alone. A model reference arrives already resolved to
 * `provider/id`, because resolving one needs the catalog, which only the caller has.
 */
export function applyRoleSetting(deps: RoleWriteDeps, scope: SettingsWriteScope, setting: SettingItem, value: string | undefined): RoleWrite {
	const shown = value === undefined ? `${setting.name} ${setting.item} unset` : `${setting.name} ${setting.item} ${value}`;
	const path = settingPath(setting);
	const write = saveFile(() => deps.patchSettingsPath(path, value, scope), `set ${shown}`, "the setting");
	return { ...write, wrote: [{ path, value }] };
}

/**
 * Clear one role or step setting only when the write target holds it.
 *
 * The list's `unset` runs through this and the command line does not. Both answers — the read that found no
 * key and the locked delete that found it gone first — say the same thing: done rather than refused, with
 * nothing in `wrote`, because joining `changes` would buy a reload that replaces the runtime carrying the
 * last request (design Decision 8).
 */
export function unsetRoleSettingIfPresent(deps: RoleWriteDeps, scope: SettingsWriteScope, setting: SettingItem): RoleWrite {
	const path = settingPath(setting);
	// The read answers the common case — a key this surface never set — without taking the write path at all.
	if (!deps.settingsPathExists(path, scope)) return alreadyUnset(setting);
	if (!deps.deleteSettingsPathIfPresent(path, scope)) return alreadyUnset(setting);
	return { message: `${setting.name} ${setting.item} unset`, saved: true, wrote: [{ path, value: undefined }] };
}

/** The answer of an `unset` that found nothing to clear: done, and no change waiting for a reload. */
function alreadyUnset(setting: SettingItem): RoleWrite {
	return { message: `${setting.name} ${setting.item} was already unset`, saved: true, wrote: [] };
}

/** Run one file write and describe the outcome the same way in both surfaces. */
function saveFile(write: () => void, applied: string, what: string): Omit<RoleWrite, "wrote"> {
	try {
		write();
		return { message: applied, saved: true };
	} catch (error) {
		// The session keeps what pi already accepted. Undoing it would take the user's own action away
		// over a settings-file problem, and reloading would re-read the defaults that never landed.
		const reason = error instanceof Error ? error.message : String(error);
		return { message: `${applied}; ${what} was not saved: ${reason}`, saved: false, failure: reason };
	}
}

/** Whether strong resolves right now, which is the question a warning about strong asks. */
export function strongIsUsable(settings: RoutingSettings, lookup: ModelLookup): boolean {
	if (!settings.strong) return false;
	return resolveStrongTarget({ lookup, spec: settings.strong, defaultProvider: settings.defaultProvider }) !== undefined;
}
