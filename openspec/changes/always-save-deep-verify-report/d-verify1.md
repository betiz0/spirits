## Deep Verification Report: always-save-deep-verify-report

- 検証対象: `7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`..`7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`（基点 = HEAD、未コミット変更: あり。追跡ファイル 13 件 +1291/-140）
- テストコマンド: `cd packages/spirits && bun test`（AGENTS.md。補助検査 `bun run check`、`bash scripts/test-clean-env.sh check test`）
- strict 検証: `openspec validate always-save-deep-verify-report --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし、差分 0 行）
- verify1 レポート: なし
- モード: 通常
- 実機証拠: `evidence/verify-report.json`（sha256 `9ee09c57335b772317117e8cf2bb5f529c4220954251c0fcd12bfd225de9b8e5`、`all-holds: true`、判定キー 23 + all-holds。作業ツリーから `--version 0.0.0-verify` で組んだ bundle を使った再計測）、`evidence/tmux/deepauto.json`（`runExit 0` / `checkExit 0` / `laterSaveFound true`）、`evidence/leak-probe.txt`（本検証が一時 probe を実行した出力）

### 判定

FAIL / BLOCKED / UNVERIFIED

CRITICAL 1 件は機械的な停止条件（tasks.md の未完了 3 件）だけで、挙動上の CRITICAL は 0 件。SPEC 2 件、WARNING 5 件、未検証 1 件。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 1872 / 失敗 0（136 ファイル、8304 expect。`bash scripts/test-clean-env.sh check test` でも 1872 / 0、exit 0） |
| 規約検査 | 成功 9 / 失敗 0（正本の ARCH-LAYER・ARCH-LAYER-UNKNOWN・ARCH-REPL・ARCH-SPIRITS-LAYER・ARCH-PI-BOUNDARY・ARCH-SRC-DEV・ARCH-RESOLVE・ARCH-CYCLE・ARCH-DUP を `architecture-conventions.test.ts` が検査。`registry:duplication` baseline 0 を維持） |
| 未検証 | 1 件 |
| 要件 | 意図どおり 15 / 全 16（S-1 の経路だけ SHALL から外れる） |
| シナリオ | 挙動を確認 84 / 全 84、テストが実質 84 / 全 84（シナリオ本文はすべて挙動を追えた。シナリオ外の回帰経路 3 本が未ケースで W-2、S-1 はシナリオに書かれていない経路） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 2 件（README の Verification reports、design.md の実測反映）。無関係な未追跡ファイル 1 件は「次の手順」に置く |
| 継ぎ目 | 追加 5 件（Decision あり 4 / なし 1）、対価が未実現 1 件（N-4） |
| 重複 | 新たな重複 0 件（D12 どおり `createReportSaver` を再利用し専用 writer を増やしていない。product が読まない公開定数 1 件は W-5） |
| タスク | 完了 22 / 全 25 |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `pi.on("agent_end")` の購読（基点に無かった host イベント購読） | 拡張点 | `packages/spirits/src/verify/register.ts:413` | D11（代替案・対価・撤回条件あり） | ARCH-PI-BOUNDARY / ARCH-LAYER（`host:pi-coding-agent` のみ。検査 pass） | なし |
| N-2 | `AgentEndEvent` / `AgentMessage` への型依存（型の辺も数える） | 外部依存（型） | `packages/spirits/src/verify/register.ts:35-36` | D11 | ARCH-LAYER / ARCH-RESOLVE（公開 specifier のみ。検査 pass） | なし |
| N-3 | `SaveWindow`（layer ローカルの状態コンテナ）と `windowSeries()` | 抽象型（未 export） | `packages/spirits/src/verify/register.ts:80-105`、`:200` | D1・D2 | なし | W-1 |
| N-4 | `lastAssistantText` の export | 公開関数 | `packages/spirits/src/verify/register.ts:142` | なし（D3 は本文の選択だけ） | なし | W-4 |
| N-5 | 互換性ランナーの probe fixture による `agent_end` 記録と新判定キー 7 本 | 拡張点（dev 計測） | `scripts/managed-pi-compat/fixtures/verify-report-probe.ts`、`scripts/managed-pi-compat/verify-report.ts` | tasks 5.1・proposal Impact | なし | なし |

新規ディレクトリ・新規依存・`package.json` の変更はなし。`docs/architecture/convention-registry.md` の `spirits:verify` の許可範囲（`spirits:shared` / `spirits:routing` / `host:pi-coding-agent`）から出ていない。

### 依頼された追加確認

**1. 窓の漏れ（中断した深い検証のあと、無関係な run の応答が `d-verify` に自動保存されるか）**

自動保存は `phase.step()` を見ていない。`packages/spirits/src/verify/register.ts:465` の受理条件は

```ts
if (window.step === STEP_NAME_VERIFY_DEEP && !window.autoSaved && window.lastAnswer !== undefined) {
```

で、`window.step` は窓が開いたときに記録された名前、`window.lastAnswer` は `agent_end` が run ごとに**置換**する候補（`:413-416`）。「窓が開いているか」だけを基準にした条件である。

実測では漏れない。`evidence/leak-probe.txt` の P1・P2・P3 は pass（中断後の無関係 run も、自動保存成功後の後続 run も、対象未固定の窓も、何も書きません）。守っているのは義務の消費の方: 深い検証は `continuing: false` なので `agent_settled`（`:418-432`）を見る時点でステップが閉じており、`announceUnpinnedClose`（`:262-265`）が通知するかどうかを判定する前に `obligation = undefined` する。`agent_before_settle` は `pending === undefined` で早期 return するので、後続の無関係な run には自動保存も督促も届かない。中断 run も `agent_settled(aborted)` に到達するのは実測済み（`evidence/verify-report.json` の `measurements.interruptedDeepRun`）。

ただしこの守りは副作用に依存している。同じ probe の P4 は、中断 run の `agent_settled` を通さない構成にすると無関係な後続回答が `d-verify1.md` に自動保存されることを示す（`autoSaved` は false のままなので条件を止めるものがない）。P5 は、自動保存成功後に `agent_settled` を挟まず もう一度 settle 境界へ入ると `spirits_verify_report_nudge` の continue が返ることを示す。pi 1.8.0 の実測では 1 run あたり settle 境界は 1 回で、product 側でその境界から continue を返すのはこの督促のみ（`rg 'continue: true' src` は `verify/register.ts:490` 1 件）なので、現状の実機経路では顕在化しない。→ W-1、W-2。

**2. tasks.md のトレーサビリティ**

記録されていない。`tasks.md:6`（task 1.2）と `tasks.md:8`（task 1.4）は `test/verify-report-tool.test.ts` を名指ししているが、1.4 の「step 閉鎖後の同じ本文の再試行が拒否される」は tool 側テストに無く、`test/verify-report-register.test.ts:286` に在る（tool 側にあるのは同じステップ内の拒否 `:248` と、Harness を開き直した場合 `:270`）。1.2 は tool 側に系列決定のケースが在る（`test/verify-report-tool.test.ts:124`）が、「次の番号」を確かめるケースは `test/verify-report-register.test.ts:268` 側。5.1・5.2・6.x・7.1 には実行内容の注記を入れているのに、1.2・1.4 には逸脱の注記が無い。→ W-3。本検証では tasks.md を書き換えない（読み取り専用のため）。

### 指摘

#### CRITICAL

- **[C-1] tasks.md に未完了のタスクが 3 件ある**（機械的な停止条件）
  - 場所: `openspec/changes/always-save-deep-verify-report/tasks.md:42`（6.3）、`:48`（7.1）、`:51`（7.2）
  - 根拠: `openspec instructions apply --change always-save-deep-verify-report --json` の progress が `total 25 / complete 22 / remaining 3`。6.3 は本文に記載のとおり `bash scripts/test-clean-env.sh` の install / tmux-verify suite が未実行（U-1）。7.1 は本レポートが成果物そのもので、チェックを入れるのは apply 工程（検証側は tasks.md を変更しない）。7.2 はアーカイブ時に本仕様へ同期するタスクで、本仕様 `openspec/specs/verification-report-saving/spec.md:9` には基点の見出し `検証ステップのあいだだけ保存手段を有効にする` がそのまま残っている。
  - 修正先: 実装（成果物の更新）
  - 推奨: 6.3 は python を実行できる環境で `bash scripts/test-clean-env.sh` をフル実行して [x]、7.1 は本レポートを根拠に [x]、7.2 はアーカイブ時に RENAMED 込みで本仕様へ同期して [x]。対象外にする場合は 6.3 のTasks本文から python 依存の suite をスコープ外と明記して削る（挙動は変わらず、未検証 U-1 が消えるだけで判定は CRITICAL のまま残る）。

#### WARNING

- **[W-1] 自動保存の成功が保存義務を終わらせていない**（守りが別ルールの副作用に乗っている）
  - 場所: `packages/spirits/src/verify/register.ts:465-467`（auto-save 成功時に `return undefined` するだけで `obligation` を終わらせない）、`packages/spirits/src/verify/register.ts:262-265`（`announceUnpinnedClose` が通知可否と無関係に `obligation = undefined` する）
  - 根拠: spec `verification-report-saving` ADDED「深い検証のレポートは spirits が自動で保存する」の「自動保存が成功した検証ではモデルの保存義務を終了し、保存済みの検証として扱わなければならない」(SHALL) と、対象シナリオ「自動保存のあとはモデルの保存を要求しない」。design D6 は「自動保存が成功したら義務を満たす（`obligation.saved = true` 相当）」と書いているが、実装はその代入をしない。観測される経路では `agent_settled` の消費が後始末をするため、`evidence/verify-report.json` の `deep-auto-save-bought-no-nudge` は true。probe P4・P5（`evidence/leak-probe.txt`）は、義務が残ったまま次の settle 境界へ入ると (a) 無関係な後続回答が `d-verify1.md` に自動保存される、(b) 保存済みなのに `spirits_verify_report_nudge` の continue が返る、を示す。
  - 修正先: 実装
  - 推奨: `autoSave` が true を返した経路で `obligation = undefined`（または `obligation.saved = true`）を明示する。対象外にする場合は、後続 run で督促が復活しないことを担保しているのが `announceUnpinnedClose` の消費である旨を register.ts のコメントに書き、W-2 のケースを回帰検査として置く（挙動は変わらず、continue を返す拡張が増えた瞬間に督促誤発火が開く）。
- **[W-2] 窓が開いたままの後続 run を見る回帰テストが 3 本無い**
  - 場所: `packages/spirits/test/verify-report-register.test.ts:955`（中断 case は `agent_settled(aborted)` までで後続 run を打たない）、`packages/spirits/test/verify-report-nudge.test.ts:506`（中断後の通知は見るが自動保存を見ない）
  - 根拠: spec「検証のコンテキストのあいだ保存手段を有効にする」および ADDED 自動保存要件が前提にしている「中断・空応答のあとも窓が開いたまま」という状態は、後続 run でこそ壊れる。未ケースは 3 経路 — ①中断 → 無関係な入力の run が自動保存しない ②自動保存成功 → 後続 run で督促しない ③明示保存失敗 → 後続 run で自動保存しない。本検証の一時 probe（`evidence/leak-probe.txt` の P1・P2・P3）がそのまま素になる。
  - 修正先: 実装（テスト）
  - 推奨: 上記 3 経路を `verify-report-register.test.ts`（①③）と `verify-report-nudge.test.ts`（②）に追加する。対象外にする場合は挙動は現状のとおり正しく、この 3 経路の退行が無検査で残るだけ。
- **[W-3] tasks 1.2 / 1.4 が名指ししたテストファイルと実置所の不一致が記録されていない**
  - 場所: `openspec/changes/always-save-deep-verify-report/tasks.md:6`、`tasks.md:8` に対して `packages/spirits/test/verify-report-register.test.ts:268`（次の番号）と `:286`（step 閉鎖後の本文拒否）
  - 根拠: 上記「依頼された追加確認 2」。task 1.4 の前半（step 閉鎖後の同じ本文の再試行が拒否される）は名指し先の `test/verify-report-tool.test.ts` にケースが存在しない。5.1・5.2・6.1・6.2・7.1 では実行内容を注記しているので、この 2 件だけの不整合。
  - 修正先: spec（成果物）
  - 推奨: tasks 1.2 / 1.4 に「次の番号は `verify-report-register.test.ts:268`、step 閉鎖後の本文拒否は `:286` で確認（tool 側は系列決定 `verify-report-tool.test.ts:124`）」の 1 行を追記する。対象外にする場合は挙動は変わらず、archive 後に要件→テストの追跡が名前負けしたままになる。
- **[W-4] 呼び出し側が 1 か所しかない新しい公開関数**
  - 場所: `packages/spirits/src/verify/register.ts:142`（`export function lastAssistantText`）。利用は同ファイル `:414` のみで、テストからの import も無い
  - 根拠: B-7.3 の「呼び出し側が 1 つしかない拡張点」。design D3 が決めたのは本文の選択規則で、export による公開面の追加の判断記録はない（N-4）。
  - 修正先: 実装
  - 推奨: `export` を外して layer ローカルにする（挙動は不変）。対象外にする場合は公開面が 1 つ増えたまま。次に変更が現れたとき「誰が読むのか」が判断材料にならない。
- **[W-5] product が読まない公開定数を自動保存の系列名として置いている**
  - 場所: `packages/spirits/src/constants.ts:953`（`VERIFY_REPORT_AUTO_SAVE_PREFIX`）。読者は `packages/spirits/test/constants-verify-report.test.ts:72-74` のみ
  - 根拠: 自動保存が書く系列は `saveWindow.series`（`register.ts:465-468`、値は `VERIFY_REPORT_PREFIXES[STEP_NAME_VERIFY_DEEP]`）で決まる。spec「自動保存は深い検証の系列 `d-verify` にだけ書き、既定の検証の系列には書かない」をこの定数は一切律速しておらず、名前のとおりの保証を持たない。
  - 修正先: 実装
  - 推奨: auto-save の系列選択を `VERIFY_REPORT_AUTO_SAVE_PREFIX` 基準にするか、定数を消してテストを `VERIFY_REPORT_PREFIXES[STEP_NAME_VERIFY_DEEP]` の直接検査にする。対象外にする場合は挙動・スコープ・重複は変わらず、読者が誤読する別名が 1 本残る。

#### SPEC

- **[S-1] リロードで復元した深い検証の run は自動保存されない（spec の SHALL に除外文が無い）**
  - 場所: `packages/spirits/src/verify/register.ts:232-239`（`adoptRestoredStep` は窓だけ開き義務を作らない）、`packages/spirits/src/verify/register.ts:24` と `:230`（「design Decision 10」への参照）、`openspec/changes/always-save-deep-verify-report/specs/verification-report-saving/spec.md`（ADDED 要件の第 1 文）
  - 根拠: `packages/spirits/src/routing/phase.ts:193-202` は reload に限り継続しないステップも復元する。probe R1（`evidence/leak-probe.txt` 後半）は、`session_start` で深い検証のステップが復元したセッションで回答による対象固定が効き、応答テキストを持って settle してもファイルが作られず通知も無いことを示す（`readdir` は空、`autoSaved` 由来の督促なし）。同じ窓でモデル自身の保存は `d-verify1.md` に成功するので救済経路は生きている。ADDED 要件「検証対象が固定された深い検証の run がレポートの保存を一度も試みずに終わろうとしたとき…自動で保存しなければならない」に「この run を見たランタイムに限る」の除外は無く、design.md にも対応する判断が無い（D1〜D12 のどこにもリストア後の自動保存の記述はない）。
  - 修正先: spec（利用者の判断）
  - 推奨: ADDED 要件に「自動保存と督促は、その run を見たランタイムの記憶にある検証に限る（`/reload` やツリー移動で復元した検証はどちらも行わず、保存手段だけ呼べる）」の 1 文を追記し、README.md の同节（`README.md:109` 以降の「a verification step restored by `/reload` is never asked」）に自動保存も同じと明記する。design に追記して残す場合は「復元 run に義務を持たせない」判断と撤回条件を D6 の後に書く。取り除く（＝復元 run にも義務を持たせる）場合は、リロードのたびに督促と自動保存が復活し、既存の「リロードした検証は督促しない」（`test/verify-report-nudge.test.ts:572` が pins）と衝突する設計変更になる。
- **[S-2] design の Decision 参照が解決できない**
  - 場所: `packages/spirits/src/verify/register.ts:24`、`:230` の "design Decision 10"。`openspec/changes/always-save-deep-verify-report/design.md` の Decisions は D1〜D12 で、D10 は「対象未固定の深い検証は開始しない」＝別件。spec 側でも `specs/verification-report-saving/spec.md:48` が "(design Decision 14)" を参照するが、これは基点の本仕様 `openspec/specs/verification-report-saving/spec.md:32` から引き継いだ文で、この変更はその行の末尾（固定の寿命）だけを書き換えている
  - 根拠: 実装が依拠している判断（義務・自動保存・督促は run を見たランタイムのメモリに限り、リストアでは再生成しない）が正本に存在しないため、実装コメントから design を辿れない（S-1 と同じ欠落の別面）。
  - 修正先: spec（design.md）
  - 推奨: design.md に対応する Decision を 1 件追記（内容: 義務・自動保存は run を見たランタイムの記憶のみ。`session_start` / `session_tree` / リストアでは再生成しない。理由: 復元セッションに督促すると課金と使用量を払い直す）し、`register.ts:24` と `:230` の参照を実在の見出し番号へ付け替える。spec 側の "(design Decision 14)" は 7.2 の本仕様同期で実在する見出しに揃える。対象外にする場合は参照している判断が正本から辿れず、次の変更が D10 を本当に参照していいのか判断できない。

#### SUGGESTION

- **[G-1] README の規約正本リンクが解けない**
  - 場所: `README.md:109`（`[\`docs/architecture/convention-registry.md\`](architecture/convention-registry.md)`）
  - 根拠: README.md からの相対リンクが `architecture/convention-registry.md` を指し、実ファイルは `docs/architecture/convention-registry.md`。この行は本変更が書き換えた行（基点からも同じ broken link だが、6.1 が触った範囲）
  - 修正先: 実装（文書）
  - 推奨: リンクを `(docs/architecture/convention-registry.md)` に直す。対象外にする場合は README からの正本参照が切れたまま（挙動は不変）。

### 判定に数えない指摘

- **[X-1] 自動保存の本文が「保存します」だけの短文になりうる**（参考: SPEC / 置き理由: 次の候補）
  - 場所: `packages/spirits/src/verify/register.ts:142-152`（`lastAssistantText`）
  - 理由: `intent.md` の未決事項「自動保存の本文がレポートでない短文のときの扱い」に対応し、design.md の Risks「空でなければ書く（model の判断を挟まない）。本文が不適切なときは新しい検証で次の番号に書き直す。1 検証につき 1 本」として判断が記録済み。追加の保証を求める指摘は範囲外。
- **[X-2] 検証の窓が開いたままの別タスク run で、モデルが保存を呼ぶと無関係な本文が `d-verify<N>.md` になる**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `packages/spirits/src/verify/register.ts:196-199`（`windowSeries()` が active 集合と受理条件）
  - 理由: intent A3「状態がどうであれツールが見えないとか呼べないとか辞めて保存したい」が優先した露出で、design Risks と同変更のスキル本文（自動保存済みの本文をもう渡さない指示）で扱うと決定済み。自動保存側は W-1 の義務消費で起きない（P1・P2 で確認）。

### 未検証の項目

- **[U-1] `bash scripts/test-clean-env.sh` の install suite と tmux-verify suite**
  - 理由: 両 suite が `python3 -m http.server` を要求し、本セッションは python を実行しない規約のため走らせていない。`bash scripts/test-clean-env.sh check test` は exit 0（1872 pass / 0 fail、`ok - all suites passed with no spirits or pi variables in the environment`）。`bun run check` も 0 件
  - 決着に必要なもの: python を実行できる環境での `bash scripts/test-clean-env.sh` フル実行、または先頭行に作業ツリー指紋を書いた `suite-run.log`（`bun test` 側は今回の直接実行で補ったため対象外）

### 意図からの照合

`intent.md` あり。差分の変更はすべて Anchor / やること / 完了条件のいずれかに辿れる。範囲外（「やらないこと」に反する）変更は無い。

- A1（結果がどうであれファイル保存）→ 辿れる: 自動保存 `register.ts:281-299`、裁量句を除いた `tool.ts:38-41` と `tool.ts:88-91`、スキル本文 `SKILL.md`（version 1.7）。`d-verify` にだけ書く（`test/verify-report-nudge.test.ts:195`）
- A2（画面出力した後にツールコールできないのは困る）→ 辿れる: 窓が step をまたぐ（`register.ts:196-199`、`test/verify-report-register.test.ts:208`、実機 `tool-still-declared-after-the-step-closed` / `save-worked-after-the-step-closed`）
- A3（勝手に不要と判断させない／見えない・呼べないをやめる）→ 辿れる: 窓＋拒否理由の改訂。自動保存がリストア run で止まるのは S-1 として別に書く（意図からの追加指摘にはしない）
- A4（自動保存しつつ出来なかったら LLM がセーブ）→ 辿れる: `register.ts:465-467` の自動保存 → 失敗時は督促と保存手段の維持（`test/verify-report-register.test.ts:972`）
- A5（対象が一意に決まるときだけ開始）→ 辿れる: pin / auto-select は不変で、`evidence/verify-report.json` の `store-*`・`auto-select-*`・`candidates-*` キーが維持を示す
- 「やらないこと」違反: なし（既定の検証の自動保存なし、保存先のフォールバックなし、本文への注記なし `test/verify-report-register.test.ts:798`、採番・非上書き・判定規則の変更なし）
- 行数: 4 項目で 32 行（上限 60 行、超過なし）

### verify1 との突き合わせ

Phase C 省略（verify1 のレポートは渡されていない）。`openspec/changes/always-save-deep-verify-report/` に `verify<N>.md` の系列は存在しない。

### 次の手順

- FAIL: C-1 の 3 タスクを apply 工程で解消する（7.1 は本レポートを根拠に、6.3 は U-1 を実行して、7.2 はアーカイブ時の同期で）
- BLOCKED: S-1（リストア run を自動保存の対象外と spec に書くか、実装で救うか）と S-2（design に判断を追記して参照番号を直す）の利用者の判断を仰ぐ
- UNVERIFIED: U-1 を実行できる環境でフル実行する
- W-1〜W-5 は archive 前に直すことを推奨（W-2 は W-1 の担保としても効く）
- コミット時の注意: 未追跡の `.spirits/settings.json`（project scope の role 設定。他セッションが置いたもので本変更と無関係）をこの変更のコミットに含めないこと。`openspec/changes/always-save-deep-verify-report/` 以下は成果物なので同行させる
