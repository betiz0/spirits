## Deep Verification Report: show-intent-after-propose

- 検証対象: `10b53d05d8884eeb5f9a15d32471496ad5d93664..10b53d05d8884eeb5f9a15d32471496ad5d93664`（既定ブランチ `origin/main` との merge-base。未コミット変更: あり。対象 change の実装・テスト・成果物はすべて未コミット/未追跡）
- テストコマンド: `HOME=/tmp/spirits-verify-home bash scripts/test-clean-env.sh -- sh /tmp/run-spirits-suite.sh`（`cd packages/spirits && bun test` から python3 を起動する 1 件だけを名前で除外）、`bash scripts/test-clean-env.sh check install tmux-verify`、`SPIRITS_COMPAT_ARTIFACT_ROOT=/tmp/spirits-artifact-root bun test test/managed-pi-compat-guard.test.ts`
- strict 検証: `openspec validate show-intent-after-propose --strict`（成功、exit 0、出力は `変更 'show-intent-after-propose' は有効です` の 1 行。openspec 2.2.0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし。`git show HEAD:...` と現在の sha256 が一致）
- verify1 レポート: 今回は渡されていない（前回の deep verify レポート `openspec/changes/show-intent-after-propose/d-verify1.md` を前回レポートとして受け取った）
- モード: 再検証（前回レポート: `openspec/changes/show-intent-after-propose/d-verify1.md`）
- 作業ツリー指紋（前回レポートのコマンドを写経して実測）: Phase A 直後 `4135df4fed4a6bd89ac9ac896335381e92e7565c3ae92d3caca9a4a7e115b8d8`、判定直前も同じ。`suite-run.log` 先頭行は `5a2251e33ed6127f53b68ba82d08a40b21b23306862dff18dfdc900b746bb336` で**一致しない**。指紋の計算式自体は `/tmp/fpcheck`(git init した検証用リポジトリ) でシェル版と一致することを確認済み。

### 判定
**FAIL / UNVERIFIED**（CRITICAL 1 / SPEC 0 / WARNING 2 / 未検証 1）。アーカイブ不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 1924 pass / 失敗 0（137 ファイル、118.31 秒、1 filtered）。加えて check: 報告 0、install: 97 pass / 0 fail、tmux-verify: 131 pass / 0 fail、managed-pi compat guard（公式 artifact 供給）: 1 pass / 0 fail・4 expect。`suite-run.log` は指紋不一致のため証拠に使っていない |
| 規約検査 | 成功 6 / 失敗 0（`test/architecture-conventions.test.ts`、21 expect）。正本の SHALL 規約に対する違反 0 |
| 未検証 | 1 件（U-1） |
| 要件 | 意図どおり 5 / 全 5 |
| シナリオ | 挙動を確認 15 / 全 16、テストが実質的 15 / 全 16（残り 1 は頻度の「同じ propose では 1 回だけ」。C-1 の経路で反例） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 2 件（どちらも成果物に紐づく: `constants.ts` の共有定数+`change-completion.ts` はタスク 7.4、README/設計文書はタスク 4.2） |
| 継ぎ目 | 追加 4 件（Decision あり 4 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件（既存の残存重複 1 件は G-1） |
| タスク | 完了 20 / 全 20 |

### 前回指摘の解消状況（再検証モード）
| 前回 | 判定 | 根拠 |
|---|---|---|
| C-1 undo・木移動での再表示/誤表示 | 解消 | `transcript.ts:88-125` が受理済みステップオブジェクトを鍵にした `StepRun`(`shown`) を持ち、`phase.undoInput` が戻す同一オブジェクトで再表示しない。`harness-intent-transcript.test.ts` の実 `createRoutingPhase` を通る 3 遷移（別ステップ開始の undo、同名 propose の undo、木移動）が pass。ただしその修正が新しい穴を残した（新しい C-1） |
| C-2 `@` 付きパス | 解消 | `transcript.ts:196-203` の `observedPath()` が先頭 `@` を 1 つ除き `~` / `~/` を展開してから分割・cwd 解決。テストはホスト公開 `createReadTool(cwd)` で `@openspec/...` が読めることを先に実測し、同じ綴りで entry が出ることを確認（`@` あり/なし両方）。pass |
| C-3 clean-env tmux 2 件失敗 | 解消（条件付き） | 今回は `bash scripts/test-clean-env.sh tmux-verify` が 131 pass / 0 fail。ただし合格は作業ツリー内の**別変更**（`scripts/tmux-verify.sh` の未コミット修正）に依存しており、この change 単独の証拠にはならない（W-2） |
| W-1 正常系テストが名前の結果まで検査しない | 解消 | renderer は `expanded:false` で本文末尾行まで描画 assert（`initTheme` 使用）、LLM 投影は実 `SessionManager` + `sessionEntryToContextMessages()` が `[]`、同梱スキル無効は `registerIntentPrompt(..., { env: { SPIRITS_BUNDLED_SKILLS: "0" } })` の実配線、2 回目 settle は通常の追加入力を挟む。4 点とも pass |
| W-2 CLI 名と例外文言の二重保持 | 解消 | `OPENSPEC_CLI_NAME` が `constants.ts:987` の 1 箇所に集約され `change-completion.ts:217` と `transcript.ts:262` が使う。`extension-degradation.test.ts:273` の `HOST_REFUSES_BEFORE_SETTLE` が 1 定数。pass |
| S-1 非 TUI の `entry_appended` の範囲 | 解消 | 差分 spec:26-29 が「この機能が追加する entry に対応する `entry_appended` を新規に発生させてはならない。既存の挙動 (`spirits_step` など) が生む `entry_appended` はこの禁止の対象でなく、従来どおり残る」に限定。design Decision 4 も同旨 |
| G-1 存在しない `tasks 1.3` 参照 | 解消 | `tasks.md:45` は「利用可能なスターターの実測」に置換済み |
| U-1 python3 起動ケース | **未解消** | `suite-run.log` は先頭指紋 `5a2251e…` と現在のツリー指紋 `4135df4f…` が一致せず、前回以降の `tasks.md` 編集で自己失効している。今回も python3 起動は実行規則で不可（U-1） |
| U-2 公式配布物のガード実測 | 解消 | 公式 tarball（59,026,468 bytes、sha256 `acb943e3…` = `PINNED_PI.artifactSha256` = manifest の `pi.artifact.sha256`）と導入済み `manifest.json` を `/tmp/spirits-artifact-root` に置いて再実行し、1 pass / 0 fail・4 expect。`managed route: not-run` の行は出ていない |

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `harness/intent/transcript.ts` の新規モジュール境界（`node:fs`/`node:os`/`node:path`、ホスト公開 API、pi-tui への依存を含む） | 境界 | `packages/spirits/src/harness/intent/transcript.ts:19-38`、`packages/spirits/src/index.ts:210-218` | Decision 4・5 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-PI-BOUNDARY、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP | なし |
| N-2 | entry が route の `parseCommandInput` と verify の `parseChangeRoot` を注入（entry → `routing/phase.ts` / `verify/change-root.ts` の新しいファイル依存） | 境界・構造型 | `packages/spirits/src/index.ts:38,49,215`、`transcript.ts:46-67` | Decision 3・5 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE、ARCH-CYCLE | なし |
| N-3 | `input` / `tool_call` / `agent_before_settle` の購読 3 個 | 拡張点（既存ホストイベントへの購読） | `transcript.ts:145,155,167` | Decision 1・2 | ARCH-PI-BOUNDARY | なし |
| N-4 | 永続 custom entry `spirits_intent_transcript` の `{path, content}` と renderer | 拡張点・データ境界 | `packages/spirits/src/constants.ts:1410`、`transcript.ts:128,299-320` | Decision 4 | ARCH-PI-BOUNDARY | なし |

新規ディレクトリ・依存パッケージ・ホストソース差分はなし。`registry:duplication` の基数 0 は保たれている（検査 pass）。

### 指摘

#### CRITICAL
- **[C-1] ステップ開始の undo の後に `/reload` すると、同じ propose が 2 回表示される**
  - 場所: `packages/spirits/src/harness/intent/transcript.ts:107-125,182-203`、`packages/spirits/src/routing/phase.ts:382-397`
  - 根拠: 実 code を再現実験で確認した（`/tmp/spirits-repro/repro.test.ts`、公開 `FakePi` と実 `createRoutingPhase`/`registerIntentTranscript`）。手順: propose 開始 → `requestResolved()` → `intent.md` への write を観測 → settle で entry 1 件 → 別ステップ `/opsx-apply` の開始 → `phase.undoInput(phase.undoToken())`（undo は changed=true なので propose のステップ記録を branch 末尾に書き直す）→ 新しい runtime を「reload」として作り `restoreStep(spiritsStepEntry(branch))` で復元 → 追加入力 → 同じ `intent.md` への read を観測 → settle。undo 後の branch は `spirits_step(propose) | spirits_intent_transcript | spirits_step(opsx-apply) | spirits_step(propose)` で、`alreadyShown()` は「最新の `spirits_step` より後ろ」に entry が無いと判定して false を返し、2 件目の entry を追加する（reload 後の entries が 1 件）。つまり `StepRun.shown` は reload で消え、残るのは undo が書き直した記録であり、既存の位置判定では「同じ propose の記録の書き直し」と「新しい propose の開始」が同じ並び (`step | entry | step`) になるため区別できない。tasks 2.1 の検証項目「step-start undo・`/reload`・木移動をまたいでも同じ propose が再表示されない」と design Decision 2 の「`/reload` は session 記録から復元する」に対する反例で、`intent.md` の完了条件「ちょうど 1 回現れる」に反する。既存テストは 3 遷移を個別にしか通らず、undo と reload の連続を通していない。
  - 修正先: 実装・テスト・design
  - 推奨: 最小の欠陥除去は、受理済みステップインスタンスの識別子をステップ記録にも載せ（`{ step, runId }` を routing の `onStepChange` が書き、undo の書き直しでも同じ `runId` を書く）、entry にもその `runId` を保存して、reload 後は「最新のステップ記録と同じ `runId` の entry が branch にあるか」で判定する。これで「書き直し＝同一実行」「新しい propose＝別 `runId`」が区別できる。回帰テストは上記 repro（undo → 新 runtime への reload → 再観測 → settle で 2 件目が出ない）を実 `createRoutingPhase` で追加する。design Decision 2 の「`/reload` は session 記録から復元する」も、この識別子に依ることを明記して改訂する。対象外にするなら、「1 回だけ」の保証を runtime 内に限定し、undo・reload をまたぐ再表示を design/spec に明記して受理する判断が要る（その場合も同じ propose が 2 回出る挙動は残る）。
  - 要確認: この経路は「undo → `/reload` → 追加入力の run が `intent.md` を再度 write/read する」ことを要する。その操作の頻度を許容範囲とみなすかは利用者判断。`/reload` 直後の run が `intent.md` に触れなければ 2 件目は出ない。

#### WARNING
- **[W-1] `suite-run.log` の先頭指紋が現在の作業ツリーと一致せず、U-1 の証拠として使えない（タスク 7.6 の記録が現状を指さない）**
  - 場所: `openspec/changes/show-intent-after-propose/suite-run.log:1`、`openspec/changes/show-intent-after-propose/tasks.md:63-64`、`packages/spirits/tasks.md` は該当なし
  - 根拠: ログ先頭は `5a2251e3…`、Phase A 直後と判定直前の実測はいずれも `4135df4f…`。ログ自身が末尾で「記録後の指紋は `d8544433…`（tasks.md の追記分だけ違う）」と書いており、その後のタスク 7.1〜7.7 の注記追記でさらに動いた。スキルの条件（Phase A 直後と判定直前の指紋がログ先頭と一致）を満たさないため、ログの 1925 pass は今回の実行結果として採用していない。
  - 修正先: 証拠（ログと tasks の注記）
  - 推奨: python3 起動が許可された環境で全件を再実行し、**tasks.md を含む全編集を終えた後に**最後の作業として指紋と結果をログへ書く（先頭行の指紋はその時点のツリーと一致させる）。対象外にするなら、U-1 は未検証のまま残り、この変更はアーカイブできない。今回の判定は変わらない。
- **[W-2] tmux-verify の合格は作業ツリー内の別変更（未コミットの `scripts/tmux-verify.sh`）に依存し、この change 単独の証拠にならない**
  - 場所: `scripts/tmux-verify.sh:38,557-566`（この change の差分ではない）、`openspec/changes/show-intent-after-propose/tasks.md:57-62`
  - 根拠: 今回 `bash scripts/test-clean-env.sh tmux-verify` は 131 pass / 0 fail。一方 `git status --porcelain` が示すとおり `scripts/tmux-verify.sh` と `scripts/tmux-verify.test.sh` は別作業の未コミット変更を含み、tasks 7.5 の注記（123 pass / 1 fail、`timeout-stage1-notice` 5221/5229 ms）はその変更前の測定である。この change は `scripts/` を変更していないので、合格をこの change の成果として commit すると、基点の `scripts/` では同じ環境で失敗に戻る。
  - 修正先: 証拠（tasks の注記）・運用
  - 推奨: tasks 7.5/6.2 の注記に「今回の合格はスクリプトの別変更を含む作業ツリーでの測定であり、この change の差分ではない」と測定条件と件数（131/0）を書き足す。対象外（別変更に委ねる）にするなら、この change のタスク証拠としては clean-env 全通過を主張しない（6.2 の「完了扱い」の根拠を環境課題の記録のみに戻す）。挙動は変わらず、判定は変わらない。

#### SPEC
なし。

#### SUGGESTION
- **[G-1] `OPENSPEC_CLI_NAME` の説明が「すべての層が使う」と読めるが、verify 層はリテラルを使い続けている**
  - 場所: `packages/spirits/src/constants.ts:980-987`、`packages/spirits/src/verify/change-root.ts:69`
  - 根拠: 定数の JSDoc は「The program name every spirits layer runs」と書くが、`verify/change-root.ts` は `Bun.spawn({ cmd: ["openspec", ...] })` のまま（タスク 7.4 が「報告のスコープ外」として残した）。同じ知識が 2 箇所に残り、片方だけ改名すると verify の CLI 解決だけが壊れる。
  - 修正先: 実装（または文言）
  - 推奨: 最小は `verify/change-root.ts` も `OPENSPEC_CLI_NAME` を import する（shared への依存は verify に許可済み）。それが嫌なら JSDoc を「commands 層と harness 層が使う」に狭める。対象外にするなら、改名時の変更点が 1 つ増えるだけで挙動は変わらない。
- **[G-2] `~` / `~/` の展開分岐にテストがない**
  - 場所: `packages/spirits/src/harness/intent/transcript.ts:196-203`、`packages/spirits/test/harness-intent-transcript.test.ts`（該当テストなし）
  - 根拠: タスク 7.2 の注記のとおり `os.homedir()` が `process.env.HOME` に追従しないため分岐を検査していない。`observedPath` の 3 分岐のうち 1 つが未検査のまま残る。
  - 修正先: テスト（または関数の形）
  - 推奨: `observedPath` に home を引数として渡す（既定 `homedir()`）形にして 3 分岐を単体で検査する。対象外にするなら `~` を使うモデルだけが未検査の経路を通る状態が残る。判定は変わらない。

### 判定に数えない指摘
- **[X-1] 作業ツリー内の別変更（`scripts/tmux-verify.sh`、`scripts/tmux-verify.test.sh`、`openspec/specs/verification-harness/spec.md`）**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `scripts/tmux-verify.sh:38,557-566`、`scripts/tmux-verify.test.sh:501,522`、`openspec/specs/verification-harness/spec.md`
  - 理由: 対象 change の成果物（proposal / specs / design / tasks / intent）のどれにも紐づかず、別作業の未コミット差分。対象 change の spec 外変更として数えない。ただし W-2 のとおり、この change のテスト証拠はこの差分に依存している。
- **[X-2] 未追跡の `.spirits/settings.json`**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `.spirits/settings.json:2`
  - 理由: 前回レポート X-1 と同じ。成果物より前から存在するローカル設定で、A-1〜A-8 のどれからも辿れない。対象差分に含めない。

### 未検証の項目
- **[U-1] `packages/spirits/test/guard-integration.test.ts:207-215` の `off blocks nothing and records nothing`**
  - 理由: このケースはガード無効のまま `python3 -c 'print(1)'` を起動する。今回の実行規則では python3 の起動が禁止のため、`bun test` を名前パターンで 1 件だけ除外した（結果は 1924 pass / 1 filtered / 0 fail）。`suite-run.log` は指紋が現在のツリーと一致しないため証拠にできない（W-1）。
  - 決着に必要なもの: python3 起動が明示的に許可された隔離環境での全件実行、または**全編集を終えた後**に取得した指紋がログ先頭と一致する `suite-run.log`（対象変更ディレクトリに置く）。

### 意図からの照合
- 辿れる: `transcript.ts` の観測・解決・表示（A-1/A-2/A-3/A-4/A-6）、頻度の `StepRun`（A-5）、`index.ts` だけでの兄弟層の合成（A-7）、テスト・fake host・劣化テスト（A-8 と完了条件）。7.1〜7.7 は前回指摘への対応で、A-3/A-5/A-6 の欠陥修正とタスク 7.4（共有定数）に紐づく。C-1 は意図から辿れる機能の不具合で、意図の指摘として二重計上しない。
- 次の候補・範囲外: 対象差分に挙動変更なし。新しいステップ・保存ツール・入力の書き換え・スキル手順の変更・ストア専用処理はない。別セッションの `scripts/`・`verification-harness` の変更は X-1。
- 行数: Anchor 8、やること・やらないこと 16、完了条件 6、未決事項 1、合計 **31 / 上限 60 行**（見出し・空行・依頼の原文を除く）。

### verify1 との突き合わせ
verify1 のレポートは今回渡されていないため、Phase C は省略（前回レポート内の verify1 との比較は前回の結論を引き継ぐ）。新 C-1 は前回 verify1 が扱わなかった「reload と undo の連続」で、キーワード一致では拾えない経路だった。

### 次の手順
- FAIL: C-1 を apply で修正する（ステップ記録への実行識別子の追加と、undo → reload → 再観測の回帰テスト、design Decision 2 の改訂）。その後、このレポートを指定して再検証する。
- UNVERIFIED: python3 起動が許可された環境で全件を実行し、**tasks.md を含む全編集の後**に指紋を一致させた `suite-run.log` を対象変更ディレクトリへ置く（先頭行が指紋、スイートごとのコマンドと結果を記載）。そのうえで再検証する。
- W-1/W-2: tasks 7.5/7.6 の注記に測定条件（現行の件数と、別変更への依存）を記録する。
