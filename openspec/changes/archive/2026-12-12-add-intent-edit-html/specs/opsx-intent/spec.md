# Spec Delta

## MODIFIED Requirements

### Requirement: 意図の改訂

意図の改訂は、利用者が `intent.md` を直接編集し、または意図編集 HTML で編集した全文を `/spirits-intent-apply` で書き込むことで行わなければならない。(MUST)
改訂の後は、レビューまたは深い検証を実行しなければならない。(MUST)
範囲を広げるときは、利用者が依頼の原文の節に追記しなければならない。(MUST)
承認の印のような別の仕組みを作ってはならない。(MUST NOT)
意図の手順は、既存の `intent.md` を書き換えてはならない。(MUST NOT)

#### Scenario: 利用者の編集が次の照合に反映される
- **GIVEN** 利用者が依頼の原文の節に 1 項追記した
- **WHEN** その change をレビューする
- **THEN** 追記した項を基準に intent と proposal の変更項目が照合される

#### Scenario: HTML 経由の改訂が次の照合に反映される
- **GIVEN** 利用者が意図編集 HTML で完了条件に 1 項足し、貼り付け用の文を `/spirits-intent-apply` に送った
- **WHEN** その change をレビューする
- **THEN** 足した項を基準に intent と proposal の変更項目が照合される

#### Scenario: 改訂は手順の外で行う
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** 意図の手順を実行する
- **THEN** 手順は `intent.md` を書き換えず、改訂は利用者の直接編集または意図編集 HTML からの貼り付けであると案内する

## ADDED Requirements

### Requirement: 意図編集 HTML の作成

正本は `intent.md` であり、`intent.html` はそれを作った時点の写しである。
システムは、`opsx-propose` ステップの run が中断でもエラーでもなく、自動的に続く処理 (リトライ・compaction・入力の続き) も無いと確定した後に限り、対象の `intent.md` と同じディレクトリへ `intent.html` を 1 回だけ書かなければならない。(MUST)
run の途中の境界 (settle 前) だけでは書いてはならない。(MUST NOT)
同じ名前で毎回上書きし、書いたときにはそのパスを 1 回だけ通知しなければならない。(MUST)

#### Scenario: propose の run の後に HTML が出る
- **GIVEN** `opsx-propose` の run が対象の `intent.md` を書いて正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** その `intent.md` と同じディレクトリの `intent.html` が書かれ、そのパスが 1 回通知される

#### Scenario: 中断した run では HTML を作らない
- **GIVEN** `opsx-propose` の run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `intent.html` は書かれない

#### Scenario: エラーで終わった run では HTML を作らない
- **GIVEN** `opsx-propose` の run がエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は書かれない

#### Scenario: settle の前の境界だけでは書かない
- **GIVEN** `opsx-propose` の run が正常な終わり方に見え、settle の前の境界だけを通過した
- **WHEN** まだ run の確定の通知が来ていない
- **THEN** `intent.html` は書かれていない

#### Scenario: 置き直しの後にも HTML が作り直される
- **GIVEN** `/spirits-intent-apply` が `intent.md` を置き換えた
- **WHEN** 置き換えが成功する
- **THEN** 同じ change の `intent.html` が新しい内容で作り直される

### Requirement: 意図編集 HTML の対象の一致

システムは、意図表示と同じ方法で決めた候補の `intent.md` が、`openspec` CLI がその change のディレクトリとして返す場所の `intent.md` であるときにだけ `intent.html` を書かなければならない。(MUST)
候補がその場所と違うとき、CLI が change を解決できないとき、対話端末以外で動いているときには、何も書いてはならない。(MUST NOT)

#### Scenario: CLI が指さない intent.md では書かない
- **GIVEN** run が観測した `intent.md` が archive へ移った change のものである
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は書かれず、run はいつも通り終わる

#### Scenario: CLI が解決できたが違う場所を指す場合は書かない
- **GIVEN** run が観測した `intent.md` のディレクトリと、CLI がその change 名に対して返すディレクトリが違う
- **WHEN** その run の終わりが確定する
- **THEN** どちらにも `intent.html` は書かれず、run はいつも通り終わる

#### Scenario: 対話端末以外では書かない
- **GIVEN** セッションが RPC または print モードで動いている
- **WHEN** 対象の `intent.md` が決まる run の終わりが確定する
- **THEN** `intent.html` は書かれない

### Requirement: 意図編集 HTML の best-effort

システムは、`intent.md` が無いとき、対象が一致しないとき、`intent.html` の書き込み先を開けないときに、何も書いてはならない。(MUST NOT)
一度開いた書き込み先への書込みの途中で失敗したときの既存の内容は、この要件が保証する範囲としない。その場合の `intent.html` は空または途中の内容になり得るが、正本の `intent.md` は書き換えない。apply の HTML 作り直しの失敗でも同じで、`intent.md` は保存済みとし、`intent.html` はその内容も有無も保証しない (旧版が残るとも、そもそも有るとも限らない)。
意図表示の対象の観測が行われない run では、`intent.html` も作らない。(MUST)
その失敗は run を失敗させず、意図の節・同梱スキル・意図表示・propose 自身の openspec の実行を変えてはならない。(MUST)

#### Scenario: 書き込み先を開けなければ何もしない
- **GIVEN** 対象の `intent.md` が決まっているが、そのディレクトリが `intent.html` の書き込み先を開かない (読み取り専用のディレクトリなど)
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は作られず (事前にあれば古いまま残る)、run は失敗せず、意図表示は従来どおり出る

#### Scenario: 意図表示の購読が無い run では HTML も作らない
- **GIVEN** 意図表示の購読をホストが拒否したセッションで、意図表示も縮退している
- **WHEN** 対象の `intent.md` に触れた `opsx-propose` の run が中断でもエラーでもなく終わる
- **THEN** `intent.html` は書かれず、run は失敗せず、縮退の通知は意図表示の 1 件だけである

#### Scenario: HTML 層の購読をホストが拒否しても他層が生きる
- **WHEN** `intent.html` を書く層の購読を拒否するホストで spirits 拡張を起動する
- **THEN** 中核機能と既存の意図の節・表示は登録され、その層だけが使えない旨が 1 回だけ通知される

### Requirement: 意図編集 HTML の単一ファイル化

`intent.html` は、外部の CSS・JS・フォント・画像を読まない 1 つの HTML ファイルでなければならない。(MUST)
利用者はそれを開発機で直接開いて読めなければならない。(MUST)
スマートフォン幅の画面でも読めるレイアウトでなければならない。(MUST)

#### Scenario: 外部参照が 0 件
- **WHEN** 生成した `intent.html` の中の外部リソースへの参照を数える
- **THEN** 外部の CSS・JS・フォント・画像の参照は 0 件である

### Requirement: 意図編集 HTML の編集欄

意図編集 HTML は、Anchor・やること・やらないこと (ファイルと同じく 1 欄)・完了条件・未決事項の 4 つの編集欄を持ち、それぞれに現在の `intent.md` の内容を初期値として置かなければならない。(MUST)
初期値は HTML に埋め込んだデータから復元し、本文に `</script>` やバッククォートを含む場合もそのまま復元しなければならない。(MUST)
依頼の原文は表示だけものとし、編集欄にしてはならない。(MUST NOT)
依頼の原文の下に「追加の依頼」の入力欄を置かなければならない。(MUST)

#### Scenario: 4 つの編集欄が現在の内容を映す
- **GIVEN** 5 項目を持つ `intent.md` のフィクスチャから `intent.html` を生成した
- **WHEN** 編集欄の内容を読む
- **THEN** 編集欄は 4 つで、それぞれの初期値が `intent.md` の対応する節の本文と一致する

#### Scenario: 原文は編集できない
- **WHEN** 生成した `intent.html` の依頼の原文の欄と「追加の依頼」の欄を見る
- **THEN** 依頼の原文は編集欄ではなく、その下に「追加の依頼」の編集欄がある

### Requirement: 意図編集 HTML の行数の警告

意図編集 HTML は、4 項目の本文の行数を入力中に数えて表示し、上限 60 行を超えたら警告しなければならない。(MUST)
数え方は意図の行数上限と同じ数え方 (見出し行と空行を除く合計) でなければならない。(MUST)
4 つの欄には節の見出しが入らないため、欄の中では空行だけを数え外し、`#` で始まる行 (引用したコマンドのシェルコメントや `#123` のような行) も本文として数える。(MUST)
警告は貼り付け用の文の組み立てを止めてはならない。(MUST NOT)

#### Scenario: 上限内の行数が出る
- **GIVEN** 4 項目の本文の合計が 40 行の `intent.md` から `intent.html` を生成した
- **WHEN** 行数の表示を読む
- **THEN** 40 行と上限 60 行が示され、警告は出ていない

#### Scenario: 超過でも組み立てられる
- **GIVEN** 利用者が編集欄を入力して 4 項目の合計が 61 行になった
- **WHEN** 行数の表示を読み、貼り付け用の文を作る操作を行う
- **THEN** 61 行と上限 60 行の警告が示され、貼り付け用の文は作られる

### Requirement: 意図編集 HTML の改版標識

システムは、`intent.html` を作った時点の `intent.md` の SHA-256 をその HTML に埋め込まなければならない。(MUST)

#### Scenario: SHA-256 が埋め込まれる
- **WHEN** `intent.md` のフィクスチャから `intent.html` を生成する
- **THEN** 埋め込まれた改版標識がその時点の `intent.md` の SHA-256 と一致する

### Requirement: 貼り付け用の文の組み立て

意図編集 HTML は、編集欄と「追加の依頼」から貼り付け用の文を組み立てて出さなければならない。(MUST)
どの編集欄も初期値のまま「追加の依頼」も空のときには、文を作らず変更が無いことを示さなければならない。(MUST)
「追加の依頼」だけが入っているときは変更ありとして文を作らなければならない。(MUST)
見出しは編集された値から独立でなければならず、値の末尾に改行が無いかどうかとかかわらず、次の見出しが値の行に居着く形にしてはならない。(MUST)

#### Scenario: 変更がなければ文を作らない
- **GIVEN** `intent.md` の改行が LF で、どの編集欄も初期値のまま「追加の依頼」も空である
- **WHEN** 貼り付け用の文を作る
- **THEN** 文は作られず、変更が無いことが示される

#### Scenario: 追加の依頼だけが変更あつかい
- **GIVEN** 4 つの編集欄は初期値のまま「追加の依頼」だけ書かれている
- **WHEN** 貼り付け用の文を作る
- **THEN** 変更ありとして文が作られ、追加の依頼が依頼の原文の節の末尾に別のフェンスで入る

### Requirement: 貼り付け用の文の形

変更があるときの貼り付け用の文は、1 行目が `/spirits-intent-apply <change>`、2 行目が `sha256: <HTML に埋め込まれた値>` でなければならない。(MUST)
その後に編集後の全文をフェンスで囲んで置かなければならない。(MUST)
フェンスは、囲む内容にある最長のバッククォートの並びより長く、かつバッククォート 3 つ以上でなければならない。(MUST)

#### Scenario: 1 欄だけの編集でも全文になる
- **GIVEN** 完了条件だけを編集した
- **WHEN** 貼り付け用の文を作る
- **THEN** 1 行目と 2 行目の後に、編集後の 5 項目の全文がフェンスで囲まれて入る

#### Scenario: バッククォートを含む内容も文を壊さない
- **GIVEN** 編集欄の内容にバッククォートの並びと `</script>` が含まれている
- **WHEN** 貼り付け用の文を作り、その文を表示するテキスト欄を読む
- **THEN** フェンスは内容より長く、テキスト欄には組み立てられた文がそのまま表示される

### Requirement: 貼り付け用の文の受け渡し

意図編集 HTML は、貼り付け用の文を作る操作の結果をテキスト欄に表示し、コピーする手段を付けなければならない。(MUST)
貼り付けた文がターミナルの入力欄を通るとき、タブは空白に、CR は LF に変わる。編集欄のタブと CR が disk へそのまま運ばれる保証はない。
クリップボードへ書き込めないときには、テキスト欄を全選択しなければならない。(MUST)
ブラウザ側で入力の内容を保存してはならない。(MUST NOT)

#### Scenario: 作った文がコピーできる
- **WHEN** 貼り付け用の文を作る操作を行う
- **THEN** 文がテキスト欄に表示され、コピーするボタンが添えられる

#### Scenario: クリップボードが使えなければ全選択する
- **GIVEN** クリップボード API が使えない画面で貼り付け用の文を作った
- **WHEN** 結果の表示が終わる
- **THEN** テキスト欄の内容が全選択される

### Requirement: `/spirits-intent-apply` の受け取り

システムは拡張コマンド `/spirits-intent-apply` を提供し、コマンド名の後の文字列から change 名・改版標識・全文を取り出さなければならない。(MUST)
host はコマンド名を取り除いてハンドラに渡すため、受け取る文字列の 1 行目は `<change>` であり、解析はその形で行う。(MUST)
change のディレクトリは `openspec` CLI の解決結果で決める。(MUST)
形が違い、change を解決できないときには、何も書かずに理由を通知しなければならない。(MUST)

#### Scenario: 貼り付けた文からコマンド名を除いた形が解析の入力になる
- **GIVEN** 1 行目 `/spirits-intent-apply add-foo`、2 行目 `sha256: <値>`、その後に全文のフェンスがある文を画面に貼る
- **WHEN** host がコマンド名を取り除いてハンドラに渡す
- **THEN** ハンドラが受け取る文字列の 1 行目は `add-foo` で、その形のまま change 名・改版標識・全文が取り出される

#### Scenario: 形の違う入力は何も書かない
- **WHEN** 改版標識の行もフェンスもない文字列を `/spirits-intent-apply` に送る
- **THEN** `intent.md` は変わらず、理由が通知される

#### Scenario: 解決できない change では何も書かない
- **GIVEN** 貼り付け用の文の change 名が CLI で解決できない
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** どのファイルも変わらず、理由が通知される

### Requirement: `/spirits-intent-apply` の改訂の判定

システムは、現在の `intent.md` の SHA-256 が受け取った改版標識と違うときに何も書かず、HTML が古いことを通知しなければならない。(MUST)
受け取った全文が見出し 5 つをこの順で持つことを確かめ、見出しの走査はバッククォート 3 つ以上のフェンスの中を見てはならない。(MUST)
依頼の原文の節は、disk のその節と一致するか、その内容を前方に保ち後ろに有効なフェンスブロック 1 個だけを続ける形なければならない。(MUST)
一致の判定では空白・タブ・行末の正規化をしてはならない。(MUST NOT)
上のどれかを満たさない受け取りには、`intent.md` にも `intent.html` にも書いてはならない。(MUST NOT)
受け取った依頼の原文の既存部分が disk のその節と一致しないとき (エディタがタブや CR を変えた場合を含む) は、何も書かず `intent.md` の直接編集を案内する。有効な追記 1 個は不一致にしない。(MUST)
disk の原文にタブや CR があることだけを理由には拒否しない。(MUST NOT)

#### Scenario: 古い HTML では書かない
- **GIVEN** HTML を作った後に `intent.md` が直接編集されている
- **WHEN** その HTML から作った貼り付け用の文を送る
- **THEN** `intent.md` は変わらず、HTML が古いことが通知される

#### Scenario: 見出しの欠落と順番違いでは書かない
- **WHEN** 見出しの 1 つが無い、または見出しの順が違う全文を載せた文を送る
- **THEN** `intent.md` は変わらず、理由が通知される

#### Scenario: 原文の既存部分を変えたら書かない
- **WHEN** 依頼の原文の既存の行を消したり変えたりした全文を載せた文を送る
- **THEN** `intent.md` は変わらず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: エディタがタブを変えただけでも書かない
- **GIVEN** 依頼の原文の節の内容が、タブ 1 個を空白に置き換えられただけの文がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** `intent.md` は変わらず、正規化は行われず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: フェンスの中の見出しは節に数えない
- **GIVEN** 追加の依頼のフェンスの中に `## Anchor` の行がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** 見出しの順序の判定はフェンスの中を見ず、追記 1 個として `intent.md` に書かれる

### Requirement: `/spirits-intent-apply` の成功時の挙動

システムは、改訂の判定を通った受け取りに対して `intent.md` を書き、同じ change の `intent.html` を作り直し、置き換えたことを通知しなければならない。(MUST)
`intent.md` の書き換えが通った後に `intent.html` の作り直しだけが失敗したときは、`intent.md` は保存済みで、`intent.html` は作り直しに失敗しその内容や有無は保証しないことを、成功時の通知とは違う文で通知しなければならない。(MUST)
`intent.html` の書き込みの失敗で `intent.md` の書き換えを戻してはならない。(MUST NOT)
次の手順として `/opsx-update <change> intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す` を 1 行入力欄へ入れるのは、`intent.md` も `intent.html` も書けたときだけとし、送信は利用者に委ねなければならない。(MUST)

#### Scenario: 成功時に 3 つの副作用が揃う
- **GIVEN** 改版標識と見出しの条件を満たす貼り付け用の文がある
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` が新しい全文に置き換わり、`intent.html` が作り直され、置き換えたことが通知される

#### Scenario: 次の手順は入力欄に入るだけで送信しない
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** 入力欄に `/opsx-update <change> …` の 1 行が入り、そのリクエストは送信されない

#### Scenario: HTML の作り直しだけが失敗しても intent は保存する
- **GIVEN** 改訂の判定を通った文があり、`intent.html` の書き込み先が書けない状態である
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` は新しい全文に置き換わったままで、成功時とは違う「保存済み / HTML の作り直しに失敗し、その内容や有無は保証しない」の 1 件の通知が出る。入力欄には何も入らない

#### Scenario: 失敗時にはファイルへの変化が無い
- **GIVEN** 改版標識が合わない貼り付け用の文がある
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` も `intent.html` も変更されない
