/**
 * The answer `openspec` gives when asked where a change lives.
 *
 * Three layers ask that question and only one of them may run the CLI: `verify` runs it, the intent target
 * tracker asks the entry to ask it, and `/spirits-intent-apply` decides a write from it. All three are
 * sibling layers, so while the answer's shape lived in `verify` each of the others had written its own copy
 * of the union, and the copies could drift into disagreeing about what a resolved change is (d-verify2
 * W-3). The shape is what moves between them, so the shape lives here and only the runner stays in
 * `verify/change-root.ts`.
 */

/** Where a named change lives, or why this does not know. */
export type ChangeRootAnswer = { kind: "ok"; changeRoot: string } | { kind: "error"; reason: string };
