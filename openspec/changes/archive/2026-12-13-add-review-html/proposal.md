# Proposal

## Why

`sprt-opsx-review-change` のレビュー結果は長い Markdown としてターミナルに出るだけで、要判断の Q-n を読み比べるにも、判断をまとめて修正手順として受け渡すにも、画面をスクロールして書き写すしかない。範囲の基準である `intent.md` はすでにブラウザで読める `intent.html` があるのに、レビューの Read と判断の回答はターミナル側に置かれたままだ。そこでレビュー結果を `review.html` として対象 change のディレクトリに書き、利用者が intent.md を確かめながら Q-n に答え、修正用の文をコピーして spirits に貼り直す往復を作る (A-1)。書き戻しの経路 (イベントなど) は作らず、文のコピーと貼り付けで渡すのが前提の境界である (A-10, A-8)。

## What Changes

- `sprt-opsx-review-change` ステップの run が中断でもエラーでもなく自動後続もないと確定した後にだけ、対象 change のディレクトリへ `review.html` を 1 回書き、同じ名前で毎回上書きする。対象はレビューを開いた入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数で決め、`openspec` CLI (`verify/change-root.ts` の解決) でディレクトリを解決する。引数が change 名 1 つだけの入力だけを対象にし、名前が無いとき・後ろにほかの引数 (store の指定など) が続くとき・CLI が解決できないときは書かず、その旨を 1 回通知する。対話モード以外では書かず、書けなかったときも run を失敗にしない。HTML の中身はその run の最終回答 (レビュー結果) から作る。(A-2, A-3)
- `review.html` は外部の CSS・JS・フォント・画像を読まない 1 ファイルで、スマホの幅でも読める。上部に生成時点の `intent.md` 全文 (読取専用) と相対リンク `intent.html` を出し、`intent.md` が無いとき・開いて読めないときは存在しないのと同じく「intent.md なし」と出してリンクを出さない。内容とレビュー結果はすべてエスケープして表示し、データは `<script type="application/json">` (`textContent` で読む)、動作コードは 1 つの `<script type="module">` に置く。(A-5, A-6)
- 各 Q-n について問い・選択肢 (ラジオボタン)・判断材料・推奨を出し、ラジオの最後に「自分の案」を置いて選ぶと自由入力欄に書けるようにする。選択肢が取り出せない Q は自由入力欄を最初から使えるようにする (ラジオが無いので選ぶ操作も無い)。Q ごとに「補足」の自由入力欄を付ける。推奨は表示するだけで初期選択にしない。判断が「機械的」の R-n は一覧で表示する。Q-n の後に「全体への指示」の自由入力欄を 1 つ置く。レビュー結果の全文は参照用に下部に出す。(A-7)
- 修正用の文 (1 行目 `/skill:openspec-update-change <change>`) を組み立てる純粋な関数を 1 つの JS ファイルにまとめ、HTML への埋め込みと bun test の両方で使う。テンプレートの固定文は、回答した Q・機械的な R-n・全体への指示だけ反映すること、選んだ選択肢・「自分の案」・「補足」・「全体への指示」は利用者の決定として扱うこと、範囲の基準は intent.md (無ければ proposal の Why と What Changes) として範囲外は「次の候補」として報告すること、未回答の Q は反映しないこと、intent.md は変えないこと、git 操作・archive・sync をしないことを含める。自由入力は 1 件ずつ区切って引用し、改行やバッククォートを含んでも構造が崩れないようにする。選んだ選択肢の説明と、機械的な R-n の対象と修正の方向性も文に入れる (受け取る更新手順がレビュー本文を読まずに行動できるようにするため)。「自分の案」はその Q で選ばれているときだけ文を使い、選択肢に選び直したあとの前の案は混ぜない (選択肢の無い Q の自由入力はそのまま使う)。全体への指示が空ならその節を入れない。回答した Q・機械的な R-n・全体への指示がどれも無ければ文を作らず「反映するものはありません」と出す。「修正用の文を作る」でテキスト欄に表示しコピーボタンを付け、クリップボード API が使えなければテキスト欄を全選択する。(A-8)
- 配信サーバーは起こさない。意図編集 HTML が起こした既存の待ち受けが `GET /<change>/review.html` を担い、レビューの書き込みは待ち受けを開始しない。レビューページの配信条件は意図編集 HTML と同じにして (同じ待ち受け・同じアドレスとポート)、新しい環境変数は足さない。意図編集 HTML の既存の応答と起動条件は変えない。書いたときの通知はパスを 1 回出し、実際に配信できているときだけその通知に URL を足す。(A-4)
- 読み書きは最終シンボリックリンクを追わない。`review.html` の書き込み先が既存のシンボリックリンクなら書かず、`intent.md` がシンボリックリンクなら意図なし扱いにする (既存サーバーと同じ開き方を `shared/` の共用部品として起こす)。書き込みの途中で失敗したときの既存の内容と、その位置に通常ファイル以外が置かれている場合の結果は保証しない (`intent.html` と同じで、一時ファイルからの差し替えは入れない)。
- `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` の出力形式で Q-n の「選択肢」を番号付きの行 (`1. <選択肢名>: <説明>`) に固定し、version を 1.3 に上げる。ほかの節は変えない。選択肢を取り出せない Q には「自分の案」の自由入力欄だけを出し、HTML 全体を失敗にしない。(A-9)
- 追加しない: review.html から intent.md を書き換えること・intent.md の編集欄・「intent.md の変更を許可する」チェックボックス (intent.md の改訂は intent.html と `/spirits-intent-apply` が先)、レビュー結果 Markdown の別ファイル保存、review.html の連番、HTML から spirits への書き戻し、新しいコマンド、ブラウザ側での回答の保存 (localStorage など)、テンプレートの利用者編集、deep verify などほかスキルの結果の HTML 化、レビュースキルの判定・観点・重大度の変更、新しい層の追加。(A-10, A-9)

## Capabilities

### New Capabilities

- `opsx-review-html`: レビュー run の終了確定後の `review.html` の作成 (タイミング、対象の解決、上書き、通知)、その中身 (intent.md の表示と intent.html へのリンク、Q-n のラジオ + 「自分の案」+ 補足、機械的な R-n 一覧、「全体への指示」、レビュー全文)、修正用の文の組み立てルール、`/skill:openspec-update-change` へ貼るまでの受け渡し、レビュー側は待ち受けを起こさない既存サーバーによる `/<change>/review.html` の取得 (意図編集 HTML と同じ条件)。

### Modified Capabilities

- `opsx-intent`: 意図編集 HTML の取得の拒否 — **BREAKING** 許可するパスを `intent.html` と `review.html` の 2 つに広げ、両方を同じ規則で返す。MODIFIED はブロック全体を置き換えるため、現行の Scenario 名 (「intent.html 以外のパスは 404」) はそのまま残す — 見出しを変えると validate と archive が現行シナリオの消失として落ちる (実測)。新規シナリオ 1 本 (意図ページと同じ待ち受けがレビューページも 200 で返す) を足す。(A-4)
- `sprt-opsx-review-change`: 推奨と選択肢の形 — **BREAKING** 要判断の Q の選択肢を番号付きの行 (`1. <選択肢名>: <説明>`) に固定し、取り出し対象を「指摘」と「利用者の判断事項」の節に絞る (既存のレビュー出力の書式が変わる)。判定・観点・重大度・その他の節は変えない。(A-9)

## Impact

- コード (実際に変更する先): `packages/spirits/src/harness/review/` (新規ディレクトリ。`html.ts` = レビュー結果から `review.html` を組み立てる本体、`paste.js` = 修正用の文を組み立てる純粋関数 (ブラウザへはソース文字列で埋め込み、テストはモジュールとして import)、run 終了の購読と対象解決)。置き場所の Decision と、`harness/intent/` を直接使い回さない境界は design に書く (A-1, A-8)。
- コード (既存の改修): `packages/spirits/src/harness/intent/serve.ts` (受け付けるファイル名を 2 つにし、レビュー側からは待ち受けを起こさない読み取り口を足す。リッスン・URL・拒否規則は変えない)、`packages/spirits/src/shared/intent-html-serving.ts` (ページ種別・配信 URL と通知文の組合せ・既に待ち受けているかだけの読み取り)、`packages/spirits/src/commands/register.ts` (`/spirits-intent-apply` からの呼び出しを意図ページ名に揃える)、`packages/spirits/src/index.ts` (レビュー HTML 層の登録と注入: routing phase、`resolveChangeRoot`、既存サーバーの読み取り口)、`packages/spirits/src/constants.ts` (`review.html` のファイル名、通知文、テンプレートの固定文)、`packages/spirits/src/shared/` に最終回答の抽出と O_NOFOLLOW の通常ファイル読み書きを置き、`verify/register.ts` と `harness/intent/serve.ts` をその共用部品経由に切り替える (Q-3、ARCH-DUP 基数 0 の維持)。新規レイヤは追加しない (層は `spirits:harness` と `spirits:shared` のまま)。(A-2, A-4)
- 同梱スキル: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` (出力形式の選択肢の行と version 1.3)。配布される同梱ツリーのそのファイル内容が変わる。(A-9)
- ドキュメント: `docs/spirits-design.md` の harness ツリーに `review/` を追記し、同じ製品の段落の実装と食い違う記述 (意図欄・対象未解決の通知) を実装に揃える。規約正本 `docs/architecture/convention-registry.md` の `registry:layer-members` に `packages/spirits/src/harness/review/` を追記する (新しいディレクトリは同じ変更で所属表を更新するという現行の必須文どおり。検査は変えない)。
- ホストの公開面への依存 (使う exports): `@earendil-works/pi-coding-agent` の `ExtensionAPI.on("agent_end")` (run の最終回答となる assistant のテキストを `event.messages` から得る。既存の購読とは別の新規購読)、`on("agent_before_settle")` (outcome の記録のみ) と `on("agent_settled")` (確定後の書き込み境界) — intent.html の作成と同じ 2 境界の組み合せ。`ExtensionContext.ui.notify`。routing phase (`step()`/`runId()`/`stepStartedByInput()`) は entry 経由の注入で読む (`harness/intent/target.ts` と同じ型)。書き戻しの経路は増やさない。(A-2, A-8)
- 固定値・配布物への影響: Pi の版・artifact の sha256・ホスト名は変えない。待ち受けのアドレス・ポートは intent.html の既存のもの (`SPIRITS_INTENT_HTML_ADDRESS` / `SPIRITS_INTENT_HTML_PORT`) をそのまま共用し、レビューページ専用の環境変数は増やさない。`paste.js` は text loader でバンドルへインライン化され、単一バンドル配布のまま追加ファイルは出ない。`review.html` は change のディレクトリに書く利用者側のファイルで配布物ではない。同梱スキルの version 1.2 → 1.3。
- テスト: `packages/spirits/test/harness-review-html.test.ts` (新規。フィクスチャからの生成、エスケープ、`</script>` を含む内容、選択肢の取り出し、取り出せない Q は自由入力欄だけ、intent.md の表示とリンク、intent.md が無い／シンボリックリンクのときの表示、正常終了後の書き込み 1 回、中断 run・対象解決不能・対話モード以外で書かない)、`packages/spirits/test/harness-review-paste.test.ts` (新規。組み立て関数のみ。選択肢に選び直した Q で前の「自分の案」が文に出ないケースを含む)、`packages/spirits/test/harness-intent-html-serve.test.ts` (拡張。既定の設定での `/<change>/review.html` の 200 と `intent.html` と同じ応答規則、レビューの書き込みだけで待ち受けが増えないこと)、`packages/spirits/test/commands-intent-apply.test.ts` と `packages/spirits/test/harness-intent-html.test.ts` (配信 seam の呼び出し形の回帰)、`packages/spirits/test/extension-degradation.test.ts` (購読数と縮退の期待値更新)、`packages/spirits/test/bundled-skills.test.ts` (`metadata.version: "1.3"` そのもの)。
- 外部コマンド: change の解決に `openspec status --change <name> --json` を使う (`verify/change-root.ts` の既存 resolver を entry 経由で注入。レビューの事前収集が実行する CLI と同じ)。第 1 引数が無いとき、その後ろにほかの引数 (store の指定など) が続くとき、CLI がその名前を解決できないとき (不在・非 0・timeout) は書き込まずに 1 回通知する。読み書きと生成の失敗は通知を出さず、run を失敗させない。
- 対象外: レビュー結果 Markdown の別ファイル保存、review.html の連番、HTML から spirits への書き戻し、新しいコマンド、ブラウザ側の状態保持、テンプレートの利用者編集、deep verify の HTML 化、intent.html・`/spirits-intent-apply` の既存挙動の変更 (サーバーが第 2 のファイル名を受け付けることを除く)、レビュースキルの判定・観点・重大度の変更、**レビューが store を対象にした場合の対応** (第 1 引数の後ろにほかの引数が続く入力は対象を決めず、未解決として通知だけ出す。store の解決は追加しない)。
