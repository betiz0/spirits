## Deep Verification Report: narrow-review-findings-to-scope

- 検証対象: `3d8bfcc8033b3a3abc0332a11795a68c449942c4`（基点 `origin/main` と HEAD は同一。未コミットの実装差分は SKILL.md 2 件と `bundled-skills.test.ts`）
- テスト: `HOME=<隔離ディレクトリ> bash scripts/test-clean-env.sh`（exit 0）
- strict 検証: `openspec validate narrow-review-findings-to-scope --strict`（OpenSpec 2.2.0、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点と同一）
- モード: 通常。verify1・前回の深い検証レポートの指定なし。

### 判定
**FAIL / BLOCKED — archive 不可。** CRITICAL 3 件、SPEC 2 件、WARNING 2 件。テストは通過したが、指定された選択肢と再検証手順に未反映の規定があり、再検証の分類とタスク 4.3 の完了条件にも不整合がある。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功。MODIFIED の要件名は正本と一致し、既存シナリオ見出しの欠落なし |
| テスト | `bun run check` 成功。Bun 1,683 成功 / 0 失敗（131 ファイル）、installer 97 / 0、tmux-verify 125 / 0 |
| 規約検査 | 実リポジトリの検査 4 / 4 成功。検査・許可表・基数に変更なし |
| 要件 | 16 件を照合（review 7、deep 9）。本文と意図が整合するもの 11 件、修正指摘のあるもの 5 件 |
| シナリオ | 71 件を本文に照合。実機で確認した振り分けと停止条件は下記のとおり。モデル出力の自動テストは対象外。本文を検査する同梱スキルのテストは 28 件成功（検査漏れは W-1） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件。変更は両スキル本文・版と計画済みのテスト追加に限定 |
| 継ぎ目・重複 | 新規の継ぎ目なし。新たな処理の重複なし。共有文面は D6 で意図した複製 |
| タスク | チェック 25 / 25。4.3 の完了条件と実測のずれは S-2 |

既存の実測レポートを照合し、展開済みの 2 本文が現行ソースと同じ SHA-256 であることと、記録の 6 セッションが `tmux-verify.sh check --session` で clean になることを確認した。実モデルの再実行はしていない。

- **4.1:** 次の候補 X-1 は Blocker・Q に入らず、判定は別の Q-1 による判断待ち。まれな構成の指摘は未観測。
- **4.2:** FAIL の実行では X-1 が件数に入らず、別の CRITICAL が FAIL の原因。PASS WITH WARNINGS の実行は欄が空。後者では指示本文と実機観測が挙動確認に数えられ、モデル出力の自動テストを要求していない。4.1・4.2 の未観測は利用者の改訂条件どおりで、未完了とは扱わない。
- **4.3・4.4:** fixture の strict 失敗が CRITICAL / FAIL になることと、同梱スキル無効時も通常起動・`tsrepl` が動くことを記録で確認。4.3 の欄は 0 件。

### 継ぎ目一覧
なし。既存の Markdown 取り込み・配布経路とレポート保存経路は変更されていない。

### 指摘

#### CRITICAL

- **[C-1] 意図照合の 2 択に旧表記が残る。** `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:63` は「今回から外す」を指定する。`openspec/changes/narrow-review-findings-to-scope/specs/sprt-opsx-review-change/spec.md:160–162` は「対象外にする」を要求し、実測でも `/tmp/nrs-review-report.md:79` の Q-1 が旧表記を出した。一般の選択肢規則を追記しただけでは、この専用手順の出力は揃わない。**推奨:** 専用手順の選択肢名を直す。統一を対象外にするなら、同じ選択が旧名でも表示される仕様への合意が必要。
- **[C-2] 再検証で前回 HEAD が取れない場合の分岐が不足。** `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:197–198` は前回が未コミットのときだけ候補を使う。前回レポートが未コミットでないが HEAD の記載がない場合、`git diff <前回の HEAD>` の引数が得られず、候補への切り替えが指示されない。これは `openspec/changes/narrow-review-findings-to-scope/design.md:50–51` が明記する入力。**推奨:** 既存フォールバックの条件に「前回 HEAD から基点を確定できない場合」を加える。対象外にするなら、その入力で判定対象を決める手順がないまま残る。
- **[C-3] 前回の指摘への対応で増えた分岐に対する推奨が欠ける。** `openspec/changes/narrow-review-findings-to-scope/specs/sprt-opsx-verify-deep/spec.md:49–51` は、条件分岐を CRITICAL にしないだけでなく、design への追記を推奨に示すことを求める。`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:214` は前者だけで、推奨の一般規則（同 :331–333）にも後者がない。**推奨:** その条件の文に design への追記を推奨する指示を足す。対象外にするなら、重大度は絞られるが当該シナリオの推奨は保証されない。

#### WARNING

- **[W-1] 本文テストが出力見出しと停止条件の重大度を検証していない。** `packages/spirits/test/bundled-skills.test.ts:378–400` は本文全体を部分一致で検査する。メモリ上のコピーで出力ひな型の見出しを消す、または機械的な停止条件の見出しを WARNING に変えると、新規 3 ケースの文字列アサーションはすべて通った。**推奨:** 既存ケースで、出力ひな型の見出し行と機械的な停止条件の CRITICAL 規定を節内に限定して確認する。検査強化を対象外にするなら、本文は現状どおりでもこの退行を検出できず、今回の archive 不可は変わらない。
- **[W-2] 横断・重複の観点に無条件の CRITICAL 指示が残る。** `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:136,173,213` は、具体的な破綻経路があれば CRITICAL と読める。通常の使い方にも明示シナリオにも入らない非セキュリティの反例では、その文と 4 種類の制限で読み方が分かれる。Phase B 冒頭に優先規定への参照があるため、実際に誤分類したとは判定していない。**推奨:** 観点側は破綻経路を示す手順だけにし、重大度は既存の一箇所で決める。対象外にするなら、相反して読める指示が残り、今回の archive 不可は変わらない。

#### SPEC

- **[S-1] 再検証で見つけた範囲内の新指摘の置き場が矛盾する。** `openspec/changes/narrow-review-findings-to-scope/specs/sprt-opsx-verify-deep/spec.md:8,79` は、範囲内なら通常欄に残す規定と、前回から変えていない箇所の新指摘は判定に数えない欄へ載せる規定を両方必須にしている。例えば、前回は未報告だった範囲内の WARNING を未変更ファイルで見つけると、両方には従えない。`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:192,233,310–314` の本文と出力ひな型にも同じずれがある。**推奨:** spec と本文に、再検証の対象外となった新指摘は別の理由で同欄に載る例外だと明記する。この扱いを対象外にするなら、未変更箇所の新指摘を残しつつ今回の集計から除外する要件が曖昧なままになる。
- **[S-2] タスク 4.3 のチェックと実測記録が一致しない。** `openspec/changes/narrow-review-findings-to-scope/tasks.md:32,63–65` は「判定に数えない項目が増えても FAIL が変わらない」観測を完了条件にする一方、記録上は同欄が 0 件（`/tmp/nrs-fixture/openspec/changes/nrs-fixture/d-verify2.md:58–59`）。利用者が明示的に改訂したのは 4.1・4.2。**推奨:** 4.3 にも D7 の未観測の扱いを適用するかを利用者が決め、条件と記録を揃える。併存時の実測を対象外にするなら、strict 失敗単独の CRITICAL / FAIL は観測済み、併存は未観測と区別して残す。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。まれな構成の未観測それ自体や、モデル出力の自動テストがないことは指摘に数えていない。

### 意図からの照合
A1–A7 に変更を対応付けた。`intent.md` の対象本文は 33 / 60 行。指定外のホスト・依存・配布・保存経路の変更なし。指摘はいずれも今回の要件または完了条件に対するもの。

### verify1 との突き合わせ
パスの指定がないため省略した。

### 次の手順
C-1〜C-3 はスキル本文の該当箇所を修正する。S-1 の優先規定と S-2 の受け入れ条件を利用者と確定してから再検証する。コード・テスト・既存成果物は変更していない。