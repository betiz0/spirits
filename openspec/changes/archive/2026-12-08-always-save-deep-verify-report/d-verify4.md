## Deep Verification Report: always-save-deep-verify-report

- 検証対象: `7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`..`7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`（未コミット変更: **あり**。`git diff HEAD --stat` = 25 files changed, 3298 insertions(+), 233 deletions(-)、未追跡 = `scripts/free-port.ts`・`scripts/serve-static.ts`・`scripts/managed-pi-compat/verify-report-exit.ts`・`openspec/changes/always-save-deep-verify-report/`）
- テストコマンド: `bun run check`（biome + `tsc -p tsconfig.scripts.json` + `tsc --noEmit`）、`cd packages/spirits && bun test`
- strict 検証: `openspec validate always-save-deep-verify-report --strict` → **成功**（`変更 'always-save-deep-verify-report' は有効です`）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: **なし**。`git status` 对该パスの変更無し。`spirits:verify` の対応は `packages/spirits/src/verify/` のまま）
- verify1 レポート: なし
- モード: 通常（`d-verify3.md` を引数として渡していないため、再検証モードではない。前回の指摘の解消状況は参考節に別に書く）

### 判定

**BLOCKED + UNVERIFIED**（スキルの規則どおり: SPEC 3 件・未検証 1 件・WARNING 4 件）

ただし**止める条件是満たしていない**。本パスで探したのは「通常の使い方（1 つのセッションで深い検証を 1 回行う）で、深い検証のレポートが**保存も告知もされずに**失われる経路」で、それは **0 件**。上記の判定は成果物側の陳腐化（SPEC）、実装上の希経路（WARNING）、未実施の計測（UNVERIFIED）だけで、いずれもレポートが黙って消える経路ではない。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 1897 / 失敗 0（136 files、8439 expect。`test/architecture-conventions.test.ts` 含む） |
| 規約検査 | 成功 3 / 失敗 0（biome・scripts 型・spirits 型。`bun run check` に統合済み） |
| 未検証 | 1 件（U-1） |
| 要件 | 意図どおり 23 / 全 23（本仕様差分 21 ＋ スキル差分 2） |
| シナリオ | 挙動を確認 116 / 全 116（内訳: ADDED 10 要件 44 シナリオは spec 本文・実装箇所・テスト名を 1 つずつ突き合わせた。MODIFIED 11 要件 61 とスキル差分 11 は実装箇所と対応テストを確認し、前回検証以降に変えていない箇所は全テストの実行結果に従った）。テストが実質的 114 / 全 116（W-4 の 2 シナリオは対応テストなし） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（差分の全ファイルが tasks 1〜6・8〜10 のいずれかに紐づく。python→bun 置き換えは tasks 6.3 に理由・範囲・帰属の切り分けまで記載済み） |
| 継ぎ目 | 追加 6 件（Decision あり 5 / なし 1）、対価が未実現 0 件 |
| 重複 | 新たな重複 1 件（W-3） |
| タスク | 完了 48 / 全 51（未完了 3 件の内訳は B-6 参照） |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `pi.on("agent_end")` の購読（run の応答と verdict の受け取り） | 拡張点（イベント購読） | `packages/spirits/src/verify/register.ts:906` | D11 | ARCH-LAYER（host は公開 entry のみ） | なし |
| N-2 | `pi.appendEntry(VERIFY_CONTINUATION_ENTRY_TYPE, …)` による session 記録 | 拡張点（会話をまたぐ状態） | `packages/spirits/src/verify/register.ts:468`、`VERIFY_CONTINUATION_ENTRY_TYPE` in `constants.ts` | D17 の 2 | なし | なし |
| N-3 | `VerifyReportDeps.reportFallbackRoot: () => string`（注入点） | 公開 interface の追加引数 | `packages/spirits/src/verify/register.ts:334` | D15 対価 | なし | なし |
| N-4 | `VerifyPin.restore(name, recordedStore)` | 公開 interface のメソッド追加 | `packages/spirits/src/verify/pin.ts:104`（宣言 82、実装 164） | D17 の 2 | なし | なし |
| N-5 | host 型の派生 `AgentActivityOutcome` / `SessionEntry` / `SessionStartReason` | 型の依存（host 境界） | `packages/spirits/src/types/host.ts` | D17（`agent_before_settle.outcome` を読む判断） | ARCH-HOST（公開 export から派生、ambient 宣言なし） | なし |
| N-6 | `scripts/free-port.ts` / `scripts/serve-static.ts`（テスト用の新規実行単位） | 境界（scripts ツリーの新モジュール） | `scripts/free-port.ts`、`scripts/serve-static.ts` | **なし**（tasks 6.3 に理由はあるが design に判断が無い） | なし | S-3 |

`report-name.ts` の `CreateReportFileSeams`（`beforeLink` / `writeTemp`）は基点から在る継ぎ目の延長で、追加した floor はその内側の実装変更なので継ぎ目として数えない。

### 指摘

#### CRITICAL

なし。機械的な停止条件の内訳は次のとおりで、いずれもこのクローズ作業の側で決着がつく。

- `openspec validate --strict`: 成功（B-0）
- テスト: 1897 pass / 0 fail（B-1）。`bun run check` も 0 件
- テスト・規約検査の弱体化: なし（差分で消えたアサーションは 8 行だけ。① スキル版数のピン 1.6→1.11、② 失われた文言ピン `拒否した場合だけ` → 新文言の `自動保存した場合だけ` を `test/bundled-skills.test.ts` が受けている、③ 「step settle で窓が閉じる」前提の `not.toContain` 4 行と test 1 本 → 変更が MODIFIED した要件（検証のコンテキストのあいだ有効）へ意図的に反転させたもので、tasks 1.1〜1.6 に根拠あり、④ pin の公開キー一覧に `restore` を追加）。`docs/architecture/convention-registry.md` と許可表・baseline は未変更
- spec 外の変更で挙動を変えるもの: 0 件
- 未完了タスク 3 件: `7.1` は本レポートが成立させる（下記）、`7.2` はこの後のアーカイブ作業そのもの、`10.8` は測定しないというユーザー決定で `follow-ups.md` F-1 へ記録済み

#### WARNING

- **[W-1] モデルの保存で完成した検証でも、後の失敗 run が印を立てる**
  - 場所: `packages/spirits/src/verify/register.ts:686`（`owesContinuation`）、`packages/spirits/src/verify/register.ts:659`（`writeRunReport` の gate より前の `setMark`）
  - 根拠: `owesContinuation = kind !== "settled" && !window.autoSaved` で、`modelSaved` を読まない。spec `終わらなかった run は続きを待つ印を残す` の「印を立てない」シナリオは「完成版が `d-verify1.md` として保存されている」＝自動保存の場合しか書いていない。経路: ① 対象固定済みの深い検証で**モデルが `spirits_verify_report_save` に成功**（`modelSaved = true`、`autoSaved` は false）→ ② 同じ窓で後の run が provider 失敗（`stopReason: "error"`）→ 印が立ち session へ記録される → ③ 現在のランタイムでは gate の `window.modelSaved` が書き込みを止めるので何も増えない → ④ **`/reload` 後の新 runtime は `modelSaved` を持たない**ので、`adoptContinuationRecord` が立てた窓の印が生き、次の無関係な入力の応答が `d-verify<N>.md` として書かれる。実測はしていない（コード追跡のみ。決着には上記 4 步骤の tmux 実測が必要）
  - 修正先: 実装
  - 推奨: `owesContinuation` を `kind !== "settled" && !window.autoSaved && !window.modelSaved` にし、モデル保存で終わった検証には印を立てない。**対象外にする**場合: 今の挙動を残すと「レポートが既に disk にある検証」でも印が session に残り、reload のあとの無関係な回答が 1 本増える（D16/D17 が受領した代償が、完了済みの検証へも広がる）。挙動の破綻と告知の欠落は起きないので判定は変わらない
- **[W-2] 復元した印の告知が、その入力で印を下る場合にも「続く応答は保存される」と言う**
  - 場所: `packages/spirits/src/verify/register.ts:793`（`input` ハンドラの先頭、開閉の分岐より前）
  - 根拠: `restoredNotice` の flush が `started` / `leavesTheWorkflow(event)` の判定より前にある。`/reload` 後に入力 `/opsx-apply …`（別ワークフロー）または `/skill:sprt-opsx-verify-deep …`（新しい検証）を通ると、`the deep verification of "X" is still waiting for its continuation; the next answer in this session will be saved as its report.` が出た**直後**に同じハンドラが `closeWindow()` / `openWindow()` で印を下ろす。spec `別のワークフローに進めば印も消える` は消除を要求するので保存は起きず、告知だけが残る（実測 ctrlc4.json s2 は素の「続けて」なので成立系のみ）
  - 修正先: 実装
  - 推奨: flush を開閉分岐の**後ろ**（素の入力の経路）へ移す。**対象外にする**場合: 誤解を招く告知が残り得るだけで、ファイル・系列・保存の挙動は変わらない。判定も変わらない
- **[W-3] モード分担の分岐が 3 か所に増え、うち 1 か所は引数順が逆**
  - 場所: `packages/spirits/src/verify/register.ts:413`（`tell(ctx, stderr, notice, level)`）、`packages/spirits/src/verify/register.ts:723`（`announceRunReport` の `announce(stderr, notice, level)`、本文は `tell` と同一）、`packages/spirits/src/verify/register.ts:549`（`adoptContinuationRecord` の `tell(notice, stderr)` — **逆順**）
  - 根拠: 同じ知識（対話/RPC は `ctx.ui.notify`、stdout モードは `writeStderr`）の新規コピー 3 個。549 のローカル `tell` は外側の `tell` を**影に隠す**同名異順で、`adoptContinuationRecord` 内で外側の呼び出し方へ書き写すと 2 つのほぼ同じ文が黙って入れ替わる（実装中に実際に一度起きた型違いで、tasks 9.1 の注記がそれを記録している）。B-7 の「片方だけ直すと挙動が食い違う重複」に当たる
  - 修正先: 実装
  - 推奨: 外側の `tell` 1 本だけ残し、`announce` と 549 のローカル `tell` を削除して `tell(ctx, stderrText, noticeText, level)` に統一する。**対象外にする場合**: 現状の出力は正しい。残るのは同一知識の重複 2 個で、告知文を一方だけ直す変更が起きたときに対話と stderr の文章が食い違う経路
- **[W-4] spec の 2 シナリオに対応テストが無い（挙動は実装されている）**
  - 場所: `openspec/changes/always-save-deep-verify-report/specs/verification-report-saving/spec.md` の「取り直しが尽きたときは理由を返して断る」（`packages/spirits/src/verify/report-name.ts:141` の最終 return）と「/reload では保存手段も対象も戻る」のうち store を伴う半边
  - 根拠: 前者は `VERIFY_REPORT_LINK_RETRY_MAX`（32）を越える同時衝突を要し、`test/verify-report-save.test.ts` は `beforeLink` seam で 1 回の取り直しまでしか踏まない（番号上限の拒否は `the number limit is a refusal…` が測るが別経路）。後者は `test/verify-report-register.test.ts` の reload 検査が store 無しで走るため、`pin.restore(name, recordedStore)` の `recordedStore` 経路（`packages/spirits/src/verify/pin.ts:168`）は store 付きで通っていない
  - 修正先: 実装（テスト追加）
  - 推奨: seam `beforeLink` で同名に 33 個置いたケースを 1 本、`setMark` が `storeId` を書く系は reload 復帰テストに `--store` 付きを 1 本。**対象外にする**場合: 挙動はコードどおり（loop 上限に達したら理由を返す／`recordedStore ?? heldStore`）で、このレポートの判定にも影響しない

#### SPEC

- **[S-1] design D17 の撤回条件が、存在しない互換性ランナーのキー名を指している**
  - 場所: `openspec/changes/always-save-deep-verify-report/design.md`（D17 撤回条件「compat の `incomplete-run-*` キーがそれを検出する」「互換性ランナーの `mark-survived-the-reload` が落ちる」）
  - 根拠: `scripts/managed-pi-compat/verify-report.ts` の実際のキーは `errored-run-filed-its-version`・`errored-run-called-its-report-a-version`・`errored-run-ended-on-the-host-error-outcome-without-an-abort`・`continuation-after-an-error-filed-its-answer`（`evidence/verify-report.json` にも同じ 4 キー）。`incomplete-run-*` と `mark-survived-the-reload` はどこにも無く、reload は RPC モードで駆動できないので該当キーはそもそも存在し得ない。撤回条件が実行可能な検査に紐づいていない
  - 修正先: spec（design）
  - 推奨: 撤回条件のキー名を実名へ書き換え、reload 半边は「対話の実測 `evidence/tmux/ctrlc4.json` s2 で見る」に置き換える。**対象外にする**場合: host 版上げのときに撤回条件を引く人が実キーを探して迷うだけで、実装と仕様は変わらない
- **[S-2] design の Migration Plan と Open Questions が前の版の番号を指したまま**
  - 場所: `openspec/changes/always-save-deep-verify-report/design.md`（Migration Plan「version を 1.6 → 1.7 に上げ」、Open Questions「タスク 9.7」）
  - 根拠: 実際のスキルの版は `version: "1.11"`（`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:7`、ピンは `test/bundled-skills.test.ts:484`）。対話 Ctrl-C の実測は 9.8 と 10.7（`evidence/tmux/ctrlc4.json`）で、9.7 はプロセス死亡プローブ
  - 修正先: spec（design）
  - 推奨: 「version は 1.6 → 1.11」「実測は 9.8 と 10.7」に直す。**対象外にする**場合: 手順書として古さが残るだけで挙動に影響はない
- **[S-3] design に python→bun 置き換えの判断が無く、tasks 6.3 にしか書いていない**
  - 場所: `scripts/free-port.ts`、`scripts/serve-static.ts`（新規。`tsconfig.scripts.json` の include に追加）、対応する `tasks.md` 6.3、`docs/spirits-design.md` の scripts ツリー
  - 根拠: N-6。design.md の Decisions には test ハーネスのスクリプト追加に関する判断が無く、判断根拠・置き換え範囲・既存失敗の帰属切り分けは tasks 6.3 の 2 段落にのみ在る。B-7 の「対応する Decision が無い継ぎ目は SPEC」
  - 修正先: spec（design）
  - 推奨: design に「テストハーネスは bun で統一する（判定方法・追加スクリプト・skip 削除の理由）」を 1 判断として追記する。または取り除く: `free-port.ts` / `serve-static.ts` を無かったことにして python 版へ戻す（`install.test.sh` の 97 assertions と tmux-verify の 2 case は python 側でも通るが、「python3 が無いときは skip」が復活する）
- **[S-4] 印の消除条件に「モデルの保存で完了した検証」が書かれていない**
  - 場所: `openspec/changes/always-save-deep-verify-report/specs/verification-report-saving/spec.md`（`終わらなかった run は続きを待つ印を残す` の消除列挙、および `深い検証のレポートは spirits が自動で保存する` の `MUST NOT`）
  - 根拠: W-1 と同じ箇所の仕様の側。印は「別のワークフローを開始する入力・セッションの開始・ツリーの移動、および**完成版の自動保存**」で失えると書かれており、モデル自身が保存して完了した検証が印の対象外かどうか哪个も書いていない。実装は「立つ」と読める形で立ち、`/reload` をまたぐと MUST NOT（モデル保存済みなら自動保存しない）と衝突し得る
  - 修正先: spec
  - 推奨: 消除列挙に「モデルの保存が成功した検証」を加え、`MUST NOT` が窓の生涯を通じて（reload 後の新 runtime でも）効くことを 1 シナリオで書く。または W-1 の推奨どおり実装側を直して「立てない」に寄せる。**対象外にする**場合: 実装と仕様の隙間が残り、後続の実装者がどちらに寄せるか決められない

#### SUGGESTION

- **[G-1] 文档注释の開始子が 1 行重複している**
  - 場所: `packages/spirits/src/verify/register.ts:692`（`treatRunAsStopped` の直前に `/**` が 2 行）
  - 根拠: 注釈の本体は読めるが、生成ドキュメントと diff の読み出しで 1 行ノイズになる
  - 修正先: 実装
  - 推奨: 余分な `/**` を 1 行消す。**対象外にする**場合: 挙動・検査に全く影響しない
- **[G-2] `adoptContinuationRecord` が既存の窓の series を確認せずに印を乗せる**
  - 場所: `packages/spirits/src/verify/register.ts:567`（`const window = saveWindow ?? openWindow(VERIFY_REPORT_AUTO_SAVE_PREFIX)`）
  - 根拠: 到達する組合せは現状作れない（既定の検証を開く入力は `openWindow` → `closeWindow(true)` → `setMark(false)` で古い印を先に消すので、「d-verify の印が立ったまま verify 窓が在る」状態になれない）。ただし code は series を見ていないので、将来 `openWindow` が増えると `verify` 窓に d-verify の印が乗る
  - 修正先: 実装
  - 推奨: `if (saveWindow !== undefined && saveWindow.series !== VERIFY_REPORT_AUTO_SAVE_PREFIX) return;` を足す。**対象外にする**場合: 今の経路では無害で、追加の分岐 1 行を省く代わりに将来の窓種の追加で暗黙に壊れる余地が残る

### 判定に数えない指摘

- **[X-1] 両方の書き先が駄目だった run のあと、同じ本文は黙って飛ばされる**（参考: WARNING / 置き理由: まれな構成）
  - 場所: `packages/spirits/src/verify/register.ts:668`（`window.writtenBodies.add(body)` が書き込み前）
  - 理由: `writtenBodies` は「この窓が既に書いた本文」で拒否するが、変更ディレクトリとフォールバックの**両方**が書けないと書けないまま本文が集合に入る。その後同じ本文で run が終わると gate で弾かれ、書き込みも告知も無い。前提が「読み取り専用の変更ディレクトリ＋ spirits の状態ディレクトリも書けない」で、spec `両方の書き先が駄目なら未保存を伝える` の初回告知は出るため、黙って失われるのは 2 本目以降。通常の構成では起きない
- **[X-2] 実行中の run への Ctrl-C ではプロセスが終わらない**（参考: SUGGESTION / 置き理由: 範囲の基準から辿れない）
  - 場所: host 側の `handleCtrlC`（`interactive-mode.js`）。 spirits の実装範囲外
  - 理由: アイドル時は 500 ms 内の 2 回で終了するが（`evidence/tmux/ctrlc4.json` s3）、run 生中は run を abort するだけで `processExitCode: null`。intent の完了条件・やることがらはいずれも run の保存の話で、終了手段的规定は無い
- **[X-3] 対話の告知がセッション開始の最中に出ない host の性質**（参考: SPEC / 置き理由: 既存の不一致）
  - 場所: `packages/spirits/src/verify/register.ts:571`（`restoredNotice`）と `evidence/tmux/ctrlc3.json` s2
  - 理由: ① 差分 spec の `/reload` 告知の文は今回の変更で書かれた（本仕様と同じ文ではない）が、② 該当挙動（session start 中の `ui.notify` が画面に残らない）は基点と同じ host の性質で、③ spirits の側は D17 で回避済み（次の入力に乗せる）。host 側の性質として残る分はこの変更では直せない

### 未検証の項目

- **[U-1] `print` / `json` モードで復元・継続の告知が stderr に届くこと、および公式プロセスを実際に競走させたフォールバック先への同時保存**
  - 理由: `/reload` は対話専用の操作で、公式 host の print/json 経路では発生しない。同時保存の公式プロセス競走も今回のラウンドでは走らせていない（`follow-ups.md` F-1。ガードによる拒否ではなく、測定しないというユーザー決定）
  - 決着に必要なもの: 対話で `/reload` したセッションを print/json 等価で駆動する手段、または `--inputs` 済み bundle で 2 プロセスを同じ変更のフォールバック先へ同時に保存させる適合手順（`evidence/` に指紋付き `suite-run.log` を残す）

### 意図からの照合

`intent.md` あり。4 項目（Anchor / やること・やらないこと / 完了条件 / 未決事項）の本文行数は **34 行**（上限 60 行以内、超過なし）。

- 自動保存・必ず保存・有効窓・フォールバック・印・reload 横断・スキル本文の判断除去はいずれも Anchor A1〜A5 とやることに対応がある。**辿れない挙動変更は 0 件**。やらないことへの違反も 0 件（既定の検証の系列に自動保存が現れないことは `packages/spirits/src/verify/register.ts:661` の series gate とテスト、本文への注記追加無しは `writeDeepReport` が本文をそのまま書き、フォールバックは `<agent dir>/verify-reports/<変更名>/` だけで保留ファイル・自動再配置は無い）
- 完了条件 5 件の状態: 保存なし settle で `d-verify<N>.md` と 1 回の告知（**成立**、`evidence/verify-report.json` の `deep-auto-save-*` と `evidence/tmux/ctrlc4.json`）、空応答・中断のあとも保存手段が `Tool ... not found` にならない（**成立**、`tool-still-declared-after-the-step-closed` / `save-worked-after-the-step-closed`）、`bun test test/verify-report-register.test.ts`（**成立**、62 pass）、互換性ランナーのキー追加（**成立**、失敗本文の外側救済・中断応答・error 終端の 4 キーを含む 35 キー）、`bun run check` 0 件と strict 成功（**成立**）

### 前回の verify2（d-verify3.md）の指摘の解消状況（参考。再検証モードではないので判定集計には数えない）

- W-1（`/reload` で印が失われる）: **解消**。`evidence/tmux/ctrlc4.json` s2 で「still waiting for its continuation」→ `d-verify2.md` の自動保存まで実測
- W-2（リトライを経た中断が `aborted: false` で印が立たない）: **解消**。同じく s1 で `ends=[error,error,error,error]`・`settles=[error,completed]`・`settled=[false,false]`、`d-verify1.md`（途中版・「did not complete」）と `d-verify2.md`（完成版）
- W-3（`fallbackDirName` のサニタイズ未検査）: **解消**（`test/verify-report-register.test.ts` の `an unfriendly change name still gets its own fallback directory`）
- S-1・S-2（スキルの代償文言と `/reload` 明示）: **解消**（スキル version 1.11、`test/bundled-skills.test.ts` のピン）
- U-1（アイドル Ctrl-C）: **回答済み**。500 ms 内の 2 回で終了、離した 2 回では終わらない
- U-2（tmux の残骸）: **product の漏れではない**。`/exit` は host のコマンドではなく、正しく終えた 4 セッションはすべて `check` clean
- U-3: **未解消**。上記 U-1 / `follow-ups.md` F-1 として記録
- 新規: 連番衝突で 1 本失える問題は floor で解消（`test/verify-report-save.test.ts` の concurrent 検査）

### verify1 との突き合わせ

verify1 のレポートは渡されていないため省略（Phase C 行わず）。

### 次の手順

- SPEC 4 件・WARNING 4 件・SUGGESTION 2 件は `follow-ups.md` に記録し、このクローズでは**修正しない**（ユーザー指示）。design の陳腐化（S-1・S-2）と仕様の穴（S-4）は本仕様の同期とは別ファイル側なので、アーカイブの成否に影響しない
- アーカイブ時は RENAMED 1 件・MODIFIED 11 件・ADDED 10 件を本仕様へ同期し、`検証ステップのあいだだけ保存手段を有効にする` の見出しが残っていないこと、`検証種別ごとの連番でファイル名を決める` と `失敗した本文の再試行は同じ検証では受け付けない` が反映されていることを見る（tasks 7.2）
- 未検証 U-1 は follow-ups のまま持ち越す。次の host 版上げときには `evidence/` のキーと対測すると決着が早い
