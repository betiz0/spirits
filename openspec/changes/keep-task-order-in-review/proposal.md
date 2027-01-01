# Proposal

## Why

`/spirits-apply` は tasks.md をファイルの並び順に読み、未完了のタスクを含む最初のグループから実行する。並びが依存の順と食い違うと、まだ無いものを前提にするタスクが先に走って止まる。
レビューの D6 は「前提の作業が後ろにないか」を見るが、ラベルの番号の並びと、待つグループの行が後ろのグループを指す場合を見ない。修正後の Phase 2 で順序を見直す規定も無い。さらに `## Fix Instructions` の文は、タスクを足す・移すときの置き場所を決めないため、レビューの修正そのものが順番を前後させる。例: グループ 2 が使う関数を作るタスクを、修正でグループ 5 の末尾に足す。

## What Changes

- レビューの D6 で、同じグループの中とグループ間の依存の順、ラベルの並び、待つグループの行を確かめる。前後していたら、並びを直す修正を Major・mechanical の指摘にする。
- Phase 2 で tasks.md が確認の対象に入ったら、D6 を tasks.md 全体にもう一度当てる。
- `## Fix Instructions` で、タスクを足す・移す項目に置き場所を書き、貼り付ける文に順序の制限 `## Task order` を必ず入れる。

## Capabilities

### New Capabilities

なし

### Modified Capabilities

- `sprt-opsx-review-change`: タスクの順序の確認と、修正指示の順序の制限を追加する

## Impact

- 変更対象: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` と `packages/spirits/test/bundled-skills.test.ts`。
- ホストの公開面への依存 (使う exports): 追加・変更なし。
- 固定値・配布物への影響: 配布されるスキル本文と、その frontmatter の version が `1.11` から `1.12` に変わる。`PINNED_PI` と artifact の checksum は変わらない。
- 対象外: `/spirits-apply` がグループを選ぶ処理と、`sprt-opsx-verify-deep` の修正指示 (実装を直す文で、タスクを足さない)。
