# Proposal

## Why

`sprt-opsx-review-change` のレビュー結果は terminal text で、skill は読み取り専用なので前回の指摘をファイルから読めない。修正ラウンドごとに同じ指摘を再導出するため、前回指摘の解消確認が取れない。前回結果を `reviewN.md` として連番で残し、skill が前回ファイルを受け取って 2 相レビューに絞る。

## What Changes

- harness がレビュー結果を `reviewN.md` (1 から連番) として書く。`review.html` は従来どおり上書きする。
- skill が引数 `@<file>` で前回の `reviewN.md` を受け取り、読む。
- 前回ファイルの有無で Phase 1 (A1-F6 全体) と Phase 2 (前回指摘の解消確認と変更成果物) を切り替える。
- report に `## Previous Findings` 節を追加する。
- **BREAKING**: 入力の `<change> @<file> <instruction>` を許し、追加引数付きの入力でも `reviewN.md` と `review.html` を書く (従来は第 1 引数の後ろに引数が続く入力では何も書かない)。`--store` が付いた入力では従来どおり書かない。
- 前回ファイルは change dir 内の通常ファイルに限定する。

## Capabilities

### New Capabilities

- `opsx-review-report`: レビュー結果を `reviewN.md` として 1 から連番で保存し、次回レビューの前回指摘確認に使う。

### Modified Capabilities

- `opsx-review-html`: `@file` と instruction を許し、`--store` が付いた入力のときだけ書かない。review.html が連番にならないことを明記する。
- `sprt-opsx-review-change`: 前回ファイルの受け取り、`## Previous Findings` の出力、2 相レビューを追加する。

## Impact

- `packages/spirits/src/constants.ts`: `reviewN.md` の名前パターン。
- `packages/spirits/src/harness/review/html.ts`: `reviewN.md` の書き込みと引数解析。
- `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md`: 引数解析、前回ファイルの読み、2 相、`## Previous Findings`。
- `packages/spirits/test/harness-review-html.test.ts`: 連番、引数、前回指摘、Markdown のテスト。
- `packages/spirits/test/bundled-skills.test.ts`: 同梱 SKILL.md 本文の固定。
- `docs/spirits-design.md`: レビュー結果 HTML の既存記述 (追加引数付き入力の扱い) を更新する。
- ホストの公開面への依存: `@earendil-works/pi-coding-agent` の ExtensionAPI (`input` / `agent_end` / `agent_before_settle` / `agent_settled`)、`ctx.ui.notify`、`ctx.mode`。既存のレビュー HTML と同じで、新しい exports は使わない。
- 固定値・配布物への影響: `reviewN.md` の名前は `constants.ts` に置く。bundled skill の本文が変わるため同梱スキルの内容が変わる。