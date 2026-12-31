---
name: sprt-opsx-verify-deep
description: Deep verification (verify2) of an OpenSpec change, run independently of the default verify (verify1). Check whether the implementation meets the spec's intent, whether changes outside the spec slipped in, whether tests actually verify, whether the design decisions carry no new seams (new layers, interfaces, extension points, external dependencies) or new duplication, and whether convention checks were weakened. Use when the user explicitly asks for verify2, deep verify, or deep verification.
disable-model-invocation: true
compatibility: Requires openspec CLI and git.
metadata:
  version: "1.22"
  targets: "spirits, pi.dev, oh-my-pi"
---

Deeply verify an OpenSpec change: whether the implementation meets the intent of the change's artifacts (specs, tasks, design).

The default `/opsx-verify` (verify1 below) is a light check by keyword search and reasoning, and it lowers the severity when in doubt. This skill runs after it: it reads code, runs tests, and looks into out-of-spec changes as well. This skill's verdict decides whether the change may go to archive.

## Basic Stance

- Read-only. Do not change code, tests, or artifacts. Fixes happen in the apply step. The only exception is saving the verification report as a new file, and only through the save route written under `Saving the Report`. Never rewrite an existing file (including the target change's `tasks.md` and specs).
- Judgments rest on the code's behaviour and the tests' results. Do not treat a keyword match or a file name as evidence of an implementation.
- Do not lower a severity when in doubt. A finding that lacks evidence keeps its severity, carries a `[needs confirmation]` mark, and says what to check to settle it.
- Do not assume the spec is right. A contradiction, gap, or ambiguity in the spec itself seen while reading the implementation goes in the `SPEC` class, apart from an implementation defect.
- Look at structure in both directions: added abstraction and accumulated duplication. Do not judge by whether a design-pattern name appears or by a general rule; compare the indirection that was added with what it bought.
- Do not handle details of code style (verify1's job).

## Input

- **Change name**: it may be omitted when `spirits_verify_report_save` is enabled (running in spirits). When omitted, with one active change select it automatically and start verifying without asking (the product shows the target name once), with several show the candidates and ask which one to verify without starting verification. A store argument without a change name is treated as a name omission, and the pick happens inside that store's change set. Do not infer the target from the conversation. For an unresolvable target (an invalid explicit name, a reference no longer resolved, a CLI failure) stop instead of switching to another candidate. In environments where the save route is not enabled, estimate from the conversation when omitted, as before. When several candidates exist, list them with `openspec list --json` and let the user choose.
- **Path of the verify1 report** (optional): do not open it before Phase C.
- **Path of the previous verify2 report** (optional): when one is handed over, work in "Reverification Mode".

Arguments arrive in the order `/skill:sprt-opsx-verify-deep <change> [<path of the previous verify2 report>] [<path of the verify1 report>]`, and Pi appends them at the end of the body as `User: <args>`. Put the report paths after the change name.

When using a store (a registered standalone OpenSpec repository), append `--store <id>` to the openspec commands that handle specs and changes, the same as the default verify.

## Scope Basis

The scope baseline for findings is the target change's `intent.md` when it has one, and otherwise the proposal's Why and What Changes. Do not add a file, setting, or external command to decide the baseline; decide it by comparing the artifacts and the diff that already exist.

A finding that asks for a feature or a guarantee outside the baseline, and a finding that only happens in a rare configuration, go into `Findings Not Counted` (see `## Severity`). Keep in-scope findings out of that column and in the ordinary findings at their own severity. A rare configuration is one that neither the user's ordinary use nor the scenarios the change states in specs, design, and tasks would reach.

A mismatch that already exists at the base (a pre-existing mismatch) also goes into `Findings Not Counted` under a placement reason separate from the scope. Its conditions and precedence follow "Pre-existing mismatch" in `## Severity`.

## Deciding Rules

Decide the direction of a fix by applying the rules below from the top, before asking the user, and go with the first one that decides it.

1. Where the scope baseline (including the original request and `Out of scope` when there is an `intent.md`) decides it, follow it.
2. Where this specification, a design Decision, or a current convention in the convention registry decides it, match it. Do not change the convention registry.
3. For a breakage that happens in ordinary use, fix the defective side (the implementation, or the plan before implementation). Narrow a promise about a configuration the user's ordinary use never reaches (an I/O failure in the middle of a write, a destination that is not a regular file, and the like) without adding a mechanism, even when the artifact states the promise. Do not narrow the promise for a security problem or for a problem that loses a file the user wrote, and make the smallest implementation fix instead.
4. If options still remain, choose the smallest fix that removes the defect and prefer the one that adds no new layer, seam, check, test, or setting. For a seam with no Decision, remove it when the scope baseline can be met without it, and otherwise add a Decision to the design (the option of not adding the seam, the cost, and the withdrawal condition).
5. Whatever the scope baseline cannot reach becomes a next candidate.

Leave the direction undecided and ask the user only when one of the following holds.
- Rules 1 to 4 do not settle on one option, and which option is taken changes the behaviour the user sees (the screen, the output, the steps of the operation).
- Fixing it requires changing the scope of `intent.md` (`In scope`, Completion Criteria, `Out of scope`).
- It has to be decided whether a change that breaks the current usage (BREAKING) is accepted.
- It cannot be fixed without changing a `must` convention of the convention registry or its allowlist.

For a finding whose direction is decided, write only the one smallest fix that was decided, and where a rule decided it, name the rule number. Do not list options.
List options only for the items the user is asked about, show the smallest fix that removes the defect first, always include `Out of scope` among the options, and state in one sentence what would remain as behaviour, scope, and leftover duplication if it is taken.

## Intent Comparison

Read `intent.md` in full when the chosen `changeRoot` has one, and, using the original request as the basis, compare each change of the diff to one of `intent.md`'s Anchor, `In scope`, or Completion Criteria. Without one, leave this section out.

- A behaviour change that cannot be traced is reported as a next candidate and treated as a WARNING.
- A behaviour change that contradicts `Out of scope` is reported as out of scope, taking precedence over the Anchor, `In scope`, and Completion Criteria.
- A finding that asks for a feature or a guarantee `intent.md` cannot reach is not made CRITICAL; separate it under `Findings Not Counted` as a next candidate.
- This comparison is an addition to existing verdicts and never lowers an existing severity.
- When an existing finding and this comparison hit the same item, keep only the existing finding. Only when that item is unreachable from the intent, or contradicts `Out of scope`, add the intent finding separately while keeping the existing severity and verdict.
- When the four items of `intent.md` exceed the line limit, report the excess as a finding naming the measured total line count and the 60-line limit.

The count is the total number of body lines of the four items other than `## Original Request`, excluding heading lines and blank lines, and the limit is 60 lines.

## Phase A: Preparation

1. Pick the change and announce `Using change: <name>`.
   - When `spirits_verify_report_save` is enabled, the target is decided for the line that opened the verification by the product and handed to this run as the prompt section `spirits_verify_target`. While the save route is enabled, use only the verification target the product gave in the section, and never re-pick a target independently from generation steps or a refetched list (`openspec list --json` and the like). Do not infer the target from the conversation. The product's decision: for a first argument (the first word of `User: <args>`) that is a change name, only an exact match with that name; when omitted, the automatic selection of one active change; on several or on an unresolvable one, stop. A store argument without a change name is treated as a name omission. The pick happens inside that store's change set.
     - When the section shows a pinned target: verify only that change. This verification's report targets that change, and the save destination is the same change.
     - When the section shows several candidates: show the candidates and ask which one to verify, do not start verification, and end as you are — a run that ended with a question carries no save duty (the deep verification step closes on settle, and an answer cannot pin the target; the user reopens it with the change name as the first argument).
     - When the section carries no target (unresolvable, or there is no section): do not start verification, do not switch to another candidate, and end by telling the reason.
   - When `spirits_verify_report_save` is not enabled, decide the target as before, from the first argument of the line that opened the verification (the first word of `User: <args>`) and `openspec list --json` (with `--store <id>` when a store is used). When the first argument is a change name, start verification only when it matches a name in the list exactly. When it does not match, do not start verification, do not switch to another candidate, and end by telling the user to reopen with the change name as the first argument, e.g. `/skill:sprt-opsx-verify-deep <change> [<path of the previous verify2 report>]`. When omitted, estimate from the conversation, and when several candidates exist, list them with `openspec list --json` and let the user choose.
   - This check does not decide the verification target. The save destination is fixed by the target the product pinned from the input, and even when the check passes, the save is refused when the product has pinned nothing.
2. Run `openspec status --change "<name>" --json` and confirm the schema and which artifacts exist.
3. Run `openspec instructions apply --change "<name>" --json` and read every artifact listed in `contextFiles`.
4. Fix the diff to verify.
   - Identify the default branch (main or the like) and take the base commit with `git merge-base HEAD <default branch>`. When you cannot, ask the user.
   - Record the current HEAD with `git rev-parse HEAD`.
   - Take the committed and uncommitted changes together with `git diff <base commit>`.
   - Find untracked new files with `git status --porcelain` and read their content (they do not show up in `git diff`).
     - Except the verification report files of the target change directory (the `verify<N>.md` and `d-verify<N>.md` series): do not read their content and do not treat them as evidence of the implementation. Where report saving is automated an untracked `verify1.md` normally exists, and mixing the verify series into the Phase B evidence would break independence from verify1. Read the verify series only in the Phase C comparison.
   - Changes to artifacts under `openspec/` are excluded from B-4.
   - When the base commit equals HEAD and there is no uncommitted change either (after committing straight to main, for example), ask the user for the commit range since the change was created.
5. Identify the test command. Look in this order: `openspec/config.yaml`, `AGENTS.override.md`, `AGENTS.md`, `CLAUDE.md`, build definitions (package.json, pyproject.toml, Makefile, and the like). When you cannot, ask the user.
6. Look for the convention registry. Check in the following order and take the first one found as the registry.
   - convention files referenced by `openspec/config.yaml`, `AGENTS.override.md`, `AGENTS.md`
   - `docs/architecture/convention-registry.md` (architecture-guards' default location)

   The steps below apply when one is found. When none is found, record "no convention registry" and skip the convention checks (B-1's convention checks, B-3's weakening of conventions, B-7's ruling of convention violations).
   - Read the registry in full and take each convention's ID, strength (`must` / `should` / `info`), and decision method.
   - Read the registry as of the base commit with `git show <base commit>:<registry path>` and record whether it changed.
7. From design.md's Decisions, list the planned seams (the ones that fit B-7's definition).

## Parallel Read-Only Viewpoints

Use this route only when the `tsrepl` tool description includes guidance for `parallel` (`parallel: true`). When that guidance is absent, one reviewer reads every viewpoint as before.

After the parent has finished its preparation, launch the read-only children in a single `tsrepl` cell with `Promise.allSettled` and `rlm(prompt, { parallel: true, maxDepth: 1 })`. Pass each child only the absolute path of this `SKILL.md`, the names of the sections it reads, the change's location, the scope-baseline files, and the viewpoint-specific information gathered during preparation (such as the base commit and HEAD, the list of changed files, and the location of the convention registry). Do not copy the viewpoint's body text into the prompt.

Forbid each child from creating or changing files, running tests, or reporting on viewpoints outside its assignment. Ask each child to return, per viewpoint, the location, a one-sentence problem, the evidence, and the confidence level; for a viewpoint with no problem it returns "no problem". Do not ask children for severity, finding IDs, or fix instructions.

The parent opens the evidence for every child finding itself before adopting it. The parent alone deduplicates, assigns severity, decides the verdict, and writes the report. For any viewpoint whose child ends in an exception, an abort, or a partial result, the parent reads that viewpoint itself and does not relaunch the child.

### Normal-Mode Split

In normal mode, split only the B-2, B-3, B-4, B-5, and B-7 viewpoints into three children: "B-2・B-3", "B-4・B-5", and "B-7". Keep the order Phase A, B-0, B-1, children, then the rest: the parent runs B-1's test suite once and does not run tests while children are active. The parent performs the `### Intent Comparison` (including the intent check in B-4), B-6, Phase C, the verdict, and saving the report. Do not let children read the verify1 or d-verify reports. Pass the child for "B-7" the check results the parent obtained in B-1 (including the `must` convention checks), and do not have it rerun tests or the duplication check. Standalone execution without the parallel route and Reverification Mode are unchanged.

## Phase B: Independent Verification

**Do it without reading the verify1 report.**

The scope baseline, the split into `Findings Not Counted`, and the limiting of severities follow the Severity section (the mechanical stop conditions, the four CRITICAL kinds, and the stop-condition precedence when they overlap). Do not write an exception sentence per B-0 to B-7.

### B-0. OpenSpec strict validation

- Run `openspec validate <change> --strict` on the target change and record the result in the report.
- A failure is CRITICAL. Archiving would put the failing content into the main specification as it is, so you may settle it without waiting for the other viewpoints' results.
- Even when the artifacts are complete and strict passes, record the command run and the fact it succeeded (do not write "passed" about a verification you did not run).
- When the environment refuses the run and strict validation cannot run, treat it as "unverified" the same way as in B-1.

### B-1. Running Tests

- Run the whole test suite and record every failure.
- Do not use options such as snapshot updates, automatic fixing, or tolerating failures.
- A failure is CRITICAL. A failure that looks unrelated to the change gets the note "possibly a pre-existing failure". Do not lower the severity.
- When the decision method of a `must` convention of the registry is not inside the whole test suite, run that command separately. Its failure is CRITICAL and carries the convention ID.
- Tests and checks the environment refused to run (a guard's refusal, a missing executable or permission, and the like) are "unverified", written per suite or case, with the reason, into the totals and into `Unverified Items`. What you left out on your own judgment does not count as unverified — run it.
- An unverified suite counts as a run result only when an execution log holds all of the following. Do not use a log that fails one of them, and do not use past run results.
  - It is `suite-run.log` inside the target change's directory.
  - Its first line holds the working tree's fingerprint (64 hexadecimal digits).
  - The fingerprints computed right after Phase A step 4 and right before the verdict both match the first line.
  - For every suite used as evidence, it states the command run and the result (the success and failure counts, or the exit code).
- When a log is used as evidence, write the fingerprint and the log's relevant lines in the report. A failure recorded in the log is CRITICAL.

  ```sh
  change=<change>; { git rev-parse HEAD; git diff HEAD --binary -- ":(exclude)openspec/changes/$change/tasks.md"; git ls-files -z --others --exclude-standard | grep -zv -e 'suite-run\.log$' -e '/verify[0-9]*\.md$' -e '/d-verify[0-9]*\.md$' | grep -zvxF "openspec/changes/$change/tasks.md" | sort -z | xargs -0 -r sha256sum; } | sha256sum
  ```

  In the leading `change=<change>` write the change name decided in Phase A step 1 as it is, and run the command at the repository's root.
  Compute the fingerprint with the target change's `tasks.md` excluded from both the tracked diff and the list of untracked files, because writing a record or a check into `tasks.md` after the test run would expire the fingerprint. Other changes' `tasks.md` and other files are included as before.

### B-2. Requirement and Scenario Behavior

- For every requirement (`### Requirement:`) of the delta specs, identify and read the implementing code and follow the behaviour.
- For every scenario (`#### Scenario:`), trace the execution path from the condition to the result, and confirm the result matches the spec's expectation.
- Check the boundary conditions the spec touches and those that follow naturally from the scenarios (empty, maximum, invalid input, failure, concurrent execution, and the like).
- Problems in edge cases the spec does not state keep no fixed severity under this viewpoint. A breakage that happens in ordinary use or in a stated scenario hits the mechanical stop conditions and the four-kind list, and what hits neither is lowered per the enumeration in `## Severity`.
- For a scenario the implementation realizes as model instructions (the body of a `SKILL.md` and the like), accept the body's rule as the behavior evidence; a live observation on the real system may be added as evidence when present, but do not require it, an implementation code path, or a test result.

### B-3. Test Substance

- Confirm that the test matching each scenario actually verifies that scenario's expected result.
  - Is there an assertion, and does its content match the scenario's expected result
  - Has the verification target itself been replaced with a mock or a stub
- Confirm tests were not weakened in the diff.
  - deleted tests
  - added skip / only / xfail
  - deleted or relaxed assertions
  - expected values rewritten to match the implementation's output
- Confirm convention checks were not weakened in the diff (when there is a convention registry).
  - widened allowlists, exception lists, or exclusion patterns
  - deleted registry conventions, lowered strength (`must` to `should` / `info`), added exceptions
  - deleted convention IDs a check references
- Do not raise a finding that asks for an added automated test for a scenario the implementation realizes as model instructions. Accept the body's rule as the verification; a live observation on the real system may be added as evidence when present, but do not require it. A finding that asks for an automated test goes under `Findings Not Counted`.
- A weakened test or weakened convention check whose reason the artifacts do not explain is CRITICAL.
  - A change that widened an allowlist or an exception instead of removing the violation hits this class unless the design states the reason.

### B-4. Reverse Check (diff → spec)

- Tie every change of the diff to a requirement, a task, or a design decision.
- When there is an `intent.md`, also compare the diff's changes to `intent.md`'s items, following the Intent Comparison steps.
- List the changes with no tie.
  - ones that change behaviour: CRITICAL
  - ones that do not change behaviour (formatting, an unrelated refactor): WARNING
- An added or updated dependency the artifacts do not state: WARNING or higher
- A change that is a seam is handled in B-7.

### B-5. Design Decisions and Cross-cutting Viewpoints

- When there is a design.md, extract its main decisions (Decision / Approach / Architecture and the like) and confirm the implementation follows them.
- Within the range the change touches, check these viewpoints.
  - error handling, input validation, resource release, concurrency, security, performance, backward compatibility and data migration
- Split by whether you can show a concrete breakage path (what happens with which input or state), and add `[needs confirmation]` to what you cannot show. Do not set a severity under this viewpoint; for what you can show, decide by whether it hits the mechanical stop conditions and the four-kind list in Severity.

### B-6. Task Completion

- Count the tasks' checkboxes. Set aside ordinary completed tasks and tasks matching "Workflow work" in `## Severity` (which go under `Findings Not Counted`) before judging the remaining unfinished tasks.
- An unfinished task is CRITICAL unless it satisfies "Unrunnable remaining checks" in `## Severity`, which reports it as a `Documents only` WARNING. When a〜c is not all satisfied, keep CRITICAL and do not prefer the WARNING.
- A checked task whose implementation cannot be found is also CRITICAL. The a〜c judgement applies to both `[ ]` and `[x]` checks.

### B-7. Abstraction and Duplication

A **seam** is a structure placed newly between a caller and an implementation, through which later changes will now pass. It includes:
- a new directory, module, or package boundary, or a dependency in a direction the base commit did not have
- a newly published interface, abstract type, base class (`extends`), or type parameter of a public API
- a new extension point (a registration API, a plugin, an event subscription, choosing the implementation by configuration)
- a new external dependency (a package, an external service)
- when developing a fork, a change to the forked upstream code

A change that only adds one implementation to an existing seam is not included.

1. **Measure the seams**
   - List every added seam from the diff.
   - Places to check: newly exported interfaces, abstract types, and classes, `extends`, new directories, additions in dependency definitions (package.json and the like), registration API calls, imports between modules in a direction the base commit did not have. Count type-only imports as dependencies too.
2. **Compare with the design decisions** (match against the Phase A step 7 list)
   - A seam with no matching Decision is SPEC. Whether to keep it by adding to the design or to remove it is decided by rule 4 of the `Deciding Rules`.
   - A Decision exists but the implementation's shape differs (the Decision extends an existing structure while the implementation adds a new interface, for example) is also SPEC.
   - A seam planned in a Decision but not implemented is WARNING, and recommend updating the design.
3. **The price realized**
   - Confirm the things the Decision listed as its price (duplication removed, places reduced, several implementations) are realized by the implementation.
   - The following are WARNING.
     - an interface or abstract type with only one implementation
     - an extension point with only one caller
     - a type parameter or option that only ever receives one kind of value
     - duplication the Decision wrote it would remove is still there
   - Except when a spec requirement asks for several implementations or callers.
4. **Measure duplication**
   - Check whether the code the diff added holds the same operation or the same knowledge (constants, setting values, convention text) as existing code or as another place of the same diff.
   - When the repository has a means of detecting duplication (the registry's decision method, package.json scripts, and the like), use it. Otherwise, for each added function search the existing code by its name and main identifiers and compare the bodies.
   - Split new duplication by whether you can show a concrete path where fixing only one side makes the behaviour disagree, and add `[needs confirmation]` to what you cannot show. Do not set a severity under this viewpoint; for what you can show decide by whether it hits the mechanical stop conditions and the four-kind list, and what hits neither stays WARNING.
   - When convention text is copied into a check, AGENTS.md, README, or the like, make it WARNING and recommend replacing the copy with a reference by convention ID.
5. **Compare with the conventions** (when there is a convention registry)
   - Confirm the added dependencies and seams do not contradict the registry's conventions.
   - A violation of a `must` convention that B-1's check did not detect hits the mechanical stop conditions as a weakened check and is CRITICAL, and the check's gap is added alongside as SPEC.
   - A violation of a `should` convention is WARNING.

## Phase C: Comparison with verify1

Read the verify1 report for the first time here, when one was handed over. When it was not, skip it and say so in the report.

- Items only verify1 raised: re-verify them and state whether you accept them and why.
- Items only verify2 raised: when you can guess why verify1 missed them, say so in one line (an already-implemented misjudgment by keyword match, for example). Use it to adjust verify1.
- Items whose severities disagree: take verify2's ruling and state the reason.

## Reverification Mode

Use it when a previous verify2 report was handed over.

Before the counting split below, for a new finding that is the cause of an unresolved CRITICAL (whether the file changed or not and whether the diff's base can be taken or not): do not put it out of reverification scope; integrate it into that CRITICAL and count it in the verdict. What counts in the verdict is only B-0 (`openspec validate <change> --strict`), B-1 (running the whole test suite and the `must` conventions' checks), the resolution state of the previous report's CRITICAL, WARNING, and SPEC items, and findings on files changed since the previous report. Anything else newly found goes under `Findings Not Counted`. A new finding that hits a mechanical stop condition is counted in the verdict as CRITICAL even when found in a place not changed since the previous report; do not put it out of reverification scope (the stop conditions in `## Severity` win).

1. Do Phase A.
2. Do B-0 (`openspec validate <change> --strict`) and B-1 (running the whole test suite and the `must` conventions' checks). These count in the verdict always, whether or not anything changed since the previous report.
3. Re-verify the previous CRITICAL, WARNING, and SPEC items one by one and state resolved, unresolved, or worsened. Unresolved and worsened count in the verdict. For a CRITICAL unresolved or worsened in both the previous report and this verification, write no per-counterexample fix: write the structure of the cause, the replacement, the behaviour to maintain, and the list of the inputs and paths that can break the same condition, and make the list the target of regression tests. The exclusion for test additions (a documents-only fix, a scenario realized by instructions to the model, what an automated test cannot verify) applies to the list's tests as well; write a reason only in the last case. Fix a design.md Decision when needed, without exceeding the scope baseline. Apply the same a〜c severity judgement of "Unrunnable remaining checks" in `## Severity` when re-judging previous findings; the counting range above does not change, step 6's `Out of reverification scope` rule still applies to new findings on unchanged places, and the cause-integration rule above applies first.
4. Do B-2 to B-7 for the files changed in the diff from the HEAD recorded in the previous report (`git diff <previous HEAD>` plus untracked files).
   - When the diff's base cannot be taken (the previous verification ran uncommitted, or the previous report's verification target carries no HEAD), still read everything but do not count new findings in the verdict. Take the verification target and the finding locations (`file:line`) recorded in the previous report as the candidates for "places changed since the previous", and put new findings outside the candidates under `Findings Not Counted`, subject to the cause-integration rule above. When no candidate comes out, count only B-0, B-1, and the resolution state of the previous findings in the verdict.
5. Carry the previous conclusion over for the part out of scope and say so. Only the conclusions of places not changed since the previous carry over; recompute the overall verdict from this run's totals (do not carry the previous verdict over).
6. A new finding found in a place not changed since the previous that the scope baseline does reach is not put in the ordinary column just because it is in scope; put it under `Findings Not Counted` and write the placement reason `Out of reverification scope` on the same line, subject to the cause-integration rule above. Mechanical stop conditions (an out-of-spec change that alters behaviour, a weakened test or convention check, unfinished tasks included) are no exception: do not put them out of reverification scope; count them in the verdict as CRITICAL.

Failure Patterns section: a reverification report always carries the `### Failure Patterns` section (see `## Output Format`). List only the previous CRITICALs this reverification confirmed were right (resolved, unresolved, or worsened, any of them). Do not list a previous finding that was wrong, nor one specific to that change and impossible in another change. One item per line, writing the pattern's name, the stages it bites (one or more of propose / review / apply joined with `, `; an example with several: propose, review. `,` is used only inside the stage list; the four fields themselves stay separated by ` | `), one sentence to avoid it next time, and the previous report's ID, in the ` | `-separated form. Do not write the change-name list and the date the store's row holds; the recording fills in the already-pinned target change name and the save date. When a run is handed a list of pattern names and a found failure matches an existing pattern, use that name as it is, and give a new name only when nothing matches. Use that list only for picking this section's names, never as evidence for a finding or a verdict. Write `None` even when nothing applies. A normal-mode report does not carry this section.

## Severity

**Mechanical stop conditions** (in the verdict do not decide the severity for these; CRITICAL as before)
- a failure of `openspec validate <change> --strict`
- a test failure, a `must` convention check failure
- a weakened test or convention check not explained by the artifacts
- an out-of-spec change that alters behaviour
- an unfinished task (excepting the tasks matching "Workflow work" below and the remaining checks matching "Unrunnable remaining checks" below), a completed task whose implementation cannot be found

**CRITICAL** (fix before archive, always)
Outside the mechanical stop conditions, make it CRITICAL only when one of the following four kinds hits.
- A breakage that happens in ordinary use, or in a scenario the change states in specs, design, and tasks. Wording that would lose or corrupt a spec at archive time. A weakened test or convention check. A security problem.
- Examples of hits: a departure from a requirement's or scenario's intent (not the scenario's result), a violated `must` convention a check did not detect (a weakened convention check), a cross-cutting problem whose breakage path you can show (including duplication where fixing only one side makes them disagree)
- An indirection layer, condition, or exception added in answer to a previous or earlier-stage finding: do not make it CRITICAL unless it hits the mechanical stop conditions and the four kinds above. When the structure stays, show in the recommendation a design addition (the judgment of why this indirection, condition, or exception is allowed).

**WARNING** (fixing recommended)
The list below is examples of findings that hit neither the mechanical stop conditions nor the four CRITICAL kinds, and when one hits them, CRITICAL wins.
- A scenario with no matching test, or a test that does not verify the expected result (the behaviour itself is right)
- An out-of-spec change that does not alter behaviour, an unstated added dependency
- A departure from a design decision whose behavioural problem you cannot show (including a planned seam that was not implemented)
- A problem in an edge case the spec does not state
- A seam whose price is not realized, new duplication, a copy of convention text, a `should` convention violation
- A stale statement in design, tasks, proposal, or `intent.md`, a reference to a name that does not exist, a contradiction (write the fix target as `Documents only`). These documents are not synced into this specification, so do not make them SPEC

**SUGGESTION**
- Improvements other than the above

**SPEC** (problems to fix on the artifact side)
Make only the following SPEC.
- Contradictions, gaps, and ambiguity in the delta specs inside the change (under `openspec/changes/<change>/specs/`)
- A place where the implementation is more sound and the spec should be revised
- A seam with no Decision in the design, a seam whose shape differs from its Decision
- A check's gap that failed to detect a `must` convention violation

Decide how to fix a SPEC with the `Deciding Rules` too. A SPEC a rule decided is `decided` and goes into the fix instructions. Only a SPEC the rules cannot decide and that falls in the cases where the user is asked is `needs user decision`.

**Findings Not Counted** (not counted in the verdict or the archive decision)
- List only findings that ask for a feature or guarantee the scope baseline cannot reach (next candidates) and findings that only happen in a rare configuration. Keep in-scope findings out of this column and in the ordinary findings at their own severity. The reverification mode's `Out of reverification scope` and the "Pre-existing mismatch" and "Workflow work" below are placement reasons separate from the scope baseline, so even an in-scope finding goes into this column.
- Give the item the severity it would otherwise carry as "reference", and write as the placement reason one of Next candidates, Rare composition, Pre-existing mismatch, Workflow work on the same line. In reverification mode, `Out of reverification scope` is a reason too. Write the column's state even at 0 items.
- A finding that hits both this column's condition and the mechanical stop conditions or the four CRITICAL kinds counts as CRITICAL (the stop condition wins). A pre-existing mismatch counts as CRITICAL only when it hits a mechanical stop condition. B-0 to B-7 refer to this precedence only; do not write an exception per viewpoint.

**Pre-existing mismatch** (one placement reason of Findings Not Counted)
- A finding that confirms all three of the following goes into this column under the placement reason `Pre-existing mismatch` and is shown as a candidate for later.
  1. The sentence of the delta spec in question is the same as the sentence of the main specification (`openspec/specs/<capability>/spec.md`).
  2. The code of that path behaves as it did at the base (confirm with `git diff <base commit> -- <path>` and `git show <base commit>:<path>`).
  3. The change touches neither that sentence nor that code.
- A finding that cannot confirm even one of them, and a finding where the change touches that sentence or that code, count in the verdict as usual.
- Do not count it in the verdict even when it hits the four CRITICAL kinds. Count it as CRITICAL only when it hits a mechanical stop condition (a test failure, for example).
- Give the item's reason the three pieces of evidence (the main-spec and delta-spec lines, the base path, whether there is a diff).

**Workflow work** (one placement reason of Findings Not Counted)
- An unfinished task whose completion condition is one of the following is not counted in the stop condition's "unfinished tasks"; put it in this column under the placement reason `Workflow work`.
  - running this deep verification itself
  - archive, sync, or syncing into this specification
- You may set it aside only when the task's own text names this skill (`sprt-opsx-verify-deep`), deep verify, archive, or sync. All other unfinished tasks go to the "Unrunnable remaining checks" judgement below; an unfinished task that does not satisfy a〜c stays CRITICAL as before.
- Give the item's reason the task's text and the word it names.

**`[needs confirmation]`**
- Attach it to a finding that lacks evidence. Do not lower the severity.
- State alongside the check needed to settle it (the test to run, the files to read, the question to ask the user).
- A CRITICAL marked `[needs confirmation]` also counts as CRITICAL in the verdict.

**Unrunnable remaining checks** (a `Documents only` WARNING alongside the `Workflow work` exception)
- Set aside ordinary completed tasks and the tasks matching "Workflow work" above first. For each remaining unfinished task, report a `Documents only` WARNING — neither CRITICAL nor unverified — when all of a〜c hold, whatever its checkbox is (`[ ]` or `[x]`).
  - a. The implementation is found, and the behaviour of the related delta specs' requirements and scenarios is confirmed in B-2 and B-3.
  - b. What remains is only checks that this environment cannot execute, shown by this run's commands and their results, or by the task's wording that it waits for a later stage. Merely being unexecuted, or saying another environment is needed, does not satisfy b.
  - c. It is not a check of `openspec validate <change> --strict`, the whole test suite, or a `must` convention.
- If any of a〜c is not satisfied, keep the task CRITICAL as before and do not prefer the WARNING.
- Fix direction is one: move that check without checkboxes under `## Workflow follow-up` at the end of `tasks.md`, writing both what was confirmed and what remains unconfirmed; when the whole task is only that check, move the line itself. Never instruct executing that check in `Fix Instructions`.
- Apply the same a〜c severity judgement when re-judging previous findings in reverification mode, without changing the `Reverification Mode` counting range or step 6's `Out of reverification scope` rule.
- When `intent.md` or `design.md` states the same check, treat it the same way: do not change `intent.md` and do not ask the user; a stale statement in design is corrected by the same `Documents only` WARNING.
- Examples: task 3.1's five live observations on a `SKILL.md` body change when the body states the rule, B-2 and B-3 confirm it, and this run's command shows the observation tool is missing; task 2.2's new rootless Podman measurement when `command -v podman` exits 1 in this run and the implementation and diff-spec behaviour are already confirmed.

## Verdict

- **FAIL**: at least one CRITICAL, or at least one `decided` SPEC
- **BLOCKED**: at least one `needs user decision` SPEC (it may stand beside FAIL)
- **UNVERIFIED**: at least one unverified (it may stand beside FAIL or BLOCKED)
- **PASS WITH WARNINGS**: no CRITICAL, SPEC, or unverified, and there are WARNINGs
- **PASS**: none of these

Only PASS and PASS WITH WARNINGS may go to archive. While an unverified item remains, use neither. Treat verify1's "Ready for archive" as a reference.

Do not count the `Findings Not Counted` items in the CRITICAL, SPEC, and WARNING totals. In reverification mode count only the range listed under "Reverification Mode", and the overall verdict comes from this run's totals.

Before handing down a verdict you must have run B-0's `openspec validate <change> --strict`. A verdict made without it cannot archive.

## Output Format

Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).

```markdown
## Deep Verification Report: <change-name>

- Verification target: <base commit>..<HEAD commit> (uncommitted changes: yes / no)
- Test command: <command>
- strict validation: `openspec validate <change> --strict` (success / failure)
- Convention registry: <path / None> (changes since the base: yes / no)
- verify1 report: <path / None>
- Mode: normal / reverification (previous report: <path>)

### Verdict
<FAIL / BLOCKED / UNVERIFIED / PASS WITH WARNINGS / PASS (FAIL, BLOCKED, and UNVERIFIED may stand together)>

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success / failure / unverified |
| test | success X / failure Y (for one supplied by a log, add the count and the fingerprint) |
| convention check | success X / failure Y (write "skipped" when there is no registry) |
| unverified | U items (`None` at 0) |
| requirements | as intended M / of N |
| scenarios | behaviour confirmed P / of Q, tests substantive R / of Q (for a scenario the implementation realizes as model instructions, count the body's rule into the behaviour confirmation; a live observation on the real system is optional) |
| out-of-spec changes | behaviour changed A / none B |
| seams | added N (with Decision M / without K), price unrealized J |
| duplication | new duplication D |
| tasks | completed X / of Y |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | … | boundary / abstract type / extension point / external dependency / fork-source change | `path/to/file.ts:12` | heading name or "None" | … or "None" | finding ID or "None" |

(When no seam was added, "None")

### Findings

#### CRITICAL
- **[C-1] <summary>**
  - Location: `path/to/file.ts:123`
  - Evidence: <the code's behaviour, the test's output, the requirement or scenario name in question, the convention ID, the seam's N number>
  - Unmet condition: <which comparison, state, or premise is missing, in one sentence>
  - Fix target: Implementation / spec
  - Recommendation: <the one smallest fix that meets the unmet condition; where a rule decided it, add the rule number>
  - Needs confirmation: <only when applicable; the check needed to settle it>

#### WARNING
(same form, IDs W-1, W-2, ...; "Unmet condition" is a CRITICAL-only field; the fix target is Implementation / spec / Documents only)

#### SPEC
(same form, IDs S-1, S-2, ...; after the recommendation write `Ruling: decided / needs user decision`. For a `needs user decision` one, write the question and the options instead of the recommendation.)
For a SPEC about a seam, decide by rule 4 whether to keep it or remove it, and write that work in the recommendation.

#### SUGGESTION
(same form, IDs G-1, G-2, ...)

### Findings Not Counted
List only findings that ask for a feature or guarantee the scope baseline cannot reach (next candidates) and findings that only happen in a rare configuration. Do not list in-scope findings (the exception is when you add the placement reason `Pre-existing mismatch`, `Workflow work`, or `Out of reverification scope`). When there are none, say so.
- **[X-1] <summary>** (reference: <the severity it would otherwise carry> / reason: one of Next candidates, Rare composition, Pre-existing mismatch, Workflow work, Out of reverification scope)
  - Location: `path/to/file.ts:123`
  - Reason: <whether it is unreachable from any baseline item, happens only in a rare configuration, the three pieces of evidence of a pre-existing mismatch, the workflow task's text and named word, or a new finding on a place unchanged since the previous>

### Unverified Items
Write the verifications the environment refused. When there are none, say so.
- **[U-1] <suite or case>**
  - Reason: <what refused it (a guard, a missing executable, and the like)>
  - Needs: <an environment that can run it, or a `suite-run.log` whose fingerprint matches>

### Intent Comparison
Write the diff's comparison result only when `intent.md` exists. Otherwise write "no intent.md".
- traceable / next candidate / out of scope
- Lines: the four items' total line count and whether it exceeds the limit
  Example: behaviour change X is out of spec but the intent supports it, so keep only the existing CRITICAL. For behaviour change Y, unreachable from the intent, write it separately from the existing finding as a next-candidate WARNING.

### Comparison with verify1
(Phase C's result. When skipped, say so.)

### Failure Patterns
(A reverification-mode-only section. List only the previous CRITICALs this reverification confirmed were right, one item per line. Do not list a previous finding that was wrong, nor one specific to that change and impossible in another change. Write `None` even when nothing applies. A line is the four fields joined with ` | `: `<pattern name>`, `<stages (one or more; several are joined with `, `, as in propose, review)>`, `<one sentence to avoid it next time>`, `<previous report ID>`, and it does not write the change-name list and the date the store's row holds. A normal-mode report does not carry this section.)

### Next Steps
- FAIL: fix only the fix-instruction items with apply, and run it in reverification mode
- BLOCKED: ask the user about the `needs user decision` SPEC items. Write the answers after the pasted fix-instruction text
- UNVERIFIED: run the unverified suites in an environment that can run them, put `suite-run.log` with the fingerprint on its first line into the target change's directory, and run this skill in reverification mode
- PASS: may go to archive
- PASS WITH WARNINGS: may go to archive. After fixing the `Documents only` WARNINGs, you may go to archive without reverification

### Fix Instructions
Write the items to fix as one text you can paste straight into the apply input field. The items to fix are CRITICAL, the `decided` SPEC, and the WARNING whose fix target is `Documents only`. Do not fix the WARNINGs that change behaviour, SUGGESTION, and `Findings Not Counted`; list only their IDs under `Not Fixing`. Do not put a `needs user decision` SPEC among the items to fix; write its question and options under `Items needing a user decision`. A CRITICAL item carries a regression test that fails before the fix and passes after it. The sentence "do not make any fix, refactor, or test addition not listed below" stays, and a test written in an item is a listed addition, not covered by the prohibition. A WARNING that the test checking that CRITICAL is missing goes into the items to fix together with the CRITICAL. The test inclusion skips a documents-only fix, a scenario realized by instructions to the model, and what an automated test cannot verify; in the last case only, write the reason. When there is neither an item to fix, nor an item needing a user decision, nor an unverified check, do not make the text and say so; when only an unverified check remains, make the text with the `## When done` part that creates `suite-run.log` and records the fingerprint. Leave a section with no match out of the text. For a WARNING under "Unrunnable remaining checks", write the move to `## Workflow follow-up` with what was confirmed and what remains unconfirmed, and include the correction of the stale statement in `design.md` in the same WARNING when it states the same check; never instruct executing that check in `Fix Instructions` and never change `intent.md`.

~~~text
/skill:openspec-apply-change <change>
Of the deep verification findings, fix only the items below. Do not make any fix, refactor, or test addition not listed below. Do not change intent.md.

## Decisions
- [S-1] `path/to/spec.md:45`: <the unmet condition>. <the decided smallest fix> (rule <number>)
## Fix implementation
- [C-1] `path/to/file.ts:123`: <the unmet condition>. <the smallest fix that meets that condition> (where a rule decided it, the rule <number>)
## Fix documents
- [W-1] `path/to/design.md:12`: <the stale statement or contradiction>. <what to fix>
## Items needing a user decision
- [S-2] <question> 1. <option name>: <description> 2. <option name>: <description> (recommendation: <option name>)
- If an answer is written after this text, fix accordingly and leave an item with no answer unfixed.
## Not Fixing
- Next candidates: <the W-n, G-n, X-n IDs>
## When done
- Run `openspec validate <change> --strict` and <the test command identified in Phase A step 5>, and report per item the files changed and the result.
- When the whole test suite or a check is still unverified, run it after all other changes are finished. Expand the full fingerprint command from step B-1 at generation time, filling the change name in for `change=<change>`, and compute the Phase B-1 fingerprint before and after the run with it. Only the reads inside that computation are exempt from the git prohibition below; every other git operation, openspec archive, and openspec sync stay prohibited. Only when both fingerprints match, create `suite-run.log` in the change's directory with the fingerprint on its first line, then the command and its result.
- Do not run git operations, openspec archive, or openspec sync.
~~~
```

Attach a concrete location (`file:line`) and a concrete recommendation to every finding. Do not write a vague recommendation like "consider reviewing".

Write the recommendation and the options following the last two sentences of the `Deciding Rules`.

The smallest fix written in a CRITICAL's recommendation is the one that meets the "Unmet condition". A fix that only blocks the reproduction path leaves another path of the same defect, so write it from the condition's side.

## Saving the Report

Saving is part of verification; the verdict does not decide whether to save.

- When the `spirits_verify_report_save` tool is enabled in the session (running in spirits), save first: hand the report body to this tool as it is. The verification report on the screen is the saved body itself, shown by the mode split (in the TUI a separate block at the run's end draws, in the default folded state, a digest mechanically extracted from the saved body, and by the expand operation (Ctrl+O) the saved file's full text. Only when the body holds neither the verdict section nor the findings section does it make no digest, and that block stays the full text. The tool-result line itself is the host's default preview of the first 10 lines, and the remaining lines are seen by the expand operation. RPC and JSON carry the full text and the saved path in the tool-result event, and print only saves without changing the shape of stdout). The report's full text is not re-output to the screen before or after the save. The destination and file name are decided by the product (the report is created as a numbered new file in the verification target's change directory, and an existing file is never overwritten). When the save succeeded, report the saved path the tool returned and the verdict.
- A report with a verdict is a completed verification's report even when the verdict is FAIL, BLOCKED, or UNVERIFIED, and even when unverified items remain. Do not skip the save because tests were not run or the like. You may skip the save only when the tool refused it, and only when spirits auto-saved it at that run's end.
- spirits auto-saves a report this skill did not save at the run's end (`agent_end`) (not so in the default `/opsx-verify`). The destination is shown on the boundary that ends the run. Only when the process dies in the middle of the write does no report remain (a cut-off file does not remain). The auto-saved body is the body a save refused after failing, when there is one, otherwise the run's final answer, and the destination is shown. When the fact of an auto-save is shown, treat that verification as saved and do not hand the same body to `spirits_verify_report_save` again (nothing is overwritten, but it grows as a different file of the next number). Do not report an auto-saved verification as unsaved or unfinished.
- When the change directory does not accept the report, spirits writes it to `~/.spirits/agent/verify-reports/<change name>/` (outside the change, one directory per change) and puts that path and the reason the change side refused in the notice. Do not report that verification as unsaved, and do not rewrite or retry the save. The path you report is the one the notice showed.
- Only when neither destination cannot be written does spirits tell that the report is unsaved and why. In that case do not report saved or verification complete.
- The body reaches the screen only when the save was refused, or when it failed. When the auto-save succeeded, show nothing.
- The answer of a run that did not finish is auto-saved too **while that verification's step is still open** (the notice carries "the report of a run that was interrupted", and when it was not an interruption but did not complete, "this version is not completed", while the file's body stays the answer); the body a save refused after failing is filed whatever the step's state. Once the waiting mark below stands, an answer is saved only as a completed report. An empty answer writes nothing. The verification window has not closed, so as soon as the conversation continues you can save more from the save route, and neither the target nor the destination changes (starting another workflow closes the window).
- After a run that did not finish, spirits sets a "waiting for the continuation" mark on that verification (it is set even for an interruption with no answer). "Did not finish" is decided by the host's verdict. The set holds not only the user's interruption but also runs whose provider automatic retries ran out after Ctrl-C and that `agent_settled` does not read as interrupted, **and a run that ended on the host's error outcome is one of them whatever `agent_settled` says**. While the mark stands, the answer of the next run that does not start another workflow is auto-saved as the next number only when it is a **completed report**: a body carrying a `### Verdict` heading outside code fences. That save lowers the mark only when the host called that run completed. An answer that is not a completed report is not saved and the mark stays, so an unrelated question grows no `d-verify` file. When that run also did not finish, the mark stays under the same condition. That is how the report you completed by saying "continue" reaches the disk too. When a completed report is written, through the save route or the auto-save, and the host called that run completed, the deep verification closes: the save route is taken away from the model, the target is released, and the mark is lowered and recorded. Saving again means reopening the verification. **Neither of these spends that waiting: a save that landed in a run the host did not complete keeps the window open and raises the mark, so the continuation still reaches the change's next number, and saving an unfinished body — your own draft through the tool, or the fallback that files a body the save refused — neither lowers the mark nor uses up the finished report's own write.** The mark is lowered and recorded on an input that starts another workflow and on a tree move. **A session start discards the verification window's memory; that is not what ends the waiting, because the mark below is taken back from the session's record.** Once the verification has closed on its completed version, a later run's failure does not raise the mark.
- The mark is not tied to `/reload`. Any new runtime whose current branch's newest mark record is waiting takes the mark over from the session's record, whatever started the session (`/reload`, `spirits --continue`, `spirits --session`, `/resume`, `/fork`), and restores the save route and the target. A fresh session file records nothing, so a brand-new session takes nothing back. The notice is not spoken on the spot and comes out at the continuation input (a line spoken in the middle of the session start is not left on the TUI screen). That is when it says the deep verification is waiting for its continuation and that from there only a completed report will be saved. Even when the continuation's answer is auto-saved, do not hand the same body to `spirits_verify_report_save` again.
- When a save failed, the tool result carries the failure reason and the body. Tell the reason and that it is unsaved as they are, and do not report saved or verification complete at that point. Do not retry, and do not ask the model to run again just for saving (spirits saves that body at the run's end).
- When refused, report the reason and do not retry the save with the same body. On a refusal for an unpinned target the saved body is not on the screen yet, so output the report body to keep it.
- When the save was refused with the reason "the verification target is not pinned", do not guess a target and escape into another change. This skill cannot pin the target with its answer (the deep verification step closes on settle, and a later answer only closes the step), so end by telling the user to reopen with the change name as the first argument, e.g. `/skill:sprt-opsx-verify-deep <change>`.
- In environments where the save route is not enabled (a copy to pi.dev / oh-my-pi, for example), end by outputting the body as before. Do not treat the verification as failed.
- Use only this save route for writing. Do not write the report with a file-writing tool or a redirect, and do not change the verification target's files (the read-only exception is creating the new report only).
