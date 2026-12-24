## Deep Verification Report: fix-deep-verify-report-window

- Verification target: 8d8f0c2e95f21942ccbb4ca3b983430183b6e770..8d8f0c2e95f21942ccbb4ca3b983430183b6e770 (uncommitted changes: yes)
- Test command: 隔離 HOME で `bun test --cwd packages/spirits`、`bash scripts/test-clean-env.sh check test install`
- strict validation: `openspec validate fix-deep-verify-report-window --strict` (success、exit 0)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-deep-verify-report-window/d-verify1.md`)

### Verdict
FAIL / BLOCKED

前回の完成版保存後の中断・エラー、待機中の草稿から完成版への移行は改善した。ただし、印がまだない初回の草稿保存後に中断すると復元できない。待機中にツールで保存した本文を同じ run が返すと二重に書く。S-2 の対象範囲も未決定で、archive 不可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 2678 成功 / 0 失敗（169 ファイル）。clean-env でも 2678 成功 / 0 失敗、check 成功、install 171 成功 / 0 失敗 |
| convention check | 7 成功 / 0 失敗（SHALL 9 規約） |
| unverified | None |
| requirements | 意図どおり 2 / 3。別に旧要件の削除と置換を確認 |
| scenarios | 通常経路の挙動確認 24 / 24、期待全体の実質検査 19 / 24。組合せの欠陥は C-1、C-2 |
| out-of-spec changes | 動作変更 0 / 動作変更なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未実現 0 |
| duplication | 新規重複 0 群（ARCH-DUP） |
| tasks | チェック 13 / 13。2.1 の未完了時の保証は C-1 で未達 |
| findings | CRITICAL 2 / WARNING 4 / SPEC 2（決定済み 1、要判断 1） |

### Seams
None

Decision 1〜5 は既存の共有走査・窓・イベント・枝記録・通知を利用。新しい公開型、依存方向、登録点、外部依存、ホスト差分なし。`ARCH-LAYER`、`ARCH-LAYER-UNKNOWN`、`ARCH-REPL`、`ARCH-SPIRITS-LAYER`、`ARCH-PI-BOUNDARY`、`ARCH-SRC-DEV`、`ARCH-RESOLVE`、`ARCH-CYCLE`、`ARCH-DUP` の判定・許可表に緩和なし。

### Findings

前回も未コミットで同じ HEAD のため、前回の対象・指摘位置を変更候補として照合し、それ以外の未変更部分は前回の結論を継承した。以下 `src/`、`test/` は `packages/spirits/` 相対、成果物は対象変更相対。

前回指摘の再判定：
- **C-1 未解決（一部改善）**。`test/verify-report-register.test.ts:1595–1693` は完成版を明示保存後に中断した同一画面・startup、エラー後の同一画面で次番号を確認する。草稿の場合は下記 C-1 が残る。
- **C-2 解消（前回の両経路）**。`src/verify/register.ts:790,796,817`、`test/verify-report-register.test.ts:1402–1485`。待機中の明示草稿、失敗草稿の代替保存の後に完成応答が書かれ、ツールが外れる。新しい例外条件による別の欠陥を今回の C-2 とした。
- **C-3 解消**。`evidence/run-fdv.ts:163–173,204–216,251–271`、`evidence/integration-window-evidence.json:2–47`。両プロセスは `dist/spirits-linux-x64`、B に `--continue`。隔離 HOME、fake provider、中断後 1 本、再開後 2 本、修正時ツール非宣言、両 exit 0、11 条件成立を記録。既存の実測を照合し、指定の 1 回を追加実行していない。
- **C-4 解消（今回再現なし）**。`test/managed-pi-compat-fake-provider.test.ts:117–141` は両実行で成功。検査の変更なし。以前の一過性失敗の原因までは断定しない。
- **W-1、W-2、W-3 未解決、W-4 一部未解決**。下記参照。**W-5 解消**。`design.md:25–33,48`、`proposal.md:9–12,29`、`tasks.md:5–12` は共有関数、run 単位の判定、BREAKING、配布影響を明記した。
- **S-1 一部未解決、S-2 未解決**。メモリ破棄と枝の復元は区別されたが、完了条件と変更範囲に下記の問題が残る。

#### CRITICAL
- **[C-1] 初回に草稿を明示保存して中断・エラーになると、続きを待つ印が立たない**
  - Location: `src/verify/register.ts:779–796,833–834,1180–1194,1272–1273,1346–1364`、`tasks.md:11`
  - Evidence: 新規の深い検証で見出しのない草稿の保存に成功すると `modelSaved=true`、`completedReportWritten=false`。この状態で中断すると `owesContinuation` は `!modelSaved || completedReportWritten` が偽で、`agent_end` と最終中断の両方で印を立てない。error 境界でも同じ。開き直すと true の記録がなく、同じ画面でも次の完成応答が 790 行で落ちる。待機済みから始まる 1451 行のテストでは検出できない。
  - Unmet condition: 深い検証が未完了で終わったとき、草稿を保存した事実が待機の開始を妨げてはならない。
  - Fix target: Implementation
  - Recommendation: rule 1。まだ開いている深い検証での待機開始を run の未完了判定に結び付け、過去の保存成功を除外条件にしない。初回草稿保存→中断・エラー→印の記録→同一画面と復元後の次番号を検査する。完了後の失敗を検査する既存ケースは本当に閉じた状態から始める。
- **[C-2] 待機中は同じ run のツール保存と自動保存が重複する**
  - Location: `src/verify/register.ts:790–806,1337–1349,1359–1364`、`test/verify-report-register.test.ts:949–950,1139–1144`
  - Evidence: 中断後の待機中にツールで `### Verdict` を含む本文 B を保存し、その run が同じ B を返す。`awaitingContinuation && finished` が真なので `modelSaved` を無視する。`writtenBodies` に追加するのは自動保存だけで、ツールで書いた B は未登録。次番号にも B が書かれる。既存の同文応答テストは待機前かつ見出しなしで、この分岐を通らない。
  - Unmet condition: 後続 run の保存機会を残すことと、同じ run で明示保存に成功したレポートを再度自動保存しないことを両立する必要がある。
  - Fix target: Implementation
  - Recommendation: rule 1。明示保存による応答の自動保存抑止を当該 run に限定し、待機中もその run で成功した完成版を再保存しない。後続 run には抑止を持ち越さず、待機中の同文応答が 1 本だけ増やすことを検査する。

#### WARNING
- **[W-1] 別ワークフローへの移行後に最新 false が復元を阻むことを未検査**
  - Location: `test/verify-report-register.test.ts:245–269,1968–2009`、`src/verify/register.ts:457–471,566–591`
  - Evidence: 実装は最新記録を優先するが、テストは解除直後または true だけの枝まで。
  - Fix target: Implementation
  - Recommendation: rule 4。別ワークフロー開始後の false と、両記録を渡した新 runtime の非復元を同じケースで確認する。
- **[W-2] 復元後の明示保存先と終端表示・通知順の検査が部分的**
  - Location: `test/verify-report-register.test.ts:143–149,1695–1735,1909–2009`
  - Evidence: 失敗の型の記録と無効化の検査は追加された。復元テストは固定ディレクトリへの自動保存が中心で、復元したツールが渡す対象名、表示・通知と無効化の順序までは検査しない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の復元ケースでツールの対象名と次番号を確認し、完了ケースで表示・通知時点と最終イベント後の有効状態を比較する。
- **[W-3] 完了後の失敗テストが未完成・未終了の状態を使う**
  - Location: `test/verify-report-register.test.ts:1855–1897`
  - Evidence: `# The finished report` と `model's own report` は完成見出しを含まず、初回の `agent_settled` もない。後者は未完了の窓で印を立てないことを固定している。
  - Fix target: Implementation
  - Recommendation: rule 1。C-1 の修正に必要な前提として完成版を使い、最終イベントで閉じてから後続エラーの記録と本数を確認する。
- **[W-4] 同梱指示と README に無条件の保存・解除の記述が残る**
  - Location: `src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:452–454`、`README.md:137`
  - Evidence: reason 非依存、コメント、待機の復元は更新済み。ただし 452 行は未完了応答を一律保存とし、453 行の `That save lowers the mark` と README の `Filing it comes down the mark` は直後の未完了時の維持条件を欠く。再中断時には見出しなしなら保存せず、見出しありでも解除しない。
  - Fix target: Documents only
  - Recommendation: rule 2。無条件の応答保存は開いたステップ限定、待機解除は完成版を書いた完了 run 限定と該当文に明記し、失敗本文の例外は保つ。

#### SPEC
- **[S-1] 閉じるシナリオの条件が host 完了より広い**
  - Location: `specs/verification-report-saving/spec.md:6,42–46,54,88–91`
  - Evidence: 要件本文では未完了時に閉じないが、42 行のシナリオは「中断されずに終わる」だけで閉じる。`outcome: error` かつ `aborted: false` もこれに該当し、`test/verify-report-register.test.ts:1664–1693` の期待と逆になる。
  - Fix target: spec
  - Recommendation: rule 2。44 行の WHEN を「その run が host の verdict で完了と判定された」に揃える。
  - Ruling: decided
- **[S-2] 現行の別要件に続きの無条件保存が残る**
  - Location: `intent.md:20`、`specs/verification-report-saving/spec.md:54,78–81`、`openspec/specs/verification-report-saving/spec.md:617–622,802–806`
  - Evidence: 中断・リトライ枯渇後の次の run が単に「本文を返した」だけで保存を要求するシナリオは今回の置換対象外。無関係な回答で保存と不保存が同時に要求される。proposal は矛盾箇所の変更を認めるが、intent の 3 要件限定は変わっていない。
  - Fix target: spec
  - Question: 現行仕様の矛盾する文言だけを変更できるように 3 要件の限定を緩めますか。
  - Options: 1. 矛盾箇所だけ追加（推奨）: 利用者が範囲を修正後、該当要件を MODIFIED に加え、続きの完成条件と本数の規定を揃える。動作を増やさない。2. Out of scope: 3 要件と現在の実装条件を維持するが、重複規定の矛盾と archive の障害が残る。
  - Ruling: needs user decision

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
なし。過去の suite-run.log による代替なし。

### Intent Comparison
- traceable: `register.ts` は Anchor 1〜5、通知と同梱スキルと README は In scope の説明、テスト差分は完成条件・復元・完了の確認に対応。旧 resume 否定の置換は明示された仕様変更。新規依存、検査の弱体化、開始認識・ロール・既定検証・保存先の変更なし。
- next candidate / out of scope: 対応のない動作変更なし。旧 reload 要件の置換は Open Questions の決定に一致。S-2 の範囲拡張は未承認。
- Lines: 25 行 / 上限 60 行、超過なし。
- 第 1 要件 9 件は開始・非検証・空応答・中断・離脱・完成と未完成を追跡。第 2 要件 10 件は応答有無、同文保持、フェンス外判定、再中断、無関係入力を追跡。第 3 要件 5 件は最新記録、各開始理由、通知、失効を追跡。部分検査は W-1〜W-3 の 5 シナリオ。

### Comparison with verify1
今回の引数に verify1 の指定がないため省略。指定された `d-verify1.md` は前回の深い検証として照合した。

### Failure Patterns
- 保存成功と処理完了の混同 | review, apply | 書き込み成功後も中断とエラーの両方で次の実行が復元できることを確認する。 | C-1
- 途中版による完成枠の消費 | review, apply | 草稿を明示保存または代替保存した後に完成版が届くところまで追う。 | C-2
- 公開ゲートと単体 smoke の実行条件の差 | apply | 実機確認では引数だけでなく実際の起動ファイルも記録して指定経路と照合する。 | C-3

### Next Steps
- FAIL: 以下の修正後に本レポートを指定して再検証する。
- BLOCKED: S-2 の回答を貼り付け文の後に記す。範囲変更時は利用者による intent の修正を待つ。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-deep-verify-report-window
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加はせず、intent.md は変更しない。

## Decisions
- [S-1] specs/verification-report-saving/spec.md:44: 中断なしでは error も含むため、閉じる WHEN を host が完了と判定した場合に限る（rule 2）。
## Fix implementation
- [C-1] packages/spirits/src/verify/register.ts:833–834,1184,1272: 開いた深い検証で草稿保存済みでも未完了なら印を立てる。初回草稿保存→中断・エラー→同一画面と復元後の次番号を検査する。既存の完了後エラー検査（test/verify-report-register.test.ts:1855–1897）は完成見出しと最終イベントで閉じた状態を前提にする（rule 1）。
- [C-2] packages/spirits/src/verify/register.ts:790–806,1346–1364: 明示保存による応答の自動保存抑止を当該 run に限り、待機中でもその run がツールで保存した完成版を二重に書かない。後続 run の保存を妨げず、同文応答でも 1 本だけ増えることを検査する（rule 1）。
## Fix documents
- [W-4] packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:452–454、README.md:137: 無条件の応答保存は開いたステップのみ、完成版保存による印解除は host 完了時のみとし、失敗本文の例外を保つ（rule 2）。
## Items needing a user decision
- [S-2] 3 要件の限定を緩めますか。1. 矛盾箇所だけ追加（推奨）: 利用者の範囲修正後、現行仕様の中断・リトライ枯渇後の完成条件と本数の規定のみを揃える。2. Out of scope: 3 要件と実装条件を維持し、重複規定の矛盾と archive の障害を残す。
- この文章の後に回答があれば従い、未回答なら反映しない。
## Not Fixing
- W-1、W-2、W-3（独立の追加対応なし）
## When done
- openspec validate fix-deep-verify-report-window --strict、cd packages/spirits && bun test、ルートで bash scripts/test-clean-env.sh check test install を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~