# How to Generate Checks

The technical guidance for the checks generated in step 4. The checks are self-contained in the user's repository and do not depend on spirits.

## Target Decision Details

Do not embed the step 0 decision with the same meaning into the generated checks either. Generate the checks to fit the target repository's file layout. Use the material for the decision in the following order.

1. `tsconfig.json`'s `include` / `exclude` and `compilerOptions.paths`. Make the range listed there the check target.
2. Source directories that actually exist, such as `src/`. When there is no `tsconfig.json`, estimate from the positions of `.ts` / `.tsx`.
3. Exclude `node_modules`, generated artifacts, and vendored directories.

When there are several target directories and you cannot decide which one the conventions cover, ask the user before generating any check.

## Dependency direction check

Using the allowlist of the convention registry as input, check that imports inside the repository point only in allowed directions. The check target is every import, including type-only imports, and value dependencies and type-only dependencies are matched against the allowlist separately. When the allowance differs between value and type-only, judge the two edges separately.

1. List the target `.ts` / `.tsx` files.
2. Parse each file and walk `ImportDeclaration`, `ExportDeclaration`, and `ImportEqualsDeclaration`.
3. Convert each import into its resolved path inside the repository (use `tsconfig.json`'s `paths` and relative resolution).
4. Convert them into dependency edges between layers (directories) and match them against the allowlist.
5. If an edge is not allowed, output the convention ID and the import's source and destination, and exit non-zero.

### Why Type-only Imports Are Classified with the AST

- The conventions distinguish value dependencies from type-only dependencies. `import type { T }` and `import { type T, f }` must be split correctly.
- Do not use `Bun.Transpiler#scanImports`. As checked on Bun 1.4.2, a statement with only `import type` does not appear in the result, and even in a mixed statement it cannot distinguish type-only specifiers. A convention that includes type-only dependencies could not be judged with it.
- Use the TypeScript AST (`ts.createSourceFile` + `forEachChild`) and read `ImportDeclaration.importClause.isTypeOnly` and each `ImportSpecifier.isTypeOnly`. Use as-is what the target repository already has as an existing TypeScript dependency. If it has none, ask the user whether to add one before generating the check.
- Do not bring any new dependency other than `typescript` into the check code.

### Choosing the TypeScript Version and API

The check picks the API that runs on the TypeScript installed in the target repository.

- TypeScript 5.x: from the root `typescript`, use `ts.createSourceFile`, `ts.isImportDeclaration`, `ImportClause.isTypeOnly`, and `ImportSpecifier.isTypeOnly`.
- TypeScript 7.x (native implementation): the root `typescript` does not publish the classic API. Use `API` / `Project` / `Snapshot` from `typescript/unstable/async` and `SyntaxKind` and the node types from `typescript/unstable/ast`. Some places, such as the `argument` of `ImportType`, need an assertion through `as unknown as`.
- When you cannot tell which one applies, read `version` from `node_modules/typescript/package.json`, measure the presence of the API with `bun -e` or the like before generating, and then write the check.

### Cycle Decision

Check that the file dependency graph made up only of value imports is acyclic.

- Include the type-only import edges in the direction allowlist, but exclude them from the cycle decision.
- Record a mixed cycle that contains type-only edges as a measurement baseline. Confirm that value cycles number 0.
- When a cycle is found, confirm with the user before making it a convention, and decide whether to fix it or allow it as the baseline.

## Measuring Duplication and Inheritance

Before making something a `must` convention, measure the baseline. Write the measurement results into the registry's rationale.

- Duplication: hash normalized function bodies and constant definitions, and list the places sharing the same hash. Decide the threshold (line count, for example) from the measured distribution.
- Inheritance: count the `extends` / `implements` edges, and produce the maximum depth and whether multi-level inheritance exists.
- Neither is a violation in itself. When a threshold becomes a convention, do it only when a problem was confirmed in the measurements, and write the value and its rationale in the registry.

Generate the measurement in a form that can also be re-run as a check. Use it for the before-and-after comparison (`references/principles.md`, item 4).

## How Checks Run

Make them runnable with the user's test runner.

- Place them as test files of the runner detected in step 1, such as `bun test` / `vitest` / `jest`.
- Or place them as a script called from `package.json`'s `scripts.test`. Even then, do not require an additional runner.
- On failure, print the violated convention ID and location to standard output and exit non-zero.
- Do not reference the spirits binary, an installation, a spirits-specific command, or `tsrepl` from the check.

### A Repository Without CI

Even when there is no CI workflow, a machine-checkable convention may be `must`. But do not set up a CI workflow on your own.

- Write an executable command such as `bun test` in the check method.
- Record the wiring into CI as an `info` convention, and confirm it runs when CI is introduced.
- Leave the detection result (that CI is absent) in the registry's rationale.

## Re-runs and Idempotence

When redoing the generation from the same input (after deleting the generated artifacts, for example), you must not consult git history or earlier generated artifacts. Write from the step 2 and 3 measurements and the settled conventions.

- Confirm the second generation's file layout, convention IDs, and check names match the first.
- Confirm the checks' baseline (success/failure and the number of targets) matches.
- Wording and the fine details of tables do not come out identical from generation to generation. Do not require byte-unit equality.

## Proposed Addition to OpenSpec Rules

When the target repository uses OpenSpec, present as a diff a proposal to append the following to `openspec/config.yaml`'s `rules`.

- The path of the convention registry, and that it is the single registry.
- That changing a convention updates the registry and the checks in the same change.
- The check commands matching the `must` conventions.

When the repository does not use OpenSpec, do not create `openspec/config.yaml`. Offer no addition proposal either, and state that it is not used.

## Presenting the Diff

Present the files to generate as a diff of paths and content. Attach the command that runs the checks and the confirmation result that they pass at the baseline. Do not write any file before approval.
