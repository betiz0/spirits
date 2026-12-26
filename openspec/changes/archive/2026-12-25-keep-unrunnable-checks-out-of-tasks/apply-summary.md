# Apply summary

- Change: keep-unrunnable-checks-out-of-tasks
- Progress: 6/6

## 1. 意図スキルの本文と検証

- Completed tasks: 1.1

### Decisions
英文の規則文を 2 節で共通の文言に揃え、テストは既存ケース内で節ごとに検証した。

### Deviations from design
なし

### Interfaces for later chunks
なし

### Remaining issues
なし

## 2. レビュースキルの本文と検証

- Completed tasks: 2.1

### Decisions
D2 の英文規則は既存の用語（`Major`、`mechanical`、`Findings Not Counted`）に揃え、Existing の `Deciding Rules` は変更しなかった（両スキルで共有する規則リストの整合を保つため）。

### Deviations from design
なし

### Interfaces for later chunks
なし

### Remaining issues
なし

## 3. 深い検証スキルの本文と検証

- Completed tasks: 3.1

### Decisions
a〜c の判定は `## Severity` の `**Unrunnable remaining checks**` に集約し、B-6・機械的な停止条件・再検証モードから参照した。本文規定のみの受理は B-2・B-3・`### Totals` で同じ文言に揃えた。

### Deviations from design
なし

### Interfaces for later chunks
なし

### Remaining issues
なし

## 4. リポジトリ設定

- Completed tasks: 4.1, 4.2

### Decisions
`openspec/config.yaml` の `rules.tasks` に「検証方法は apply の run の中で実行できるものにする」を 1 行追加した。`openspec/failure-patterns.md` は対象行のみ段階に `propose` を足し、回避の文を指定文言へ置換した。差分確認と `openspec validate keep-unrunnable-checks-out-of-tasks --strict`（終了コード 0）で両タスクを検証済みとし `[x]` にした。

### Deviations from design
None

### Interfaces for later chunks
None

### Remaining issues
None

## 5. 統合検証

- Completed tasks: 5.1

### Decisions
なし

### Deviations from design
なし

### Interfaces for later chunks
なし

### Remaining issues
なし

## Changed files

- packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md
- packages/spirits/test/bundled-skills.test.ts
- openspec/changes/keep-unrunnable-checks-out-of-tasks/tasks.md
- packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md
- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md
- openspec/failure-patterns.md
- openspec/config.yaml
