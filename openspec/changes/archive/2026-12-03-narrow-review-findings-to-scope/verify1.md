## 検証レポート: narrow-review-findings-to-scope

### サマリー
| 観点 | 状態 |
|---|---|
| 完全性 | 25/25 タスク完了、16 要件（review ADDED 4 / MODIFIED 3、deep ADDED 5 / MODIFIED 4）、REMOVED・RENAMED なし |
| 正確性 | 16/16 要件に実装の証拠、73 シナリオ（本文規定＋本文テスト＋実測記録で確認） |
| 一貫性 | 準拠（design D1〜D9）、逸脱なし、提案 3 件 |

### 実行した検証（今回の検証で再実行したもの）

| コマンド | 結果 |
|---|---|
| `openspec status --change … --json` | schema `spec-driven`、proposal/specs/design/tasks すべて `done` |
| `openspec instructions apply --change … --json` | `progress` 25/25・`remaining` 0、`unavailableTrackingFiles` なし |
| `openspec validate narrow-review-findings-to-scope --strict` | exit 0（ERROR・WARNING・INFO なし） |
| `bun test packages/spirits/test/bundled-skills.test.ts` | 28 pass / 0 fail（新設 3 ケースを含む） |
| `bun run check`（ルート） | exit 0（biome / tsconfig.scripts / package type check） |
| `bash scripts/test-clean-env.sh` | exit 0。bun test 1,683 pass / 0 fail（131 file）、installer 97 passed、tmux-verify 125 passed |
| 差分の範囲 | `git status --porcelain` は review `SKILL.md`・deep `SKILL.md`・`bundled-skills.test.ts`・`openspec/changes/narrow-review-findings-to-scope/` のみ（README 4言語・`docs/`・`definition.ts`・`.pi/prompts` は不変） |

**archive 整合の機械確認**（delta と `openspec/specs/` を付き合わせた）: MODIFIED 7 要件のヘッダはすべて本仕様に完全一致し、本仕様側の既存 Scenario を 1 つも落とさない（追加のみ）。ADDED 9 要件の名前は本仕様に存在しない。本仕様の未変更要件にある Blocker/CRITICAL の記述（`openspec/specs/sprt-opsx-review-change/spec.md:35,43,50`、`openspec/specs/sprt-opsx-verify-deep/spec.md:37,58,66`）は、新しい認定列挙・機械的な停止条件と矛盾しない。

### 完全性

- **タスクの完了**: 25/25。`tasks.md:5-34`（1 節・2 節）、`:30-36`（4 節）、`:91-94`（5 節）がすべて `[x]`。4 節の直下に実測記録と「再実測（d-verify1 の改訂を反映した本文での 4.3 と 4.1）」があり、d-verify1 の C-1〜C-3・W-1・W-2・S-1・S-2 を反映して 1.1・1.6・2.2・2.3・2.6・2.8・4.3・4.5 を再実装した跡が本文とテストに出ている。
- **仕様範囲**: ADDED/MODIFIED の 16 要件すべてに本文上の対応箇所がある（下表）。REMOVED・RENAMED はなし。

### 正確性（要件 → 実装 → 検査 → 実測）

review `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md`

| 要件 | 実装 | 検査 | 実測 |
|---|---|---|---|
| ADDED 範囲の基準と判定に数えない指摘 | `SKILL.md:50-54`（基準）、`262-268`（欄と停止条件優先）、`342-344`（出力） | `bundled-skills.test.ts:362` | `/tmp/nrs-review6-report.md:66-70`（X-1〜X-3） |
| ADDED Blocker の認定範囲（5 種類） | `:252-260`（5 種類＋典型＋Major への降格） | 同（`SEVERITY_SENTENCE`、`design の Decision の無い継ぎ目。`、`F2 の Decision の不在`、`C4（…限定）`） | 初回 Blocker 3 件／再実測 `Blocker: なし`（`:100`） |
| ADDED 推奨と選択肢の形 | `:293`（機械的・要判断とも最小の修正→対象外）、`:350`（Q の選択肢）、`:65`（意図の 2 択） | 同（`RECOMMENDATION_SENTENCE`） | `/tmp/nrs-review6-report.md:76-89`（各 Q が最小修正先頭＋`対象外にする`＋1 文） |
| ADDED モデルへの指示に自動テストを求めない | `:185`（D2） | 同（`自動テストの追加を求める指摘をしない`／`実機での観測`） | `:48`「自動テストや自動読込の追加は不要」 |
| MODIFIED YES/NO 判定 | `:297`（欄を Blocker 件数と Q に数えない） | 部分（下記 提案-1） | `:100-104`（Blocker なし・判断待ち、欄 3 件は Q に入らない） |
| MODIFIED レビューレポートの出力 | `:342-344`（`## 判定に数えない指摘` 常備＋0 件記載）、`:360`（総評の件数） | 同（`## 3. 出力形式` 節に限定した見出し行と 0 件記載） | 同レポートの `## 判定に数えない指摘`／総評 |
| MODIFIED 意図からの変更項目の照合 | `:56-70`（2 択を「対象外にする」へ、範囲内は通常欄） | 同（2 択の文、`今回から外す` の 0 件） | proposal 2 択そのものは未観測（tasks 記録、本文検査で代替） |

deep `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`

| 要件 | 実装 | 検査 | 実測 |
|---|---|---|---|
| ADDED 範囲の基準と判定に数えない指摘 | `:34-38`、`:233-236`、`:311-313` | `bundled-skills.test.ts:393` | `/tmp/nrs-fixture/openspec/changes/nrs-fixture/d-verify11.md:57-63` |
| ADDED CRITICAL の認定範囲（機械的停止＋4 種類） | `:202-215`（停止条件は CRITICAL のまま、4 種類、`前回または前段の指摘への対応`→design 追記） | 同（`**機械的な停止条件**` 節に限定し strict・全テスト・`must` 規約と CRITICAL を検査） | `d-verify11.md:11`（FAIL は strict 失敗 1 件のみ） |
| ADDED 推奨の形 | `:334`（最小修正先頭／`対象外にする`／対象外でも判定不変の併記） | 同 | `d-verify11.md:42` |
| ADDED モデルへの指示に自動テストを求めない | `:101`（B-2）、`:117`（B-3） | 同 | `/tmp/nrs-deep-run3-report.md:20`（「モデルの 1 件は実機で確認」） |
| ADDED 再検証モードで判定に数える範囲 | `:190-200`（数える範囲、基点が無い場合の候補、総合判定を今回の集計で出し直し、`再検証の対象外`） | 同（4 句とも検査） | `d-verify8.md:8,26`（モード: 再検証、候補照合、候補外は引き継ぎ） |
| MODIFIED 要件とシナリオの意図確認 | `:101` | 同 | deep-run3 の集計 |
| MODIFIED 判定と archive 可否 | `:243-254` | 部分（下記 提案-1） | `d-verify11.md:11`（欄の 2 件を CRITICAL・WARNING に数えず FAIL 不変） |
| MODIFIED 検証レポートの出力 | `:256-313`（集計のシナリオ行 `:278`、欄 `:311`） | 同（`## 出力形式` 節内の見出し） | deep-run3:20、`d-verify11.md:57` |
| MODIFIED 差分の意図からの照合 | `:40-50` | 既存ケース `bundled-skills.test.ts:348` | 各 d-verify の「意図からの照合」節 |

**共有文面（ADDED 要件 1 / design D6）**: `判定に数えない指摘` の見出し、認定列挙の先頭 4 項目、推奨の形が両スキルで同一文字列（`bundled-skills.test.ts:68-78,432`）。`rg "判定に数えない指摘"` の該当は review `SKILL.md`・deep `SKILL.md`・テストの 3 ファイルのみで、README・docs・`.pi/prompts` への写り込みなし。review の `今回から外す` は 0 件。frontmatter は review `1.2`、deep `1.4`。

### 一貫性

- **設計の遵守**: D1（基準は既存成果物／新規ファイル・設定・コマンドなし）`:50-52`/`:34-36`、D2（欄は判定外、範囲内は通常欄）`:262-268`/`:233-236`、D3（観点に例外文を作らず重大度の節 1 か所。B-5 と B-7 の 2 行から CRITICAL を削除）`:268`/`:80`/`:136`/`:173`、D4（review は Decision 無し継ぎ目を Blocker、deep は SPEC のまま）`:254`/deep `:228`、D5（再検証の範囲と総合判定）`:190-200`、D6（共有文 3 か所＋テスト 1 ケース）、D7（モデル挙動の自動テストを書かず本文検査＋隔離 HOME 実測）— 実測は `/tmp/nrs-fixture/openspec/changes/nrs-fixture/d-verify1..11.md` と `/tmp/nrs-review*.md` が実在し、tasks の記録と一致。D8（review に前回レポート機構を作らない）— review 本文に `前回`・`再検証` の記述なし。D9（`参考` と置き理由を同じ行に）`:344`/`:313`。逸脱なし。
- **コードパターンの一致**: テストは既存の `LINE_LIMIT_SENTENCE` と同じ定数化＋`section()` による節限定アサートの慣行に従う（`bundled-skills.test.ts:68-84`）。新規層・interface・外部依存はゼロ、`definition.ts`/`index.ts` 不変、同梱 4 件維持（`bundled-skills.test.ts:104-109` が通る）。biome・型検査・規約検査はすべて pass。

### 問題

**重大**: なし
**警告**: なし

**提案（3 件）**

1. **判定の除外規定が節限定の検査に入っていない**
   `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:297` の「Blocker の件数に『判定に数えない指摘』は含めない」「この欄を未回答の要判断として数えない」と、`…/sprt-opsx-verify-deep/SKILL.md:252` の「『判定に数えない指摘』の項目は CRITICAL・SPEC・WARNING の件数に数えない」は、`bundled-skills.test.ts:362,393` のどのアサートでも節に限定して検査していない。これらの 1 文を消しても全テストは通る（d-verify1 の W-1 と同じ形）。
   推奨（最小の修正）: `bundled-skills.test.ts:362` と `:393` に、既存の `section(body, "### 実装開始の判定", "\n## 3. 出力形式")` および `section(body, "## 判定", "\n## 出力形式")` を使い、上記 2 文の包含を 1 行ずつ追加する。対象外にする: 実機観測（`d-verify11.md:11`、`/tmp/nrs-review6-report.md:100-104`）が挙動の証拠として残るので、今回追加しなくても製品挙動と archive 可否は変わらない。

2. **`tasks.md` の 4.1 未観測記述が再実測で解消済み**
   `openspec/changes/narrow-review-findings-to-scope/tasks.md` の 4.1 未観測行は「まれな構成でしか起きない指摘は 2 回のレビューでモデルが出さなかった」とするが、同ファイル末尾の再実測（session `nrsrev6-631c1946`）で `[X-2] null／undefined の実行時処理（参考: Major／まれな構成）` が出ており、`/tmp/nrs-review6-report.md:69` が実在する。
   推奨（最小の修正）: 4.1 の未観測行に「再実測 `nrsrev6` で X-2 としてまれな構成を観測済み」と 1 行追記する。対象外にする: 記録の読みやすさだけの問題で、判定・仕様・実装は変わらない。

3. **deep の `意図からの照合` 節に範囲の基準の言い切りがない**
   review は `SKILL.md:58`（基準の再掲）と `:67`（範囲内の指摘は通常の欄に残す）を同節に持つが、deep の `SKILL.md:40-50` には基準もその文もなく、内容は直前の `## 範囲の基準`（`:36-38`）と `## 重大度`（`:234`）にある。タスク 2.1 の `rg` はファイルスコープなので満たすが、2 スキルの節単位の対称性が崩れている。
   推奨（最小の修正）: deep の `## 意図からの照合` 先頭に review `:58` と同じ 1 行を置く。対象外にする: 基準の直後の節なのでモデルは読めると判断すれば追加不要で、この 1 行の有無による挙動差は今回の実測に出ていない。

### 実測の残存（チェックの未実行ではなく、実測範囲の注記）

- deep: 「`判定に数えない指摘` に項目が出つつ判定が PASS / PASS WITH WARNINGS の実行」は未作（`tasks.md` 4.2 の許容範囲。FAIL 実行での欄の不作動は `d-verify11.md` で観測済み）。
- deep 再検証: `再検証の対象外` を置き理由に載せた項目は未観測（`d-verify8.md` は候補照合と候補外の結論の引き継ぎまで。本文規定と `bundled-skills.test.ts:393` の `再検証の対象外` 検査が証拠）。
- review: 「意図から辿れない proposal の変更項目」の 2 択そのものは fixture の proposal が intent から全て辿れるため未観測（本文検査と `今回から外す` 0 件で代替）。

いずれも design D7 と tasks 4.1/4.2 が明示的に許容した残りで、`未検証` のチェックは 0 件。

### 最終評価

重大な問題や警告はありません。検討すべき提案が 3 件あります。アーカイブの準備ができました（改善点の指摘あり）。

アーカイブ時の仕様同期は `openspec/specs/sprt-opsx-review-change/spec.md` へ ADDED 4 / MODIFIED 3、`openspec/specs/sprt-opsx-verify-deep/spec.md` へ ADDED 5 / MODIFIED 4。MODIFIED は既存 Scenario を落とさないことを機械確認済み。リリース notes 用 BREAKING 1 行（範囲外とまれな構成の指摘が判定に数えられなくなる）は `tasks.md` の Workflow follow-up に予定どおり。