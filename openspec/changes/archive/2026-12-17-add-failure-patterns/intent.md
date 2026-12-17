# Intent: add-failure-patterns

## Anchor

- A1 (依頼): 深い検証で同じ種類の CRITICAL が別の change で繰り返し出ている。これを「失敗の型」としてプロジェクトに溜め、propose・実装前レビュー・apply のときにモデルへ渡して、繰り返しを減らす。
- A2 (決めたこと 1): 入口は再検証モードのレポートの「### 失敗の型」の節。載せるのは前回 CRITICAL のうち再検証で指摘が正しかったと確かめたものだけ。無ければ「なし」。
- A3 (決めたこと 3): 保管は openspec/failure-patterns.md。型 1 つを 1 行。書くのは spirits で、スキルとモデルは書かない。
- A4 (決めたこと 4): 利用は opsx-propose・sprt-opsx-review-change・opsx-apply (/spirits-apply の塊を含む) のステップの間だけ、システムプロンプトの節として渡す。
- A5 (決めたこと 5): 深い検証のステップには型の名前の一覧だけを渡す。名前選びにだけ使う。
- A6 (決めたこと 7): このリポジトリの openspec/failure-patterns.md には既定の 3 行を最初から入れる。

## やること

- 同梱スキル sprt-opsx-verify-deep の再検証モードのレポートに「### 失敗の型」の節を加える (A2)。
- 節の 1 行は型の名前・効く工程 (propose / review / apply の 1 つ以上)・次に避けるための 1 文・前回レポートの ID を決まった形で持つ (決めたこと 2)。
- 再検証レポートを保存できたとき (ツール保存と自動保存のどちらでも)、その節を読んで openspec/failure-patterns.md を更新する (A3)。新しい名前は行を足す。同じ名前の行は change 名と最後に出た日だけ更新し、避け方と工程は元の行のまま。回数は change 名の数で、同じ change では増えない。更新する行以外は変えない。
- propose・review・apply (含 /spirits-apply の塊) のステップに、その工程に効く型から最後に出た日が新しい 10 件を取り、回数の多い順に最大 5 件、名前と避け方だけを節として渡す (A4)。3 つの注意を添える。
- 深い検証のステップには型の名前の一覧だけを渡す (A5)。
- 記録に失敗したら 1 行で知らせる。レポートの保存と判定に影響させない。ファイルが無ければ何も渡さず、最初の記録のときに作る (決めたこと 6)。
- このリポジトリの openspec/failure-patterns.md に既定の 3 行を入れる (A6)。
- 深い検証と同梱スキルを説明する文書 (docs/spirits-design.md、README 各言語版) を実態と一致させる。

## やらないこと

- note()・notes.md・spirits_memory の節は変えない (notes.md の自動整理は別の change)。
- 型を openspec/config.yaml の rules やテストへ自動で移さない。型を自動で統合・削除しない。
- 深い検証の判定・重大度・指摘の範囲を変えない。実装前レビューのスキルと OpenSpec 本体のスキルは変えない。
- 通常モードの深い検証、既定の verify、正常に終わらなかった run、--store を指定した検証では記録しない。
- run の終わりに出す要点表示に新しい節を加えない。
- 設定項目・コマンド・新しい層・外部依存・新しい承認の仕組みは足さない。プロジェクトのファイルを渡す扱いは /spirits-apply が openspec/config.yaml の context を渡す今の形に揃える。
- 通常の使い方で起きない構成のための仕組みとテストは足さない。

## 完了条件

- 再検証レポートを保存すると、新しい型は行が増え、既にある型は change 名と日付だけが更新される。同じ change の 2 回目では回数が増えず、ほかの行は変わらない。
- 節が無いレポート、「なし」のレポート、通常モードのレポートでは、ファイルが変わらない。
- 3 つのステップでは決めたこと 4 の順と件数で型が渡り、深い検証では名前だけが渡る。ほかのステップとステップの外ではプロンプトが今と同じになる。
- ファイルが無いプロジェクトでは、最初の記録まで今と同じ挙動になる。
- 記録に失敗しても、レポートは今までどおり保存される。
- 深い検証と同梱スキルを説明している文書 (docs/spirits-design.md、README 各言語版) が実態と一致する。
- bash scripts/test-clean-env.sh check test と openspec validate add-failure-patterns --strict が通る。

## 未決事項

- failure-patterns.md に決まった形で読めない行があるときの扱い (読み捨てか、記録を止めるか) は依頼で決まっていない。
- 同じ change の 2 回目の記録で「最後に出た日」を更新するか否かは明記されていない (回数は増えないことだけが既定)。
- 型名の一致判定 (完全一致か、表記ゆれを吸収するか) は未決。

## 依頼の原文

```text
add-failure-patterns

## 依頼
深い検証(sprt-opsx-verify-deep)で、同じ種類の CRITICAL が別の change で繰り返し出ている。これを「失敗の型」としてプロジェクトに溜め、propose・実装前レビュー・apply のときにモデルへ渡して、繰り返しを減らす。

## 決めたこと
1. 入口: 深い検証の再検証モードのレポートに「### 失敗の型」の節を足す。載せるのは、前回の CRITICAL のうち、再検証で指摘が正しかったと確かめたもの(解消・未解消・悪化のどれでもよい)。前回の指摘が誤りだったものと、その change に固有でほかの change では起こり得ないものは載せない。無ければ「なし」と書く。
2. 節の中身: 1 件 1 行で、型の名前、効く工程(propose / review / apply の 1 つ以上)、次に避けるための 1 文、前回レポートの ID を決まった形で書く。既にある型に当たるときは、その名前をそのまま使う。当たる型が無いときだけ新しい名前を付ける。
3. 保管: openspec/failure-patterns.md に、型 1 つを 1 行で置く。書くのは spirits で、スキルとモデルは書かない。書くのは、正常に終わった再検証のレポートを保存できたとき(ツール保存と自動保存のどちらでも)、節を読んで次のとおり更新する。
   - 新しい名前なら行を足す
   - 同じ名前の行があれば、change 名と最後に出た日だけを更新する。避け方と工程は元の行のまま残す
   - 回数は change 名の数とする。同じ change では増えない
   - 更新する行以外は変えない
4. 利用: opsx-propose・sprt-opsx-review-change・opsx-apply(/spirits-apply の塊を含む)のステップの間だけ、システムプロンプトの節として渡す。その工程に効く型から、最後に出た日が新しい 10 件を取り、回数の多い順に最大 5 件とする。渡すのは名前と避け方だけにし、次の注意を添える。
   - この change が触る処理に当てはまる型だけを確かめる
   - 当てはまらない型のために、要件・タスク・テスト・指摘を足さない
   - 依頼の範囲とスキルの規則を優先する
5. 深い検証のステップには、型の名前の一覧だけを渡す。決めたこと 2 の名前選びにだけ使い、指摘や判定の根拠にはしない。
6. 記録に失敗したら 1 行で知らせる。レポートの保存と判定には影響させない。ファイルが無ければ何も渡さず、最初の記録のときに作る。
7. このリポジトリの openspec/failure-patterns.md には、過去のレポートで確かめた次の 3 行を最初から入れる。
   - CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html, show-report-digest-at-run-end | 2026-12-17
   - 画面に出す外部由来の文字列 | propose, review, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-openspec-bootstrap, show-report-digest-at-run-end | 2026-12-17
   - ファイルの実体の確認 | propose, review, apply | 利用者のファイルを読み書きする処理は、リンクと通常ファイル以外を区別し、既存の内容を壊さない。shared/regular-file.ts を使う | add-project-role-settings, add-intent-edit-html, serve-intent-html, add-review-html, add-openspec-bootstrap, add-spirits-apply | 2026-12-15

## やらないこと
- note()・notes.md・spirits_memory の節は変えない(notes.md の自動整理は別の change で行う)
- 型を openspec/config.yaml の rules やテストへ自動で移さない。型を自動で統合・削除しない
- 深い検証の判定・重大度・指摘の範囲と、実装前レビューのスキル、OpenSpec 本体のスキルは変えない
- 通常モードの深い検証、既定の verify、正常に終わらなかった run、--store を指定した検証では記録しない
- run の終わりに出す要点表示に、新しい節を加えない
- 設定項目・コマンド・新しい層・外部依存・新しい承認の仕組みは足さない。プロジェクトのファイルを渡すことの扱いは、/spirits-apply が openspec/config.yaml の context を渡している今の形に揃える
- 通常の使い方で起きない構成のための仕組みとテストは足さない

## 既にあるもの
- ステップの間だけ節を足す形: packages/spirits/src/harness/intent/prompt.ts、packages/spirits/src/verify/prompt.ts
- レポートの保存と自動保存: packages/spirits/src/verify/register.ts、save.ts
- Markdown の節の読み取り(CRLF とフェンスに対応済み): packages/spirits/src/shared/markdown-sections.ts
- ファイルの読み書き: packages/spirits/src/shared/regular-file.ts
- 深い検証の B-4 は openspec/ 配下を対象から外しているので、記録による差分は spec 外の変更に数えられない

## 完了条件
- 再検証レポートを保存すると、新しい型は行が増え、既にある型は change 名と日付だけが更新される。同じ change の 2 回目では回数が増えず、ほかの行は変わらない
- 節が無いレポート、「なし」のレポート、通常モードのレポートでは、ファイルが変わらない
- 3 つのステップでは決めたこと 4 の順と件数で型が渡り、深い検証では名前だけが渡る。ほかのステップとステップの外では、プロンプトが今と同じになる
- ファイルが無いプロジェクトでは、最初の記録まで今と同じ挙動になる
- 記録に失敗しても、レポートは今までどおり保存される
- 深い検証と同梱スキルを説明している文書(docs/spirits-design.md、README 各言語版)が実態と一致する
- bash scripts/test-clean-env.sh check test と openspec validate add-failure-patterns --strict が通る

## タスクの書き方
git 操作、archive、sync、レビューや深い検証の実行をタスクに入れない。
```
