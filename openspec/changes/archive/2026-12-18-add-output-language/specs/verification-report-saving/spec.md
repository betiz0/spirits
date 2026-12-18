# Spec Delta

## MODIFIED Requirements

### Requirement: 深い検証の run 終端ブロックは要点を描く
システムは、深い検証の run 終端ブロックに、読み戻した本文から機械的に抜き出した要点を持たせなければならない。(SHALL) モデルに要約を作らせてはならない。(MUST NOT) 2500 文字として測るのは要点として描く本文のみ (ブロックの見出しと保存先パスの行を除き、`### Fix Instructions` の本文を除く) とし、超えるときは WARNING の 1 件 1 行を件数と ID の 1 行へまとめる。(SHALL) それでも超える場合は切らない。判定と `needs user decision` の SPEC をどの段階でも省かない。(MUST NOT) `- Ruling: needs user decision` の SPEC は、その entry に書かれた問いと選択肢の行を書き換えずに含む。`### Verdict` または `### Findings` の節が見つからない本文では要点を作らず従来の全文ブロックとし、要約を取れない指摘は ID だけを出す。保存・連番・督促・自動保存・中断と保存失敗の run の表示は変えない。(MUST NOT)

#### Scenario: 構成の順序
- **WHEN** `### Verdict` と `### Findings` の節を持つ深い検証レポートから要点を作る
- **THEN** `### Verdict` → `- Ruling: needs user decision` の SPEC の問いと選択肢 → CRITICAL・SPEC・WARNING・未検証の 1 件 1 行 (ID と要約) → SUGGESTION と `### Findings Not Counted` の件数 → `### Next Steps` → `### Fix Instructions` の全文、この順で出る

#### Scenario: 実測レポートから 23 件の ID が揃う
- **GIVEN** CRITICAL 10・SPEC 8・WARNING 5 の深い検証レポートを、add-openspec-bootstrap の `d-verify1.md` の本文と件数のまま、見出し・項目名・値だけ新しい英語にした見本から読み戻す（archive 済みのファイル自体は読まない）
- **WHEN** 要点を作る
- **THEN** `### Fix Instructions` を除いて 2500 文字以下で、23 件の ID がすべて出る

#### Scenario: 判断が要る SPEC は省略しない
- **GIVEN** `- Ruling: needs user decision` の SPEC を含む深い検証レポート
- **WHEN** 要点を作る
- **THEN** その SPEC の entry に書かれた問いと選択肢の行がそのまま要点に入り (レビュー報告用の `- Options:` 番号形式を要求しない)、他の指摘は 1 件 1 行である

#### Scenario: 修正指示は元のフェンスごと末尾に出る
- **GIVEN** `### Fix Instructions` の本文が `~~~text` フェンスに囲まれた深い検証レポート
- **WHEN** 要点を作る
- **THEN** そのフェンスと中の全文が要点の末尾にそのまま出、2500 文字の数えには入らない

#### Scenario: 超過の統合
- **GIVEN** 要点が 2500 文字を超える深い検証レポート
- **WHEN** 要点を仕上げる
- **THEN** WARNING が件数と ID の 1 行にまとまり、`### Verdict`・`needs user decision` の SPEC・CRITICAL・未検証の行は残り、統合しても超える場合は切らずに出る

#### Scenario: 節が見つからなければ全文
- **GIVEN** `### Verdict` または `### Findings` の節を持たない本文が深い検証の保存先に書かれている
- **WHEN** run 終端のブロックを作る
- **THEN** 要点は作られず、そのブロックは従来の全文を描く

#### Scenario: 要約を取れない指摘は ID だけ
- **GIVEN** 指摘の行から要約 (ID の後の見出し文) を取れない深い検証レポート
- **WHEN** 要点を作る
- **THEN** その指摘は ID だけの行として残り、黙って落ちない
