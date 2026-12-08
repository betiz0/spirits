/**
 * The verified change a session's verification reports belong to.
 *
 * The pin moves only on user input, and only **while nothing is pinned** (design Decision 12 of the
 * report-saving change): the first argument of the input that opened the verification step, or —
 * while nothing is pinned, which is the clarification the verify prompts ask with — a later input
 * that is exactly the name of a change the openspec CLI lists. Once fixed, the target does not move
 * until `clear` (step end, session start, tree move): a later input that names another listed
 * change must not redirect the reports, or the save destination stops being a function of the
 * verified change — the exact failure Decision 1 rejected for model-supplied names (d-verify1 C-1).
 * The model never pins anything: it passes only a report body to the save tool.
 *
 * A name the CLI does not list, a partial match, and a name that is ambiguous across stores are all
 * no-ops here; the verify prompt asks again, and un-pinned saves are refused by the tool.
 *
 * An omitted name is not a no-op: {@link VerifyPin.autoSelect} chooses inside the change set —
 * exactly one active change pins itself without a confirmation round, several leave the choice to
 * the answer, and an unreadable list stops without substituting a candidate (design Decision 1 of
 * the auto-select change). The target is still never inferred from the conversation.
 *
 * The store travels with the verification, not with the pinning line alone: the line that opened the
 * verification holds its `--store` through `rememberStore` before any target exists, and a line
 * that pins takes "its own store → the held store" (design Decision 3, d-verify2 C-1). The same
 * store is the one the change-name list is read from, so a change that exists only in that store can
 * pin and a change that exists only locally cannot (d-verify3 C-1): pinning and saving look at one
 * change set.
 */

import { OPENSPEC_CLI_UNAVAILABLE_REASON, VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON } from "../constants.ts";
import type { ChangeNameList } from "./change-root.ts";

/**
 * What choosing an omitted verification target answered (design Decision 1 of the auto-select change).
 *
 * `selected` pins and comes back for the one-time display of the target; `candidates` pins nothing
 * and the choice is asked; `unresolved` pins nothing and substitutes no candidate.
 */
export type AutoSelectOutcome =
	| { kind: "selected"; name: string }
	| { kind: "candidates"; names: string[] }
	| { kind: "unresolved"; reason: string };

/**
 * What one offered line answered (d-verify2 C-1): the caller needs the failure, not only the pin,
 * to tell the user once why an explicit name did not resolve.
 *
 * `pinned` took the target. `frozen` and `ignored` move nothing and are told nothing: a frozen pin
 * is spec 固定された後は対象が動かない, and an empty line is nobody's answer. `not-listed` and
 * `error` leave the target un-pinned and carry the failure the caller displays.
 */
export type OfferOutcome =
	| { kind: "pinned"; name: string }
	| { kind: "frozen" }
	| { kind: "ignored" }
	| { kind: "not-listed" }
	| { kind: "error"; reason: string };

/** The pinned change name, or undefined while the verification is still clarifying its target. */
export interface VerifyPin {
	/** The change the reports of this session's verification go to. */
	pinned(): string | undefined;
	/** The store the pinned verification carries, or undefined to let openspec resolve nearest. */
	storeId(): string | undefined;
	/**
	 * Hold the store the line that **opened** the verification declared, before a target exists
	 * (design Decision 3: the holding moment is the opening input, not the pinning one). Ignored
	 * once the target is pinned; `undefined` drops a held store.
	 */
	rememberStore(storeId: string | undefined): void;
	/** Offer one line of user input. Takes only while un-pinned, and only an exact listed name. */
	offer(inputText: string, storeId?: string): Promise<OfferOutcome>;
	/**
	 * The line that opened the verification omitted the change name: choose the target inside the
	 * change set the held store resolves. Exactly one name pins it and comes back as `selected` for
	 * the one-time display; several come back as `candidates` (nothing pins, the choice is asked);
	 * an unreadable or empty list comes back as `unresolved` (nothing pins, no candidate is
	 * substituted). A frozen pin costs no CLI call and moves nothing.
	 */
	autoSelect(): Promise<AutoSelectOutcome>;
	/** Drop the pin and its store (session start, step end). A restored step starts un-pinned. */
	clear(): void;
	/**
	 * Put a target the session recorded back, with the store it was pinned under, and take the held store
	 * when the record carried none.
	 *
	 * A runtime that came back into a verification waiting for its continuation has no input line to read the
	 * target from and no open step to pin from, so the session record is the only place the target can come
	 * from (design Decision 17). Unlike `offer`, this does not consult the change list: the name was already
	 * chosen by a run that read it. Frozen like a pinned target: a pin that already stands does not move
	 * for a record.
	 */
	restore(name: string, recordedStore?: string): void;
}

/**
 * Build the pin around the exact change-name list.
 *
 * `listChangeNames` is the injection point (design Decision 13); `verify/register.ts` wires the
 * `openspec list --json` reader, which takes the store to read (d-verify3 C-1).
 */
export function createVerifyPin(deps: { listChangeNames: (storeId?: string) => Promise<ChangeNameList> }): VerifyPin {
	let pinned: string | undefined;
	// The store the pinned verification resolves against.
	let storeId: string | undefined;
	// The store read from the line that opened the verification. Held before any target exists:
	// `/opsx-verify --store s1` clarifies, and the answer that names the change carries no store —
	// dropping the opening line's store there made the resolution run without it (d-verify2 C-1).
	let heldStore: string | undefined;

	// Read the change list; a lister that throws breaks its contract and reads as an error, never
	// as names — an omitted target must stop on the failure, not choose from an empty set.
	const readList = async (store: string | undefined): Promise<ChangeNameList> => {
		try {
			return await deps.listChangeNames(store);
		} catch {
			return { kind: "error", reason: OPENSPEC_CLI_UNAVAILABLE_REASON };
		}
	};

	return {
		pinned: () => pinned,
		storeId: () => (pinned === undefined ? undefined : storeId),
		rememberStore(offered) {
			if (pinned !== undefined) return;
			heldStore = offered;
		},
		async offer(inputText, offeredStore) {
			// Once fixed the pin is frozen until clear: no offered line moves it, not even an exact
			// listed name, and the frozen pin costs no CLI call (d-verify1 C-1).
			if (pinned !== undefined) return { kind: "frozen" };
			const candidate = inputText.trim();
			if (candidate === "") return { kind: "ignored" };
			// The store travels with the verification: the line that pins wins over the store the
			// opening line left behind, and an answer that carries none keeps the opening store. The
			// list is read through that same store, so the pin and the save cannot land in different
			// change sets (d-verify3 C-1).
			const store = offeredStore ?? heldStore;
			const listed = await readList(store);
			// A failed list reads as no match: the exact name stays un-pinned and the verification
			// keeps clarifying, which is the stop the spec asks for (no candidate is substituted).
			if (listed.kind === "ok" && listed.names.includes(candidate)) {
				pinned = candidate;
				storeId = store;
				return { kind: "pinned", name: candidate };
			}
			return listed.kind === "error" ? { kind: "error", reason: listed.reason } : { kind: "not-listed" };
		},
		async autoSelect() {
			// A frozen pin is frozen: the target was chosen and no re-choice moves it, and the
			// frozen pin costs no CLI call (the rule `offer` follows, extended to the omitted name).
			if (pinned !== undefined) return { kind: "selected", name: pinned };
			const listed = await readList(heldStore);
			if (listed.kind === "error") return { kind: "unresolved", reason: listed.reason };
			const names = listed.names;
			if (names.length === 0) return { kind: "unresolved", reason: VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON };
			const only: string | undefined = names.length === 1 ? names[0] : undefined;
			if (only !== undefined) {
				pinned = only;
				storeId = heldStore;
				return { kind: "selected", name: only };
			}
			return { kind: "candidates", names };
		},
		restore(name, recordedStore) {
			// A target already chosen is the verification's and does not move for a record, the same rule
			// `offer` follows (d-verify1 C-1).
			if (pinned !== undefined) return;
			pinned = name;
			storeId = recordedStore ?? heldStore;
		},
		clear() {
			pinned = undefined;
			storeId = undefined;
			heldStore = undefined;
		},
	};
}
