---
name: sprt-opsx-intent
description: In a propose run, build the target change's intent.md from the original request and fix the scope basis. A planning-only skill that writes only into a newly created change and only reads for an existing change or a manual start.
disable-model-invocation: true
metadata:
  version: "1.2"
  targets: "spirits"
---

# OpenSpec Intent

## Role

In a propose run, create the target change's `intent.md` before the proposal. `intent.md` copies the original request and fixes the scope basis into the five items. Do not implement.

- Work on planning artifacts only. Do not edit implementation code, tests, or settings.
- Do not create a change. If the change directory does not exist, write nothing and report the reason.
- Write only into the change that propose created newly in that run.
- For an existing change and for a manual `/skill:sprt-opsx-intent` start, only read `intent.md` and write nothing.
- Never rewrite an existing `intent.md` in this procedure. A revision happens when the user edits the file directly, or edits it in the intent edit HTML (`intent.html`) beside `intent.md` and hands the whole text back through `/spirits-intent-apply`. After either revision, run a review or a deep verification.
- Do not ask the user questions. A scope boundary that reading the code cannot settle goes under `Open Questions`. Do not change the confirmation propose itself performs before creating a change.

Resolve relative paths in this text against the location of this `SKILL.md` as it was loaded.

## Sections and Order

Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).

`intent.md` holds exactly these five items. The original request is enclosed in a fence and placed last.

1. `## Anchor`
2. `## In and Out of Scope`
3. `## Completion Criteria`
4. `## Open Questions`
5. `## Original Request`

The original request goes last so that a heading inside it cannot break the structure of the other items.

### Original Request

The model copies the text the user sent as the request. Exact equality is not guaranteed. For an input that is only a change name, write the change name and state that there is no request text. When the original request cannot be referenced (including a text lost to conversation compaction), do not fill the section by guessing; state in this section that it cannot be referenced. For attachments, write only whether there were any and never store their content. Redacting secrets is out of scope and the decision is left to the user.

Enclose the original request in a fence longer than the longest run of backticks inside it.

### Anchor

Write the short sentences that decide the scope, each traceable from the original request. Number them so proposal change items can reference them.

### In and Out of Scope

Write the in-scope work as bullet points, traceable from the original request. Put under `Out of scope` the scope the request excludes explicitly, the existing behaviour that stays unchanged, and the features this change does not handle. `Out of scope` takes precedence over the Anchor, `In scope`, and Completion Criteria.
Do not put a check that the apply run cannot execute into `In scope`. Such a check needs another host, a new container or VM, a real browser, a person's action, or the result of a later stage (review, deep verification, archive, release). A check that repository commands or scripts can set up inside the apply run, or that the artifacts say can be executed, is not excluded. Write only checks executable inside the apply run. The only exception is a check the original request explicitly asks for.

### Completion Criteria

Write what an outside observer can see. Every item must be checkable by a command, a test name, or an observable result inside the apply run. Do not put a check that the apply run cannot execute into `Completion Criteria`: a check needing another host, a new container or VM, a real browser, a person's action, or the result of a later stage (review, deep verification, archive, release). The only exception is a check the original request explicitly asks for.

### Open Questions

Write out the scope boundaries that reading the code cannot settle. Do not answer them. The decision is left to the user.

## Line Limit

The count is the total number of body lines of the four items other than `## Original Request`, excluding heading lines and blank lines, and the limit is 60 lines.

Lines of the Original Request section are not counted. When the intent is over the limit, the review and the deep verification report it.
