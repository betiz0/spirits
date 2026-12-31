# Spec Delta

## MODIFIED Requirements

### Requirement: 修正指示と次の手順

スキルは `### Next Steps` の後に `### Fix Instructions` を置き、直す項目を apply に貼れる文で書く。(MUST) 直す項目は CRITICAL・`decided` の SPEC・`Documents only` の WARNING に限り、挙動を変える WARNING・SUGGESTION・`Findings Not Counted` は ID だけ `## Not Fixing` に並べる。例外は、当該 CRITICAL を検査するテスト不足 WARNING を一緒に直すことだけである。(MUST) CRITICAL は修正前に失敗し後に通る回帰テストを含む。`needs user decision` の SPEC は載せず、回答が書かれたら直す。(MUST) FAIL では直す項目だけ apply で直し再検証モードで実行するよう示し、PASS WITH WARNINGS では文書だけの WARNING を直したら再検証せず archive へ進んでよい。(SHALL)

#### Scenario: 挙動を変える WARNING は直す項目に入れない
- **WHEN** CRITICAL が 1 件、挙動を変える WARNING が 1 件、修正先が `Documents only` の WARNING が 1 件あり、SPEC が無い
- **THEN** `Fix Instructions` の文の直す項目には CRITICAL と `Documents only` の WARNING が載り、挙動を変える WARNING は `## Not Fixing` に ID だけが載る

#### Scenario: 利用者の判断が要る SPEC は直す項目に入れない
- **WHEN** `- Ruling: needs user decision` の SPEC が 1 件ある
- **THEN** その SPEC は直す項目に入らず、`Fix Instructions` の文に問いと選択肢と、回答が書き足されたときだけ直す旨が書かれる

#### Scenario: CRITICAL の項目に回帰テストを含める
- **WHEN** CRITICAL の修正がテストで検査できる
- **THEN** 直す項目の CRITICAL に、修正前に失敗し修正後に通る回帰テストが含まれる

#### Scenario: CRITICAL を検査するテストの不足の WARNING は一緒に直す
- **WHEN** 直す項目の CRITICAL を検査するテストの不足が WARNING にある
- **THEN** その WARNING は直す項目に載り、`## Not Fixing` には載らない

#### Scenario: 回帰テストの対象外と理由
- **WHEN** 修正が文書だけ、またはシナリオがモデルへの指示文で実現される、または自動テストにできない
- **THEN** 回帰テストは直す項目に含まれず、自動テストにできない場合だけその理由が書かれる

### Requirement: 修正指示の文の形

スキルは `Fix Instructions` の 1 行目を `/skill:openspec-apply-change <change>` とし、続けて下に無い修正・リファクタ・テストの追加をしないこと、`intent.md` を変えないことを書く。(MUST) 禁止は直す項目に書かれていない修正・リファクタ・テストの追加を対象にする。(MUST) 末尾には `openspec validate <change> --strict` と Phase A のテストコマンドを実行し項目ごとに報告し、git 操作・archive・sync をしないことを書く。未検証時の B-1 指紋計算内の読み取りだけは例外とする。(MUST) 全体テストか検査が未検証なら、他を終えてから suite-run.log を作り、Phase B-1 の指紋計算コマンドを当該 change 名入りで載せ、前後の指紋を確かめ、一致したときだけ 1 行目は指紋のみ、続けてコマンド・結果を書く。直す項目・判断事項・未検証が無ければ文を作らず、未検証だけが残れば When done を含む文を出す。(MUST)

#### Scenario: そのまま貼れる文
- **WHEN** 判定が FAIL である
- **THEN** `Fix Instructions` の文は `/skill:openspec-apply-change <change>` で始まり、末尾に strict 検証とテストの実行と報告、git 操作・archive・sync をしないことが書かれる

#### Scenario: 直すものが無ければ文を作らない
- **WHEN** 判定が PASS である
- **THEN** `### Fix Instructions` には文が無く、直す項目が無い旨が書かれる

#### Scenario: 文書だけの WARNING を直したら再検証しない
- **WHEN** 判定が PASS WITH WARNINGS で、WARNING がすべて修正先 `Documents only` である
- **THEN** `### Next Steps` に、それらを直した後は再検証せずに archive に進めてよいと書かれる

#### Scenario: 項目に書いたテストは禁止の対象外
- **WHEN** 直す項目に回帰テストが書かれている
- **THEN** そのテストの追加は「下に無い修正・リファクタ・テストの追加をしない」の禁止に当たらず、直す項目のまま残る

#### Scenario: 未検証なら When done に suite-run.log の作成を書く
- **WHEN** 全体テストまたは検査が未検証である
- **THEN** `Fix Instructions` の文の末尾に、suite-run.log の作成と Phase B-1 の指紋の計算コマンドが書かれ、ほかの変更をすべて終えてから実行し、実行の前後で指紋が一致したときだけ、1 行目に指紋、続けてコマンドと結果を書くことが書かれる

### Requirement: 再検証モードで判定に数える範囲

再検証モードでは strict 検証、全テストと `must` 規約の検査、前回指摘の解消状況、変更ファイルの指摘だけを数える。(SHALL) 機械的な停止条件は未変更箇所でも数え、未解消 CRITICAL の原因の新指摘は範囲外にせずその CRITICAL に統合する。(MUST) 計上対象・停止条件・原因統合を除く新指摘は `### Findings Not Counted` に載せ、理由 `Out of reverification scope` を書く。(MUST) 引き継ぐのは箇所の結論だけ、総合判定は今回の集計で決める。(MUST) 基点が取れない場合も新指摘は数えず、候補外も同じ優先順で同じ欄に載せる。(MUST) 前回・今回とも未解消か悪化だった CRITICAL には反例ごとの修正を書かず、原因の構造・置き換え方・維持する挙動・同じ条件を破り得る入力と経路の一覧を書き、回帰テストの対象にする（対象外は修正指示に同じ）。(MUST) 必要なら design.md の Decision を直す（範囲内）。(MUST)

#### Scenario: 前回以降に変わっていない箇所の新指摘
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変わっていないファイルについて、前回に報告していない、未解消の CRITICAL の原因に当たらない新しい指摘を見つける
- **THEN** その指摘は `### Findings Not Counted` に載り、総合判定はその指摘を数えない今回の集計で決まる

#### Scenario: 前回の CRITICAL の未解消は数える
- **GIVEN** 前回のレポートに CRITICAL が記録されている
- **WHEN** その CRITICAL が解消されていない
- **THEN** それは CRITICAL として判定に数えられ、判定は FAIL になる

#### Scenario: 厳密検証とテストは常に数える
- **GIVEN** 再検証モードで前回以降に変わったファイルが無い
- **WHEN** `openspec validate <change> --strict` または全テストが失敗する
- **THEN** その失敗は CRITICAL として判定に数えられ、判定は FAIL になる

#### Scenario: 基点が取れない場合は前回レポートの場所を候補にする
- **GIVEN** 前回の検証が未コミット状態で、前回レポートに HEAD から差分の基点が取れない
- **WHEN** 前回レポートの検証対象と指摘の場所のいずれにも当たらない新しい問題を見つける（未解消の CRITICAL の原因に当たるものを除く）
- **THEN** その指摘は `### Findings Not Counted` に載り、判定は strict 検証、全テストと `must` 規約の検査、前回指摘の解消状況だけで決まる

#### Scenario: 前回レポートに HEAD の記載が無い場合も同じ候補を使う
- **GIVEN** 前回の検証レポートが渡され、検証対象に HEAD の記載が無い
- **WHEN** 前回レポートの検証対象と指摘の場所に当たらない新しい問題を見つける（未解消の CRITICAL の原因に当たるものを除く）
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、総合判定には数えない

#### Scenario: 範囲内の新指摘も再検証の対象外なら数えない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていない範囲内のファイルに、範囲の基準に当たる新しい WARNING を、それが未解消の CRITICAL の原因に当たらない場合に見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、WARNING の件数に入らず、総合判定は今回の集計で決まる

#### Scenario: 機械的な停止条件は再検証の対象外にしない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていないファイルに、前回に報告していない挙動を変える spec 外の変更を発見する
- **THEN** その指摘は CRITICAL として判定に数え、判定は FAIL となり、`### Findings Not Counted` には載らない

#### Scenario: 未解消の CRITICAL の原因に当たる新指摘は統合する
- **GIVEN** 前回のレポートに未解消の CRITICAL がある
- **WHEN** その原因に当たる新しい指摘を前回以降に変わっていない箇所で見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` には載らず、その CRITICAL に統合され、判定に数えられる

#### Scenario: 2 回続けて未解消の CRITICAL には構造の修正を書く
- **GIVEN** 前回のレポートと今回の検証の双方で未解消か悪化だった CRITICAL がある
- **WHEN** その CRITICAL の推奨を書く
- **THEN** 反例ごとの修正は書かれず、原因の構造、置き換え方、維持する挙動、同じ条件を破り得る入力と経路の一覧が書かれ、一覧が回帰テストの対象とされる。一覧へのテスト追加にも対象外（文書だけの修正、モデルへの指示文シナリオ、自動テストにできないもの）が適用され、自動テストにできない場合だけ理由が書かれる
