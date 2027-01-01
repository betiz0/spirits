# Tasks

## 1. レビュースキルの本文と検証

待つグループ: なし

- [x] 1.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` の D6 に順序の 3 つの確認と修正の方向を書き、`## Review Phases` の Phase 2 に tasks.md 全体へ D6 を当て直す規定を足す。検証: `packages/spirits/test/bundled-skills.test.ts` に D6 と Phase 2 の規定を確かめるケース `sprt-opsx-review-change keeps tasks in dependency order` を足し、`cd packages/spirits && bun test test/bundled-skills.test.ts` が成功する。
- [x] 1.2 同じ SKILL.md の `## Fix Instructions` に、項目へ置き場所を書く規定と、文に必ず入れる `## Task order` を足し、`metadata.version` を `1.12` に上げる。検証: 1.1 のケースに修正指示の確認を足し、版の固定を `1.12` に変えて、`cd packages/spirits && bun test test/bundled-skills.test.ts` が成功する。

## 2. 全体の検証

待つグループ: 1

- [x] 2.1 `bun run check`、`bun run test:fast`、`openspec validate keep-task-order-in-review --strict` を実行する。検証: 3 つとも終了コードが 0 になる。
