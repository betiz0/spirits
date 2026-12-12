# Intent

## Anchor

1. `opsx-propose` の run が `intent.md` を書いた後に、ブラウザで読める `intent.html` を同じ change ディレクトリへ置き、編集した全文を貼り付け文で `/spirits-intent-apply` に渡して、LLM を介さずに `intent.md` を置き換える。
2. `intent.md` は change で作りたい物を人間が確かめて直せる場所であり、レビューの前に意図をすり合わせるための手段にする。
3. 開発機でファイルを直接開いて使える状態までを作る (localhost 配信とレビュー結果の HTML 化は対象外)。
4. 追加する継ぎ目 (モジュール・イベント購読・コマンド・ブラウザへのデータ受け渡し) ごとの対価と撤回条件を design の Decision に書く。

## やること・やらないこと

やること:

- `opsx-propose` の run の終了が確定し、中断やエラーでないことを確かめた後に、対象 change のディレクトリへ `intent.html` を書く。同じ名前で毎回上書きし、毎回パスを 1 回通知する。
- 対象は `packages/spirits/src/harness/intent/transcript.ts` の既存の候補解決方法で決め、`packages/spirits/src/verify/change-root.ts` で解決した change ディレクトリの `intent.md` と一致したときだけ書く。
- `intent.md` が無い・一致しない・対話モードでないときは書かず、書けなかったときも run を失敗にしない。`/spirits-intent-apply` が置き換えたときにも `intent.html` を作り直す。
- HTML は外部の CSS・JS・フォント・画像を読まない 1 ファイルにし、スマホの幅でも読めるようにする。`intent.md` の内容はエスケープして埋め込み、JSON 埋め込みでは `</script>` があっても script 要素が閉じないようにする。
- 編集欄は Anchor・やること・やらないこと (ファイルと同じく 1 欄)・完了条件・未決事項の 4 つで、それぞれ現在の内容を初期値にする。依頼の原文は表示のみとし、その下に「追加の依頼」の入力欄を置く。
- 4 項目の本文の行数 (見出し行と空行を除く) を入力中に数えて表示し、上限 60 行を超えたら警告する。組み立ては止めない。
- HTML を作った時点の `intent.md` の SHA-256 を埋め込む。
- 貼り付け用の文の組み立ては 1 つの JS ファイルの純粋な関数にまとめ、HTML への埋め込みと bun test の両方で使う。見出しはテンプレート側で固定し、編集した値と切り離す。値の末尾に改行が無くても次の見出しが値の行にくっつかないようにする。
- どの欄も変えておらず追加の依頼も空なら文を作らず「変更はありません」と出し、追加の依頼だけなら変更ありとして扱う。
- 変更があるときは 1 行目を `/spirits-intent-apply <change>`、2 行目を `sha256: <埋め込んだ値>` とし、その後に編集後の全文をフェンスで囲む。追加の依頼が有れば依頼の原文の節の末尾に「追加の依頼」として別のフェンスで足す。フェンスは中身の最長のバッククォート連より長くする。
- 「貼り付け用の文を作る」を押すとテキスト欄に表示し、コピーボタンを付ける。クリップボード API が使えないときはテキスト欄を全選択する。
- `/spirits-intent-apply` を既存のコマンドの置き場に追加し、新しい層は作らない。受け取った文から change 名・SHA-256・全文を取り出し、形が違えば何も書かずに理由を通知する。
- change のディレクトリは `change-root.ts` で解決し、解決できなければ何も書かない。現在の `intent.md` の SHA-256 が受け取った値と違えば「HTML が古い」と通知して何も書かない。
- 全文の見出し 5 つ (Anchor・やること・やらないこと・完了条件・未決事項・依頼の原文) がこの順で揃っていること、依頼の原文の既存部分が変わっていないことを確かめ、違えば何も書かない。
- 成功時は `intent.md` を書き、`intent.html` を作り直し、置き換えたことを通知し、最後に `/opsx-update <change> intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す` を 1 行入力欄に入れる (送信は利用者が行う)。
- 本仕様 `openspec/specs/opsx-intent/spec.md` の要件「意図の改訂」を MODIFIED にし、利用者の直接編集に加えて HTML で編集した全文を `/spirits-intent-apply` で書く改訂を認める (改訂後にレビューまたは深い検証を行う部分は残す)。
- `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md` の改訂についての文を同じ内容に合わせ、version を上げる。
- design に、`packages/spirits/src/harness/bundled-skills/index.ts` の `writeFileIfChanged` と共通化しない理由と違いを書く。

やらないこと:

- レビュー結果の HTML 化、localhost での HTTP 配信、そのための共通の層や部品の先行実装。
- 既存の更新手順 (`.pi/prompts/opsx-update.md`、`.pi/skills/openspec-update-change`) の変更と、update の run の後に `intent.html` を作り直すこと。
- `/spirits-intent-apply` 以外の新しいコマンド、HTML から spirits への書き戻し、ブラウザ側での入力の保存 (localStorage など)。
- テンプレートを利用者が編集できるようにすること (設定ファイルなど)。
- 未決事項を項目ごとに分けて回答させる入力欄。
- propose の後に `intent.md` を画面に表示する既存の挙動の変更。
- レビュー・深い検証のスキルの変更。
- `--store` の識別子を HTML と貼り付けの往復で持ち回す専用の対応。

## 完了条件

- `bun test` で、`intent.md` のフィクスチャから HTML が作られることを確かめる (エスケープ、`</script>` を含む内容の埋め込み、4 つの編集欄の初期値、依頼の原文が編集欄にならないこと、SHA-256 の埋め込み)。
- `bun test` で、組み立ての関数を確かめる (変更なし、追加の依頼だけ、1 欄だけ変更、末尾に改行の無い値、バッククォートやフェンスを含む内容、行数の数え方と 60 行超過の警告)。
- `bun test` で、`/spirits-intent-apply` を確かめる (成功して `intent.md` と `intent.html` が書かれ入力欄に 1 行が入る、形の不正、change が解決できない、SHA-256 の不一致、見出しの欠落や順番違い、依頼の原文の既存部分の変更。失敗のときは何も書かれないこと)。
- `bun test` で、run が中断・エラーで終わったとき、対象が一致しないとき、HTML を書けなかったときに、run が失敗にならず `intent.html` も書かれないことを確かめる。
- 配布物に組み立ての関数の本体が入っていることを、呼び出し行ではなく関数の中身で確かめる。
- 既存の縮退テスト (`packages/spirits/test/extension-degradation.test.ts`) の期待値を購読の追加に合わせて更新し、残る機能の検査は弱めない。
- `openspec validate add-intent-edit-html --strict` と `bun run check` が通る。

## 未決事項

- 「run の終了が確定し、中断やエラーでないと分かった後」の境界をどの host イベントにするか (`agent_before_settle` で足りるか、Escape 中断やエラー終了をどう区別するか)。
- 「`intent.md` と一致したときだけ書く」の一致の厳密さ (観測パスと CLI 解決パスが正規化の差でずれる場合、どちらを正とするか)。
- 「依頼の原文の既存部分が変わっていないこと」の判定で、フェンスの長さと前後の空白の違いはどこまで許すか。
- 行数の警告を HTML 上の表示だけにするか、`intent.html` を作った時点の判定も通知に乗せるか。
- 同一 change で `intent.html` を開いたまま複数回 `/spirits-intent-apply` したときの古い HTML の扱い (SHA-256 不一致で止まる以外に誘導を書くか)。

## 依頼の原文

````text
## 依頼
propose で作られた intent.md を、ブラウザで確認・編集できる HTML を作る。利用者は HTML で intent.md を読み、必要なら書き直し、HTML が組み立てた貼り付け用の文をコピーして spirits の入力欄に貼る。貼り付けた文は spirits の新しいコマンド `/spirits-intent-apply` が受け取り、intent.md を置き換える。intent.md の置き換えに LLM は関わらない。

intent.md は、change で作りたい物を人間が確かめて直せる場所である。この HTML とコマンドで、レビューの前に意図をすり合わせられるようにする。レビュー結果の HTML と localhost での HTTP 配信は、この change には含めない。この change では、開発機でファイルを直接開いて使える状態までを作る。

前提（固定ホスト Pi 1.8.0 で確認済み）:
- `/opsx-update` などのプロンプトテンプレートは、引数の改行を空白に置き換える。複数行の全文は渡せない
- 拡張コマンドのハンドラには、コマンド名の後の文字列が改行を残したまま渡される
- 既存の更新手順（.pi/prompts/opsx-update.md）は、OpenSpec の成果物以外のファイルを書かない。intent.md はその対象ではない

## やること
1. intent.html の作成
- opsx-propose の run の終了が確定し、中断やエラーではないと分かった後に、対象 change のディレクトリに intent.html を書く。同じ名前で毎回上書きし、毎回パスを 1 回通知する
- 対象は、propose の後に intent.md を表示している既存の仕組み（packages/spirits/src/harness/intent/transcript.ts）の方法で候補を決める。そのうえで、openspec CLI で解決した change のディレクトリ（packages/spirits/src/verify/change-root.ts）の intent.md と一致したときだけ書く
- intent.md が無いとき、一致しないとき、対話モードでないときは書かない。書けなかったときも run は失敗にしない
- 後で `/spirits-intent-apply` が intent.md を置き換えたときにも、intent.html を作り直す

2. HTML の中身
- 外部の CSS・JS・フォント・画像を読まない 1 ファイルにする。スマホの幅でも読めるようにする
- intent.md の内容はエスケープして埋め込む。データを JSON で埋め込む場合は、`</script>` などが含まれても script 要素が閉じないようにエスケープする
- 編集欄は 4 つにする: Anchor、やること・やらないこと（ファイルと同じく 1 欄）、完了条件、未決事項。それぞれ現在の内容を初期値にする
- 依頼の原文は表示だけにして、編集させない。その下に「追加の依頼」の入力欄を置く
- 4 項目の本文の行数（見出し行と空行を除く）を入力中に数えて表示し、上限 60 行を超えたら警告する。組み立ては止めない
- HTML を作った時点の intent.md の SHA-256 を埋め込む

3. 貼り付け用の文の組み立て
- JavaScript で組み立てる。組み立ては 1 つの JS ファイルの純粋な関数にまとめ、同じファイルを HTML への埋め込みと bun test の両方で使う。埋め込み方は design で決める
- 見出しはテンプレート側で固定し、編集した値と切り離す。値の末尾に改行が無くても、次の見出しが値の行にくっつかないようにする
- どの欄も変えておらず、追加の依頼も空のときは、文を作らずに「変更はありません」と出す。追加の依頼だけを書いた場合は変更ありとして扱う
- 変更があるときは、1 行目を `/spirits-intent-apply <change>`、2 行目を `sha256: <埋め込んだ値>` にし、その後に編集後の全文をフェンスで囲んで置く。追加の依頼が書かれていれば、依頼の原文の節の末尾に「追加の依頼」として別のフェンスで足す
- フェンスは、中身にある最長のバッククォートの並びより長くする
- 「貼り付け用の文を作る」を押すとテキスト欄に表示し、コピーボタンを付ける。クリップボード API が使えないときはテキスト欄を全選択する

4. `/spirits-intent-apply` コマンド
- 既存のコマンドの置き場所に追加する。新しい層は作らない
- 受け取った文から change 名・SHA-256・全文を取り出す。形が違えば何も書かずに理由を通知する
- change のディレクトリは openspec CLI で解決する（change-root.ts）。解決できなければ何も書かない
- 現在の intent.md の SHA-256 が受け取った値と違えば、何も書かずに「HTML が古い」と通知する
- 全文の見出し 5 つ（Anchor、やること・やらないこと、完了条件、未決事項、依頼の原文）がこの順で揃っていること、依頼の原文の既存部分が変わっていないことを確かめる。違えば何も書かない
- intent.md を書き、intent.html を作り直し、置き換えたことを通知する
- 最後に、入力欄に 1 行 `/opsx-update <change> intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す` を入れる。送信は利用者が行う

5. 意図の改訂の規則を合わせる
- 本仕様 openspec/specs/opsx-intent/spec.md の要件「意図の改訂」を MODIFIED にする。利用者による直接編集に加えて、HTML で利用者が編集した全文を `/spirits-intent-apply` で書く改訂を認める。改訂の後にレビューまたは深い検証を行うという部分は残す
- packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md の改訂についての文を同じ内容に合わせ、version を上げる
- propose の run が既存の intent.md を書き換えない規則（packages/spirits/src/harness/intent/prompt.ts の節）は変えない

6. design の書き方
- 追加する境界（モジュール、イベントの購読、コマンド、ブラウザへのデータ受け渡し）ごとに、Decision に対価と撤回の条件を書く
- ファイルの書き込みは、既存の packages/spirits/src/harness/bundled-skills/index.ts の writeFileIfChanged と共通化しない。別に実装する理由と違いを design に書く

## やらないこと
- レビュー結果の HTML 化、localhost での HTTP 配信。そのための共通の層や部品を先回りして作ること
- 既存の更新手順（.pi/prompts/opsx-update.md、.pi/skills/openspec-update-change）の変更。update の run の後に intent.html を作り直すこと
- `/spirits-intent-apply` 以外の新しいコマンド。HTML から spirits への書き戻し。ブラウザ側での入力の保存（localStorage など）
- テンプレートを利用者が編集できるようにすること（設定ファイルなど）
- 未決事項を項目ごとに分けて回答させる入力欄
- propose の後に intent.md を画面に表示する既存の挙動の変更
- レビュー・深い検証のスキルの変更
- `--store` の識別子を HTML と貼り付けの往復で持ち回す専用の対応

## 完了条件
- intent.md のフィクスチャから HTML が作られることを bun test で確かめる（エスケープ、`</script>` を含む内容の埋め込み、4 つの編集欄の初期値、依頼の原文が編集欄にならないこと、SHA-256 の埋め込み）
- 組み立ての関数を bun test で確かめる（変更なし、追加の依頼だけ、1 欄だけ変更、末尾に改行の無い値、バッククォートやフェンスを含む内容、行数の数え方と 60 行超過の警告）
- `/spirits-intent-apply` を bun test で確かめる（成功して intent.md と intent.html が書かれ入力欄に 1 行が入る、形の不正、change が解決できない、SHA-256 の不一致、見出しの欠落や順番違い、依頼の原文の既存部分の変更。失敗のときは何も書かれないこと）
- run が中断・エラーで終わったとき、対象が一致しないとき、HTML を書けなかったときに、run が失敗にならず intent.html も書かれないことを bun test で確かめる
- 配布物に組み立ての関数の本体が入っていることを、呼び出し行ではなく関数の中身で確かめる
- 既存の縮退テスト（packages/spirits/test/extension-degradation.test.ts）の期待値を、購読の追加に合わせて更新する。残る機能の検査は弱めない
- `openspec validate add-intent-edit-html --strict` と `bun run check` が通る

## tasks.md の書き方
- タスクは実装とテストだけにする。ブランチ・commit・push などの git 操作、archive・sync、deep verify の実行をタスクにしない
- 利用者が行う実機確認（ブラウザで開く、編集して貼る、スマホで開く）はチェックボックスにせず、「Workflow follow-up」の箇条書きに置く
- 実運用で起きない状況（複数の propose を並行して走らせる、など）の計測やテストを入れない
````
