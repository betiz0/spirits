import { expect, test } from "bun:test";
import { formatNoteLine, parseNoteLine, type NoteLine } from "../src/harness/notes-compaction.ts";

const TS = "2026-12-18T11:40:43.123Z";

function line(fields: Partial<NoteLine> & Pick<NoteLine, "body">): NoteLine {
	return { timestamp: TS, name: undefined, count: 1, ...fields };
}

// ---------------------------------------------------------------------------
// parseNoteLine / formatNoteLine round trips
// ---------------------------------------------------------------------------

test("named line round trips", () => {
	const raw = `- ${TS} [acme] build requires bun 1.4.2`;
	const parsed = parseNoteLine(raw);
	expect(parsed).toEqual({ timestamp: TS, name: "acme", count: 1, body: "build requires bun 1.4.2" });
	expect(formatNoteLine(parsed as NoteLine)).toBe(raw);
});

test("unnamed line round trips", () => {
	const raw = `- ${TS} plain body`;
	const parsed = parseNoteLine(raw);
	expect(parsed).toEqual({ timestamp: TS, name: undefined, count: 1, body: "plain body" });
	expect(formatNoteLine(parsed as NoteLine)).toBe(raw);
});

test("named line with a merge marker round trips", () => {
	const raw = `- ${TS} [acme] (×3) merged body`;
	const parsed = parseNoteLine(raw);
	expect(parsed).toEqual({ timestamp: TS, name: "acme", count: 3, body: "merged body" });
	expect(formatNoteLine(parsed as NoteLine)).toBe(raw);
});

test("unnamed line with a merge marker round trips", () => {
	const raw = `- ${TS} (×12) merged body`;
	const parsed = parseNoteLine(raw);
	expect(parsed).toEqual({ timestamp: TS, name: undefined, count: 12, body: "merged body" });
	expect(formatNoteLine(parsed as NoteLine)).toBe(raw);
});

test("a line without the marker counts as one", () => {
	expect(parseNoteLine(`- ${TS} [acme] body`)?.count).toBe(1);
});

// ---------------------------------------------------------------------------
// LF and CRLF interpret the same (design D3)
// ---------------------------------------------------------------------------

test("a trailing carriage return does not change the parse", () => {
	const named = `- ${TS} [acme] body`;
	expect(parseNoteLine(`${named}\r`)).toEqual(parseNoteLine(named));
	const marked = `- ${TS} (×2) body`;
	expect(parseNoteLine(`${marked}\r`)).toEqual(parseNoteLine(marked));
});

test("formatted lines carry no carriage return", () => {
	expect(formatNoteLine(line({ body: "x" }))).not.toContain("\r");
	expect(formatNoteLine(line({ name: "acme", count: 2, body: "x" }))).not.toContain("\r");
});

// ---------------------------------------------------------------------------
// The leading [name] is always read as a name (design D2, decision Q-1=3)
// ---------------------------------------------------------------------------

test("a legacy body starting with [name] is read as that name", () => {
	const parsed = parseNoteLine(`- ${TS} [acme] build command`);
	expect(parsed).toEqual({ timestamp: TS, name: "acme", count: 1, body: "build command" });
});

test("empty brackets are body text, not a name", () => {
	const parsed = parseNoteLine(`- ${TS} [] odd body`);
	expect(parsed).toEqual({ timestamp: TS, name: undefined, count: 1, body: "[] odd body" });
});

// ---------------------------------------------------------------------------
// Non-note lines parse as nothing
// ---------------------------------------------------------------------------

test("lines without the note shape are not note lines", () => {
	expect(parseNoteLine("prior note")).toBeUndefined();
	expect(parseNoteLine("")).toBeUndefined();
	expect(parseNoteLine(`- ${TS}`)).toBeUndefined();
	// No milliseconds: not the `Date#toISOString()` shape note() writes.
	expect(parseNoteLine("- 2026-12-18T11:40:43Z body")).toBeUndefined();
	expect(parseNoteLine(`- not-a-timestamp body`)).toBeUndefined();
});

// ---------------------------------------------------------------------------
// formatNoteLine name eligibility (the "no name" branch)
// ---------------------------------------------------------------------------

test("an empty name or a name with ] is written without a name", () => {
	expect(formatNoteLine(line({ name: "", body: "x" }))).toBe(`- ${TS} x`);
	expect(formatNoteLine(line({ name: "bad]dir", body: "x" }))).toBe(`- ${TS} x`);
});

test("a count of 1 writes no marker", () => {
	expect(formatNoteLine(line({ name: "acme", count: 1, body: "x" }))).toBe(`- ${TS} [acme] x`);
});
