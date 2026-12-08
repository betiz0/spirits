/**
 * The verification target pin (design Decision 12): only exact listed change names take, only from
 * offered (user) input, and only **while nothing is pinned** — once fixed, the target never moves
 * (d-verify1 C-1). An omitted name auto-selects inside the change set (design Decision 1 of the
 * auto-select change): one name pins without a confirmation round, several leave the choice to the
 * answer, and an unreadable list stops without a candidate. The model has no route to the pin —
 * the interface itself is the guarantee the test reads.
 */

import { expect, test } from "bun:test";
import { VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON } from "../src/constants.ts";
import { createVerifyPin } from "../src/verify/pin.ts";

function pinWith(names: string[] | ((storeId: string | undefined) => string[])) {
	let listCalls = 0;
	const seen: Array<string | undefined> = [];
	const pin = createVerifyPin({
		listChangeNames: async (storeId) => {
			listCalls += 1;
			seen.push(storeId);
			return { kind: "ok", names: typeof names === "function" ? names(storeId) : names };
		},
	});
	return { pin, listCalls: () => listCalls, seen };
}

test("an exact listed name pins while un-pinned; anything else leaves it un-pinned", async () => {
	const { pin } = pinWith(["alpha", "beta-change"]);

	// d-verify2 C-1: the offer carries its failure to the caller, not only the pin state.
	expect(await pin.offer("それ")).toEqual({ kind: "not-listed" });
	expect(pin.pinned()).toBeUndefined();

	// A partial name is not a name.
	expect(await pin.offer("alph")).toEqual({ kind: "not-listed" });
	expect(pin.pinned()).toBeUndefined();

	// Whitespace around the name is the editor's, not the name's.
	expect(await pin.offer("  alpha\n")).toEqual({ kind: "pinned", name: "alpha" });
	expect(pin.pinned()).toBe("alpha");
});

test("once pinned, no offered line moves the target (d-verify1 C-1)", async () => {
	const { pin, listCalls } = pinWith(["alpha", "beta-change"]);

	await pin.offer("alpha");
	expect(pin.pinned()).toBe("alpha");

	// An unresolvable line after a pin does not clear it.
	await pin.offer("それ");
	expect(pin.pinned()).toBe("alpha");

	// The failure this pins down: another listed change, offered exactly, must NOT re-pin. Under
	// the pre-fix pin this moved the target, sending alpha's report into beta's directory.
	expect(await pin.offer("beta-change")).toEqual({ kind: "frozen" });
	expect(pin.pinned()).toBe("alpha");

	// A frozen pin is free: it does not even consult the CLI again.
	expect(listCalls()).toBe(1);
});

test("a blank line does not even consult the CLI", async () => {
	const { pin, listCalls } = pinWith(["alpha"]);
	expect(await pin.offer("   ")).toEqual({ kind: "ignored" });
	expect(listCalls()).toBe(0);
	expect(pin.pinned()).toBeUndefined();
});

test("the store travels with the pinning line only (d-verify1 W-1)", async () => {
	const { pin } = pinWith(["alpha", "beta-change"]);

	// The opening line's `--store` is kept with the target it names.
	await pin.offer("alpha", "s1");
	expect(pin.pinned()).toBe("alpha");
	expect(pin.storeId()).toBe("s1");

	// A later line — even one that would pin on its own — moves neither, store included.
	await pin.offer("beta-change", "s2");
	expect(pin.pinned()).toBe("alpha");
	expect(pin.storeId()).toBe("s1");
});

// d-verify2 C-1: `/opsx-verify --store s1` (store, no name) clarifies, and the answer carries no
// store. The opening line's store must reach the resolution anyway — dropping it there made the
// save resolve against the nearest root, not the named store.
test("a store remembered before the pin is adopted when a later line pins", async () => {
	const { pin } = pinWith(["alpha", "beta-change"]);

	// The opening line has the store and no usable name; the store is held un-pinned.
	pin.rememberStore("s1");
	expect(pin.pinned()).toBeUndefined();
	expect(pin.storeId()).toBeUndefined();

	// A rejected offer does not drop the held store.
	await pin.offer("それ");
	await pin.offer("alph");

	// The clarification answer carries no store and still pins with the held one.
	await pin.offer("alpha");
	expect(pin.pinned()).toBe("alpha");
	expect(pin.storeId()).toBe("s1");
});

test("a pinning line's own store wins, and the held store is frozen and cleared like the pin", async () => {
	const { pin } = pinWith(["alpha", "beta-change"]);

	// The line that pins carries its own store: it wins over the held one.
	pin.rememberStore("s1");
	await pin.offer("alpha", "s9");
	expect(pin.storeId()).toBe("s9");

	// After the pin, remembering moves nothing (the verification is frozen).
	pin.rememberStore("s2");
	expect(pin.storeId()).toBe("s9");

	// clear drops the pin and the store together; a fresh step holds nothing from the old one.
	pin.clear();
	await pin.offer("beta-change");
	expect(pin.pinned()).toBe("beta-change");
	expect(pin.storeId()).toBeUndefined();
});

// d-verify3 C-1: the name list is read through the store the verification carries, so pin and save
// look at one change set — the store's changes pin, the local-only ones cannot.
test("the name list is read through the store that pins (d-verify3 C-1)", async () => {
	const { pin, seen } = pinWith((storeId) => (storeId === "s1" ? ["in-store"] : ["local-only"]));

	// A store on the pinning line reads that store's list.
	await pin.offer("local-only", "s1");
	expect(pin.pinned()).toBeUndefined();
	await pin.offer("in-store", "s1");
	expect(pin.pinned()).toBe("in-store");
	expect(pin.storeId()).toBe("s1");
	expect(seen).toEqual(["s1", "s1"]);
});

test("a held store reaches the name list of a later answer that carries none", async () => {
	const { pin, seen } = pinWith((storeId) => (storeId === "s1" ? ["in-store"] : ["local-only"]));

	pin.rememberStore("s1");
	// The clarification answer carries no store: the list must still be the held store's.
	await pin.offer("local-only");
	expect(pin.pinned()).toBeUndefined();
	await pin.offer("in-store");
	expect(pin.pinned()).toBe("in-store");
	expect(pin.storeId()).toBe("s1");
	expect(seen).toEqual(["s1", "s1"]);
});

test("an un-stored pin reads the nearest root's list", async () => {
	const { pin, seen } = pinWith(() => ["local-only"]);
	await pin.offer("local-only");
	expect(pin.pinned()).toBe("local-only");
	expect(pin.storeId()).toBeUndefined();
	expect(seen).toEqual([undefined]);
});

test("an un-stored pin stays un-stored; clear drops both", async () => {
	const { pin } = pinWith(["alpha"]);
	await pin.offer("alpha");
	expect(pin.storeId()).toBeUndefined();

	pin.clear();
	expect(pin.pinned()).toBeUndefined();

	// A re-opened verification clarifying without a store resolves nearest again.
	await pin.offer("alpha");
	expect(pin.storeId()).toBeUndefined();
});

test("clear drops the pin (session start, step end, restored step)", async () => {
	const { pin } = pinWith(["alpha"]);
	await pin.offer("alpha", "s1");
	pin.clear();
	expect(pin.pinned()).toBeUndefined();
	expect(pin.storeId()).toBeUndefined();
});

// The omitted-name boundaries (task 1.1 of the auto-select change): one name pins without a
// confirmation round, several answer with the candidates, and a failed or empty list stops without
// substituting a candidate.

test("an omitted name auto-selects the single active change", async () => {
	const { pin, seen } = pinWith(["alpha"]);
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "selected", name: "alpha" });
	expect(pin.pinned()).toBe("alpha");
	// No store on the opening line: the pin resolves nearest, like an offered name would.
	expect(pin.storeId()).toBeUndefined();
	expect(seen).toEqual([undefined]);
});

test("an omitted name with several changes answers the candidates and pins nothing", async () => {
	const { pin } = pinWith(["alpha", "beta-change"]);
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "candidates", names: ["alpha", "beta-change"] });
	expect(pin.pinned()).toBeUndefined();
	// The clarification still works: an exact answer pins, the auto-select opened no save destination.
	await pin.offer("beta-change");
	expect(pin.pinned()).toBe("beta-change");
});

test("an unreadable list leaves an omitted name unresolved, without a candidate", async () => {
	const pin = createVerifyPin({
		listChangeNames: async () => ({ kind: "error", reason: "the openspec CLI failed (exit 1): nope" }),
	});
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "unresolved", reason: "the openspec CLI failed (exit 1): nope" });
	expect(pin.pinned()).toBeUndefined();
	expect(pin.storeId()).toBeUndefined();
});

test("an empty list leaves an omitted name unresolved", async () => {
	const { pin } = pinWith([]);
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "unresolved", reason: VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON });
	expect(pin.pinned()).toBeUndefined();
});

// `--store` only is a name omission: the choice happens inside the held store's change set, and
// the pin carries that store to the save (design Decision 1 of the auto-select change).
test("an omitted name chooses inside the held store", async () => {
	const { pin, seen } = pinWith((storeId) => (storeId === "s1" ? ["in-store"] : ["local-only", "local-two"]));
	pin.rememberStore("s1");
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "selected", name: "in-store" });
	expect(pin.pinned()).toBe("in-store");
	expect(pin.storeId()).toBe("s1");
	expect(seen).toEqual(["s1"]);
});

test("a frozen pin costs no CLI call and does not re-choose", async () => {
	const { pin, listCalls } = pinWith(["alpha", "beta-change"]);
	await pin.offer("alpha");
	const callsBefore = listCalls();
	const outcome = await pin.autoSelect();
	expect(outcome).toEqual({ kind: "selected", name: "alpha" });
	expect(listCalls()).toBe(callsBefore);
	expect(pin.pinned()).toBe("alpha");
});

test("an unreadable list leaves an exact offer un-pinned", async () => {
	// The stop the spec asks for: a failed list is not read as "no match among names" alone — the
	// exact name stays un-pinned and no candidate is substituted.
	const pin = createVerifyPin({ listChangeNames: async () => ({ kind: "error", reason: "the CLI is down" }) });
	expect(await pin.offer("alpha")).toEqual({ kind: "error", reason: "the CLI is down" });
	expect(pin.pinned()).toBeUndefined();
});

// The runtime that comes back into a conversation has no input line to read the target from, so the
// waiting record is the only place it can come from (design Decision 17).
test("a restored target is the recorded one, and the store held before it stands behind that", () => {
	const pin = createVerifyPin({ listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta"] }) });
	pin.rememberStore("opening-store");
	pin.restore("beta");
	expect(pin.pinned()).toBe("beta");
	expect(pin.storeId()).toBe("opening-store");
	pin.clear();
	pin.restore("beta", "recorded-store");
	expect(pin.storeId()).toBe("recorded-store");
});

// A record is not a line of user input and not the change list, so it cannot move a target that stands.
test("a restored target does not move one that is already chosen", async () => {
	const pin = createVerifyPin({ listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta"] }) });
	await pin.offer("alpha");
	pin.restore("beta", "recorded-store");
	expect(pin.pinned()).toBe("alpha");
	expect(pin.storeId()).toBeUndefined();
});

test("the pin exposes no writer the model could reach", () => {
	// `pinned`, `storeId`, `rememberStore`, `offer`, `autoSelect`, `restore`, `clear` and nothing else:
	// the facts that can move come only from offered lines of user input, from the opening line's store
	// and its omitted name, and a listed name matched exactly is still the only thing that can pin
	// while un-pinned.
	//
	// `restore` is the one writer that takes a name with no user line and no list read, and the model
	// cannot reach it: its only caller is a runtime coming back into a conversation, reading the target
	// out of the waiting record spirits itself appended (`pi.appendEntry` is an extension API, not a tool
	// the model can call). A name the model invents still has to be a listed one (design Decision 17).
	const pin = createVerifyPin({ listChangeNames: async () => ({ kind: "ok", names: [] }) });
	expect(Object.keys(pin).sort()).toEqual([
		"autoSelect",
		"clear",
		"offer",
		"pinned",
		"rememberStore",
		"restore",
		"storeId",
	]);
});
