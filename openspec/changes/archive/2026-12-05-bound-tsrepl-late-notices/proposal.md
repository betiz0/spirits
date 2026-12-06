# Proposal

## Why

`contain-tsrepl-async-errors` の深い検証 (d-verify4) が残していった未実装項目 (リポジトリ直下の todo.md、spirits-v0.8.6 放出時点) のうち、W-2 と W-1 に対応する。W-2: 後着の失敗は観測ごとに 1 件ずつ蓄積され、集約も件数上限もない。実測では、5msごとに throw し続ける残置タイマーを残したまま idle にすると 600ms 後の 1 セルで `captures` 117 件・注記 1 行 3,667 文字・`tsrepl_cell` エントリ 6,464 バイトが載り、放置時間は線形に伸びる (1 分で 1 万件超、約 550KB/エントリ)。結果テキストは 51,200 文字で切れるため、モデルに見えるのは実質ノイズになる。W-1: 保留中の後着注記は子の中 (#notices) にしかなく、子を失うと届けられないが、仕様は子の喪失時の扱いを定義しておらず、MUST が無条件に読める。

## What Changes

- (intent Anchor 2 / todo.md W-2) 子の保留中後着注記を `(kind, phase, attributed)` で集約する。`CaptureRecord` に `count` を追加し、後着の注記はグループごとに 1 表記 + 件数 (`uncaughtException(発生元: 以前のセル) x117`) で示す。注記行も `captures` も異なるグループ数だけになり、放置時間の増加では伸びなくなる。**BREAKING**: `tsrepl_cell` の `captures` 項目の形状が変わる (必須フィールド `count` が加わる) ため、項目数は失敗数と一致しなくなる。新しいログでは失敗の件数を `count` の合計で読む。
- (intent Anchor 2) 仕様 tsrepl: 要件「セル実行ログの子実行のフィールド」の `captures` 欄に `count` を追加する (MODIFIED)。集約の振る舞いは新しい要件「後着の注記の集約」として追加する (ADDED、シナリオ付き)。todo.md の推奨は既存の要件「後着の失敗の注記」への文面追記だったが、その要件文は現在 489 字で追記すると strict の上限 500 字を超え、既存要件の分割は利用者依頼なしには行わない方針のため、同じ内容を別要件に置いた (設計判断は design.md D6)。あわせて要件「セル実行ログに中身を含めない」とそのシナリオ「例外の本文を記録しない」の、許される捕捉メタデータを `kind` / `phase` / `attributed` / `count` へ揃える (MODIFIED。内容を含めない MUST は不変)。
- (intent Anchor 3 / todo.md W-1) 仕様のみ・実装変更なし: 「保留中の注記は子の記憶であり、子を失った (自発終了・SIGKILL・子閉じ) ときは届けられない。失われた旨の記録も残さない」を新しい要件「保留中の注記は子を失うと失われる」として追加する (ADDED、シナリオ付き。理由同上で既存要件への追記ではなく別要件)。既存の要件「後着の失敗の注記」は配送義務を「後着の注記を保持している子がセル結果を返す場合」に条件化し、子喪失時は「保留中の注記は子を失うと失われる」とおり持ち越さないことと併せ、宛先節に「生存中の子が」を挿入する (MODIFIED、493 字で上限内。design.md D8)。親が打ち切った後に同じ子が注記付きで応答する競合は配送保証の対象外で、注記はログの `captures` に記録される。これを別要件「打ち切り競合では後着の注記の配送を保証しない」として追加する (ADDED、シナリオ付き。design.md D9)。同じ事実と理由 (注記は子の中にしか無い) をこの変更の design.md の後着の節に 1 行置く。
- 整合: docs/spirits-m1-repl.md §10 の「`tsrepl_cell` にも `{kind, phase, attributed}` しか残らない」を `count` を含む表記へ更新する (仕様変更と同じ事実の本番 docs 側の写し)。
- 対象外: todo.md の G-1 (アーカイブ済み tasks.md のテストケース名 5 件の訂正)、G-2 (`isPromiseLike` の判断記録の docs 追記)、既存の strict WARNING 11 件 (要件文 >500 字)、tmux-verify の `timeout-stage1-notice` の不安定項目。

## Capabilities

### New Capabilities

- (なし)

### Modified Capabilities

- `tsrepl`: 要件「後着の注記の集約」「保留中の注記は子を失うと失われる」「打ち切り競合では後着の注記の配送を保証しない」を ADDED で追加する。MODIFIED: 「セル実行ログの子実行のフィールド」の `captures` 項目に `count` を加える。「後着の失敗の注記」の配送義務を後着の注記を保持している子が結果を返す場合に条件化し、子喪失時は持ち越さないことを明記する。「セル実行ログに中身を含めない」とそのシナリオ「例外の本文を記録しない」の、許される捕捉メタデータを `kind` / `phase` / `attributed` / `count` へ揃える。

## Impact

- コード: `packages/spirits/src/repl/` のみ。`metrics.ts` (`CaptureRecord.count`)、`child-entry.ts` (`#observe` の集約と捕捉経路の記録)、`format.ts` (`formatLateNotice` の件数表記)。テストは `test/child-entry.test.ts`・`test/tools.test.ts` の `captures` 完全一致期待値と `test/format.test.ts` の入力 record リテラルに `count` を揃え、`test/format.test.ts` に件数表記のケースを追加する。
- 文書: `docs/spirits-m1-repl.md` §10 の `captures` フィールド一覧。
- ホストの公開面への依存: 増さない。使う exports は従来どおりで、変更は `src/repl/` 層内完結 (後段機能への非依存、`ARCH-REPL` 検査の対象も同じ)。
- 固定値・配布物への影響: なし。`PINNED_PI`・`constants.ts`・環境変数名は変えない。埋め込み子 bundle (`SPIRITS_TSREPL_CHILD_BODY`) のバイト数は僅かに変わるが、追加の配布アセットは増やさない。
- セッション記録: **BREAKING** — `tsrepl_cell` の `captures` 項目に必須フィールド `count` が加わり、項目数は失敗数と一致しなくなる (件数は `count` の合計で読む)。子から親への `CellReport` ペイロードも変わるが、子 bundle と親は同一 bundle で構築・配布されるため新旧プロセスが混在しない。セッション JSONL の新旧エントリの混在は無害 (`captures` を読む側がテスト以外に無いことを design で確認済み)。既存の「内容を含めない」MUST は不変 (種別・時点・帰属・件数のみ)。