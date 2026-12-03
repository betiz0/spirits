## Deep Verification Report: narrow-review-findings-to-scope

- 検証対象: `3d8bfcc8033b3a3abc0332a11795a68c449942c4..3d8bfcc8033b3a3abc0332a11795a68c449942c4`（基点は `origin/main` との merge-base、未コミット変更あり）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh`。対象の本文テストと規約テストも個別に再実行。
- strict 検証: `openspec validate narrow-review-findings-to-scope --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: なし（未指定）
- モード: 通常

### 判定

**FAIL / BLOCKED — archive 不可。** CRITICAL 1 件、SPEC 1 件、WARNING 1 件。strict と全テストは成功したが、個別の検査手順と重大度の規則が競合し、再検証で既存の停止条件を数えるかどうかも仕様上確定しない。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功。MODIFIED 7 件のヘッダと既存シナリオを保持、ADDED 9 件に同名衝突なし |
| テスト | Bun 1,683 成功 / 0 失敗（対象の本文テスト 28 件を含む）、installer 97 件、tmux-verify 125 件、`bun run check` 成功 |
| 規約検査 | 6 成功 / 0 失敗。正本の必須規約 9 件を対象とする検査に弱体化なし |
| 要件 | 本文との照合で整合 13 / 全 16（review 7 / 7、deep 6 / 9） |
| シナリオ | 全 73 を照合。本文の指示経路で整合 68 / 73、競合 5 件。モデル出力を直接アサートする自動テストは D7 により対象外。追加 3 テストは配布される本文を検査 |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 0 件。配布・起動・保存経路に差分なし |
| 重複 | 意図しない新規実装の重複 0 件。D6 の共有文面は一致を検査 |
| タスク | 25 / 25 チェック済み。対応実装は全件にあり、2.3 は C-1、2.6 は S-1 の解消が必要 |

実機は再起動せず、隔離環境の既存観測を照合した。展開済みの両スキルは現行ソースと SHA-256 が一致した。`/tmp/nrs-review6-report.md` では次の候補とまれな構成が Blocker・Q から分かれ、`/tmp/nrs-fixture/openspec/changes/nrs-fixture/d-verify11.md` では除外項目があっても strict 失敗だけが CRITICAL だった。`/tmp/nrs-deep-run3-report.md` は本文と実機観測を受理して PASS WITH WARNINGS（除外欄は空）、fixture の `d-verify8.md` は未コミット時の再検証で前回の指摘位置を候補にした（除外項目そのものは未観測）。`SPIRITS_BUNDLED_SKILLS=0` はタスクの実測記録と、今回再実行した配布テストで確認した。

### 継ぎ目一覧

なし。

### 指摘

#### CRITICAL

- **[C-1] 個別の検査手順に、限定列挙と競合する重大度の指示が残る。**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:100`、`:173`、`:212`–`:214`。
  - 根拠: B-2 は spec にない境界条件を WARNING にとどめるが、同じ条件で見つかったセキュリティ上の問題は、delta の「停止条件と重なったら停止条件を優先する」では CRITICAL。逆に B-7 は、片方だけ将来直すと診断文が食い違うだけで、通常挙動の破綻も停止条件もない重複に「重大度を上げる」と指示する。WARNING から上げる指示と、4 種類に当たらないものを CRITICAL にしない指示が両立しない。これは本文の照合結果であり、実機で誤判定を観測したという意味ではない。
  - 修正先: 実装。
  - 推奨: B-2 と B-7 には境界条件・具体経路の示し方だけを残し、重大度と除外は既存の「重大度」節に委ねる。修正を対象外にすると、同じ証拠から FAIL と非 FAIL の両方を導く指示が残る。

#### WARNING

- **[W-1] 出力見出しを保ったまま判定への算入を逆転すると、本文テストが通る。**
  - 場所: `packages/spirits/test/bundled-skills.test.ts:362`、`:393`。
  - 根拠: 追加 3 ケースのアサーションをメモリ内で評価した。出力見出しを消す変更や機械的な停止条件を WARNING にする変更は検出したが、各スキルの判定節で「数えない」を「数える」に反転しても全ケースが通った。既存テストの削除・緩和はない。
  - 修正先: 実装（テスト）。
  - 推奨: 既存の本文テストで `実装開始の判定` と `判定` の節に絞り、除外欄を集計に含めない文を確認する。対象外にすると、この反転は本文レビューに頼ることになり、今回の判定は変わらない。

#### SPEC

- **[S-1] 再検証の対象外と機械的な停止条件が重なったとき、優先順位が決まらない。**
  - 場所: `openspec/changes/narrow-review-findings-to-scope/specs/sprt-opsx-verify-deep/spec.md:8`、`:34`、`:79`、`openspec/specs/sprt-opsx-verify-deep/spec.md:56`。本文にも `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:192`–`:200` と `:234`–`:236` の両指示がある。
  - 根拠: 今回の change が追加した仕様外の既定挙動を、前回以降触れていないファイルで初めて発見したとする。機械的な停止条件と本仕様は CRITICAL を要求する。一方、再検証の要件は同じ指摘を「再検証の対象外」にし、判定に数えないことを要求する。strict・テストが通り他に指摘がなければ、前者は FAIL、後者は PASS になる。
  - 修正先: spec、次いで本文。
  - 推奨: まず再検証でも機械的な停止条件が優先するかを決め、既存の停止条件を保つなら例外を再検証の要件に明記する。未変更箇所の新指摘を対象外にする方針を優先するなら、常時数えるのは B-0・B-1 だけなのかを停止条件側にも明記する。その場合、例の仕様外変更は再検証で新たに見つけても archive を止めない。選んだ規則を delta と本文の同じ優先関係に揃える。

#### SUGGESTION

なし。

### 意図からの照合

両スキルの本文・版更新と本文テストは A1〜A7 と完了条件から辿れる。新しい依存、ツール、保存経路はなく、「やらないこと」に反する差分はない。`intent.md` は原文を除く 4 項目で 33 行 / 上限 60 行。超過なし。

### verify1 との突き合わせ

パス未指定のため省略。対象変更内の `verify1.md` と `d-verify1.md` は読んでいない。

### 次の手順

S-1 の優先順位を決めて仕様と本文を揃え、C-1 を apply で修正する。その後、このレポートを指定して再検証する。archive は行っていない。