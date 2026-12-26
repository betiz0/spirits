# Proposal

## Why

v0.10.3 の fix-release-dir-commit-cross-device（タスク 2.2 の rootless Podman 実測）と v0.10.4 の add-numbered-review-reports（タスク 3.1 の実機観測 5 項目）で、実装の環境で実行できない確認が完了条件に入り、2 回目以降の深い検証が同じ CRITICAL を繰り返した。レビュー D2 は検証方法の記載しか見ず、深い検証は未完了タスクを必ず CRITICAL にして修正先を apply に固定するため、実行できない確認を終わらせる出口が無い。

## What Changes

- レビュー（`sprt-opsx-review-change` の D2）に、タスクの検証が apply の run で実行できるかを見る観点を追加する。該当する検証は成果物の文面だけで判定し、Major・mechanical の指摘として、apply の run で確かめられる検証への置換と、残りをチェックボックス無しで `## Workflow follow-up` へ移すことを固定する（intent.md Anchor 3 / In scope 1）。
- 意図（`sprt-opsx-intent`）に、apply の run で実行できない確認を In scope と Completion Criteria に書かない規則を追加する。元の依頼が明示して求めている場合だけ例外とする（intent.md Anchor 4 / In scope 1）。
- **BREAKING** 深い検証（`sprt-opsx-verify-deep`）に、実装と差分 spec の挙動が確認できており、残りがこの環境で実行できない確認だけで、strict 検証・全テスト・`must` 規約の検査でないタスクを、修正先 `Documents only` の WARNING にする規則を追加する。推奨は `## Workflow follow-up` への移動の 1 つに固定し、`Fix Instructions` でその確認の実行を指示しない（intent.md Anchor 5 / In scope 1）。
- **BREAKING** レビューと深い検証の両方で、モデルへの指示で実現するシナリオは本文の規定があれば検証済みとして扱い、実機観測はあれば証拠に加えてよいが求めない。自動テストの追加を求めない規則は変えない（intent.md Anchor 6 / In scope 1）。
- 同梱スキル 3 本の SKILL.md の version を上げ、test/bundled-skills.test.ts の規定と版固定を本文に合わせる。openspec/config.yaml の rules.tasks に 1 行追加し、openspec/failure-patterns.md の「指定環境と代替実測の混同」行だけを直す（intent.md Anchor 2, 7 / In scope 1-4）。

## Capabilities

### New Capabilities

なし

### Modified Capabilities

- `opsx-intent`: apply の run で実行できない確認を In scope と Completion Criteria から除外する要件
- `sprt-opsx-review-change`: D2 の実行可能性判定、置換と Workflow follow-up への移動、本文规定のみの受理
- `sprt-opsx-verify-deep`: 実行不能な残確認だけのタスクの `Documents only` WARNING、停止条件の例外、本文规定のみの受理

## Impact

- 変更対象: `packages/spirits/src/harness/bundled-skills/{sprt-opsx-intent,sprt-opsx-review-change,sprt-opsx-verify-deep}/SKILL.md`（version 引き上げを含む）、`packages/spirits/test/bundled-skills.test.ts`、`openspec/config.yaml`、`openspec/failure-patterns.md`。新しいテストファイルは作らない。
- ホストの公開面への依存（使う exports）: 追加・変更なし。`@earendil-works/pi-coding-agent`、`@earendil-works/pi-coding-agent/rpc-entry`、`@earendil-works/pi-tui` のいずれも触らない。
- 固定値・配布物への影響: 同梱スキル 3 本の frontmatter の version が上がるため配布されるスキル本文とその版固定テストが変わる。`PINNED_PI`、ホスト artifact の checksum、installer、バイナリのビルド定義には影響しない。
