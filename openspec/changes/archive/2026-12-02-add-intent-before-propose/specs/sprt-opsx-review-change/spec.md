## ADDED Requirements

### Requirement: 意図からの変更項目の照合

スキルは、`changeRoot` に `intent.md` があるとき、依頼の原文だけを根拠に次を照合する。(SHALL)
- `intent.md` の Anchor・やること・完了条件の各項目が依頼の原文から辿れるか。
- proposal の各変更項目が `intent.md` の項目から辿れるか。

辿れない項目は要判断とする。(MUST)
「やらないこと」は Anchor・やること・完了条件に優先し、反する項目を範囲外とする。(MUST)
intent の範囲外の要求は Blocker にせず次の候補にする。
既存の判定への追加で重大度を下げない。(MUST NOT)
同じ項目に既存の判定と意図の照合が当たるときは既存の指摘だけを残し、意図から辿れない、または「やらないこと」に反する場合だけ、重大度・判定を保ったまま意図の指摘を併記する。(MUST)
Blocker が無く未回答の要判断なら「判断待ち」とする。(MUST)
`intent.md` が無い change では照合しない。(MUST NOT)
4 項目が 60 行を超える場合は超過を指摘する。(SHALL)

#### Scenario: 2 段とも辿れる
- **WHEN** `intent.md` の Anchor・やること・完了条件のすべてが依頼の原文から辿れ、proposal の変更項目がすべて `intent.md` の項目から辿れる
- **THEN** 意図からの照合を理由にした指摘は出ない

#### Scenario: 原文から辿れない項目
- **WHEN** `intent.md` の Anchor、やること、完了条件のいずれかに、依頼の原文のどの項目からも辿れない項目がある
- **THEN** その項目が要判断として報告される

#### Scenario: 辿れない変更項目は要判断
- **WHEN** proposal の変更項目に、`intent.md` のどの項目からも辿れないものがある
- **THEN** その項目が「今回から外す」と「利用者が依頼の原文の節に追記してから再レビューする」の 2 択の要判断として報告され、Blocker も validate のエラーも無ければ実装開始は利用者の回答まで判断待ちになる

#### Scenario: やらないことに反する項目は範囲外
- **WHEN** proposal の変更項目が `intent.md` の「やらないこと」に反し、Anchor・やること・完了条件には沿っている
- **THEN** その項目が範囲外として報告される。既存の規則も同じ項目を指摘しているときは、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 意図に沿う項目は既存の指摘だけを残す
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` の項目から辿れ、`intent.md` の「やらないこと」に反しない
- **THEN** その項目は Blocker のまま報告され、意図の照合を理由に重大度が下がらず、意図の指摘は併記されない

#### Scenario: 意図の側にも独立した指摘があるときだけ併記する
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` のどの項目からも辿れない、または「やらないこと」に反する
- **THEN** その項目は Blocker のまま報告され、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 範囲外の要求は次の候補
- **WHEN** 指摘が `intent.md` の範囲外の機能または保証を求める
- **THEN** その指摘は Blocker にされず、次の候補として分けて報告される

#### Scenario: 意図の無い change では照合しない
- **WHEN** 対象 change に `intent.md` が無い
- **THEN** 意図からの照合は行われず、従来どおり提案以降の成果物どうしが照合される

#### Scenario: 行数超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レポートに、上限 60 行に対する超過の指摘が現れる

### Requirement: 意図の照合の数え方

スキルは、`intent.md` の行数を、`## 依頼の原文` 以外の 4 項目について見出し行と空行を除いた本文の行数の合計として数えなければならない。(MUST)
この数え方は `sprt-opsx-intent` と `sprt-opsx-verify-deep` が使う数え方と同じでなければならない。(MUST)

#### Scenario: 見出しと空行を数えない
- **GIVEN** 4 項目の本文が 60 行で、見出し行と空行が 12 行ある
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 60 行で、上限内と判定される

#### Scenario: 原文の節を数えない
- **GIVEN** 依頼の原文の節が 200 行で、他の 4 項目の本文が 40 行である
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 40 行で、上限内と判定される

## MODIFIED Requirements

### Requirement: YES/NO 判定
スキルは、`/opsx-apply` 開始可否を YES/NO で判定しなければならない。(SHALL)
Blocker が 1 件以上ある場合、または `openspec validate` がエラーで終了した場合は NO としなければならない。(MUST)
Blocker も validate のエラーも無く、未回答の要判断が残っている場合は、利用者が回答するまでは「判断待ち」としなければならない。(MUST)
Blocker も validate のエラーも無く、未回答の要判断も無い場合は YES とする。(MUST)
NO のときも、要判断の項目はレポートに残さなければならない。(MUST)

#### Scenario: Blocker があれば NO
- **WHEN** Blocker が 1 件以上報告される
- **THEN** 実装開始判定は NO となる

#### Scenario: validate がエラーなら NO
- **WHEN** `openspec validate` がエラーで終了する
- **THEN** 実装開始判定は NO となる

#### Scenario: 未回答の要判断があれば判断待ち
- **WHEN** Blocker も validate のエラーも無く、未回答の要判断が残っている
- **THEN** 実装開始判定は、利用者が回答するまで「判断待ち」となる

#### Scenario: 問題なければ YES
- **WHEN** Blocker も validate のエラーも無く、未回答の要判断も無い
- **THEN** 実装開始判定は YES となる

#### Scenario: NO でも要判断を残す
- **WHEN** Blocker が 1 件以上あり、未回答の要判断も残っている
- **THEN** 実装開始判定は NO となり、要判断の項目はレポートに残る
