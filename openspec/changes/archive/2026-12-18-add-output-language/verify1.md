# Verification Report: add-output-language

- 検証種別: 深い検証 (sprt-opsx-verify-deep 準拠) / 通常モード
- 検証対象: /home/betiz/projects/spirits (openspec/changes/add-output-language) / 基点 8fdf63e1c..HEAD + 未コミット変更 (38 ファイル)
- strict 検証: `openspec validate add-output-language --strict` → 終了コード 0 (success)
- テスト: `bash scripts/test-clean-env.sh check test` → 2405 pass / 0 fail / 10882 expect / 160 files / 120.00s (exit 0)
- 型検査: `bun run check` → exit 0 (biome / tsc -p tsconfig.scripts.json / packages/spirits tsc --noEmit)

### Verdict
**PASS WITH WARNINGS** — archive に進める。CRITICAL・SPEC・未検証は 0 件、WARNING 1 件、SUGGESTION 1 件。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success (exit 0) |
| test | success 2405 / failure 0 (clean-env、160 files) |
| convention check | success (architecture-conventions.test.ts 通過、baseline 変更なし) |
| unverified | None |
| requirements | as intended 46 / of 46 (ADDED 11・MODIFIED 35) |
| scenarios | 実装照合 180 / of 180 (コード実装 63 はテスト、スキル本文実装 117 は本文規定) |
| out-of-spec changes | behaviour changed 0 / 意図から辿れる範囲内 |
| seams | added 0 新層 (設定解決 1・節 1 を既存経路に足すだけ)、price unrealized 0 |
| duplication | new duplication 0 (語彙は constants.ts / shared/markdown-sections.ts の 1 か所) |
| tasks | completed 21 / of 21 |

### Findings

#### WARNING
- **W-1 追加適用する静的観点の範囲が spec/design より狭く書かれている。**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:107`
  - Evidence: 本文は "Apply A to D below additionally, as viewpoints `instruction` and `rules` do not cover, and where both point the same place in different directions, prefer `instruction` and `rules`."。一方 spec `sprt-opsx-review-change` / 「審査基準は実行中の CLI から読む」は「本文が持つ静的観点(A1〜F6)を `instruction` と `rules` が網羅しない観点として追加で適用し、同じ箇所を別の方向へ導く場合は `instruction` と `rules` を優先する」、design D9 も「A1〜F6 は CLI が網羅しない観点(意図との照合・継ぎ目・規約正本・生成経路)として追加で適用し」と範囲を A1〜F6 にしている。
  - Unmet condition: 追加適用と優先順位の規定が E (Risks from the Generation Path) と F (Abstraction and Duplication) について書かれていない。E・F 自体は `## 1. Review Viewpoints` と `Viewpoint Check` (A1 to F6) で常に適用されるため挙動の欠落は小さいが、CLI の `instruction`/`rules` が E・F の観点と食い違う場合の優先順が本文から決まらない。
  - Fix target: spec (documents only)
  - Recommendation: SKILL.md:107 の "A to D" を "A to F"(または A1〜F6)に直し、優先規則の対象を spec・design と同じ範囲にそろえる。

### Findings Not Counted
なし。

- 自動テスト要求の欠落指摘も該当なし: 本文実装のシナリオ (review 47・verify 70) には、spec `sprt-opsx-review-change` / `sprt-opsx-verify-deep`「モデルへの指示で実現するシナリオに自動テストを求めない」に従いテストを要求しない。受理された検証方法 (本文の規定 + 実機での観測) で確認済み。

### Unverified Items
なし。

### Seams
新規の層・interface・拡張点なし。設定は `index.ts:417` の 1 回の `readGlobalSettings()` を `resolveRlmChildDurationMs` / `resolveOutputLanguage` / `resolveTodoConfig` (`index.ts:423,433,473`) で共有する既存経路、プロンプト節は既存の `before_agent_start` の `sections`、読み取りは既存の `shared/markdown-sections.ts` 集約点を使う。design D4 / D9 の「対価は既存経路の読み取り先が変わるだけ」と一致。

### Intent Comparison
- 差分 38 ファイルはすべて `intent.md` の In scope 項目 (設定 `output.language`、出力言語の節、5 スキルの英訳、機械読み取り語彙の英語化、審査基準の CLI 追従、README、テスト見本) から辿れる。辿れない挙動変更は 0 件。
- `Out of scope` と反する変更は 0 件。確認した境界: 固定文言 (通知・`推奨`/`自分の案`/`補足`/`全体への指示`・`機械的な指摘`・`VERIFY_REPORT_TRANSCRIPT_HEADING`・`install.sh`) は日本語のまま (`constants.ts:1508,1757` など)、保管 `# 失敗の型` / `### 既にある失敗の型` と供給 `## 失敗の型` は日本語のまま (`shared/failure-patterns.ts:52,62`、`constants.ts:1911`)、rlm の子は `noExtensions: true` のまま (`rlm-spawn.test.ts:169-175` が節を渡さないことを検証)、`docs/` は未変更 (git status)。
- Lines: `intent.md` 4 項目の本文合計は上限 60 行内 (超過なし)。

### Comparison with verify1
スキップ (前回レポートが渡されていない通常モード)。

### Failure Patterns
通常モードのため本節は入れない。

### Next Steps
- PASS WITH WARNINGS: `Documents only` の W-1 を直した後は再検証せずに archive に進んでよい。
- 実装は未コミット (38 ファイル + `openspec/changes/add-output-language/`)。コミットは利用者依頼時に行う。

### Fix Instructions
判定が PASS なので貼り付け用の修正文は作らない。改善点は次の 1 点 (文書のみ)。

- W-1: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:107` の "Apply A to D below additionally" を A1〜F6 (A to F) を対象とする文に直す。

### 確認した実装の対応 (要点)

**`output-language` (ADDED 10 / 実装済み)**
- 設定: `config.ts:671` `LOCALE_TAG_PATTERN`、`config.ts:682` `resolveOutputLanguage`、`constants.ts:157,164`。`config.test.ts:211-236` が `ja_JP` を通し `japanese`・数値・配列・長すぎる subtag・欠落を `undefined` にすることを検証。
- 1 回読み / 候補: `index.ts:417` の `readGlobalSettings()` を 3 解決で共有。`extension-degradation.test.ts:759-799` が `ja_JP` で節・`en_US` と `japanese` で節なしと通知なし・プロジェクト設定だけ then 節なし・登録後の設定変更は再登録まで反映されないことを検証。
- 節の条件と 1 個: `harness/install.ts:30,36,66-70,100-102`。`harness-install.test.ts:115-152` が 3 行ちょうど・`spirits` と自己節の 2 キーのみ・同一登録で再利用されること、`en`/`en_US`/`en-GB`/`EN_us`/未設定で節なしを検証。
- 節の中身: `harness/install.ts:57-63` (言語タグをそのまま、対応表なし)。
- 子へ渡さない: `rlm/spawn.ts` の `noExtensions: true` を `rlm-spawn.test.ts:169-175` が確認 (起動は成功する)。
- 5 スキルの同じ 1 文: 5 ファイルすべてに同一文が 1 回ずつ (本検証で全文照合)。`sprt-opsx-apply/SKILL.md:59` の旧文は置換済み。
- 英語固定 / 旧日本語見出しを読まない: `markdown-sections.ts:219-251`、`constants.ts:1814-1900`、`verify/digest.ts:76`。`harness-review-digest.test.ts:107`、`harness-review-html.test.ts:239-245`、`verify-report-digest.test.ts:106` が旧日本語見出しで要点なし・Q なし・機械的な指摘なし・全文ブロックになることを検証。
- 区切りと本文言語: `[:：]` (`markdown-sections.ts:146,188,251`)、句点 2 種 `[^。.\r\n]` (`markdown-sections.ts:251`、`verify/digest.ts:76`)。`harness-review-html.test.ts:199` (全角)、`verify-report-digest.test.ts:96` (`.` と `。` 両方)、`:126` (英語本文) を検証。
- intent 5 見出し: `constants.ts:1539-1549`、`INTENT_APPLY_HEADINGS_REASON` (`constants.ts:1652`)。

**MODIFIED 35 件の語彙**
- review: `## Findings` / `## Findings Not Counted` / `## User Decisions` / `## Summary`、`- Target:` / `- Problem:` / `- Ruling:` / `- Fix direction:` / `- Question:` / `- Options:` / `- Facts:` / `- Recommendation:`、`mechanical` / `needs decision` (`markdown-sections.ts`、`paste.js:115-137`、`review/digest.ts:85-87`)。スキル出力テンプレート (`sprt-opsx-review-change/SKILL.md:319-390`) と一致。
- verify: `### Verdict` / `### Totals` / `### Findings` / `### Findings Not Counted` / `### Unverified Items` / `### Comparison with verify1` / `### Next Steps` / `### Fix Instructions` / `### Failure Patterns`、`- Mode: normal|reverification`、`decided` / `needs user decision` (`constants.ts:1814-1900`、`shared/failure-patterns.ts:213-224`)。
- failure-patterns: 実節は `### Failure Patterns`、`Mode` 値ゲート、保管見出しは日本語のまま。`shared-failure-patterns.test.ts` / `verify-report-failure-patterns.test.ts` の 30 テストがフェンス内引用を記録しない・通常モードで記録しない・同じ change の 2 回目で回数が増えないことを検証。
- verification-report-saving: `verify/digest.ts:153-222` が英語の節名で要点を組み、`### Fix Instructions` を本文予算外・末尾にフェンスごと出す。`verify-report-digest.test.ts:33` (23 件の ID・2500 文字内)、`:60`、`:82`、`:146`、`:178`、`:252` を検証。
- opsx-intent / spirits-apply: 5 見出し・`In scope` / `Out of scope`・60 行規則、apply の 4 見出し (`sprt-opsx-apply/SKILL.md:53-56`)。

**Coherence**
- D1/D2 の語彙表とコード定数・スキル・見本の 3 点が一致 (`bundled-skills.test.ts:65-78` が行数規則と範囲基準の同一文をアサート)。
- D6 の構造保存: 翻訳前後で SKILL.md ×4 と references ×3 の見出し数 (9/32/43/9、12/6/5)、箇条書き数 (6/178/200/23、26/10/4)、表行数 (0/3/15/0、0/8/0)、フェンス数 (0/2/6/0、0/2/2) が同一。行数差は D6 の 1 文と空行のみ。
- D7 の非訳対象 (`機械的な指摘`、HTML の `推奨`、`INTENT_EXTRA_REQUEST_LABEL`、ツール説明) は日本語のまま維持。
- D8: `--strict` 終了コード 0 (長い MODIFIED 説明文の詰めが条件を満たす)。
- D9: `sprt-opsx-review-change/SKILL.md:98-108` が版比較の記載を廃し `openspec instructions` を審査基準にする規定。frontmatter は `compatibility` の版指定を外し `version: "1.7"` (`bundled-skills.test.ts:428` がアサート)。**実機観測**: `openspec instructions <artifact> --change add-output-language --json` を 4 成果物で実行し、`instruction` (3017 / 6765 / 1709 / 2803 文字) と `rules` (4 / 4 / 4 / 2 件) が返ることを確認 (撤回条件は未発生)。
- コードパターン: 新定数は既存の位置 (`constants.ts` の対応グループ、`install.ts` / `config.ts` のファイルローカル定数) に置かれ、doc comment に spec 名を引用する既存様式に従う。テスト見本は英語見出し・日本語本文を意図的に残し (D3)、`LEGACY_JAPANESE_FIXTURE` で非互換を固定。
