# Convention Registry Format

The format of the single file that holds the convention text. Build it in step 6.

## Location

Fix one file in the target repository. The default is `docs/architecture/convention-registry.md`, and you may change it to fit the existing document layout. Reference the path you decided from the OpenSpec rules and from the checks.

## Fields of Each Convention

Each convention carries the following 6 items. All are required.

| Field | Content |
|---|---|
| Convention ID | A stable identifier. `AG-` and a sequence number (`AG-001`). Never reuse one after reordering or deletion |
| Strength | one of `must` (a violation fails in CI) / `should` (pointed out in review) / `info` (record only) |
| Content | What must be kept, in 1–2 sentences. Write the measured target and the dependency directions concretely |
| Exceptions | The conditions where it does not apply, and the reason. Write "None" when there are none |
| Check method | A check command or the confirmation procedure during review. A `must` carries an executable command |
| Rationale | The measurement values before adoption, the problems found in the measurements, and how the decision came about |

## Format Example

```markdown
### AG-001: repl does not import harness

- Strength: must
- Content: Forbid value dependencies from `src/repl/` to `src/harness/`. Type-only imports are included.
- Exceptions: None.
- Check method: `bun test test/architecture/dependency-direction.test.ts`
- Rationale: The measurement before adoption found 2 value dependencies from `src/repl/` → `src/harness/`. The purpose is guaranteeing the phase separation.
```

## Operating Rules

- Write the convention text (content, exceptions, rationale) in this file only. Checks, OpenSpec rules, AGENTS.md, and README reference conventions by their IDs.
- To add, change, or delete a convention, edit this file first and then align the checks. Do not change the checks first.
- A `must` convention carries a matching check command, and CI runs it.
- When lowering a strength to `should`, write the reason it cannot be judged mechanically in the check method.
- Write the pre-adoption baseline and the post-adoption measurement procedure in the rationale, and compare them following the thinking in `references/principles.md`.
