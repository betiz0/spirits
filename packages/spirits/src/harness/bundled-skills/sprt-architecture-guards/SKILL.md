---
name: sprt-architecture-guards
description: Measure the target TypeScript repository and generate its single architecture convention registry and checks that run on that repository's own test runner, after approval of a diff. Start it explicitly with `/skill:sprt-architecture-guards`. It performs stack detection, a dependency-direction allowlist, measuring duplication and inheritance, a proposed addition to the OpenSpec rules, and writing only after approval.
disable-model-invocation: true
---

# sprt-architecture-guards

Run only when the user starts it explicitly with `/skill:sprt-architecture-guards`. Never use it on the model's automatic choice.

The target is a repository that uses TypeScript. Derive conventions from measurements of the repository; do not bring in general theory or pattern names from outside. Present every generated artifact as a diff and write no file until the user approves.

Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).

Do not read all the detail at launch; read `references/` at the stage that needs it. Resolve paths against this skill's directory (the parent of SKILL.md).

- How to think about conventions: `references/principles.md`
- Convention registry format: `references/convention-registry.md`
- How to generate checks: `references/check-generation.md`

## 0. Target Decision (always before the other steps)

1. Check whether the current repository has a `tsconfig.json` or has `.ts` / `.tsx` sources.
2. If it has neither: state that the repository is out of scope and that this skill only works in repositories that use TypeScript, and **exit without creating or changing any file**.
3. When you cannot decide (for example: there is no `tsconfig.json` but `.ts` files exist only in a vendored directory; there are several target directories and you cannot decide which one the conventions cover): ask the user. When you end without an answer, still create and change no file.

## 1. Stack Detection

Detect the following items and present the results. State "None" explicitly for an item not detected. Do not fill gaps by guessing.

- Language and source scope (`tsconfig.json`'s `include`, the positions of `.ts` / `.tsx`)
- Test runner (`package.json`'s `scripts.test` with its dependencies, and configuration files)
- linter / formatter (configuration files and dependencies)
- CI (whether workflow definitions exist, and the jobs that run the tests)
- Whether OpenSpec is used (the `openspec/` directory and `openspec/config.yaml`)
- Whether AGENTS.md exists (the root and the target directories)

Reflect the detection results in the later drafts and generated artifacts. In particular, make the checks a form that the detected test runner can execute.

## 2. Measuring Import Dependencies and the Allowlist Draft

List the actual import dependencies, including type-only imports (`import type`). Group them into directory or module layers and draft the dependency-direction allowlist.

- Do not add a dependency to the allowlist that does not appear in the measurements.
- If the measurements contain a dependency cycle, confirm with the user before forbidding it by convention.
- Record type-only imports separately from "value dependencies". Classify them with the TypeScript AST (`references/check-generation.md` has the reason and the method).

Present the draft and get the user's confirmation on the layer split and the allowed directions. Do not proceed to the next step before that confirmation.

## 3. Measuring Duplication and Inheritance

To reflect the current state in the convention draft, measure it and present it.

- Duplication: the number and positions of identical or near-identical code fragments, and duplicated configuration values.
- Inheritance: the number of inheritance edges, the depth, and whether multi-level inheritance exists.

Record the numbers as the baseline. Decide the convention strength (enforced in CI, or watched in review) from the measurement results and the user's judgement. Do not put GoF pattern names that do not appear in the measurements, or general rules such as "inheritance up to N levels", into the draft.

## 4. Generating Checks That Run on the User's Test Runner

Generate checks that the test runner detected in step 1 can execute. The checks must satisfy the following.

- They are runnable from the user's `package.json` test script, or from a command of the same runner.
- On a convention violation they exit non-zero and output the violated convention ID and location.
- Running the checks requires no spirits binary, no installation, and no spirits-specific command.
- They hold no convention text; they reference the convention IDs of the registry.

Follow `references/check-generation.md` for the details of generation.

## 5. Proposed Addition to OpenSpec Rules

If the target repository uses OpenSpec (if `openspec/config.yaml` exists), present a proposed addition to its rules as a diff.

If the repository does not use OpenSpec, do not create `openspec/config.yaml`. State that it is not used and skip this step.

## 6. Convention Registry

Collect the settled conventions into a single registry. Each convention carries a convention ID, strength, content, exceptions, check method, and rationale. Follow `references/convention-registry.md` for the format.

Do not duplicate the convention text into files other than the registry (checks, README, OpenSpec rules, AGENTS.md, and so on). The other files reference the registry's convention IDs.

## 7. Presenting the Diff and Writing After Approval

Present every generated artifact as a diff. At the presentation stage nothing is written yet.

- Before approval, check `git status --porcelain` and show that the repository has not changed.
- When the user approves, write only the content identical to the presented diff.
- When the user does not approve, write nothing and state that you aborted.
- After approval, run the checks once and confirm they pass at the baseline. If violations appear, confirm whether the convention or the measurements are the wrong one.
- When regenerating (for example a re-run after deleting the generated artifacts), do not consult git history or earlier artifacts; write from the step 2 and 3 measurements and the settled conventions.
