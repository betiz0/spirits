---
name: sprt-opsx-apply
description: The apply that /spirits-apply starts once per chunk. Implements exactly one task group of the named OpenSpec change. The change's documents, the project context, the earlier chunks' summaries, and the extra instructions are already in the system prompt, so read only the code you need, check only the tasks whose verification passed, and end with the summary headings and the report lines.
license: MIT
compatibility: Requires the openspec CLI (@fission-ai/openspec) and shell access. Expects to be started by `/spirits-apply`, whose `spirits_apply` section spirits adds to the system prompt at before_agent_start. Where that section is missing, read the change's files yourself.
metadata:
  version: "1.1"
  targets: "spirits"
disable-model-invocation: true
---

# OpenSpec Chunked Apply

Implement one task group of an OpenSpec change.

## Scope

Each time `/spirits-apply` starts you, you get **one chunk**: a single `## N.` group of `tasks.md`. Its task lines follow the launch line.

- Work only on the change named in the launch line and on the group listed there. Do not implement, check, or uncheck tasks of any other group.
- The project context, the change's documents (`intent.md`, `proposal.md`, `design.md`, `specs/`), the summaries of earlier chunks, and the extra instructions are already in the system prompt. Read that section first. You may reopen a file when you need to.
- Read only the code you need. Surveying the whole repository uses up the chunk's budget.
- `intent.md` is the baseline for scope. If the section has no `intent.md`, use the scope stated in the proposal.
- Apply the facts, conventions, and constraints in the project context while implementing. If it conflicts with an explicit user instruction, follow the instruction and report the conflict under `### Remaining issues`. Do not copy the project context into code or documents.

## Steps

1. Read the task lines of this group. The label (a number such as `5.5`) is the task's name.
2. Implement the tasks one at a time. Keep changes minimal and focused on the task, and follow the style of the existing code.
3. When a task states how to verify it, run that verification: test commands, type checks, or actually running the behavior. Produce evidence that the task is done.
4. Change a task to `- [x]` in `tasks.md` **only when its verification passed** and its specified behavior is fully implemented. Leave it `- [ ]` when you only believe it works, when it is partly done or deferred, or when it belongs to another group.
5. Do not add dependencies, change repository settings, or do release work unless a task says so.

## When to stop a task

Do not guess, and do not absorb the problem silently. Stop the task when:

- The task is unclear, or the change's documents contradict each other or the project context about it.
- Implementation shows that the design does not work as written.
- The task needs work beyond what the specs and tasks describe.
- You are tempted to drop, narrow, defer, or make an exception to specified behavior to make it fit.
- It depends on a task that is not finished yet, or an error or blocker keeps you from continuing.

To stop a task, leave its box as `- [ ]` and write a report line for it (see Report lines). Say what you need from the user, such as the added scope to approve or the document to update. Continue with the tasks of this group that do not depend on it, then end the run. The user answers in the conversation.

A choice that the documents leave open and that changes neither the specified behavior nor the scope is yours to make. Make it and record it under `### Decisions`.

## Final message

End the run with a message that has these headings in this order. Keep a heading that has nothing under it and write "None" there.

```
### Decisions
### Deviations from design
### Interfaces for later chunks
### Remaining issues
```

- Keep the headings exactly as shown. Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).
- Keep the text under each heading short, within about 320 characters; anything longer is cut off. Put long explanations in a file and leave only the conclusion here.
- Under "Deviations from design", list only deviations that keep the specified behavior and the scope. Anything else is a reason to stop the task.
- Under "Interfaces for later chunks", name the new functions, types, and file paths.

## Report lines

For each unfinished task, write one line under the headings in **one of these two forms**. No other form is read.

```
5.5 BLOCKED ON 6.3
5.5 BLOCKED <reason in one sentence>
```

- Start the line with the task label, with no list marker, followed by `BLOCKED` in capitals. `ON` and another task label mean "cannot continue until that task is finished". Anything else is the reason the task stopped.
- Write no report line when every task is finished, and none for a finished task.
- A report line never counts as completion. Only the boxes in `tasks.md` decide that.
