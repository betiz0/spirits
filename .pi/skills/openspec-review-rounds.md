---
name: openspec-review-rounds
description: Two-phase review policy for OpenSpec changes - full review on the first pass, fix verification on later passes. Use when reviewing an OpenSpec change after its first review, when a review keeps producing new findings each round, or when deciding whether /opsx-apply may start after fixes.
---

# OpenSpec change review rounds

A full A1-F6 review on every fix round re-derives the same defect one level deeper and never
terminates. Split the work into two phases.

## Phase 1 - full review

Run on the first pass, and again only when the scope baseline, the design approach, or the
capability set changes.

Run the bundled `sprt-opsx-review-change` skill in full: A1-F6, `openspec validate --strict`, the
convention registry, and the existing code the artifacts name.

## Phase 2 - fix verification

Run on every later pass. Review only:

1. Each finding from the previous round: is it actually fixed, and does the fix introduce a new
   defect?
2. The artifacts the fix touched, against the scope baseline (`intent.md` when present, otherwise
   the proposal's Why and What Changes).
3. `openspec validate <name> --strict`.

Do not re-derive findings outside those areas. Anything else goes to `Findings Not Counted` as a
next candidate.

## Stop condition

Implementation may start when all of the following hold:

- Blocker count is 0.
- No unanswered `needs decision`.
- `openspec validate <name> --strict` exits 0.

Major and Minor findings do not block, and do not need to reach zero.

## Recording

Keep each round's report in the change directory (for example `review.html`), and list the
previous round's finding IDs in the next report so a closed finding cannot re-enter under new
wording.