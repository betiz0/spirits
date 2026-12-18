# Spec Delta

## MODIFIED Requirements

### Requirement: 意図ファイルの内容

`intent.md` は Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の 5 項目だけを含まなければならない。(SHALL)
Original Request は、利用者が依頼として送った本文をモデルが写したものでなければならない。(SHALL)
変更名だけの入力では、変更名を書き、依頼文が無いことを明記しなければならない。(MUST)
依頼文を参照できないときは、参照できないことを Original Request の節に明記しなければならない。(MUST)
引数を本文に含めない利用者テンプレートは、propose 自体が依頼を受け取れないため対象外とする。
厳密な一致を要求してはならない。(MUST NOT)
機密情報の伏せ字は対象外とする。
添付は有無だけを書き、内容を保存してはならない。(MUST)
Completion Criteria は外から観測できる形で書き、Open Questions は書き出すだけで埋めてはならない。(MUST)

#### Scenario: 5 項目だけの意図ファイル
- **WHEN** 意図の手順が `intent.md` を書く
- **THEN** 見出しは Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の 5 つだけで、Completion Criteria の各項目がコマンドまたは観測可能な結果で書かれている

#### Scenario: 依頼の原文を残す
- **WHEN** `/opsx-propose ユーザー認証を追加する` の依頼から意図を書く
- **THEN** Original Request の節に `ユーザー認証を追加する` が現れる

#### Scenario: 変更名だけの依頼
- **WHEN** `/opsx-propose add-foo` の依頼から意図を書く
- **THEN** Original Request の節に `add-foo` が現れ、依頼文が無いことが明記される

#### Scenario: 添付は有無だけを残す
- **GIVEN** 依頼に画像が添付されている
- **WHEN** 意図を書く
- **THEN** `intent.md` に画像データは含まれず、添付があったことだけが書かれている

### Requirement: 意図ファイルの行数上限

`## Original Request` 以外の 4 項目について、見出し行と空行を除いた本文の行数の合計は 60 行以下でなければならない。(MUST)
Original Request の節の行は数えてはならない。(MUST NOT)
`sprt-opsx-review-change` と `sprt-opsx-verify-deep` は、対象 change の合計が 60 行を超える場合、その超過を指摘として報告しなければならない。(SHALL)
数え方はスキル、レビュー、深い検証で同じ文を使わなければならない。(MUST)

#### Scenario: 上限内の意図
- **WHEN** 4 項目の本文が合計 60 行の `intent.md` をレビューする
- **THEN** レビューと深い検証は行数超過を報告しない

#### Scenario: 上限超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レビューまたは深い検証のレポートに、61 行と上限 60 行を示す超過の指摘が現れる

### Requirement: 意図編集 HTML の編集欄

意図編集 HTML は、Anchor・In and Out of Scope (ファイルと同じく 1 欄)・Completion Criteria・Open Questions の 4 つの編集欄を持ち、それぞれに現在の `intent.md` の内容を初期値として置かなければならない。(MUST)
初期値は HTML に埋め込んだデータから復元し、本文に `</script>` やバッククォートを含む場合もそのまま復元しなければならない。(MUST)
Original Request は表示だけものとし、編集欄にしてはならない。(MUST NOT)
Original Request の下に「追加の依頼」の入力欄を置かなければならない。(MUST)

#### Scenario: 4 つの編集欄が現在の内容を映す
- **GIVEN** 5 項目を持つ `intent.md` のフィクスチャから `intent.html` を生成した
- **WHEN** 編集欄の内容を読む
- **THEN** 編集欄は 4 つで、それぞれの初期値が `intent.md` の対応する節の本文と一致する

#### Scenario: 原文は編集できない
- **WHEN** 生成した `intent.html` の Original Request の欄と「追加の依頼」の欄を見る
- **THEN** Original Request は編集欄ではなく、その下に「追加の依頼」の編集欄がある

### Requirement: `/spirits-intent-apply` の改訂の判定

現在の `intent.md` の SHA-256 が改版標識と違えば何も書かず、HTML が古いことを通知する。(MUST)
全文の見出しが Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の順であることを確かめ、バッククォート 3 つ以上のフェンスの中は見出しに数えない。(MUST)
Original Request は disk の節と一致するか、その内容を前に保ち後ろへ有効なフェンス 1 個だけを続ける。(MUST)
一致では空白・タブ・行末を正規化しない。(MUST NOT)
上を満たさない受け取りは `intent.md` にも `intent.html` にも書かない。(MUST NOT)
Original Request の既存部分が disk と違うとき (タブや CR の変更を含む) は何も書かず、直接編集を案内する。有効な追記 1 個は不一致にしない。(MUST)
disk の原文のタブや CR だけを理由に拒否しない。(MUST NOT)

#### Scenario: 古い HTML では書かない
- **GIVEN** HTML を作った後に `intent.md` が直接編集されている
- **WHEN** その HTML から作った貼り付け用の文を送る
- **THEN** `intent.md` は変わらず、HTML が古いことが通知される

#### Scenario: 見出しの欠落と順番違いでは書かない
- **WHEN** 見出しの 1 つが無い、または見出しの順が違う全文を載せた文を送る
- **THEN** `intent.md` は変わらず、理由が通知される

#### Scenario: 原文の既存部分を変えたら書かない
- **WHEN** Original Request の既存の行を消したり変えたりした全文を載せた文を送る
- **THEN** `intent.md` は変わらず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: エディタがタブを変えただけでも書かない
- **GIVEN** Original Request の節の内容が、タブ 1 個を空白に置き換えられただけの文がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** `intent.md` は変わらず、正規化は行われず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: フェンスの中の見出しは節に数えない
- **GIVEN** 追加の依頼のフェンスの中に `## Anchor` の行がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** 見出しの順序の判定はフェンスの中を見ず、追記 1 個として `intent.md` に書かれる
