# Intent

## Anchor

- A-1 `sprt-opsx-review-change` のレビュー結果を、ブラウザで開ける 1 ファイルの HTML（`review.html`）にする。利用者は上部の `intent.md` を確かめながらレビューを読む。
- A-2 書くのはレビュー run の終了が確定したとき（`agent_settled` で中断されていないこと）だけで、同じ名前で毎回上書きし、対話モード以外では書かない。
- A-3 対象 change は起動入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数で決め、`openspec` CLI でディレクトリを解決する。名前が無い・解決できないときは書かず 1 回通知する。
- A-4 既存の配信サーバーが `GET /<change>/review.html` にも答え、ほかのファイル名は今までどおり 404 にする。
- A-5 HTML は外部の CSS・JS・フォント・画像を読まない。上部に生成時点の `intent.md` 全文と相対リンク `intent.html` を出し、`intent.md` が無いときは「intent.md なし」と出してリンクは出さない。
- A-6 内容とレビュー結果はすべてエスケープして表示する。データは `<script type="application/json">`、動作コードは 1 つの `<script type="module">`。
- A-7 Q-n ごとに問い・選択肢（ラジオボタン・最後に「自分の案」の自由入力）・判断材料・推奨（初期選択にしない）・補足欄を出す。機械的の R-n は一覧で表示する。「全体への指示」欄を 1 つ置く。レビュー結果の全文は下部に参照用に出す。
- A-8 修正用の文は 1 つの JS ファイルの純粋な関数で組み立て、HTML の埋め込みと bun test の両方で使う。1 行目は `/skill:openspec-update-change <change>`。固定文（回答した Q・機械的 R-n・全体への指示だけ反映、利用者の決定として扱う、範囲の基準は intent.md で無ければ proposal の Why と What Changes、範囲外は「次の候補」として報告、未回答 Q は反映しない、intent.md は変えない、git 操作・archive・sync をしない）を持たせる。
- A-9 レビュースキルの出力形式で Q-n の選択肢を番号付きの行（`1. <選択肢名>: <説明>`）に固定し、version を 1.3 に上げる。ほかの節は変えない。
- A-10 HTML から spirits への書き戻しは作らず、文のコピーと貼り付けで渡す（クリップボード API が使えなければテキスト欄を全選択）。`intent.md` の改訂は `intent.html` / `/spirits-intent-apply` が先で、review.html は intent.html へのリンクを出すだけ。

## やること・やらないこと

- review.html をレビュー run の正常終了確定後に書き、中断・対話モード以外・対象を解決できない run では書かず、書けなくても run を失敗にしない
- 対象は起動入力の第 1 引数と `openspec` CLI（`verify/change-root.ts` の resolver）で決める
- 既存の配信サーバーに `GET /<change>/review.html` を足す
- 単一ファイル HTML: intent.md 表示、intent.html への相対リンク、Q-n のラジオ + 「自分の案」+ 補足、機械的 R-n 一覧、「全体への指示」、レビュー全文
- データは JSON 埋め込みで `</script>` を含み要素を閉じず、textContent から読む
- 組み立て関数は 1 つの JS ファイルにまとめ、HTML 埋め込みと bun test が同じ実装を使う
- 書いたら intent.html と同じ形でパスと配信 URL を 1 回通知する
- レビュースキルの SKILL.md の選択肢を番号付き行に固定し version 1.3
- やらないこと: review.html から intent.md を書き換える、intent.md 編集欄、許可チェックボックス
- やらないこと: レビュー結果 Markdown の別ファイル保存、review.html の連番、書き戻し、新しいコマンド、ブラウザ側保存（localStorage）
- やらないこと: テンプレートの利用者可視化、deep verify などほかスキルの HTML 化
- やらないこと: intent.html・`/spirits-intent-apply`・配信の既存挙動の変更（review.html のパスを足す以外）、レビュースキルの判定・観点・重大度の変更、新しい層の追加

## 完了条件

- 選択肢の付いた Q を 2 つ以上含むレビュー結果と intent.md のフィクスチャから review.html が作られることを bun test で確かめる（エスケープ、`</script>` を含む内容、選択肢の取り出し、取り出せない Q は「自分の案」だけ、intent.md の表示とリンク、intent.md 無いときの表示）
- 組み立て関数を bun test で確かめる（1 行目の形、選択肢だけ、選択肢＋補足、自分の案、未回答、機械的 R-n、全体への指示あり・空、何も無いとき、改行やバッククォートを含む自由入力）
- 正常終了後に review.html が書かれ、中断 run・対象解決不能・対話モード以外では書かれないことを bun test で確かめる
- サーバーが `/<change>/review.html` に 200 で答え、ほかのファイル名は 404 のままを bun test で確かめる
- `openspec validate add-review-html --strict` と `bun run check` が通る

## 未決事項

- review.html の配信要件の所属：opsx-intent の意図編集 HTML 配信の要求を拡張するのか、新しい capability に載せるのか（共用サーバーの形と合わせて design で決める）
- SKILL.md の選択肢の番号付き行の固定を、`sprt-opsx-review-change` のどの既存要件に反映するか（「レビューレポートの出力」と「推奨と選択肢の形」のどちらにするか）
- レビュー結果からの Q-n・R-n の取り出しを実装する場所：生成側（html.ts 相当）とブラウザ・テスト共有の純粋 JS ファイルのどちらにするか

## 依頼の原文

```markdown
add-review-html ## 依頼 sprt-opsx-review-change のレビュー結果を、ブラウザで開ける HTML（review.html）にする。利用者は HTML の上部で intent.md を確かめながらレビューを読み、「利用者の判断事項」(Q-n) ごとに選択肢を選ぶか自分の案を書き、必要なら全体への指示も書く。HTML が組み立てた修正用の文をコピーし、spirits の入力欄に貼って修正を始める。HTML から spirits への書き戻しは作らない（コピーと貼り付けで渡す）。 範囲（intent.md）を広げたいときは、利用者が先に intent.html で intent.md を直し（/spirits-intent-apply）、その後に review.html の文を貼る。review.html は intent.md を書き換える手段を持たず、intent.html へのリンクを出すだけにする。 前提（固定ホスト Pi 1.8.0 と既存の実装で確認済み）: - `/opsx-update` はプロンプトテンプレートなので、引数の改行が空白に変わる。`/skill:openspec-update-change <change>` の形なら、2 行目以降が改行を残したまま渡され、spirits も update のステップとして扱う - 既存の更新手順は OpenSpec の成果物だけを書き、intent.md は書かない - intent.html の生成（packages/spirits/src/harness/intent/html.ts）、組み立ての JS（paste.js）、配信（packages/spirits/src/harness/intent/serve.ts）が既にある ## やること 1. review.html を書くタイミングと置き場所 - sprt-opsx-review-change の run の終了が確定し（agent_settled で中断されていないこと）、正常に終わったときに、対象 change のディレクトリに review.html を書く。同じ名前で毎回上書きする - 対象 change は、レビューを開いた入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数で決め、openspec CLI で change のディレクトリを解決する（packages/spirits/src/verify/change-root.ts）。名前が無いとき、解決できないときは書かずに、その旨を 1 回通知する - HTML の中身は、その run の最終回答（レビュー結果）から作る - 対話モードでないときは書かない。書けなかったときも run は失敗にしない - 書いたら、パスと配信の URL を、intent.html と同じ形で 1 回通知する 2. 配信 - 既存のサーバーが `GET /<change>/review.html` にも答えるようにする。ほかのファイル名は今までどおり 404 にする 3. HTML の中身 - 外部の CSS・JS・フォント・画像を読まない 1 ファイルにする。スマホの幅でも読めるようにする - 上部に、HTML を作った時点の intent.md の全文を出し、相対リンク `intent.html` を付ける。intent.md が無いときは「intent.md なし」と出し、リンクは出さない - intent.md とレビュー結果は、すべてエスケープして表示する。データは `<script type="application/json">` に入れ、`</script>` など要素が閉じないようにエスケープし、textContent から読む。動作のコードは 1 つの `<script type="module">` に置く - 各 Q-n について、問い・選択肢（ラジオボタン）・判断材料・推奨を出す。ラジオボタンの最後に「自分の案」を置き、選ぶと自由入力欄に書けるようにする。Q ごとに「補足」の自由入力欄を 1 つ付ける。推奨は表示するだけで、初期選択にはしない - 判断が「機械的」の指摘（R-n）は一覧で表示する - Q-n の後に、Q-n に属さない「全体への指示」の自由入力欄を 1 つ置く - レビュー結果の全文も、参照用に下部に出す 4. 修正用の文の組み立て - JavaScript のテンプレートで組み立てる。組み立ては 1 つの JS ファイルの純粋な関数にまとめ、同じファイルを HTML への埋め込みと bun test の両方で使う - 1 行目は `/skill:openspec-update-change <change>` にする - テンプレートには次を固定文として持たせる - 回答した Q、機械的な R-n、全体への指示だけを反映し、それ以外は変えないこと - 選んだ選択肢・「自分の案」・「補足」・「全体への指示」は、利用者の決定として扱うこと - 範囲の基準は intent.md（無ければ proposal の Why と What Changes）とし、範囲を外れる内容は反映せずに「次の候補」として報告すること - 未回答の Q は反映しないこと - intent.md は変えないこと。git 操作、archive・sync はしないこと - 自由入力は 1 件ずつ区切って引用し、改行やバッククォートを含んでも構造が崩れないようにする。全体への指示が空のときは、その節を入れない - 回答した Q、機械的な R-n、全体への指示がどれも無いときは、文を作らずに「反映するものはありません」と出す - 「修正用の文を作る」を押すとテキスト欄に表示し、コピーボタンを付ける。クリップボード API が使えないときはテキスト欄を全選択する 5. レビュースキルの出力の小修正 - packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md の出力形式で、Q-n の「選択肢」を番号付きの行（`1. <選択肢名>: <説明>`）に固定する。version を 1.3 に上げる。ほかの節は変えない - 選択肢を取り出せない Q には「自分の案」の自由入力欄だけを出す。HTML 全体を失敗にはしない ## やらないこと - review.html から intent.md を書き換えること、intent.md の編集欄を review.html に置くこと、「intent.md の変更を許可する」チェックボックス - レビュー結果の Markdown を別ファイルに保存すること、review.html の連番 - HTML から spirits への書き戻し、新しいコマンド、ブラウザ側での回答の保存（localStorage など） - テンプレートを利用者が編集できるようにすること（設定ファイルなど） - deep verify など、ほかのスキルの結果の HTML 化 - intent.html・/spirits-intent-apply・配信の既存挙動の変更（review.html のパスを足すこと以外） - レビュースキルの判定・観点・重大度の変更 - 新しい層の追加。置き場所は既存の構成から design で選ぶ ## design の書き方 - 追加する境界ごとに、Decision に対価と撤回の条件を書く。その境界を足さない案で失う挙動も書く - intent.html の既存の部品（エスケープ、JSON の埋め込み、配信、通知）を使う場合は、どこを共用し、どこを review.html 専用にするかを書く - 差分 spec には外から見える挙動だけを書く。組み立ての関数、埋め込み方、配布物の検査は design と tasks に置く ## 完了条件 - 選択肢の付いた Q を 2 つ以上含むレビュー結果と intent.md のフィクスチャから review.html が作られることを bun test で確かめる（エスケープ、`</script>` を含む内容、選択肢の取り出し、取り出せない Q を「自分の案」だけで出すこと、intent.md の表示と intent.html へのリンク、intent.md が無いときの表示） - 組み立ての関数を bun test で確かめる（1 行目の形、選択肢だけ、選択肢＋補足、自分の案、未回答、機械的な R-n、全体への指示あり・空、何も無いとき、改行やバッククォートを含む自由入力） - 正常に終わったレビューの run の後に review.html が書かれ、中断された run・対象を解決できない run・対話モードでないときは書かれないことを bun test で確かめる - サーバーが `/<change>/review.html` に 200 で答え、ほかのファイル名には 404 のままであることを bun test で確かめる - `openspec validate add-review-html --strict` と `bun run check` が通る ## tasks.md の書き方 - タスクは実装とテストだけにする。ブランチ・commit・push などの git 操作、archive・sync、deep verify の実行をタスクにしない - 利用者が行う実機確認（PC とスマホのブラウザで開く、修正用の文を貼る）はチェックボックスにせず、「Workflow follow-up」の箇条書きに置く - 実運用で起きない状況（複数のレビューを並行して走らせる、など）の計測やテストを入れない
```
