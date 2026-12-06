/**
 * The role settings view: the two files, the approval record, and the overlay composed into one read.
 *
 * Pi hands out one merged settings object and never says which file a value came from, and the merged
 * object carries `.pi/settings.json` over the global file — a project's role settings the resolution
 * must not read (design Decision 2 of `add-project-role-settings`). So `models.*` is read from the two
 * files this module names — the user's global file and the session's `.spirits/settings.json`, the
 * latter only while its content is approved — overlaid item by item, while Pi's own keys
 * (`defaultProvider` / `defaultModel`) stay on `pi.getSettings()` as they always were.
 *
 * Every read is fresh: the approvals record, the project file, and the user file are read again per
 * call, which is what makes a file edit and an approval land on the next request without a reload
 * (design Decision 5). Nothing here caches.
 *
 * The project file is read once per call (d-verify1 C-1): {@link readProjectContent} answers the hash
 * and the parse of the same bytes, that one pair goes to the approval decision and to the overlay, and
 * the diagnostics scan reads the same parse. An approval therefore covers exactly the content a
 * resolution can use, never content a second read happened to find.
 */

import { existsSync } from "node:fs";
import type { IgnoredSetting, LayeredRoleSettings, RoutingSettings, SettingsFileScan } from "../config.ts";
import { readIgnoredSettings, readLayeredRoleSettings, readPiOwnedSettings } from "../config.ts";
import type { ApprovalRead, ApprovalWrite, ProjectContentRead } from "./role-approvals.ts";
import { approveRoleSettings, readProjectContent, readRoleApproval } from "./role-approvals.ts";
import { globalSettingsPath, projectSettingsPath, readSettingsFile } from "./settings-store.ts";

/** Everything the command surface shows about one read: the view, its diagnostics, the project's state. */
export interface RoleSettingsView {
	/** The effective settings: the overlaid `models.*` items plus Pi's own keys. */
	settings: RoutingSettings;
	/** Which file each `models.*` item came from. */
	provenance: LayeredRoleSettings["provenance"];
	/** Values written but unreadable, each with the file that holds it. */
	ignored: readonly IgnoredSetting[];
	/** The project settings file and the approval its content holds. */
	project: {
		/** The resolved project settings path, in the working directory's own spelling. */
		path: string;
		/** True when the file is there to read, approved or not: what the rows say is approved. */
		present: boolean;
		/** The approval state as of this read, with the reason resolution cannot use the file. */
		approval: ApprovalRead;
	};
}

/** What the command surface needs from the host and the session, injected so a test drives temp files. */
export interface RoleSettingsReaderDeps {
	/**
	 * Pi's effective settings, for the keys Pi owns. Read per call, never cached. The host's `Settings`
	 * shape has no index signature, so the reader takes it as the unknown it is.
	 */
	getPiSettings: () => unknown;
	/** The session's working directory, read per call: a session that moves takes its project with it. */
	cwd: () => string;
	/** The user settings file. Defaults to Pi's global settings path. */
	userPath?: () => string;
	/** The approvals record. Defaults to the agent directory's record beside Pi's trust file. */
	approvalsPath?: string;
}

/** The reader the entry injects into the routing, the command surface, and the `rlm` child resolution. */
export interface RoleSettingsReader {
	/** The effective settings, for a request, a session start, or a child's resolution. */
	readRouting: () => RoutingSettings;
	/** The whole view, for `status` and the settings list. */
	read: () => RoleSettingsView;
	/** Record the project settings file's current content as approved. */
	approve: () => ApprovalWrite;
}

/** One file read as the diagnostics scan needs it: the content, the absence, or the failure. */
function scanFile(settingsPath: string): SettingsFileScan {
	try {
		return { state: "content", content: readSettingsFile(settingsPath) };
	} catch (error) {
		// The file is there and will not read: a diagnosis in its own right, in the reader's own words.
		return { state: "unreadable", path: settingsPath, reason: error instanceof Error ? error.message : String(error) };
	}
}

/** The project file's one read as the diagnostics scan needs it: the same content, the absence, or the failure. */
function projectScan(project: ProjectContentRead, projectPath: string): SettingsFileScan {
	if (project.state === "content") return { state: "content", content: project.content };
	if (project.state === "absent") return { state: "absent" };
	return { state: "unreadable", path: projectPath, reason: project.reason };
}

/** Build the reader the entry wires into every `models.*` consumer. */
export function createRoleSettingsReader(deps: RoleSettingsReaderDeps): RoleSettingsReader {
	const userPath = deps.userPath ?? globalSettingsPath;

	function read(): RoleSettingsView {
		const cwd = deps.cwd();
		const projectPath = projectSettingsPath(cwd);
		// The three small reads every resolution makes (design Decision 5): the user file, the project
		// file, and the approval record. A file that is not there reads as absent, and a file that will
		// not read reads as a diagnosis, never as settings.
		const userTarget = userPath();
		const user: SettingsFileScan = existsSync(userTarget) ? scanFile(userTarget) : { state: "absent" };
		const project = readProjectContent(projectPath);
		const approval = readRoleApproval({ cwd, content: project, ...(deps.approvalsPath ? { approvalsPath: deps.approvalsPath } : {}) });

		// The overlay takes the project content only while the approval covers it — the content of the
		// very read the approval judged (d-verify1 C-1). The diagnostics scan takes the project file
		// whatever the approval says: a value's wrongness is a fact apart from the approval (design
		// Decision 8).
		const projectUsable = approval.state === "approved" && project.state === "content" ? project.content : undefined;
		const layered = readLayeredRoleSettings({
			user: user.state === "content" ? user.content : {},
			...(projectUsable === undefined ? {} : { project: projectUsable }),
		});

		// Pi's own keys stay where Pi keeps them: `pi.getSettings()` merges the global file with the
		// trusted project file, and that merge is right for `defaultProvider` / `defaultModel` and wrong
		// for `models.*`, so only these two keys are taken from it, with the one reading beside the overlay.
		const settings: RoutingSettings = { ...layered.settings, ...readPiOwnedSettings(deps.getPiSettings()) };

		return {
			settings,
			provenance: layered.provenance,
			ignored: readIgnoredSettings({ user, project: projectScan(project, projectPath) }),
			project: { path: projectPath, present: project.state !== "absent", approval },
		};
	}

	return {
		readRouting: () => read().settings,
		read,
		approve: () => {
			const cwd = deps.cwd();
			return approveRoleSettings({
				cwd,
				content: readProjectContent(projectSettingsPath(cwd)),
				...(deps.approvalsPath ? { approvalsPath: deps.approvalsPath } : {}),
			});
		},
	};
}