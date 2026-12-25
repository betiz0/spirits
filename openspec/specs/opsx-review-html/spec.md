# opsx-review-html Specification

## Purpose

実装前レビュー (`sprt-opsx-review-change`) の run 終了時に、レビュー結果を対象 change のディレクトリの単一ファイル `review.html` として作り、利用者が `intent.md` を確かめながら判断事項に答え、修正用の文をコピーして spirits に貼り返せるようにする。

## Requirements

### Requirement: レビュー結果 HTML の作成

システムは、`sprt-opsx-review-change` ステップの run が中断でもエラーでもなく、自動的に続く処理 (リトライ・compaction・入力の続き) も無いと確定した後に限り、対象 change のディレクトリへ `review.html` を 1 回書かなければならない。(MUST)
HTML の本文は、その run の最終回答 (レビュー結果) から作らなければならない。(MUST)
run の途中の境界 (settle 前) だけでは書いてはならない。(MUST NOT)
同じ名前で毎回上書きし、書いたときにはそのパスを 1 回だけ通知し、配信できているときはその同じ通知に URL を含めなければならない。(MUST)
配信できていないときは、その URL を含めてはならない。(MUST NOT) 書き込みが待ち受けを起こすことはない (「レビュー結果 HTML は配信を起こさない」)。

#### Scenario: レビューの run の後に HTML が出る
- **GIVEN** `sprt-opsx-review-change` の run が選択肢の付いた Q を 2 つ以上含むレビュー結果を返して正常に終わり、意図編集 HTML の書き込みが既に待ち受けを起こしている
- **WHEN** その run の終わりが確定する
- **THEN** 対象 change のディレクトリに `review.html` が書かれ、そのパスと配信 URL を載せた通知が 1 回出る

#### Scenario: 配信していなければパスだけの通知が出る
- **GIVEN** まだ待ち受けが起きていないセッションで正常なレビューが終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれ、通知は待ち受けを増やさず URL を含まない

#### Scenario: 中断した run では HTML を作らない
- **GIVEN** `sprt-opsx-review-change` の run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `review.html` は書かれない

#### Scenario: エラーで終わった run では HTML を作らない
- **GIVEN** `sprt-opsx-review-change` の run がエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれない

#### Scenario: settle の前の境界だけでは書かない
- **GIVEN** レビューの run が正常な終わり方に見え、settle の前の境界だけを通過した
- **WHEN** まだ run の確定の通知が来ていない
- **THEN** `review.html` は書かれていない

#### Scenario: 同じ名前で上書きされる
- **GIVEN** 同じ change で既に `review.html` がある
- **WHEN** もう一度レビューが走ってその run が正常に終わる
- **THEN** 同じ `review.html` が新しいレビュー結果の内容で上書きされ、`review.html` が連番になることはない

### Requirement: レビュー結果 HTML の対象の一致

システムは、レビューを開いた入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数の change 名を `openspec` CLI が返すディレクトリを対象として `review.html` を書かなければならない。(MUST)
CLI の答えを run をまたいで保持してはならない。(MUST NOT)
第 1 引数が無いとき、`--store` が付いたとき、および CLI がその change 名を解決できないときには、何も書かず、その旨を 1 回通知しなければならない。(MUST)
`@file` と instruction が続く入力では書く。(MUST)
書き込みと読み取りは CLI が返したディレクトリの内側に限る。最終シンボリックリンクを追って外側のファイルを読んだり書いたりしてはならない。(MUST NOT)
対話端末以外で動いているときには、書いてはならない。(MUST NOT)
この層の読み書きの失敗は run を失敗させてはならない。(MUST NOT)

#### Scenario: 第 1 引数の change のディレクトリに書く
- **GIVEN** `/skill:sprt-opsx-review-change add-sample` が開いた run が正常に終わり、CLI が `add-sample` のディレクトリを返す
- **WHEN** その run の終わりが確定する
- **THEN** そのディレクトリに `review.html` が書かれる

#### Scenario: 名前が無いときは書かず通知する
- **GIVEN** 引数の無い `/skill:sprt-opsx-review-change` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれず、対象が決まらない旨の通知が 1 回出る

#### Scenario: 解決できない change は書かず通知する
- **GIVEN** 第 1 引数の change 名を CLI が解決できない (不在、CLI 不在、非 0 終了、timeout)
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれず、その旨が 1 回通知され、run は成功して終わる

#### Scenario: @file と instruction が続く入力では書く
- **GIVEN** `/skill:sprt-opsx-review-change add-sample @openspec/changes/add-sample/review1.md 指摘解消の確認` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 対象 change のディレクトリに `review.html` が書かれる

#### Scenario: 第 1 引数の後ろにほかの引数があれば書かず通知する
- **GIVEN** `/skill:sprt-opsx-review-change add-sample --store other-repo` のように、第 1 引数の後ろに保存対象外の `--store` 指定が続く入力でレビューが開かれた ("ほかの引数" は `@file` と instruction ではなく `--store` を指す)
- **WHEN** その run の終わりが確定する
- **THEN** どのディレクトリにも `review.html` は書かれず、対象が決まらない旨の通知が 1 回出る

#### Scenario: 対話端末以外では書かない
- **GIVEN** セッションが RPC、print、または json モードで動いている
- **WHEN** 対象が決まるレビューの run の終わりが確定する
- **THEN** `review.html` は書かれない

#### Scenario: 書き込み先がシンボリックリンクなら書かない
- **GIVEN** 対象のディレクトリに `review.html` としてシンボリックリンクがあり、別のファイル (`intent.md` など) を指している
- **WHEN** 正常に終わったレビューの後に HTML を書く
- **THEN** リンク先は変わらず、`review.html` も新しい内容で置き換わらず、run は成功して終わる

### Requirement: レビュー結果 HTML の書き込みの保証範囲

`review.html` への書き込みは、最終シンボリックリンクを拒否する開き方で行う。一度開いた書き込み先への書き込みの途中で失敗したときの既存の内容、`review.html` の位置に通常ファイル以外 (ディレクトリ・FIFO など) が置かれている場合の結果、および `review.html` が別のファイルとハードリンクで実体を共有している場合にその共有先に及ぶ結果は、この要件が保証する範囲としない (`intent.html` と同じ扱い)。書き込みが `review.html` 以外を開くことはなく、実体を共有している場合を除いて `intent.md` とほかのファイルは書き換えない。(MUST NOT)
読み書きと生成の失敗は、`intent.md` が読めない場合 (「intent.md なし」と表示してページを作る) を総則から除き、通知を出さない。(MUST NOT) 書き込みを始める前の失敗は何も変えない。書き込みを始めた後の失敗は成功の通知を出さないが、元の `review.html` の内容は保証しない。

#### Scenario: 書き込み先を開けなければ既存のまま終わる
- **GIVEN** 書き込み先を開けない (対象ディレクトリの `review.html` の位置にディレクトリが置かれている、または対象ディレクトリ自体が開かれない)。開けてしまう通常ファイル以外は要件本文のとおり保証しない
- **WHEN** 正常に終わったレビューの後に HTML を書く
- **THEN** 書き込みは行われず、その場にあるほかの内容も変えず、通知も出ず、run は成功して終わる

### Requirement: レビュー結果 HTML の単一ファイル化とエスケープ

`review.html` は、外部の CSS・JS・フォント・画像を読まない 1 つの HTML ファイルでなければならない。(MUST)
スマートフォン幅の画面でも読めるレイアウトでなければならない。(MUST)
intent.md とレビュー結果は、マークアップとして解釈される形で埋め込んでってはならない。(MUST NOT)
ページは回答を保存してはならない。(MUST NOT) 同じページを読み込めば選択と入力は失われ、ほかのページやセッションへも持ち越さない。

#### Scenario: 外部参照が 0 件
- **WHEN** 生成した `review.html` の中の外部リソースへの参照を数える
- **THEN** 外部の CSS・JS・フォント・画像の参照は 0 件である

#### Scenario: 埋め込んだ内容がマークアップにならない
- **GIVEN** intent.md とレビュー結果が `<script>`、`</script>`、`<img src=x onerror=alert(1)>` を含む文字列を含む
- **WHEN** `review.html` を生成して開く
- **THEN** その内容を持つ要素は閉じたまま終わり、要素は増えない
- **AND** ページは埋め込まれたデータを読み出せる

#### Scenario: 回答はページに残らない
- **GIVEN** Q の選択と自由入力を書いた `review.html` を開いている
- **WHEN** 同じ場所をもう一度開く
- **THEN** 選択も入力も入っていない

### Requirement: intent.md の表示と意図編集ページへのリンク

レビュー結果 HTML は、上部に HTML を作った時点の `intent.md` の全文を表示し、相対リンク `intent.html` を付けなければならない。(MUST)
`intent.md` が無いとき、有っても通常ファイルではないとき (シンボリックリンクなど)、および開いて読めないときは、「intent.md なし」と表示し、リンクを出してはならない。(MUST) 読めないことは存在しないことと同じ扱いとし、ページを作ることを止めない。
レビュー結果 HTML は、`intent.md` を書き換える手段と `intent.md` の編集欄を持ってはならない。(MUST NOT) 意図の改訂は意図編集 HTML とその受け取りコマンドだけが担う。

#### Scenario: intent.md の全文とリンクが出る
- **GIVEN** 対象 change に読める通常ファイルの `intent.md` がある
- **WHEN** `review.html` を生成する
- **THEN** 上部にその全文が表示され、`intent.html` への相対リンクがある

#### Scenario: intent.md が無いときの表示
- **GIVEN** 対象 change に `intent.md` が無い
- **WHEN** `review.html` を生成する
- **THEN** 「intent.md なし」と表示され、`intent.html` へのリンクは無い

#### Scenario: intent.md がシンボリックリンクのときの表示
- **GIVEN** 対象 change の `intent.md` がディレクトリの外を指すシンボリックリンクである
- **WHEN** `review.html` を生成する
- **THEN** 「intent.md なし」と表示され、リンクもリンク先の内容も出ない

#### Scenario: 書き戻しの手段が無い
- **WHEN** 生成した `review.html` のフォーム、送信、XHR の呼び出しを数える
- **THEN** サーバーへデータを送る要素とコードは 0 件であり、`intent.md` を編集する欄も無い

### Requirement: 判断事項の質問形式

レビュー結果 HTML は、`## User Decisions` 節から各 Q-n について、`- Question:`、選択肢のラジオボタン、`- Facts:`、`- Recommendation:` を提示する。(MUST) 引用やほかの節の同じ形の見出しは Q にしない。
選択肢が取れない Q には「自分の案」の自由入力欄だけを出し、最初から使えるようにする。ページ全体を失敗としない。(MUST NOT)
選択肢がある Q では、最後のラジオボタンに「自分の案」を置き、選んだときだけ自由入力欄を使えるようにする。(MUST)
各 Q に「補足」の自由入力欄を 1 つ付ける。(MUST)
推奨は表示するだけで、初期選択にしてはならない。(MUST NOT)
`- Ruling: mechanical` の指摘 (R-n) は一覧で表示し、`- Ruling: needs decision` の R-n は一覧に出してはならない。(MUST)
Q-n の後に、Q に属さない「全体への指示」の自由入力欄を 1 つ置く。(MUST)
全文は参照用に下部へ出す。(MUST)

#### Scenario: 選択肢の付いた Q がラジオで出る
- **GIVEN** 選択肢の付いた Q を 2 つ含むレビュー結果のフィクスチャから `review.html` を生成した
- **WHEN** ページを読む
- **THEN** Q ごとに `- Question:`・番号付きの選択肢のラジオ・`- Facts:`・`- Recommendation:`・「自分の案」と「補足」の欄があり、いずれも選択されていない

#### Scenario: 選択肢が無い Q は自分の案だけ
- **GIVEN** 選択肢の無い Q を含むレビュー結果のフィクスチャから `review.html` を生成した
- **WHEN** ページを読む
- **THEN** その Q には「自分の案」の自由入力欄があり、有効化のための操作は要らず、ラジオボタンは無く、他の Q とページ全体はいつもどおり出ている

#### Scenario: 機械的な R-n の一覧
- **GIVEN** `- Ruling: mechanical` の R と `- Ruling: needs decision` の R が混在するレビュー結果から `review.html` を生成した
- **WHEN** ページを読む
- **THEN** `mechanical` の R-n だけの一覧があり、推奨の選択肢は選ばれていない

### Requirement: 修正用の文の形

レビュー結果 HTML が組み立てる修正用の文は、1 行目を `/skill:openspec-update-change <change>` としたものでなければならない。(MUST)
自由入力は 1 件ずつ区切って引用し、改行やバッククォートを含む内容でも文の構造が崩れてはならない。(MUST NOT)
全体への指示が空のときには、その節を入れてはならない。(MUST NOT)

#### Scenario: 選択肢だけを選んだ文
- **GIVEN** Q に選択肢を 1 つ選び、補足と全体への指示が空の回答を渡す
- **WHEN** 修正用の文を組み立てる
- **THEN** 1 行目が `/skill:openspec-update-change add-sample` で、その Q の Q 番号・選択肢・固定文を含み、補足と全体への指示の節は無い

#### Scenario: 自分の案と補足を含む文
- **GIVEN** 1 つの Q で「自分の案」を選び、改行とバッククォートを含む自由入力と補足を入れる
- **WHEN** 修正用の文を組み立てる
- **THEN** その Q の節に「自分の案」として引用された内容と補足が 1 件ずつ区切られて入り、他の節の構造は変わらない

#### Scenario: 全体への指示が入る
- **GIVEN** 回答した Q と全体への指示を渡す
- **WHEN** 修正用の文を組み立てる
- **THEN** Q の節の後ろに「全体への指示」の節が増える
- **AND** 全体への指示が空のときはその節が増えない

### Requirement: 修正用の文が伝える内容

修正用の文は、選んだ選択肢の名前と説明、機械的な R-n の対象と修正の方向性を、レビュー結果を読まなくてもわかる形で入れなければならない。(MUST)
文の末尾には、回答した Q・機械的な R-n・全体への指示だけを見ること、選択と自由入力は利用者の決定として扱うこと、範囲の基準は intent.md (無ければ proposal の Why と What Changes) で範囲外は「次の候補」として報告すること、未回答の Q を反映しないこと、intent.md を変えないこと、git 操作・archive・sync をしないことを示す固定文を置かなければならない。(MUST)

#### Scenario: 選択肢の説明と機械的な R-n の中身が入る
- **GIVEN** 選択肢を 1 つ選び、判断が機械的の R-n があるページで修正用の文を作る
- **WHEN** 組み立てた文を読む
- **THEN** 選んだ選択肢の名前と説明、その R-n の対象と修正の方向性が文に出ており、受け手がレビュー結果を開かなくても何を直すべきかわかる

#### Scenario: 固定文が末尾に並ぶ
- **WHEN** 回答した Q があるページで修正用の文を組み立てる
- **THEN** 文の末尾に、範囲の基準・未回答の Q を反映しないこと・intent.md を変えないこと・git 操作と archive と sync をしないことを示す列が置かれる

### Requirement: 修正用の文を作るとコピー

レビュー結果 HTML は、「修正用の文を作る」操作でテキスト欄に組み立てた文を表示し、コピーボタンを付けなければならない。(MUST)
クリップボード API が使えないとき、または失敗したときには、テキスト欄を全選択しなければならない。(MUST)
回答した Q、機械的な R-n、全体への指示がどれも無いときには、文を作らず「反映するものはありません」と表示しなければならない。(MUST)

#### Scenario: 文を作ってコピーする
- **GIVEN** 選択肢を選ぶか全体への指示を書いたページを開いている
- **WHEN** 「修正用の文を作る」を押す
- **THEN** テキスト欄に組み立てた文が表示され、コピーボタンがその文をコピーする

#### Scenario: 何も無いときは文を作らない
- **GIVEN** 回答した Q が無く、判断が機械的の R-n も無く、補足と全体への指示も空のページを開いている
- **WHEN** 「修正用の文を作る」を押す
- **THEN** テキスト欄は空のまま、「反映するものはありません」と表示される

#### Scenario: 機械的な R-n だけがあっても文を作る
- **GIVEN** どの Q も選んでいないが判断が機械的の R-n があるページを開いている
- **WHEN** 「修正用の文を作る」を押す
- **THEN** 機械的な R-n の節と固定文を含む文がテキスト欄に出る

#### Scenario: クリップボードが使えなければ全選択する
- **GIVEN** クリップボード API が使えない、または呼び出しが失敗する
- **WHEN** コピーの操作をする
- **THEN** テキスト欄が全選択され、自分でコピーするよう促す表示が出る

### Requirement: レビュー結果 HTML の取得

システムは、意図編集 HTML が既に起こした待ち受けに対する `GET /<change>/review.html` に、`openspec` CLI がその change のディレクトリとして返す場所の通常ファイル `review.html` の、その時点の内容を `text/html; charset=utf-8` で返さなければならない。(MUST)
待ち受けが無いときは応答せず、待ち受けそのものも起こしてはならない。(MUST NOT) 意図編集 HTML の既存の応答も変えてはならない。(MUST NOT)
HEAD は同じ状態を本文なしで返さなければならない。(MUST)
応答は本文を保存しないよう指示しなければならない。(MUST)
取得が `review.html` と `intent.md` の内容を変えてはならない。(MUST NOT)

#### Scenario: review.html が返る
- **GIVEN** 意図編集 HTML の書き込みで既に動いている待ち受けがあり、既定の設定 (アドレスもポートも変えていない) で、change が解決でき、そのディレクトリに通常ファイルの `review.html` がある
- **WHEN** 資格情報なしで `GET /<change>/review.html` を送る
- **THEN** 状態は 200 で、`Content-Type` は `text/html; charset=utf-8`、本文はそのファイルの内容であり、`Cache-Control` は `no-store` である

#### Scenario: 書き換えたあとは新しい内容が返る
- **GIVEN** 一度返した `review.html` がディスク上で書き換わった
- **WHEN** 同じパスを再び GET する
- **THEN** 本文は書き換えたあとの内容である

#### Scenario: ファイルが無いときは 404
- **GIVEN** change は解決できるが、そのディレクトリに `review.html` が無い
- **WHEN** `GET /<change>/review.html` を送る
- **THEN** 状態は 404 である

#### Scenario: クエリ文字列はパスの一致を壊さない
- **GIVEN** 対象の `review.html` がある
- **WHEN** `GET /<change>/review.html?x=1` を送る
- **THEN** 状態は 200 で、本文はそのファイルの内容である

### Requirement: レビュー結果 HTML は配信を起こさない

レビュー結果 HTML の作成は、読み取り専用のサーバーを起動してはならない。(MUST NOT) 配信は、意図編集 HTML が既に起動した待ち受けがそのまま担う。
レビューページの待ち受けアドレスとポートは、意図編集 HTML の設定 (`SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT`) をそのまま使い、レビューページだけの設定を持たない。(MUST)

#### Scenario: 意図編集 HTML の無いセッションでは配信されない
- **GIVEN** 対話端末のセッションで、まだ意図編集 HTML もレビュー結果 HTML も書いていない
- **WHEN** 正常に終わったレビューの後に `review.html` が書かれる
- **THEN** 待ち受けは増えず、通知に URL は含まれず、ファイルはディスク上に置かれる
- **AND** ローカルではそのファイルを直接開ける

#### Scenario: 他の書き込みとサーバーを共有する
- **GIVEN** 意図編集 HTML の書き込みで配信が既に始まっている
- **WHEN** レビューの run の後に `review.html` を書く
- **THEN** 新しい待ち受けは増えず、`intent.html` と `review.html` がその一つの待ち受けで返る
