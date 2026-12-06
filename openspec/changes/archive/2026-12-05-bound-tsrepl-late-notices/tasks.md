# Tasks

## 1. 後着の注記の集約と `count` (W-2 実装)

- [x] 1.1 `packages/spirits/src/repl/metrics.ts` の `CaptureRecord` に `count` を追加する (その項目が表す失敗の件数、1 以上。doc 注釈にも含める)。`packages/spirits/src/repl/child-entry.ts` の `#observe` で `#notices` を観測時点で `(kind, phase, attributed)` ごとに集約する (同じグループの項目があれば `count` をインクリメント、無ければ `count: 1` で push。並びは最初の実着順、design D1/D2)。捕捉経路のセル自身の記録は `{ kind, phase, attributed: true, count: 1 }` とする (D3)。`packages/spirits/test/format.test.ts` の `formatLateNotice` への入力 record リテラル (4 テスト 5 件) も `count: 1` へ揃える。確認: リポジトリルートで `bun run check` が通る (tsc が src とテストの構築箇所をすべて検出する)。
- [x] 1.2 `packages/spirits/src/repl/format.ts` の `formatLateNotice` で、`count > 1` のときだけ表記の末尾に ` x<count>` を付ける (1 件の失敗の文面は現状とバイト一致、D4)。確認: `cd packages/spirits && bun test test/format.test.ts` が通る。`test/format.test.ts` に「同じグループの後着が複数でも注記は 1 行で件数付き」のケースを追加する (注記行に `x2` 等の件数を含み、行数が 1 であること)。
- [x] 1.3 `packages/spirits/test/child-entry.test.ts` の `captures` の非空完全一致期待値 (7 箇所) を `count` 付きへ揃える。todo.md が名指しする「捕捉で error になった結果にも保留中の後着が 1 回だけ載る」「実行中に観測した未処理の拒否は `running` で記録され `globalThis` が保たれる」の 2 ケースを含む。集約のケースを追加する: 同じ種別の throw をするタイマー N 本 (N ≥ 2) → 次のセルの `metrics.captures` にそのグループの項目が 1 つだけ入り `count` が N で、結果の注記が件数付きの 1 行になる (spec のシナリオ「同じ種別の後着が複数でも 1 表記に集約される」に対応)。種の異なる 2 グループが混ぜて集約されないケースも追加する (throw のタイマー＋未処理の拒否を作るタイマー → `captures` は 2 項目、注記はそれぞれ 1 表記、spec のシナリオ「種の異なる後着は混ぜて集約しない」に対応)。あわせて集約が `#observe` の観測時点でのみ行われ、`#runCell` の flush 2 箇所の `splice` がそのまま通ることを確認する (design D1。観測時点の集約そのものは外部から観測できない)。確認: `cd packages/spirits && bun test test/child-entry.test.ts` が通る。
- [x] 1.4 `packages/spirits/test/tools.test.ts` の `captures` の非空完全一致期待値 (3 箇所、「子実行のフィールドが載る」を含む) を `count` 付きへ揃える。実ツール＋`appendEntry` 経由の集約ケースを追加する: 同一グループの後着の失敗が複数 → 実 `tsrepl_cell` エントリの `captures` にそのグループの項目が 1 つだけ入り `count` が N で、結果の注記が件数付きの 1 行になり、次セルのエントリには再掲されない (spec の要件「後着の注記の集約」に対応)。確認: `cd packages/spirits && bun test test/tools.test.ts` が通る。

## 2. 本番 docs (D7)

- [x] 2.1 `docs/spirits-m1-repl.md` §10 の「`tsrepl_cell` にも `{kind, phase, attributed}` しか残らない」を `count` を含む表記へ更新する。確認: `rg -n "kind, phase, attributed" docs/spirits-m1-repl.md` が `count` 付きの表記を出し、旧表記を残さない。

## 3. 統合確認

- [x] 3.1 リポジトリルートで `bun run check` が通る (biome・型チェック。アーキテクチャ検査は含まない)。
- [x] 3.2 `cd packages/spirits && bun test` のフルスイートが通る (0 fail)。`architecture-conventions.test.ts` の `ARCH-REPL` などのアーキテクチャ検査を含む。リポジトリ規約どおり `bash scripts/test-clean-env.sh test` でクリーン環境での再現も行い、green スイートを信じる前に確認する。
- [x] 3.3 `openspec validate bound-tsrepl-late-notices --strict` が成功する (todo.md W-1 の検証)。

## Workflow follow-up

- 実装完了後、成果物をレビューしてから変更をアーカイブする (利用者の依頼なしにはアーカイブしない)。
- 新要件「保留中の注記は子を失うと失われる」の挙動をテストで固定したくなったら、後続の変更で追加する (todo.md W-1 は spec のみ)。
- リリース notes (`spirits-v*` タグの GitHub Release 本文。CHANGELOG.md は無い) に「後着の注記と `captures` の集約 (`count`)」という挙動変更を記載する。