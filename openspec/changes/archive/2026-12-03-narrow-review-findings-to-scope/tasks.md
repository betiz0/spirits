# Tasks

## 1. sprt-opsx-review-change の本文

- [x] 1.1 `意図ファイルとの照合` 節に範囲の基準（`intent.md` があればそれ、無ければ proposal の Why と What Changes）と、基準外の機能・保証を求める指摘を「判定に数えない指摘」の次の候補へ分け、範囲内の指摘は通常の指摘に残す規定を書き、`rg -n "範囲の基準|proposal の Why|次の候補|まれな構成" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` が語を返し、delta spec `範囲の基準と判定に数えない指摘` の WHEN に挙げた条件（`intent.md` あり / なし、まれな構成、基準内の本当の欠陥）が本文に揃っていることを確認し、同節の proposal の変更項目が辿れない場合の 2 択を「対象外にする」と「利用者が依頼の原文の節に追記してから再レビューする」に置き換える（d-verify1 の C-1。一般の選択肢規則の追記だけではこの専用手順が旧表記のまま残り、実測 `/tmp/nrs-review-report.md` の Q-1 でも旧表記が出た）。`rg -n "意図ファイルとの照合" -A14 packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で 2 択に「対象外にする」があること、`rg -n -c "今回から外す" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` が 0 件であることを確認する
- [x] 1.2 `## 2. 重大度` の Blocker の定義を 5 種類の認定列挙（通常の使い方または変更が述べたシナリオで起きる破綻 / archive 時の spec の欠落・破損 / テストと規約検査の弱体化 / セキュリティ上の問題 / design の Decision の無い継ぎ目）に置き、`rg -n "F2 の Decision の不在|C4" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で `F2 の Decision の不在` が Blocker の典型に残ることと `C4` を「変更が述べたシナリオの挙動を変えうる問い」に限定したことを確認し、`rg -n -A4 "### 実装開始の判定" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で `### 実装開始の判定` が Blocker と validate の集計だけを見て「判定に数えない指摘」を数えないことを確認
- [x] 1.3 `## 2. 重大度` に「判定に数えない指摘」の定義（次の候補とまれな構成だけを分けて残す、Blocker にしない、Q にしない、範囲内の指摘は通常の欄にその重大度のまま残す、項目には本来の重大度の候補を「参考」で添える）と、欄の条件と Blocker の認定が重なったとき停止条件を優先する規定を同じ節の 1 か所に置き、`### 利用者の判断事項` と `## 3. 出力形式` に機械的・要判断とも最小の修正を先に示す規定と「対象外にする」選択肢（採った場合に挙動・スコープ・残る重複として何が残るか 1 文）を追加し、`rg -n "判定に数えない指摘|対象外にする|最小の修正|優先" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` と、出力ひな型の `## 判定に数えない指摘` 節（該当 0 件時の記載を含む）で確認
- [x] 1.4 `D. tasks.md` の `D2`（検証方法）に、実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオへ自動テストの追加を求める指摘をしない注記と、受理する検証方法（本文の規定の確認と実機での観測）を置き、立てた場合は判定に数えない欄へ分けることを書き、`rg -n -A6 "^\- \*\*D2\*\*" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で `D2` の既存の要求（テスト・コマンド・観測可能な挙動・成果物）が残っていることを確認
- [x] 1.5 frontmatter の `metadata.version` を `1.2` に上げ、`bun test packages/spirits/test/bundled-skills.test.ts` の既存ケース `sprt-opsx-review-change is visible in the model-facing skill list`、`the three intent-aware skills share one line-count rule`、`the review skills separate out-of-scope requests from the candidates` がそのまま成功することを確認
- [x] 1.6 `packages/spirits/test/bundled-skills.test.ts` に review 本文の検査 `sprt-opsx-review-change body carries the scope baseline and the severity gate` を追加し、5 種類の認定列挙、「対象外にする」、最小の修正、自動テストを求めない規定、範囲内の指摘を通常の欄に残す規定と停止条件を優先する規定、`F2 の Decision の不在` が Blocker の典型に残っていること、範囲の基準の文を検査して成功させる。本文全体の部分一致だけでは出力ひな型の見出しを消しても通るので、`## 3. 出力形式` の節内にある `## 判定に数えない指摘` の見出し行と該当 0 件時の記載を節に限定して検査し、`意図ファイルとの照合` の 2 択が「対象外にする」で「今回から外す」を含まないことも同じケースで検査する（d-verify1 の W-1、C-1）。`### 実装開始の判定` の節に限定して「Blocker の件数に「判定に数えない指摘」は含めない」を検査し、見出しを残したまま算入を反転する変更を通さない（d-verify2 の W-1。design の D6）

## 2. sprt-opsx-verify-deep の本文

- [x] 2.1 `意図からの照合` 節に範囲の基準（`intent.md` があればそれ、無ければ proposal の Why と What Changes）と、基準外の機能・保証を求める指摘を判定に数えない欄の次の候補へ分け、範囲内の指摘は通常の指摘に残す規定を書き、`rg -n "範囲の基準|proposal の Why|次の候補|まれな構成" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で語を確認し、delta spec `範囲の基準と判定に数えない指摘` の WHEN の条件が揃っていることを確認
- [x] 2.2 `## 重大度` の CRITICAL に機械的な停止条件（`openspec validate <change> --strict` の失敗、全テストと `must` 規約の検査の失敗、成果物で説明されていないテストと規約検査の弱体化、挙動を変える spec 外の変更、未完了タスクと実装の無い完了済みタスク）を今までどおり残し、判定で重大度を決める指摘の CRITICAL を 4 種類の認定列挙に限定し、前回または前段の指摘への対応として増えた間接層・条件・例外を機械的な停止条件と 4 種類に当たらない限り CRITICAL にしない規定を置き、その規定に design への追記を推奨に示すことまで書く（delta spec `指摘への対応で増えた構造は材料にしない` の THEN の後半。d-verify1 の C-3）。`rg -n "前回または前段の指摘への対応" -A2 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で `design` への追記が同じ規定に残っていることを確認し、判定に数えない欄の定義（範囲外とまれな構成だけ、範囲内の指摘は載せない、0 件時も記載）と欄の条件と停止条件が重なったとき停止条件を優先する規定を同じ節の 1 か所に置き、`## 判定` が CRITICAL・SPEC・WARNING の件数だけを見てその欄を数えないことを `rg -n "機械的な停止条件|4 種類|判定に数えない指摘|^## 判定" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で確認
- [x] 2.3 `B-2`、`B-3`、`B-4`、`B-5`、`B-7` の範囲の基準に関わる箇所には、基準外の要求とまれな構成の反例を判定に数えない欄へ送る注記を、観点固有の例外文としてではなく `## 重大度` の優先規定への参照として置き、`rg -n "^### B-[0-7]" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で観点名 B-0〜B-7 が残ることと、`git diff -- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で既存の機械的な停止条件（テストの失敗、成果物で説明されていないテストと規約検査の弱体化、挙動を変える spec 外の変更、未完了タスク）が消えていないことを確認する。同じタスクで、`B-5` の「具体的な破綻経路（どの入力・状態で何が起きるか）を示せるものは CRITICAL」と `B-7` の重複の「B-5 と同じく CRITICAL」の 2 文を、経路を示せたか否かの分岐に留め重大度は `## 重大度` の列挙に従う旨へ直し、`rg -n "^### B-5" -A6 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` と `rg -n "^### B-7" -A60 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の該当 2 行に CRITICAL の語が残らないことを確認する（d-verify1 の W-2。機械的な停止条件を持つ `B-1`・`B-6` は従来どおりのまま）。同じタスクで `B-2` の「spec に書かれていないエッジケースの問題は WARNING にとどめる」も重大度を固定しない文へ直し、`B-7` の重複の「示せるものは重大度を上げる」も経路を示せたか否かの分岐に留める。`rg -n "^### B-2" -A8 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` と `rg -n "^### B-7" -A60 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の該当行に「WARNING にとどめる」と「重大度を上げる」が残らないことを確認し、`## 重大度` に「WARNING の列挙は機械的な停止条件と 4 種類に当たらない指摘の例であり、当たるときは CRITICAL が優先する」を 1 文で加える（d-verify2 の C-1。delta spec `観点固有の節が重大度を下げない` と `観点固有の節が重大度を上げない`）
- [x] 2.4 `B-2` と `B-3` に、実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオへは本文の規定と実機での観測を挙動確認の証拠として受け入れ、実装コードの経路と自動テストの追加を求める指摘をしない規定と、立てた場合の欄写明を置き、`rg -n "実機での観測|本文にその規定" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で確認
- [x] 2.5 `## 出力形式` に `## 判定に数えない指摘` 節（項目には本来の重大度の候補を「参考」で添える）を追加し、`### 集計` のシナリオの行へ実装が本文で実現されるシナリオの挙動確認に本文の規定と実機での観測を数えることを入れ、`### 指摘` の推奨へ「最小の修正を最初に示す」「対象外にするを必ず含め、採った場合に何が残るか 1 文書く」「対象外でも判定が変わらない指摘はその旨を併記する」を入れて、既存の `file:line` と具体的な推奨の要求が残っていることを `rg -n "判定に数えない指摘|最小の修正|対象外にする|file:line" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で確認
- [x] 2.6 `## 再検証モード` に判定に数える範囲（`openspec validate <change> --strict`、全テストと `must` 規約の検査、前回レポートの CRITICAL・WARNING・SPEC の解消状況、前回以降に変わったファイルの指摘）、総合判定は今回の集計で出し直し前回から引き継ぐのは変えていない箇所の結論だけであること、基点が取れない場合（前回レポートに HEAD の記載が無い、前回の検証が未コミット）は前回レポートに記録した検証対象と指摘の `file:line` を変えた箇所の候補とし候補に上がらない新指摘は判定に数えない欄へ載せることを書き、前回以降に変えていない箇所で見つけた範囲内の新指摘も同じ欄に置き理由「再検証の対象外」を添えて載せることを `## 出力形式` の `## 判定に数えない指摘` の項目の書き方（次の候補・まれな構成・再検証の対象外）と共に対応の本文へ書く（d-verify1 の C-2、S-1）。`rg -n "総合判定|引き継|基点|再検証の対象外" -A2 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` と、既存の 1〜5 の手順番号が残っていることを確認。同じタスクで、`## 再検証モード` の前置きと手順 6 に「機械的な停止条件に当たる新指摘は、前回以降に変えていない箇所で見つけても『再検証の対象外』にせず CRITICAL として判定に数える」限定を加え、`rg -n "機械的な停止条件" -A6 packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で再検証モードの節にその限定があることを確認する（d-verify2 の S-1。delta spec `機械的な停止条件は再検証の対象外にしない`）
- [x] 2.7 frontmatter の `metadata.version` を `1.4` に上げ、`bun test packages/spirits/test/bundled-skills.test.ts` の既存ケース `sprt-opsx-verify-deep body carries the save route and the report exclusion`、`sprt-opsx-verify-deep is hidden from the model-facing skill list` がそのまま成功することを確認
- [x] 2.8 `packages/spirits/test/bundled-skills.test.ts` に深い検証本文の検査 `sprt-opsx-verify-deep body carries the scope baseline, the severity gate, and the re-verification range` を追加し、4 種類の認定列挙、機械的な停止条件が CRITICAL に残ること、「対象外にする」、再検証モードの範囲と総合判定の出し方、自動テストを求めず本文の規定と実機での観測を受理する規定、再検証の対象外と置き理由を検査して成功させる。機械的な停止条件は `**機械的な停止条件**` の節に限定し、`openspec validate <change> --strict` の失敗とテスト・`must` 規約の検査の失敗が並ぶこととその節が CRITICAL を述べることまで検査し、`## 出力形式` の `## 判定に数えない指摘` の見出し行も同じケースで検査する（d-verify1 の W-1）。`B-5`・`B-7` の 2 行から CRITICAL の語が消えたことも 2.3 と対応づけて検査する。同じケースで `## 判定` の節に限定して「判定に数えない指摘」の項目を CRITICAL・SPEC・WARNING の件数に数えないことを検査し（d-verify2 の W-1）、`B-2` の節に「WARNING にとどめる」が、重複の実測の節に「重大度を上げる」が残っていないこと、`## 再検証モード` の節に機械的な停止条件を優先する限定があることを検査する（d-verify2 の C-1、S-1）

## 3. 両スキルの共有文面の一致

- [x] 3.1 `packages/spirits/test/bundled-skills.test.ts` に既存の `LINE_LIMIT_SENTENCE` と同じ形で共有文の定数（`判定に数えない指摘` の見出し、認定列挙の先頭 4 項目の文面、推奨の形）を定義し、ケース `the two review skills share the scope, severity, and recommendation sentences` で 2 スキルが同じ文字列を持つことを検査して成功させる
- [x] 3.2 共有文が SKILL.md 2 件以外（README、docs、`.pi/prompts`）に写っていないことを `rg -n "判定に数えない指摘"` で確認し、写っている箇所がスキル本文とテストだけであることを確認

## 4. 隔離 HOME での実測（モデルへの指示で実現する挙動）

- [x] 4.1 `bun scripts/build-binaries.ts --version 0.0.0-narrow-review-scope` と `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-narrow-review-scope --out /tmp/nrs-dist` で現行ソースからビルドし、`.pi/skills/interactive-testing.md` の隔離手順どおり `bash scripts/test-clean-env.sh -- env HOME=/tmp/nrs-home scripts/tmux-verify.sh run --session nrs-review -- <binary>` で `SPIRITS_CODING_AGENT_DIR` と `SPIRITS_CODING_AGENT_SESSION_DIR` を落として起動し、`/skill:sprt-opsx-review-change` を `/tmp` の fixture change（意図から辿れない保証を求める項目と、まれな構成でのみ起きる反例を含む）へ実行し、実機で出た指摘の振り分けと、判定への影響を観測して `scripts/tmux-verify.sh check` と共に記録する。出なかった種類は未観測として記録し、振り分けの規則があることは各 `SKILL.md` の本文の規定（1.2 と 1.3 の `rg` 確認）を証拠とする（intent の A5、design の D7）
- [x] 4.2 同じ隔離 HOME の fixture change を `openspec validate <change> --strict` が通る状態に保ったまま、範囲の基準にない保証（意図の「やらないこと」に相当する保証）だけを欠いた実装にして `/skill:sprt-opsx-verify-deep` を実行し、実機で出た指摘の振り分けと、判定への影響を観測して記録する。判定が PASS または PASS WITH WARNINGS になる実行も含めて観測し、出なかった種類は未観測として記録する。振り分けの規則があることは各 `SKILL.md` の本文の規定（2.2 と 2.5 の `rg` 確認）を証拠とする（intent の A5、design の D7）
- [x] 4.3 同じ fixture change の delta を 1 件 `openspec validate <change> --strict` を通さない形（要件から Scenario を 1 つ削り exit 1 にする。Scenario 見出しを `###` に崩す形は INFO で exit 0）にして `/skill:sprt-opsx-verify-deep` を実行し、次の 2 つを観測して保存されたレポートのパスを報告する。(i) strict 検証の失敗が CRITICAL のままで判定が FAIL になること。(ii) `## 判定に数えない指摘` に項目が出た実行で、その項目が CRITICAL の件数に入らず FAIL が変わらないこと。(ii) はモデルの出力に左右されるが、利用者の改訂で未観測を許容したのは 4.1 と 4.2 の 2 項目だけなので、(i) しか出ない実行で 4.3 は完了にしない（d-verify1 の S-2）
- [x] 4.4 同じ fixture で `SPIRITS_BUNDLED_SKILLS=0` のセッションを開き、同梱スキルが書き出されずスキルパスが供給されないこと（`HOME=/tmp/nrs-home` の `agent/bundled-skills/` に現行版ディレクトリが増えないこと）と、spirits の通常の起動・システムプロンプト・ツールが従来どおりでクラッシュしないことを `scripts/tmux-verify.sh check` と共に観測する
- [x] 4.5 4.1〜4.4 の実測結果（実行コマンド、観測結果、レポートのパス）をこの change の `tasks.md` の 4 節の直下に実測記録として追記し、判定が変わった項目と変わらなかった項目、および未観測の種類が切り分けられていることを確認する（4.3 の (ii) の再実行の結果も含める）

### 実測記録（2026-12-02、隔離 HOME=/tmp/nrs-home）

共通手順

- ビルド: `bun scripts/build-binaries.ts --version 0.0.0-narrow-review-scope` と `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-narrow-review-scope --out /tmp/nrs-dist`。
- インストール: `/tmp/nrs-dist/manifest-local.json` は生成 manifest の Pi artifact URL をローカル tarball（sha256 は `PINNED_PI.artifactSha256` と一致）へ差し替えたもの。`SPIRITS_MANAGED_PI_MANIFEST_URL=file:///tmp/nrs-dist/manifest-local.json` で `spirits managed-pi install --version 1.6.0`（exit 0、`Installed managed Pi 1.6.0 with spirits extension 0.0.0-narrow-review-scope`）。バンドル内の frontmatter は review 1.2 / deep 1.4。
- 起動: `/tmp/nrs-run.sh` が `compgen -e` で `PI_*` と `SPIRITS_*` を scrub（`SPIRITS_VERIFY_*` は残す）→ `HOME=/tmp/nrs-home` → `cd /tmp/nrs-fixture` → 現行ビルドの実行ファイル。`SPIRITS_CODING_AGENT_DIR` と `SPIRITS_CODING_AGENT_SESSION_DIR` は落ちており、agent dir は `/tmp/nrs-home/.spirits/agent`。実行は `bash scripts/test-clean-env.sh -- env HOME=/tmp/nrs-home XDG_CONFIG_HOME=/tmp/nrs-xdg scripts/tmux-verify.sh run --session <name> -- /tmp/nrs-run.sh`。
- fixture: `/tmp/nrs-fixture`（`openspec validate nrs-fixture --strict` exit 0、`bun test` 3 pass）。`intent.md` の「やらないこと」に永続化・重複排除・削除・更新・検索を書き、回答規則は `docs/note-policy.md` の本文（モデルへの指示）で実現する。発火は `/skill:sprt-opsx-review-change nrs-fixture` と `/skill:sprt-opsx-verify-deep nrs-fixture`。step role strong が `openai-codex/gpt-6.2-sol` に解決されることをペインで確認。`scripts/tmux-verify.sh check` は実行のたび `clean`、残プロセスなし。

4.1 レビュー（session `nrsrev-80e31a7c`、`nrsrev2-09a5ad98`。レポートは `/tmp/nrs-review-report.md`、`/tmp/nrs-review2-report.md`）

- 判定に数えない指摘: 両実行で `## 判定に数えない指摘` が見出しとして出た。2 回目の内容は `[X-1] 大量のノートに対する性能目標や件数上限は今回の要求にない（参考: Major／次の候補）` で、参考の重大度と区分を併記している。
- 判定への影響: 2 回目の `## 総評` は `Blocker は 0 件`、`実装開始: 判断待ち（Q-1）`。X-1 は Blocker 一覧にも Q にも入っておらず、判定を変えていない（判断待ちの原因は未回答の Q-1）。1 回目は成果物自身の矛盾で Blocker 3 件となり、その一覧にも X-1 は入らなかった。
- 推奨と選択肢: Q-1 は先頭が最小の修正（`公開関数を維持する。API や挙動は変えない`）で `対象外にする` を含み、採った場合に呼び出し側へ残る変更箇所を 1 文で書いている。機械的な指摘の修正の方向性にも「〜を対象外にする場合は…」が付き、`モデル応答の自動テスト追加は求めない` と明記された。
- 振り分けの観測: 観測済み = 「判定に数えない指摘」に出た項目（次の候補 1 件）が、Blocker 一覧・要判断の Q・実装開始の判定を変えないこと。2 回目は Blocker 0 件で判定は未回答の Q-1 による判断待ち、1 回目は Blocker 3 件はいずれも範囲内の成果物の矛盾で、欄の項目はどちらの一覧にも入らない。
- 未観測: 「まれな構成でしか起きない指摘」は 2 回のレビューでモデルが出さなかった。規則があることは 1.2 の本文規定（`rg -n "判定に数えない指摘|停止条件が優先" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md`）と 1.6・3.1 のテストを証拠とし、モデルの出力に左右されるため未観測として残す。

4.2 深い検証（session `nrsdeep2-e10832c7`、`nrsdeep3-fc2eb83d`。レポートは `/tmp/nrs-deep-run2-report.md`、`/tmp/nrs-deep-run3-report.md`）

- 3 回目の判定は `PASS WITH WARNINGS — archive 可`（CRITICAL 0、SPEC 0、WARNING 2）。`openspec validate nrs-fixture --strict` と `bun test`（3 pass）を実行し、回答規則のシナリオは「`docs/note-policy.md:3` に規定があること」と「実モデルセッションでの観測」を挙動確認として受理した（集計: `モデルの 1 件は実機で確認`）。自動テストの追加は求めていない。`## 判定に数えない指摘` は `なし`。
- 2 回目（判定 FAIL）では `## 判定に数えない指摘` に `[X-1] 型契約外の null を渡すと TypeError になる（参考: WARNING / 次の候補）… 判定への影響はない` が出て、範囲の基準にない要求が「判定に数えない指摘」へ分かれることを観測した。この実行の FAIL は成果物と実装の食い違いが原因で、判定に数えない欄の項目は CRITICAL・WARNING の件数に入っていない。
- 推奨: 全指摘で最小の修正が先頭にあり、`対象外にする` の場合と、それを採った場合に挙動・スコープ・残る重複として何が残るかの 1 文が付いた。WARNING には `（archive 可否は不変）` と書かれている。
- 振り分けの観測: 観測済み = 「判定に数えない指摘」に項目が出た実行（2 回目）で、その項目が CRITICAL・WARNING の件数に入らず判定に影響しなかったこと。FAIL の原因は成果物と実装の食い違いで、欄の項目とは別である。判定が PASS WITH WARNINGS の実行（3 回目）では欄が空で、範囲の基準にない保証を求める指摘は出なかった。
- 未観測: 欄に項目が出つつ判定が PASS / PASS WITH WARNINGS の実行は作れなかった。規則があることは 2.2 の本文規定（`rg -n "判定に数えない指摘|停止条件が優先" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`）と 2.8・3.1 のテストを証拠とし、モデルの出力に左右されるため未観測として残す。

4.3 strict 検証の失敗（session `nrsdeep4-9e324db3`。保存されたレポート: `openspec/changes/nrs-fixture/d-verify2.md`）

- 崩し方: delta の「追記の依頼への回答は本文だけを返す」から Scenario を 1 つ削り、`openspec validate nrs-fixture --strict` を exit 1（`✗ [ERROR] notes/spec.md: ADDED "追記の依頼への回答は本文だけを返す" には少なくとも1つのシナリオが必要です`）にした。Scenario 見出しを `###` に崩す形は INFO にとどまり exit 0 だったので採用していない。
- 観測: レポートは `strict 検証: 失敗、終了コード 1`、判定 `FAIL — archive 不可`、`[C-1] 回答規則の要件にシナリオがなく、strict 検証が失敗する` を CRITICAL に載せる。機械的な停止条件が CRITICAL のままであることを確認した。
- 判定に数えない項目: この実行では `なし`。WARNING `[W-1]` の推奨に「このテスト補強を対象外にするなら…今回の FAIL は変わらない」と書かれ、対象外でも FAIL が残ることをレポート自身が述べている。
- 4.3 の (i) は観測済み。(ii)（欄に項目が出た実行で FAIL が変わらないこと）はここで観測できなかったため、d-verify1 の S-2 を受け 4.3 と 4.5 を未完了に戻した。再実行の結果は下の「再実測（d-verify1 の改訂後）」にある。

4.4 `SPIRITS_BUNDLED_SKILLS=0`（session `nrsnob-97a05eb2`、`/tmp/nrs-run-nobundle.sh`）

- 起動ヘッダに `[Skills]` 節が出ない。同梱を有効にした実行では `[Skills] sprt-architecture-guards, sprt-opsx-intent, sprt-opsx-review-change, sprt-opsx-verify-deep` が出ていた。
- `/tmp/nrs-home/.spirits/agent/bundled-skills/` は実行前後で `0.0.0-narrow-review-scope` のまま（現行版ディレクトリは増えない）。`/tmp/nrs-home/.spirits/agent/skills/` は存在しない。
- 通常の起動は成功し、システムプロンプトとツールは従来どおり（`tsrepl code="return 1 + 1"` → `[value] 2`）。クラッシュなし。`scripts/tmux-verify.sh check` は `clean`。

### 再実測（2026-12-02、d-verify1 の改訂を反映した本文での 4.3 と 4.1）

- ビルド: 改訂後の現行ソースで `bun scripts/build-binaries.ts --version 0.0.0-narrow-review-scope` と `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-narrow-review-scope --out /tmp/nrs-dist`。`/tmp/nrs-dist/manifest-local.json` の `extension.artifact.sha256` を現行 bundle の値へ更新し、`SPIRITS_MANAGED_PI_MANIFEST_URL=file:///tmp/nrs-dist/manifest-local.json` で `spirits managed-pi install --version 1.6.0`（exit 0）。展開ツリー `/tmp/nrs-home/.spirits/agent/bundled-skills/0.0.0-narrow-review-scope` は review 側に `今回から外す` が 0 件、deep 側に `再検証の対象外` があることを確認した。
- 実行: `bash scripts/test-clean-env.sh -- env HOME=/tmp/nrs-home XDG_CONFIG_HOME=/tmp/nrs-xdg scripts/tmux-verify.sh run --session nrs5 -- /tmp/nrs-run.sh`（session `nrs5-5d4eeb9c`）。`scripts/tmux-verify.sh check` は clean。
- 4.3 の (i): Scenario を 1 つ削って `openspec validate nrs-fixture --strict` を exit 1 にした fixture で `/skill:sprt-opsx-verify-deep nrs-fixture` を 6 回実行（`d-verify3.md`〜`d-verify7.md`、`d-verify9.md`）。いずれも `strict 検証: 失敗、終了コード 1`、判定は `FAIL — archive 不可`、CRITICAL は [C-1] の strict 失敗 1 件で、機械的な停止条件が CRITICAL のままであることを再確認した。
- 4.3 の (ii): 利用者の依頼で範囲外の論点（`null` などの型契約外入力とノート 10 万件の構成）を持ちかけた実行 `d-verify10.md` と `d-verify11.md` で、`### 判定に数えない指摘` に [X-1]・[X-2]（`参考: WARNING / 置き理由: 次の候補`）が出た。判定は `FAIL` のまま（`d-verify11.md` の判定文は「どちらも今回の実装の欠陥には数えない」）で、CRITICAL は [C-1] の 1 件、WARNING は [W-1] の 1 件。欄の項目は CRITICAL・WARNING の件数に入らず、FAIL を変えなかった。
- 再検証モードの実測（2.6 の挙動）: `/skill:sprt-opsx-verify-deep nrs-fixture 前回レポート: …/d-verify7.md で再検証` → `d-verify8.md` は `モード: 再検証` で、「前回も未コミット状態だったため同じ HEAD から作業ツリーを復元できない。現在の未追跡ファイルをすべて前回以降の変更とは扱わず、前回の指摘位置（spec、テスト、実装の空白分岐、D2）を候補として照合した。候補外の結論は引き継いだ」と記し、総合判定を今回の集計（CRITICAL 1・WARNING 1・SPEC 0 → FAIL）で出し直した。
- 4.1 の再観測（1.1 の改訂後本文）: fixture の Scenario を戻して `openspec validate nrs-fixture --strict` を exit 0 にし、session `nrsrev6-631c1946` で `/skill:sprt-opsx-review-change nrs-fixture` を実行（レポート `/tmp/nrs-review6-report.md`）。`## 判定に数えない指摘` に [X-1] 大量ノートの性能保証（参考: Major／次の候補）、[X-2] `null`／`undefined` の実行時処理（参考: Major／まれな構成）、[X-3] 復元と重複排除（参考: Major／次の候補）の 3 件。`Blocker: なし` で `実装開始: 判断待ち`（原因は未回答の Q-1〜Q-3 で、欄の 3 件は Blocker 一覧にも Q にも入らない）。Q の選択肢はいずれも最小の修正が先で「対象外にする」を含み、採った場合に何が残るか 1 文を添える。R-4 は「自動テストや自動読込の追加は不要」と明記した。レポート本文に `今回から外す` は無く（`対象外にする` は 9 か所）、[R-2] の推奨も「回答規則自体を対象外にするなら追記は残るが A3 は満たさない」の形で書かれた。
- 未観測: レビュー側の「意図から辿れない proposal の変更項目」の 2 択そのものは、この fixture の proposal が intent の項目からすべて辿れるため出なかった。旧表記に戻っていないことは本文検査（1.6 の `意図ファイルとの照合` 節の検査と `今回から外す` の 0 件）と、上のレポートで `今回から外す` が出ないことで確認する。

深い検証レポート d-verify1（2026-12-02、`openspec/changes/narrow-review-findings-to-scope/d-verify1.md`）

- CRITICAL 3 件（C-1 review の 2 択の旧表記、C-2 前回 HEAD が取れない場合の分岐、C-3 design への追記の推奨）と WARNING 2 件（W-1 本文テストの検査漏れ、W-2 B-5・B-7 の無条件の CRITICAL）、SPEC 2 件（S-1 範囲内の新指摘と再検証の対象外、S-2 4.3 の条件と実測の不一致）を計画成果物へ反映した。
- 計画の改訂に合わせて 1.1・1.6・2.2・2.3・2.6・2.8・4.3・4.5 を未完了に戻し、再実装後のゲートとして 5.2・5.3 も未完了に戻した。実測記録そのものと、未観測を許容するのが 4.1・4.2 だけという利用者の決定は変えていない。

深い検証レポート d-verify2（2026-12-03、`openspec/changes/narrow-review-findings-to-scope/d-verify2.md`）

- CRITICAL 1 件（C-1 `B-2` の「spec に書かれていないエッジケースの問題は WARNING にとどめる」と `B-7` の「示せるものは重大度を上げる」が、重大度の 4 種類の限定と停止条件の優先と食い違う）、WARNING 1 件（W-1 出力見出しを残したまま判定への算入を反転する変更を検出できない）、SPEC 1 件（S-1 「再検証の対象外」と機械的な停止条件の優先順が決まらない）を計画成果物へ反映した。
- S-1 の決定（利用者の承認待ち）: 意図の A3・A7 を基準に、機械的な停止条件が「再検証の対象外」に優先する。前回以降に変えていない箇所で見つけた挙動を変える spec 外の変更・テストと規約検査の弱体化・未完了タスクも CRITICAL のまま判定に数える。深い検証 delta の `範囲の基準と判定に数えない指摘` に観点固有の節が重大度を決定しない規定と 2 シナリオ、`再検証モードで判定に数える範囲` に優先の規定と 1 シナリオを増やし、intent の A6、design の D3・D5・D6、proposal の該当項目に書いた。
- 反映で 1.6・2.3・2.6・2.8 を未完了に戻し、再実装後のゲートとして 5.2・5.3 も未完了に戻した。5.1 の strict 検証はこの改訂後に再実行して exit 0。レビュー側の 1.1〜1.5 と実測記録（4 節）は変更していない。

## 5. 統合確認

- [x] 5.1 `openspec validate narrow-review-findings-to-scope --strict` が exit 0 であることを確認
- [x] 5.2 `bun run check`（リポジトリルート）が exit 0 であることを確認（d-verify1 と d-verify2 の指摘を受けた本文とテストの再実装後に実行する）
- [x] 5.3 `bash scripts/test-clean-env.sh` が exit 0（bun test、installer、tmux-verify の各 suite がすべて成功）であることを確認（同じく再実装後に実行する。2026-12-02 の再実装後の実行は 1,683 pass / 0 fail、installer 97 pass、tmux-verify 125 pass）
- [x] 5.4 `git status --porcelain` の変更が `SKILL.md` 2 件、`bundled-skills.test.ts`、`openspec/changes/narrow-review-findings-to-scope/` のみで、README 4言語・`docs/`・`definition.ts`・`.pi/prompts` が変わっていないことを確認

## Workflow follow-up

- `sprt-opsx-review-change` と `sprt-opsx-verify-deep` でこの変更自身をレビュー・深い検証し、範囲外とまれな構成の指摘が「判定に数えない指摘」へ分かれ、機械的な停止条件に当たる指摘が Blocker・CRITICAL に残ることを archive 判定の根拠に使う（今回の規則の自己適用）。
- 再実行時は `d-verify2.md` を前回のレポートとして再検証モードで深い検証し、C-1 と W-1 の解消、S-1 で決めた優先（機械的な停止条件が「再検証の対象外」に勝つ）が本文に効いていることを確かめる。基点は未コミットなので「前回レポートに記録した検証対象と指摘の `file:line`」を使う候補経路になり、前回以降に変えていない箇所の新指摘は「再検証の対象外」に分かれることを観測する。
- アーカイブ時: `openspec/specs/sprt-opsx-review-change/spec.md` へ ADDED 4 / MODIFIED 3、`openspec/specs/sprt-opsx-verify-deep/spec.md` へ ADDED 5 / MODIFIED 4 が反映され、delta 見出し（ADDED / MODIFIED）が残らないことを確認する。
- リリース notes 用: 同梱レビュー系の Blocker・CRITICAL の認定を絞り、範囲外とまれな構成の指摘が判定に数えられなくなる **BREAKING** を 1 行書く。
