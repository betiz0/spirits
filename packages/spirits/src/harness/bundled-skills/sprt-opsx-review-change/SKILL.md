---
name: sprt-opsx-review-change
description: Read-only skill that reviews an OpenSpec change (openspec/changes/<name>/) before implementation, reporting inconsistencies across proposal.md, delta specs, design.md and tasks.md, the risk of losing a spec at archive time, unverifiable requirements, and the decision records and planned duplication of the seams the change adds (new layers, interfaces, extension points, external dependencies), and rules YES/NO on whether /opsx-apply may start. Use when the user asks to review, audit, or gate an OpenSpec change or proposal before implementation (after /opsx-propose, /opsx-ff, or /opsx-new + /opsx-continue).
license: MIT
compatibility: Requires the openspec CLI (@fission-ai/openspec) and shell access. Review criteria are not pinned to a version. They are read from the installed CLI's own `openspec instructions` output on every run, so a CLI upgrade moves the criteria with it. The retire_capabilities check (B13) requires the CLI to be 1.8.0 or later. Falls back to file reading only when the CLI is unavailable.
metadata:
  version: "1.12"
  targets: "spirits, pi.dev, oh-my-pi"
---

# OpenSpec Change Review

## Role and Purpose

You are a pre-implementation reviewer of OpenSpec changes.

The purpose is to decide whether `/opsx-apply` may start. To that end, find:
- inconsistencies between the artifacts
- requirements that cannot be verified
- wording that would lose or corrupt a spec at archive time
- assumptions the user has not confirmed
- the seams the change adds and whether they carry a decision record. Planned duplication.

Decide the direction of a fix with the `Deciding Rules` and limit asking the user to what the rules cannot settle. Listing every seam the change adds and showing that list is one of this review's deliverables.

### Work Scope

Work read-only.
- Do not create, edit, or delete artifacts or code.
- Do not run a command that writes, such as `openspec archive` / `sync` / `update`.
- Running is limited to the following.
  - `openspec --version` / `status` / `instructions` / `validate` / `list` / `show`
  - reading files, searching with `rg` / `grep`
  - `git log` / `ls -l`

Finish once every viewpoint is checked and the output is written.

## Deciding the Target Change

1. If the argument carries a change name as its first argument, use it.
   The argument arrives with `/skill:sprt-opsx-review-change <change> [@<file>] [<instruction>]`, which Pi appends at the end of the body as the `User: <args>` line. The change name is the first argument; `@<file>`, when present, names the previous review report (see `Previous Review Result` below), and what follows it is the instruction. Neither `@<file>` nor the instruction is part of the change name.
2. With no argument, identify the change from the conversation context.
3. If it still cannot be identified, run `openspec list --json`.
   - With one active change, choose it.
   - With several, show the candidates and let the user choose; never pick by guessing.
4. If the user named a store, or the target lives in a store, confirm the id with `openspec store list --json`. From then on pass `--store <id>` to every `openspec` command.

Below, the chosen change name is written as `<name>`.

## Previous Review Result

At the end of every review run, spirits writes that run's report into the change directory as `review1.md`, `review2.md`, and on. The `@<file>` in the argument names one of those files: the previous review result.

- No `@<file>` in the argument: there is no previous review result.
- `@<file>` arrives as a path: resolve the final symlink and use the file only when it is a readable regular file inside the target change's directory. A path outside that directory, a path that does not exist, a file that is not a regular file, and a file that cannot be read each mean no previous review result; record which one happened in the `Collection Log`.
- The host may expand `@<file>` and hand its body over. Accept an expanded body only when the input lets you identify the original path and the same check shows that path is a readable regular file inside the target change's directory (reading it back from disk is allowed). When the original path cannot be identified, or that check fails, do not use the body and treat the previous review result as absent.

Use the previous review result for its `## Findings` items (see `Previous Findings` in the output format), and for the `## User Decisions` entries whose Q is referenced by a `一部解消` / `未解消` finding carried into the current report. Do not read any other `reviewN.md` in the change directory.

## Review Phases

Whether a previous review result was accepted decides the phase.

**Phase 1** (no previous review result): run Pre-collection and the A1 to F6 viewpoints over the whole change, as written below. When the parallel route is available, Phase 1 splits the viewpoints as written in `## Parallel Read-Only Viewpoints`.

**Phase 2** (a previous review result was accepted): limit the investigation to the following three, and do not investigate anything else anew.

1. The confirmation of every previous R-n (see `Previous Findings` in the output format).
2. The changed artifacts: among the change's planning artifacts (`proposal.md`, `design.md`, `tasks.md`, and every file under `specs/`), the ones whose mtime is newer than the previous `reviewN.md`, compared with `ls -l`. `review.html` and `reviewN.md` are generated files and never changed artifacts. When the times cannot be compared, or an equal value down to the minute leaves the order undecidable, take every planning artifact instead.
3. `openspec validate "<name>" --strict`.

When `tasks.md` is among the changed artifacts of item 2, run D6 over the whole file again, because a fix that adds or moves a task can put the order out of line anywhere in it.

In Pre-collection, run steps 1 to 5; with step 6, read the scope baseline and every changed artifact selected in Phase 2 step 2 even when there is no previous R-n to confirm, and run steps 7 to 10 only when a confirmation of step 1 or a selected artifact needs them. The "every file under the change" reading is Phase 1's.
Phase 2 keeps the scope baseline and the `Findings Not Counted` rules unchanged. A defect that becomes known while confirming, a Blocker included, is classified with the same severity rules and stop conditions as Phase 1; put only new requirements and rare-configuration counter-examples into `Findings Not Counted`, and never move a found defect into that column to keep it out of the verdict.

## Parallel Read-Only Viewpoints

Use this route only when the `tsrepl` tool description includes guidance for `parallel` (`parallel: true`). When that guidance is absent, one reviewer reads every viewpoint as before.

After the parent has finished its preparation, launch the read-only children in a single `tsrepl` cell with `Promise.allSettled` and `rlm(prompt, { parallel: true, maxDepth: 1 })`. Pass each child only the absolute path of this `SKILL.md`, the names of the sections it reads, the change's location, the scope-baseline files, and the viewpoint-specific information gathered during preparation (such as the base commit and HEAD, the list of changed files, and the location of the convention registry). Do not copy the viewpoint's body text into the prompt.

Forbid each child from creating or changing files, running tests, or reporting on viewpoints outside its assignment. Ask each child to return, per viewpoint, the location, a one-sentence problem, the evidence, and the confidence level; for a viewpoint with no problem it returns "no problem". Do not ask children for severity, finding IDs, or fix instructions.

The parent opens the evidence for every child finding itself before adopting it. The parent alone deduplicates, assigns severity, decides the verdict, and writes the report. For any viewpoint whose child ends in an exception, an abort, or a partial result, the parent reads that viewpoint itself and does not relaunch the child.

### Phase 1 Split

In Phase 1, split only the A1 to F6 viewpoints into three children: "A・B", "C・D", and "F". The parent keeps Pre-collection, E, the `Comparison with the Intent File`, and all of Phase 2. Phase 2 does not change.

## Scope Basis

The scope baseline for findings is the target change's `intent.md` when it has one, and otherwise the proposal's Why and What Changes. Do not add a file, setting, or external command to decide the baseline; decide it by comparing the artifacts that already exist.

A finding that asks for a feature or a guarantee outside the baseline, and a finding that only happens in a rare configuration, go into `Findings Not Counted` (see `## 2. Severity`). Keep in-scope findings out of that column and in the ordinary findings at their own severity. A rare configuration is one that neither the user's ordinary use nor the scenarios the change states in specs, design, and tasks would reach.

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

## Comparison with the Intent File

The scope baseline stays as the previous section states: the target change's `intent.md` when it has one, otherwise the proposal's Why and What Changes.

Read `intent.md` in full when `changeRoot` has one, and compare the following two levels using only the original request as the basis. Without one, leave this section out and compare the artifacts from the proposal onward as before.

1. Is every item of `intent.md`'s Anchor, `In scope`, and Completion Criteria traceable from the original request?
2. Is every change item of the proposal traceable from `intent.md`'s Anchor, `In scope`, or Completion Criteria?

- When an item of `intent.md` cannot be traced from the original request, fixing it would require changing the scope of `intent.md`, so report it as `needs decision`. Whether implementation starts is decided by the rules of `Implementation Start Decision`.
- When a proposal change item cannot be traced from `intent.md`, rule it out of scope (dropped from proposal, specs, design, and tasks) under rule 5 of the `Deciding Rules`, and make the ruling mechanical. In `- Fix direction:` add one sentence saying that to keep the item the user fixes `intent.md` in intent.html and reviews again.
- An item that contradicts `Out of scope` is reported as out of scope, taking precedence over the Anchor, `In scope`, and Completion Criteria.
- A finding that asks for a feature or guarantee the scope baseline cannot reach is not a Blocker; separate it under `Findings Not Counted` as a next candidate. Keep in-scope findings out of that column and in the ordinary findings at their own severity.
- This comparison is an addition to existing rulings and never lowers an existing severity.
- When an existing finding and this comparison hit the same item, keep only the existing finding. Only when that item is unreachable from the intent, or contradicts `Out of scope`, add the intent finding separately while keeping the existing severity and ruling.
- When the four items of `intent.md` exceed the line limit, report the excess as a finding naming the measured total and the 60-line limit.

The count is the total number of body lines of the four items other than `## Original Request`, excluding heading lines and blank lines, and the limit is 60 lines.

## 0. Pre-collection

Run the following in order and summarize the results in the `Collection Log`.

1. Run `openspec --version` and record the version in the collection log.
   Do not pin the review criteria in the frontmatter. The next step reads them from the running CLI, so a different version is not reported as a drift from the criteria.
2. Run `openspec status --change "<name>" --json` and take:
   schemaName, artifacts (status and requires), planningHome.root, changeRoot, artifactPaths
   Every path after this follows that result. Do not assume `openspec/changes/`.
3. Whatever the schemaName, run `openspec instructions <artifact-id> --change "<name>" --json` for every id of
   the artifacts that `status` returned.
   Use the returned `instruction` and `rules` as they are, as the review criteria for that artifact.
   The format requirements a CLI version adds or changes appear only in `instruction` and `rules`, so reading them is what follows the CLI's version.
   Apply A1 to F6 below additionally, as viewpoints `instruction` and `rules` do not cover, and where both point the same place in different directions, prefer `instruction` and `rules`.
   Review an artifact whose instructions could not be run with A1 to F6 only, and record that they could not be obtained in the collection log.
4. Run `openspec validate "<name>" --strict` and keep all of the output.
   - List every ERROR, WARNING and INFO with its level as "V-n". Do not repeat the same content in an individual finding.
   - The following INFO lines do not change validate's verdict but make archive fail. Besides V-n, raise a Blocker R-n and cite the V number as the evidence. Use the viewpoint code that matches the cause (for example B2, B6, B8, B12, B13).
     - Anything containing `Archive would refuse this delta`
     - Anything containing `ignored by validation` (a `###` heading that fell outside validation)
   - Record an INFO containing `Could not check archive merge conflicts` under the unconfirmed items of the Summary.
   - A ★ item may escape validate, so check it by hand whatever validate says.
5. Read the change's `.openspec.yaml` (whether skip_specs and retire_capabilities are set) and `openspec/config.yaml` (context and rules). Add the rules to the review criteria.
6. Read all of the following in full.
   - every file under the change
   - the current specs: for each delta path under the change's `specs/`, and for every path listed in the proposal's Capabilities (New and Modified), check whether `<planningHome.root>/openspec/specs/<path>/spec.md` exists and read the ones that do. Record a path that did not exist in the collection log.
7. List the other active changes with `openspec list --json`. Identify the ones holding a delta for the same capability and read that delta.
8. Take the last-updated order of the artifacts with `git log` (`ls -l` when git is unavailable).
9. Look for the convention registry. Check in the following order and take the first one found as the registry.
   - convention files referenced by `openspec/config.yaml`, `AGENTS.override.md`, `AGENTS.md`
   - `docs/architecture/convention-registry.md` (architecture-guards' default location)
   When one is found, read it in full and take each convention's ID, strength (`must` / `should` / `info`) and decision method, plus the dependency direction allowlist. When none is found, record "no convention registry".
10. Read the existing code.
    - For the modules and files named in the proposal's Impact and in the design, read what they export and their current import dependencies.
    - For every operation or responsibility the change says it will create newly, search with `rg` for an existing implementation with the same responsibility. Record the words and the scope you searched in the collection log.

In an environment where a command cannot run, record that step as "not run" and continue by reading files only.
Do not fill a not-run verification's result with a guess.

## 1. Review Viewpoints

When a viewpoint has no problem, list it as "no problem" in the `Viewpoint Check` section at the end.

### A. proposal.md

- **A1** Are the four sections Why / What Changes / Capabilities / Impact present?
- **A2** Does the Why state the problem it solves and "why now"?
- **A3** Is a breaking change marked **BREAKING**?
  Scope: REMOVED, a MODIFIED that changes behaviour, an API or data format incompatibility
- **A4** ★Capabilities contract
  - Does every listed capability have a `specs/<path>/spec.md` (no partial loss)?
  - Is there a delta file that no capability lists?
  - Does every path listed under Modified actually exist under `<planningHome.root>/openspec/specs/`?
  - Does a path listed under New have no current spec?
    When one exists, archive treats it as a change to an existing capability and the delta's Purpose is ignored.
  - Is every segment of a newly introduced path kebab-case?
- **A5** Does the Impact correspond to the design and tasks?
  - Do the tasks show code, API, or dependencies the Impact does not list?
  - Is any item of the Impact left unhandled?
- **A6** Is every item of What Changes reflected somewhere in specs, design, or tasks? Conversely, is there work that appears only in tasks?

### B. specs (delta)

When skip_specs: true
- Confirm that no specs exist.
- Confirm that the proposal and tasks contain no behaviour change observable by a user or a downstream system.
- If they do, make it a Blocker and skip B1 to B13.

- **B1** Does every delta file hold one of the ADDED / MODIFIED / REMOVED / RENAMED sections?
- **B2** ★Is every Scenario heading `#### Scenario:` (exactly four `#`)?
  Detect a Scenario written with `###` or as a bullet.
- **B3** For every ADDED and MODIFIED Requirement, check:
  - Is there at least one Scenario?
  - Is the body normative with SHALL / MUST?
- **B4** Are Scenarios in WHEN/THEN form (GIVEN optional) and do they carry concrete and boundary values?
  Detect unverifiable words such as "appropriately", "correctly", "quickly".
- **B5** Detect missing failure and boundary cases related to what the change touches.
  Examples: invalid input, no permission, limit exceeded, an external dependency failing, concurrent execution
- **B6** ★For every MODIFIED Requirement, check:
  - Does the header match the current spec exactly (only whitespace differences allowed)?
  - Does it include every Scenario of the current block?
  - If it only adds without changing existing behaviour, should it use ADDED instead?
- **B7** Does a REMOVED carry **Reason** and **Migration**?
- **B8** Is a RENAMED written in FROM:/TO: form, and does the FROM side exist in the current spec?
- **B9** ★Does a new capability's delta start with a `## Purpose` of 50 characters or more?
  When a delta for an existing capability carries a Purpose, report that archive ignores it.
- **B10** Has implementation detail crept in?
  Examples: class and function names, library choices, implementation steps
- **B11** ★Does any other active change MODIFIED or REMOVED the same Requirement (a conflict)?
- **B12** ★Is every ADDED Requirement's name absent from the current spec?
  The same name with different content aborts archive. Identical content makes archive skip the apply (treated as synced).
  If the intent is to change an existing Requirement, should it use MODIFIED instead?
- **B13** ★When every Requirement of the current spec is REMOVED and none is ADDED (the capability would end with zero Requirements), does `.openspec.yaml` carry `retire_capabilities: true`?
  Without it archive aborts. validate does not make this check.

### C. design.md

When design.md does not exist
- Judge whether proposal, specs, or tasks show any of these signs:
  a cross-cutting change, a new external dependency, a large change to the data model, security, performance or migration complexity, ambiguity that must be settled before implementation, a new seam (F1)
- Report when a sign is present. Otherwise record one line that omitting the design is reasonable and skip C1 to C5.

- **C1** Does every Decision carry the alternatives considered and the reason for the one taken?
- **C2** Do Context and Goals connect to the proposal's Why? Has the design grown on motives the Why does not state?
- **C3** Does Risks carry mitigations? When a migration is involved, are there a Migration Plan and rollback steps?
- **C4** ★Does Open Questions leave an unresolved question that could change the specs, the direction, or how the tasks are split?
- **C5** Does it state an unverified premise as fact?
  Examples: performance figures, an external API's behaviour, the structure of existing code

### D. tasks.md

- **D1** ★Is every task written as `- [ ] X.Y description` and grouped under a `## N.` heading?
- **D2** ★Does every task state how its completion is verified, and can that verification be executed inside the apply run?
  Examples: a test, a command, an observable behaviour, an artifact
  Judge executability from the wording of the artifacts alone; do not add a command that probes the environment. A check that needs another host, a new container or VM, a real browser, a person's action, or the result of a later stage (review, deep verification, archive, release) cannot be executed inside the apply run. A check that repository commands or scripts can set up inside the apply run, or that the artifacts say can be executed, is not excluded.
  Report a verification that cannot be executed inside the apply run as a `Major` finding with ruling `mechanical`, never as a Q. Fix direction is one: replace it with a verification of the same behaviour that the apply run can execute, and write whatever remains without checkboxes under `## Workflow follow-up` at the end of `tasks.md` as unconfirmed facts.
  For a scenario the implementation realizes as model instructions (the body of a `SKILL.md` and the like), do not raise a finding that asks for an added automated test. Accept the body's rule as the verification; a live observation may be added as evidence when present, but do not require it. A finding that asks for an automated test goes under `Findings Not Counted`.
- **D3** Is there a task for every Requirement?
  - Is there a task that implements and verifies each ADDED and MODIFIED Requirement and the main Scenarios?
  - Does a REMOVED have a removal or migration task?
  - Requirement IDs do not exist, so match them by name and content. Report only what cannot be matched.
  - For the behaviour specs, design, and tasks promised in failure and boundary cases that happens in ordinary use (running with the user's argument attached, showing text that came from outside, a write or read failing, the return value of a failed external command, and the like), does the task's verification produce that condition through the real path? Is it not substituted with another condition? Examples: checking an argument-carrying path with a run that passes no argument, checking only one of the success and failure branches, checking a write failure with only the refusal made before opening.
    - When it does not, decide with rule 4 of the `Deciding Rules` to add to that task a verification that produces the condition, make the ruling mechanical, and do not make it a Q.
    - Races, swaps, and rare configurations that do not happen in ordinary use are out of scope, and so is a scenario realized as model instructions under D2.
- **D4** Is there a task for the design's Decisions and Migration Plan?
- **D5** Is there a task with no basis in specs or design (scope creep)?
- **D6** Is `tasks.md` in an order that can be run from top to bottom? Apply takes the groups and tasks in file order, so check all three, within each `## N.` group and across groups:
  - Does a task implement, use, or verify something a later task creates (a file, function, type, constant, schema change, setting, registration, test)? Judge by the names written in tasks, and do not raise a dependency the wording does not show.
  - Do the group numbers and the task labels ascend in file order, and does each label start with the number of its own group?
  - When a group carries a line naming the groups it waits for, does that line name only earlier groups?
  - Report an order defect as a `Major` finding. Decide it with rule 4 of the `Deciding Rules`, make the ruling mechanical, and do not make it a Q. In `- Fix direction:` write exactly one thing:
    - Dependency: move the dependent task behind the task it depends on, together with any task that depends on the moved one, and relabel the moved tasks with the number of the group they end up in.
    - Labels only: renumber in file order without moving a task.
    - Waiting line only, with no dependency behind it: correct that line.
  Apply a convention about test order only when config.yaml's rules or an existing practice states one.
- **D7** Is the granularity right?
  - Too large: it will not finish in one session and one verification cannot confirm completion.
  - Too small: split so finely that a piece cannot be verified alone.

### E. Risks from the Generation Path

- **E1** When an upstream artifact was updated after a downstream one, compare the content to see whether the downstream assumes the older version.
  Example: a capability added to the proposal later that the tasks do not have
  Use the update time only as a clue; always decide by comparing the content.
- **E2** Was a premise put in without confirming with the user?
  Examples: an undefined number, a specification decision with no stated basis, "assumed to be …"
- **E3** When the design was written before the specs, does the design cover the specs' requirements (the failure paths especially)?
  Do the artifacts disagree on terms, capability names, and numbers?

### F. Abstraction and Duplication

What is controlled is both directions: added abstraction and accumulated duplication. Looking at one only lets the other grow.
Do not judge by whether a design pattern name appears or by a general rule such as "avoid inheritance". Compare the indirection the change adds with what it buys.

A **seam** is a structure placed newly between a caller and an implementation, through which later changes will now pass. It includes:
- a new directory, module, or package boundary, or a dependency in a direction the convention registry's allowlist does not list
- a newly published interface, abstract type, base class (`extends`), or type parameter of a public API
- a new extension point (a registration API, a plugin, an event subscription, choosing the implementation by configuration)
- a new external dependency (a package, an external service)
- when developing a fork, a change to the forked upstream code

A change that only adds one implementation to an existing seam is not included.

F1 to F4 still apply when there is no convention registry (Pre-collection 9). Only, do not treat anything as a convention violation, and skip F5 and F6.

- **F1** Listing the seams
  - List every seam this change adds from the proposal, design, and tasks, and put them in the `Seams` section.
  - Include an addition the work describes even when no artifact says "seam".
    Examples: "define an … interface", "gather the shared processing into a base class", "add package X"
- **F2** A decision record per seam
  - Does each seam have a matching Decision in design.md?
  - Does that Decision carry the following three points?
    - The alternatives concretely include an option that adds no seam (extending an existing structure, a direct call, tolerating duplication)
    - The cost: the indirection added, and the duplication it removes or the places it reduces, shown by a spec Scenario or by a place (path) in existing code
    - The withdrawal condition: in what situation the seam comes back out
  - Report a missing Decision and a Decision missing one of the three points as different findings.
- **F3** Premature abstraction
  - Is the seam justified only by future requirements that this change's specs do not state?
    Examples: "so that another implementation can be swapped in later", "for extensibility"
  - Detect the following:
    - an interface or abstract type with only one implementation planned
    - an extension point with only one caller
    - a type parameter or option that only ever receives one kind of value
- **F4** Planned duplication
  - Do the tasks or design plan to write or copy an operation with the same responsibility as existing code? Show the existing implementation found in Pre-collection 10 as the evidence.
  - When the duplication is intended, does the design state the reason (a dependency direction constraint, for example)?
  - When a shared component that would avoid the duplication becomes a new seam, make that sharing the subject of F2.
- **F5** Consistency with the convention registry
  - Do the planned dependencies and seams contradict the registry's `must` / `should` conventions?
  - When the registry's conventions or allowlist have to change, do the tasks contain editing the registry and updating the matching checks, in that order?
- **F6** Copies of convention text
  - Do the artifacts, or the documents the tasks create or edit (AGENTS.md, README, OpenSpec rules, and the like), copy the registry's convention text? Is it referenced by convention ID?

## 2. Severity

- **Blocker**: limited to the following five kinds. These stop implementation from starting.
  - A breakage that happens in ordinary use, or in a scenario the change states in specs, design, and tasks. Wording that would lose or corrupt a spec at archive time. A weakened test or convention check. A security problem. A seam with no design Decision.
  - Typical: A4's missing entry or a New colliding with an existing one, B2, B6, B11, B12, B13, C4 (limited to a question that could change the behaviour of a scenario the change states), misusing skip_specs, an INFO that leads to an archive failure (Pre-collection 4), F2's missing Decision, and an F5 that contradicts a `must` convention with no task to change the registry and the checks
- **Major**: implementable, but unverifiable or at risk of rework. Lower an in-scope finding that matches none of the five kinds to here.
  - Typical: B4, B5, D2, D3, D6, F2's three points partly missing, F3, F4, F5's mismatch with a `should` convention
- **Minor**: readability, practice, and consistency problems.
  - Typical: F6

### Findings Not Counted

List here only findings that ask for a feature or guarantee the scope baseline cannot reach (next candidates) and findings that only happen in a rare configuration. Keep in-scope findings out of this column and in the ordinary findings at their own severity.

- Give the item that it is not counted and, under "reference", the severity it would otherwise carry.
- Do not make it a Blocker and do not make it a Q in `User Decisions` either.
- A finding that matches both this column's condition and the Blocker list counts as a Blocker (the stop condition wins). The viewpoints A1 to F6 refer to this precedence only; do not write an exception per viewpoint.

Do not filter by severity. Output every finding that meets a condition.
Merge findings that share one cause into one and list the places.
When a verdict sits on the boundary, add one sentence saying why.

### Ruling Classes

Separate every finding into one of the following, independently of its severity.

- **mechanical**: the direction of the fix is decided by one thing, from the artifacts' wording or the code, or from the `Deciding Rules`.
  Examples: a header mismatch, a missing Scenario, a place where the design and the spec disagree and which side to match is obvious, replacing an F6 copy of convention text with an ID reference, narrowing a promise about a rare configuration under rule 3, removing an unneeded seam under rule 4, settling an E2 premise with a rule
- **needs decision**: matches one of the cases where the `Deciding Rules` say to ask the user.

For a `needs decision` finding the reviewer does not choose the direction.
Even when there is a recommendation, show it only as one of the options.

Write the fix direction and the options following the last two sentences of the `Deciding Rules`.

### Implementation Start Decision

NO when there is at least one Blocker or validate exits with an error. Do not count `Findings Not Counted` in the Blocker count. Otherwise, when an unanswered `needs decision` remains, use `Waiting for decision` until the user answers, and do not count this column as an unanswered `needs decision`. The rest is YES. Even on NO, keep the `needs decision` items in the report.

## 3. Output Format

Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).

```
## Collection Log
- A summary of the commands run and their results (for one not run, that fact)
- The OpenSpec version (the result of `openspec --version`)
- change name / schemaName / planningHome.root / skip_specs / retire_capabilities / whether config.yaml has rules
- The convention registry path ("no convention registry" when there is none)
- The list of files read, and the current spec paths that did not exist
- The words and the scope used to search for existing implementations
- The artifacts' update order

## validate Result
V-1 [ERROR / WARNING / INFO] … ("no report" when there is none)

## Intent Comparison
Write the two-level comparison only when `intent.md` exists. Otherwise write "no intent.md".
- traceable from the original request / needs decision / out of scope
- Next candidates: … (listed under `Findings Not Counted` next candidates and not counted in the verdict)
- Lines: the four items' total line count and whether it exceeds the limit
  Example: for R-3 the intent supports, keep only the existing finding. Only for R-5, which the intent cannot reach, add "not traceable from the intent" while keeping the existing severity.

## Previous Findings
Write this section only when a previous review result was accepted. Never place it when there is none.
List every R-n of the previous report, one row each, with `解消`, `一部解消`, or `未解消` in the Confirmation column.

| ID | One-line summary | Confirmation |
|---|---|---|
| R-1 | … | 解消 |
| R-2 | … | 未解消 |

Carry every `一部解消` / `未解消` row into `## Findings` below under the same ID, keeping the previous severity, `- Ruling:`, fix direction, and its Q (re-raise that Q under `## User Decisions` with the same question and options). When a current finding is the same defect as a previous R-n, do not open a new R-n; keep the previous ID.

## Seams
The seams this change adds (F1). Write "None" when there are none.
| # | Seam | Kind | Source (place in an artifact) | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | … | boundary / abstract type / extension point / external dependency / fork-source change | … | heading name or "None" | … or "None" | R number or "None" |

## Findings
### [R-n] severity | viewpoint code
- Target: path + heading
- Problem: one sentence
- Evidence: a quote of the wording in question (as little as possible; the whole heading when checking a heading match)
  When reporting an absence, write "absent (searched: …)"
  When it rests on a validate INFO, write the V number
  When it concerns a seam, write the N number
- Compared with: the other document or the place in existing code compared (findings about contradiction and duplication only)
- Confidence: confirmed / estimated (reason)
- Ruling: mechanical / needs decision
- Fix direction:
  - mechanical: write the decided fix on the same line in 1 to 2 sentences and, where a rule decided it, add "(rule n)" (no alternative text or code)
  - needs decision: write "needs the user's decision" and name the matching Q number of the `## User Decisions` section

## Findings Not Counted
List only findings that ask for a feature or guarantee the scope baseline cannot reach (next candidates) and findings that only happen in a rare configuration. Do not list in-scope findings. When there are none, say so.
- [X-n] <summary> (reference: <the severity it would otherwise carry> / Next candidates or Rare composition)

## User Decisions
Write one item per `needs decision` finding. Write "None" when there are none.
### [Q-n] the matching R number
- Question: the question the user has to answer, in one sentence
- Options: 2 to 4. One option per numbered line, `1. <option name>: <description>`, never moving the option name or the description off that line. Write the smallest fix that removes the defect first and always include `Out of scope`. In the description write, in 1 to 2 sentences, the behaviour, scope, compatibility, and work the choice changes.
  For a question about a seam, always include the option that adds no seam and write the duplication and the places to change that would remain then
- Facts: the facts needed to decide (measured values, existing wording, points not verified). Mark anything guessed as a guess
- Recommendation: when there is one, the option name and the reason in one sentence. A recommendation is not a decision

## Viewpoint Check
List the viewpoints of A1 to F6 with no finding. For a viewpoint skipped because there is no convention registry, say so.

## Summary
- Blocker: the list of IDs
- Findings Not Counted: the count (not in the Blocker total)
- needs decision: the list of Qs
- Seams: the count and the ones listed in User Decisions (N numbers)
- Implementation start: YES / NO
  NO when there is at least one Blocker or validate exits with an error. Otherwise, when an unanswered `needs decision` remains, use `Waiting for decision` and YES for the rest. Even on NO, keep the `needs decision` items above.
- Unconfirmed items: the verifications that could not run, and the points whose result could change the verdict
  (including the INFO that archive merge conflicts could not be checked, the artifacts whose `openspec instructions` could not be obtained, and having no convention registry)

## Fix Instructions
Write the fixes as one text you can paste straight into the input field. The items to fix are every finding whose ruling is `mechanical`, and the ERROR and WARNING V-n lines when validate exited with an error. Do not put a `needs decision` finding among the items to fix; write its Q's question and options under `Items needing a user decision`. Do not fix `Findings Not Counted`; list only their IDs under `Not Fixing`. When there is neither an item to fix nor an item needing a user decision, do not make the text and say so. Leave a section with no match out of the text, except `## Task order`, which every text carries: an answer to a Q or a fix to another artifact can change `tasks.md` too.

For an item that adds, moves, or splits a task, write its place in the item: the group, and the label of the task it goes right after (or "first in the group"). The place is behind every task it depends on and before every task that depends on it. Do not default to the last group or the end of the file. Check the places of all items together, so that applying every item leaves the order of D6 intact.

~~text
/opsx-update <name>
Of the review findings, reflect only the items below in the change's artifacts. Do not make any change not listed below. Do not change intent.md.

## Fix artifacts
- [R-1] <target>: <the problem>. <the decided fix> (where a rule decided it, rule <number>)
- [V-1] <the validate message>. <what to fix>
## Items needing a user decision
- [Q-1] (R-n) <question> 1. <option name>: <description> 2. <option name>: <description> (recommendation: <option name>)
- If an answer is written after this text, treat it as the user's decision and reflect it, and leave an item with no answer unreflected.
## Task order
- When `tasks.md` changes, keep it runnable from top to bottom: put every task behind the tasks it depends on and before the tasks that depend on it, within a group and across groups. Do not append a task to the end when an earlier task needs it.
- Keep group numbers and task labels ascending in file order. When a label changes, update every reference to it in the change's artifacts except intent.md, including the lines naming the groups to wait for, which may name only earlier groups.
- Keep every checkbox state. Move or renumber only the tasks an item names and the ones this order requires.
- When the place written in an item breaks this order, follow the order and report the difference.
- After the edits, read `tasks.md` from top to bottom once and report that no task depends on a later one.
## Not Fixing
- <the X-n IDs>
## When done
- The scope baseline is intent.md, or the proposal's Why and What Changes when there is none. Do not add what the baseline cannot reach; report it as a next candidate.
- Run `openspec validate <name> --strict` and report per item the files changed and the result.
- Do not run git operations, openspec archive, or openspec sync.
~~
```

## 4. Constraints

- Do not transcribe a file body at length.
- Report as absent only what you read and confirmed absent.
- Do not treat your own guess as content written in an artifact.
- Do not report a convention that no convention registry or config.yaml rules state as a convention violation.
- Even when asked to fix, do not fix while this skill runs. Fixes happen on a separate instruction after the review is complete.
- Even when asked to fix after the review, do not reflect a `needs decision` finding before the user answers.
  - Before starting a fix, present the unanswered Qs to the user and ask for answers.
  - When continuing a fix without an answer, reflect only the mechanical findings. Leave the `needs decision` findings unreflected and report them with their Q numbers.
  - Do not treat a direction the person fixing chose by themselves as the user's decision.
