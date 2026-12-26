# Apply summary

- Change: parallelize-review-viewpoints
- Progress: 12/12

## 1. 子のツール呼び出し上限の引き上げ

- Completed tasks: 1.1

### Decisions
None

### Deviations from design
None

### Interfaces for later chunks
`RLM_MAX_TOOL_CALLS = 100` (`packages/spirits/src/rlm/depth.ts`) を `spawn.ts` と `guidance.ts` が参照する。

### Remaining issues
None

## 2. parallel 引数検証と並列実行

- Completed tasks: 2.1, 2.2, 2.3

### Decisions
スロット解放時は FIFO の先頭待機者へ直接譲渡し、`activeParallel` の不変式を保った。待機中の abort は待機キューから自らを外す。

### Deviations from design
None

### Interfaces for later chunks
`RLM_MAX_PARALLEL_CHILDREN` (`packages/spirits/src/rlm/depth.ts`)、`ParsedArgs.parallel` と並列スロットプール (`packages/spirits/src/rlm/hostfn.ts`)。

### Remaining issues
None

## 3. ツール説明とドキュメントの案内

- Completed tasks: 3.1, 3.2

### Decisions
なし。

### Deviations from design
なし。

### Interfaces for later chunks
`buildRlmGuidance` (`packages/spirits/src/rlm/guidance.ts`) の案内文に `parallel: true`(読むだけの子・最大 4・5 つ目待機)、未指定時直列、上限 100 回を反映。

### Remaining issues
None

## 4. 2 つのスキル

- Completed tasks: 4.1, 4.2, 4.3

### Decisions
版番号は `sprt-opsx-review-change` を `"1.11"`、`sprt-opsx-verify-deep` を `"1.21"` に上げた。共通規則は両 SKILL.md に同一文言の `## Parallel Read-Only Viewpoints` 節として置き、分担規則は各節の下位見出しに置いた。

### Deviations from design
なし。

### Interfaces for later chunks
なし。

### Remaining issues
なし。

## 5. 全体検証

- Completed tasks: 5.1, 5.2, 5.3

### Decisions
なし。

### Deviations from design
なし。

### Interfaces for later chunks
なし。

### Remaining issues
なし。

## Changed files

- packages/spirits/src/rlm/depth.ts
- packages/spirits/test/rlm-depth.test.ts
- packages/spirits/test/rlm-spawn.test.ts
- openspec/changes/parallelize-review-viewpoints/tasks.md
- packages/spirits/src/rlm/hostfn.ts
- packages/spirits/test/rlm-hostfn.test.ts
- packages/spirits/src/rlm/guidance.ts
- packages/spirits/test/rlm-guidance.test.ts
- README.md
- README.ja.md
- README.zh.md
- README.de-CH.md
- packages/spirits/README.md
- docs/spirits-design.md
- docs/spirits-m3-rlm.md
- packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md
- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md
- packages/spirits/test/bundled-skills.test.ts
