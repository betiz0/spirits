## Deep Verification Report: fix-deep-verify-report-window

- Verification target: 8d8f0c2e95f21942ccbb4ca3b983430183b6e770..8d8f0c2e95f21942ccbb4ca3b983430183b6e770 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install`（隔離 HOME、agent dir 指定解除）
- strict validation: `openspec validate fix-deep-verify-report-window --strict` (success、exit 0)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/fix-deep-verify-report-window/verify1.md`
- Mode: normal

### Verdict
FAIL / BLOCKED

保存手段が一度成功した事実と、検証が完了した事実が分離されていない。中断後に保存手段が画面に残っても、開き直すための印と同じ画面での自動保存が失われる。加えて、現行仕様との矛盾を解くために変更対象を広げるかは未決定。archive 不可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 初回 2673 成功 / 1 失敗（169 ファイル）。clean-env 再実行 2674 成功 / 0 失敗、check 成功、install 171 成功 / 0 失敗。失敗ファイルと規約の再実行 16 成功 / 0 失敗 |
| convention check | 7 成功 / 0 失敗。正本の SHALL 9 規約を含む。検査・許可表の変更なし |
| unverified | 0 件（None） |
| requirements | 意図どおり 1 / 3（現行要件の置換元 1 件の削除は別に確認） |
| scenarios | 挙動確認 24 / 24（記載の通常経路）、期待結果全体を実質検査 19 / 24。保存直後の未完了等の組合せは C-1、C-2 |
| out-of-spec changes | 動作変更 0 / 動作変更なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未実現 0 |
| duplication | 新規重複 0 群（ARCH-DUP） |
| tasks | チェック 13 / 13、5.3 は指定経路の実施を裏付けず、5.2 は初回失敗 |
| findings | CRITICAL 4 / WARNING 5 / SPEC 2（決定済み 1、要判断 1） |

### Seams
None

Decision 1〜5 は既存の共有走査、保存窓、既存イベント、枝の記録と通知の変更。`verify` → `shared` は既存方向。新規公開型・登録点・依存・ホスト差分なし。`ARCH-LAYER`、`ARCH-LAYER-UNKNOWN`、`ARCH-REPL`、`ARCH-SPIRITS-LAYER`、`ARCH-PI-BOUNDARY`、`ARCH-SRC-DEV`、`ARCH-RESOLVE`、`ARCH-CYCLE`、`ARCH-DUP` に違反なし。

### Findings

以下、成果物と `evidence/` は対象変更ディレクトリ、`src/` と `test/` は `packages/spirits/` 相対。

#### CRITICAL
- **[C-1] 保存成功後の中断・provider エラーで続きを失う**
  - Location: `src/verify/register.ts:780,819–820,1164–1188,1242–1248,1321–1338`、`test/verify-report-register.test.ts:1525–1534`
  - Evidence: 完成本文をツールで保存すると `modelSaved` と `completedReportWritten` が立つ。中断時に後者だけ落とし、`owesContinuation` は前者で false。最初の run では true の記録がなく、開き直しても復元できない。同じ画面でも後続の完成版は 780 行で返る。`outcome: error`、`aborted: false` の場合、失敗の型の記録は見送るが 1188 行で閉じる。既存テストは中断直後のツール可視性で終わる。
  - Unmet condition: 完成本文を書いても、ホストが完了と判定するまでは次の完成版を保存できなければならない。
  - Fix target: Implementation
  - Recommendation: rule 1。ツール成功による同一 run の二重保存防止と窓の完了を分け、末尾メッセージ・境界の未完了判定と最終中断を閉じる前に反映する。未完了なら印を記録・維持し、後続 run の保存を妨げる成功状態を残さない。中断・エラー双方で同じ画面と復元後に別の完成本文が元の変更の次番号へ入ることを検査する。
- **[C-2] 未完成本文の保存が待機中の完成版を締め出す**
  - Location: `src/verify/register.ts:770–809,1334–1339`、`test/verify-report-register.test.ts:1401–1426,1500–1523`
  - Evidence: 待機中に見出しなしの草稿を明示保存すると、窓は開いたままだが `modelSaved` が以後の応答をすべて遮断する。明示保存に失敗した草稿を代替保存すると `candidate.kind === "settled"` だけで `autoSaved` が立ち、804 行で false を記録する。次の完成応答は 786 行で捨てる。テストは別の明示保存か代替ファイルの存在までしか見ない。
  - Unmet condition: 未完成本文を保存しても、既存の印と後続の完成版の自動保存機会を消費してはならない。
  - Fix target: Implementation
  - Recommendation: rule 1。開いたステップと失敗本文を無条件に保存する規則は保ち、待機の解除・完成枠の消費だけを完成本文の書き込みと run 完了に結び付ける。両経路で待機継続→後続の完成応答の保存→解除を検査する。
- **[C-3] タスク 5.3 の証拠は起動役を通っていない**
  - Location: `tasks.md:28`、`evidence/run-fdv.ts:187,204,234`、`scripts/managed-pi-compat/fixture-bundle.ts:39–47`
  - Evidence: `launch(["--continue"])` は staged set の Bun と Pi CLI からコマンドを組む。通知、連番、修正時のツール非宣言の観測は有効だが、`spirits --continue` による起動の証拠ではない。
  - Unmet condition: 完了済みとした実機確認が Original Request の指定実行経路を通っていない。
  - Fix target: Implementation
  - Recommendation: rule 1。5.3 を未完了に戻し、fake provider・隔離 HOME で中断→終了→実際の `spirits --continue`→完成版保存→修正指示を一連で 1 回確認する。起動コマンド、連番、修正時の保存手段と追加ファイルの有無を記録してから完了にする。
- **[C-4] 全テスト初回で接続状態の検査が失敗（既存不具合の可能性）**
  - Location: `test/managed-pi-compat-fake-provider.test.ts:117–141`、`tasks.md:27`
  - Evidence: `bun test` は `the endpoint records the connection state of each request` だけ失敗、exit 1。固定 120 ms 後に abort し接続記録を検査する箇所。該当ファイルに差分なし。clean-env 全件および対象ファイル再実行は成功。失敗した個別の assertion と原因は特定できていない。
  - Unmet condition: 全件実行で失敗を出さないこと。再実行成功でも初回失敗は機械的停止条件に該当する。
  - Fix target: Implementation
  - Recommendation: rule 4。同じ隔離条件で全件を再実行し、再発した場合は該当 assertion と接続記録を採取して原因を切り分ける。今回の差分との因果がない段階でテストを緩めない。

#### WARNING
- **[W-1] 別ワークフロー開始後の最新記録を未検査**
  - Location: `test/verify-report-register.test.ts:227–271,1814–1829`、`specs/verification-report-saving/spec.md:133`
  - Evidence: `register.ts:454–468,583–589,1032` は最新の false を優先するが、既存テストはツール解除か true 単独の枝まで。
  - Fix target: Implementation
  - Recommendation: rule 4。実際に待機させて別ワークフローを始め、最新 false と両記録を渡した新 runtime の非復元を同じケースで確認する。
- **[W-2] 復元後の保存手段と閉じる順序を最後まで検査していない**
  - Location: `test/verify-report-register.test.ts:142–148,1438–1499,1755–1800,1814–1845`、`specs/verification-report-saving/spec.md:42,118,123`
  - Evidence: 復元テストはツール一覧と自動保存を見ており、resolver は引数にかかわらず同じディレクトリを返す。`settleBoundary` 単体は `agent_settled` を発火しない。通常の閉じは `src/verify/transcript.ts:94`、`register.ts:1249,1183–1196` の順だが、表示・通知と無効化を一緒に確認していない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存ケースで復元したツールを呼び、対象名、次番号、最新 false、最終イベント後の無効化を確認する。通常の完了ケースでは該当する表示・保存先通知が無効化に先行することを確認する。
- **[W-3] 完了後の失敗シナリオが未完成の入力を使う**
  - Location: `test/verify-report-register.test.ts:1703–1745`、`specs/verification-report-saving/spec.md:56`
  - Evidence: `# The finished report` と `model's own report` はどちらも完成条件を満たさず、最初の run の `agent_settled` もない。現在は成功フラグの抑止を調べており、閉じた検証を調べていない。
  - Fix target: Implementation
  - Recommendation: rule 4。完成見出しと最終イベントを用い、後続エラーで印が立たずファイルが増えないことを確認する。
- **[W-4] 利用者向け説明と同梱指示に旧規則が残る**
  - Location: `README.md:137`、`src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:452–454`、`test/verify-report-register.test.ts:8,1751–1754`、`tasks.md:22`
  - Evidence: README は reload 限定・無関係回答も保存とする。スキルは新条件の直前で未完了の応答を一律保存とし、セッション開始で印が消えるとも書く。旧コメントと文字列の不在だけを見る完了条件も残る。
  - Fix target: Documents only
  - Recommendation: rule 2。初回と続き、メモリ破棄と枝記録の引き取り、完成保存と正常終了を区別して説明を統一する。4.1 はこの 3 条件を本文で確認する。モデル指示用の自動テストは追加しない。
- **[W-5] 設計・影響記述が実装と意図に合わない**
  - Location: `design.md:25,29,33,48`、`proposal.md:9–12,22,29`、`tasks.md:7,11–12,17`
  - Evidence: `register.ts:221` は共有走査を呼ぶローカル関数。設計は置かないとし、中断時にフラグを落とす一方で次の正常 run で閉じてよいとも書く。通知定数とスキル 1.19 に差分があるのに配布物への影響なしとする。既存動作変更の明示もない。
  - Fix target: Documents only
  - Recommendation: rules 1、2。Decision 1〜3・Risks と対応タスクを C-1、C-2 の状態遷移と共有走査の実態に合わせ、proposal に確定した既存動作変更の BREAKING、通知・同梱スキルへの影響を記す。対象範囲は S-2 の回答まで拡張しない。

#### SPEC
- **[S-1] 同じ境界で閉じる・閉じない、印を失う・引き取るの両方を要求する**
  - Location: `specs/verification-report-saving/spec.md:6,25,54,88–91,110`
  - Evidence: settle では閉じないという無条件の SHALL と完成時に閉じる SHALL が並ぶ。セッション開始で印を失う記述と最新記録を引き取る規定、完成応答の自動保存で印を下ろす記述と再中断で印を残すシナリオも区別がない。
  - Fix target: spec
  - Recommendation: rule 1。正常終了した完成保存を閉じない原則の例外にし、中断・エラーなら完成本文を書いても印を維持する。セッション開始の破棄はメモリ上の窓に限り、枝の最新記録からの再構成と区別する。
  - Ruling: decided
- **[S-2] 3 要件の限定を守ると同期後も続きの無条件保存が残る**
  - Location: `intent.md:20`、`specs/verification-report-saving/spec.md:54,78–81`、`openspec/specs/verification-report-saving/spec.md:617–622,802–806`
  - Evidence: 現行の中断後・リトライ枯渇後の各シナリオでは「本文を返した」だけで次番号への保存が必須。同じ無関係な回答に delta は保存禁止を要求する。Original Request の矛盾箇所の例外と In scope の「3 要件だけ」が競合し、範囲拡張の回答はない。
  - Fix target: spec
  - Question: 3 要件の限定を緩め、矛盾する現行規定の文言だけを変更対象に加えますか。
  - Options: 1. 矛盾箇所だけ追加（推奨）: 利用者が intent の範囲を修正した後、該当要件を MODIFIED に含めて完成条件を揃える。新動作は追加しない。2. Out of scope: 3 要件に限定し実装の条件はそのままとするが、重複する現行規定の矛盾と archive の障害は残る。
  - Ruling: needs user decision

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
なし。実行拒否はなかった。5.3 は環境による未検証ではなく、完了済みのタスクと証拠の相違として C-3 に計上した。

### Intent Comparison
- traceable: `register.ts` の完了判定・終端処理は Anchor 2・5、続きの条件は 1・3、枝の採用は 4。`constants.ts` と同梱スキルは In scope の通知・説明。テスト 3 ファイルは入力見出し、閉じ、復元、通知の追従。旧 resume 否定テストの反転は要件変更に対応し、検査弱体化ではない。起動条件、既定の検証、保存先、ロールに差分なし。
- next candidate / out of scope: 対応先のない実装差分なし。旧要件の REMOVED と新要件の ADDED は Open Questions の決定に合う。S-2 は未承認のため拡張しない。
- Lines: 25 行 / 上限 60 行（Original Request、見出し、空行を除く）。
- シナリオ照合: 第 1 要件 9 件は入力・窓・終端を追跡し、表示順のみ部分検査。第 2 要件 10 件は中断・空・再中断・本文保持・フェンス・無関係入力を追跡し、完了後の失敗のみ前提不足。第 3 要件 5 件は枝の逆順走査・復元・通知・失効を追跡し、復元ツール、非 reload の固定先、最新 false の 3 件が部分検査。旧 reload 限定ガードは削除済み。

### Comparison with verify1
README と false 記録の不足に同意（W-4、W-1）。旧コメントと通知順も採用し、後者はシナリオの期待結果に直結するため WARNING とした。archive 可には同意しない。verify1 は保存直後の可視性と完成フラグを確認したが、次の run の `modelSaved` ゲート、失敗本文の印解除、エラー境界の消費まで追っていない（C-1、C-2）。また `--continue` の引数と起動実体を区別していない（C-3）。C-4 は今回の初回のみで再実行は verify1 と一致。W-2、W-3 は assertion と開始状態、W-5、S-1、S-2 は文面と同期後の同一入力を突き合わせた差。strict 成功には同意するが意味上の矛盾は検出されない。

### Next Steps
- FAIL: 下記の対象だけを修正し、本レポートを前回レポートとして再検証する。
- BLOCKED: S-2 の回答を貼り付け文の後に追記する。範囲の変更が必要なら利用者による `intent.md` の修正を待つ。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-deep-verify-report-window
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加はせず、intent.md は変更しない。

## Decisions
- [S-1] specs/verification-report-saving/spec.md:6,25,54,110: 正常終了した完成保存だけを settle で閉じない原則の例外にする。未完了時は印を保ち、メモリ上の窓の破棄と最新記録の復元を区別する（rule 1）。
## Fix implementation
- [C-1] packages/spirits/src/verify/register.ts:819,1164–1188,1242,1338: 保存成功と run 完了を分ける。中断・provider エラーなら待機を記録し、同じ画面と復元後に次の完成版が元の変更の次番号へ保存できることを verify-report-register.test.ts で確認する（rule 1）。
- [C-2] packages/spirits/src/verify/register.ts:780–809,1338: 未完成本文の明示保存と失敗本文の代替保存が既存の印・後続の完成版の保存機会を消費しないようにし、両経路で次の完成応答まで確認する。初回・失敗本文の書き込み条件は変えない（rule 1）。
- [C-3] tasks.md:28: 5.3 を未完了に戻し、隔離 HOME と fake provider で中断→終了→実際の spirits --continue→完成版保存→修正指示を一連で 1 回実施する。起動コマンド、連番、保存手段解除と追加ファイルなしを証拠に残す（rule 1）。
- [C-4] packages/spirits/test/managed-pi-compat-fake-provider.test.ts:117: 隔離した全件実行で再確認し、再発時は失敗 assertion と接続記録を採取して原因を切り分ける。無関係な検査を緩めない（rule 4）。
## Fix documents
- [W-4] README.md:137、packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:452–454、packages/spirits/test/verify-report-register.test.ts:8,1751、tasks.md:22: 枝の最新記録、続きだけの完成条件、正常終了した完成保存で閉じることに揃える。モデル指示の自動テストは追加しない（rule 2）。
- [W-5] design.md:25–33,48、tasks.md:7,11–12,17、proposal.md:9–12,22,29: 共有走査を使うローカル判定、未完了と未完成の保存後の扱いを C-1、C-2 に揃える。確定済みの動作変更に BREAKING を付け、通知と同梱スキルの影響を記す（rules 1、2）。
## Items needing a user decision
- [S-2] 3 要件の限定を緩めますか。1. 矛盾箇所だけ追加（推奨）: 利用者による範囲修正後、現行仕様の中断・リトライ枯渇後の続きの条件だけを修正し、新動作を追加しない。2. Out of scope: 3 要件を維持し、重複規定の矛盾と archive の障害を残す。
- この文章の後に回答があれば従い、未回答なら反映しない。
## Not Fixing
- W-1、W-2、W-3
## When done
- openspec validate fix-deep-verify-report-window --strict、cd packages/spirits && bun test、ルートで bash scripts/test-clean-env.sh check test install を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~