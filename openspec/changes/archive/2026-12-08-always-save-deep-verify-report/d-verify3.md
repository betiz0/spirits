# Deep verification of always-save-deep-verify-report (3rd pass)

- 検証日: 2026-12-08
- 検証者: spirits 同梱スキル `sprt-opsx-verify-deep`（Phase A〜C）
- 対象ツリー: 変更が作業ツリーにある未コミット状態（`git diff --shortstat` 20 files changed, 2,321 insertions(+), 215 deletions(-)）
- 前ラウンド: `d-verify1.md`（W-1〜W-5 指摘 → D13 で対応）、`d-verify2.md`（W-1〜W-3 指摘 → D16 で対応）
- 今回の主眼: タスク 9.8（対話モード Ctrl-C）の実測、および追加指示 2 点（`/reload` と「続きを待っている」印、D16 の代償の文言一致）
- 保存: このセッションでは `spirits_verify_report_save` が登録されていない（`Tool spirits_verify_report_save not found`）ため、レポートは変更ディレクトリへ直接書いた（d-verify1・d-verify2 と同じ事情）

## 判定

**FAIL / BLOCKED / UNVERIFIED**

- behavioral CRITICAL: **0**
- 機械的 CRITICAL: **1**（`tasks.md` に 7.1 と 7.2 が未チェック。7.1 は利用者の指示により意図的に入れていない。9.8 は「実測して evidence に残す」として成立にした）
- WARNING: 3（W-1〜W-3）
- SUGGESTION: 3（S-1〜S-3）
- UNVERIFIED: 3（U-1〜U-3）

意図（`intent.md`「深い検証のレポートはどんな終わり方でも disk に残す」）に対する実測上の穴は、**途中版は残り、完成版が消える** 2 経路（W-1・W-2）に集約される。どちらも「何も残らない」よりマシだが、spec と README が約束する「続きが次の番号で disk に届く」は、その経路では成立しない。

---

## Phase A — 機械的検査

| 検査 | 結果 | 証拠 |
|---|---|---|
| `openspec validate always-save-deep-verify-report --strict` | 有効（18 requirements / 91 scenarios） | コマンド出力 |
| `bun run check`（biome + `tsc -p tsconfig.scripts.json` + packages/spirits 型） | エラー 0 件 | コマンド出力 |
| `bun test`（packages/spirits） | 1887 pass / 0 fail / 8,344 expect | 直近のフル実行（`fix`/`check` 後） |
| 互換性ランナー `scripts/managed-pi-compat/verify-report.ts` | `all-holds: true`（判定キー 30 本すべて true）、exit 0 | `evidence/verify-report.json`、sha256 `a05589d4fe869c86995d8b0d9ebf260e3727fbdb06e3bff617bd581c1d89a704` |
| プロセス死亡プローブ `scripts/managed-pi-compat/verify-report-exit.ts` | `all-holds: true`（判定キー 10 本）、exit 0 | `evidence/process-exit.json`、sha256 `f622a662a92d42879f920a86475e71debe12b4fdee6b02f581d5a2afac6995f8` |
| `bash scripts/test-clean-env.sh check test install` | exit 0（install 97 passed / 0 failed） | 直近実行 |
| 一時テストファイルの残骸 | なし（`packages/spirits/test` に `tmp*` / `*probe*` は無い） | `ls` |
| `register.ts` の `any` | なし | `rg ': any|as any'` |
| design Decision 参照 | 見出しは 1..13, 15, 16。裸の `design Decision 14` 参照は解消済み（archive 済みの report-saving 変更を指す 2 箇所は "of the report-saving change" と明示） | `design.md`、`register.ts`、`constants.ts` |
| 規約層 | `spirits:verify` のまま。新規層・新規 interface なし（`docs/architecture/convention-registry.md`） | `architecture-conventions.test.ts` が suite 内で緑 |

`tasks.md` の未チェック: 7.1（指示により意図的）、7.2（アーカイブ時の仕様同期）、9.8（今回実測した。結果は下記。実測結果が WARNING 2 件を含むため、成立の可否は利用者の判断に委ねる）。

## Phase B — 挙動の実測（spec の要求 ↔ 証拠）

`evidence/tmux/` の 3 ファイルは今回追加した対話実測で、`scripts/tmux-verify.sh run` 経由の管理されたセッション（staged bundle `/tmp/cd8`・隔離 HOME・fake provider）で測った。

| 要求 | 実測 | 証拠 |
|---|---|---|
| `深い検証のレポートは spirits が自動で保存する` | RPC で保存なし settle → `d-verify1.md` が応答そのまま。対話でも Ctrl-C 直後に `d-verify1.md` が応答そのまま | `verify-report.json` の `deep-auto-save-wrote-the-answer`、`evidence/tmux/ctrlc2.json`（3 セッションとも `partialIsAFile: true`） |
| `自動保存は run の終端で書きプロセスの死の限界を認める` | 書き込みのあとの SIGINT/SIGTERM/SIGHUP/SIGKILL でファイルは無傷・重複なし（4 MB でも 4,000,095 文字で完全）。`agent_end` 直撃の SIGINT/SIGKILL は何も残さない（限界そのもの）。どのケースも途中で切れたファイルを残さない | `process-exit.json` の 10 キー |
| `中断した run の応答と続きを待つ印` | Ctrl-C → Escape（リトライ取り消し）で clean abort すると `d-verify1.md`（途中版）+ 中断告知、続けて で `d-verify2.md`（完成版）+ 自動保存告知。host のイベントは `settled=[{aborted:true},{aborted:false}]` | `evidence/tmux/ctrlc2.json` `s2_stop_escape_then_continue` |
| 同上（リトライを放置した場合） | **成立しない**（W-2） | 同 `s1_stop_wait_then_continue` |
| 同上（`/reload` を挟んだ場合） | **成立しない**（W-1） | `evidence/tmux/reload-mark.json` |
| `レポートを変更ディレクトリに書けないときは spirits の状態に預ける`（変更ごと） | beta の変更ディレクトリを 0500 にすると `verify-reports/beta/d-verify1.md` に拒否された本文が書かれ、告知がパスと拒否理由を载せ、変更側には何も残らず、督促も無い | `verify-report.json` の `failed-explicit-save-*` 4 キー（`fallbackListing` は `<change>/<name>`） |
| `自動保存する本数を run と検証の窓で数える` | 対話でリトライが 1 run 内に `agent_end` を 5 回発生させてもファイルは 1 本（`pending` の見張りが効いている） | `ctrlc2.json` `s1.countsAfterContinue.ends = 5` に対し `files = ["d-verify1.md"]` |
| `自動保存は保存先を 1 回伝える` | 継続 run では「自動保存」告知 1 本、中断 run では「中断」告知 1 本 | `ctrlc2.json` `s2.noticesAfterContinue` |
| 明示保存が成功した検証では自動保存しない | 対話でモデルの `spirits_verify_report_save` が成功し、自動保存は二重に走らない | `evidence/tmux/deepauto.json`（`saved automatically` は 1 回） |

### 追加指示 (a): `/reload` と「続きを待っている」印

**印は残らない。残らないうえ、続けて完成させた応答は保存されず、告知も督促も出ない（無音の欠落）。**

コード: 窓はランタイムメモリにあり、`openWindow()` は毎回 `awaitingContinuation: false` で初期化する（`packages/spirits/src/verify/register.ts:370-381`）。reload 後に窓を開き直す唯一の経路 `adoptRestoredStep()` は、routing が引き取った**検証ステップが仍在圏のときだけ**窓を開く（同 `:362-368`）。深い検証のステップは自身の settle で閉じるので、中断した深い検証のあとに引き取るステップは無く、窓そのものが存在しない。`pending` もメモリなので、書き込み済み・未告知の告知も失われる。

実測（`evidence/tmux/reload-mark.json`、sha256 `50d6c04fa261882cdd2719aff01b37faa12a1b755c9ee590b713b18e66cc8d10`）:

- 中断直後: 告知 `the verification run was interrupted; its report was saved to …/d-verify1.md`、`probeAfterStop.settled=[{aborted:true}]`
- `/reload` → `続けて …` → run は settle（`settled=[{aborted:true},{aborted:false}]`）、応答は画面に出る
- しかし `continuedWritten=false`、`noticesAfterContinue=[]`、変更ディレクトリは `d-verify1.md` のまま

### 追加指示 (b): D16 の代償の文言一致

「印の立ったあとの**無関係な入力**の応答も保存される（許容する）」の記載:

| 成果物 | 記載 | 判定 |
|---|---|---|
| spec `specs/verification-report-saving/spec.md:376` | 「代償として、印の立ったあとの無関係な入力の応答も保存される」＋失われる条件（別のワークフローを開始する入力・セッションの開始・ツリーの移動） | あり |
| `design.md:169`（D16 代償 ①） | 同じ内容＋「ユーザー決定は『余分なファイルが増えることは許容する』」の根拠。`design.md:179`（Risks）にも同じ条項 | あり |
| `README.md:117` | "The cost is accepted: an unrelated question typed after a stop gets its answer saved as a report too." ＋ 失われる条件 3 つ | あり |
| 同梱スキル `sprt-opsx-verify-deep/SKILL.md:386` | 印の存在・次の番号で自動保存・印が消える条件は書くが、**無関係な入力でも保存されるという代償は書いていない**（`bundled-skills.test.ts:516` 付近のピンにも無い） | **欠落**（S-1） |

3 成果物は「セッションの開始で失われる」と揃っているが、`/reload` を名指しした箇所は無く（S-2）、W-1 の無音性についても書かれていない。

## Phase C — 継ぎ目・重複・規約

- 新しい層・interface・拡張点なし。`SaveWindow` に `pending` と `awaitingContinuation` を足しただけで、購読は `agent_end` / `agent_before_settle` / `agent_settled` の既存 3 境界のまま（D11 の「購読 1 本増やさない」は `agent_end` を既に持っていたので増減なし）。
- 書き込みは `createReportFile` を呼ぶので、採番・非上書き・tmp+link・I/O 失敗の実装箇所は増えていない（D12）。フォールバックは `join(reportFallbackRoot(), fallbackDirName(changeName))` の 1 行（`register.ts:422`）。
- 定数は `constants.ts` に集約（`VERIFY_REPORT_FALLBACK_DIR_NAME`、`verifyReportAutoSaveFallbackNotice` 系、`verifyReportAutoSaveInterruptedNotice` 系）。`fallbackDirName` の unsafe 正規表現は `register.ts` ファイルローカル。
- 重複の候補: `announceRunReport` と `announceUnpinnedClose` が「mode 分担で告げる」を各自で持つ（以前からの形）。今回の変更で告知種別（通常／フォールバック／中断／未保存）は `constants.ts` に集約したので分岐は増やしていない。
- compat 側に `listFallbackReports`（`verify-report.ts`）と `reports()`（`verify-report-exit.ts`）の類似関数があるが、どちらも計測側の読み取りで、製品側は共有実装を使っている。

---

## 指摘一覧

### CRITICAL（機械的）C-1 — `tasks.md` に未完了のタスクが残っている

7.1（利用者の指示で意図的に入れていない）と 7.2（アーカイブ時の RENAMED 込み同期）。9.8 は今回実測して証拠を残したので成立にしているが、実測結果自体が W-1・W-2 を含む。
証拠: `openspec/changes/always-save-deep-verify-report/tasks.md` の 7.1・7.2 の行

### WARNING W-1 — `/reload` で「続きを待っている」印も窓も消え、続きの応答が保存も告知もされない

意図（D15「どの経路も『黙って何も残らない』で終わらない」／D16「続きが次の番号で disk に届く」）に反する。印が失われること自体は spec 376・design 169・README 117 が「セッションの開始で失われる」と認めるが、失った**あとの無音**（告知なし・督促なし・ファイルなし）はどの成果物にも書かれていない。
実測: `evidence/tmux/reload-mark.json`（`continuedWritten: false`、`noticesAfterContinue: []`、`probeAfterContinue.settled = [{aborted:true},{aborted:false}]`）
コード: `packages/spirits/src/verify/register.ts:362-368`（`adoptRestoredStep`）、`:370-381`（`openWindow` の初期化）
対応の方向（未実装）: 印をセッションのレコードに載せて reload から復元するか、窓が無い継続 run では督促経路に乗せて「保存されていない」ことを伝える。いずれも spec に書く必要がある。

### WARNING W-2 — 対話で Ctrl-C した run が自動リトライに入ると、中断として扱われず、完成版が届かず、中断告知も出ない

`/skill:sprt-opsx-verify-deep alpha …` の応答 streaming 中に Ctrl-C → pi がリトライ（`Retrying (1/3)`）→ 3 回失敗して run は **error で終わり**（`aborted: false`）。この経路では (1) `agent_settled(aborted)` が来ないので印が立たない、(2) 中断告知も出ない、(3) その後 `続けて` 完成させた応答は保存されない（disk には途中版だけ）。同じセッションで Escape を押してリトライを取り消すと `aborted: true` になり、途中版＋完成版＋2 本の告知がすべて出る。つまり仕様どおりになる経路ならびない経路が、ユーザーから見てキー 1 回で分かれる。
実測: `evidence/tmux/ctrlc2.json` — `s1_stop_wait_then_continue`（`settled=[{aborted:false}]`、`ends=5`、`continuedIsAFile=false`、`noticesAfterStop=[]`、画面 "Error: Retry failed after 3 attempts: ECONNRESET"）／対照 `s2_stop_escape_then_continue`（`d-verify1.md` + `d-verify2.md` + 中断告知 + 自動保存告知）
spec: `spec.md:376` は「利用者が中断した run は … 印を立てなければならない」と言うが、リトライを経た run が該当しないことを書いていない。README 117、`SKILL.md:385` も同じ。
注記: fake provider の SSE を切ったときに ECONNRESET 扱いになるのが契機なので、実プロバイダで同じ分類になるかは未確認（U-4 としておく）。

### WARNING W-3 — `fallbackDirName` のサニタイズにテストが無い

`register.ts:235` は変更名を `FALLBACK_DIR_UNSAFE` で `_` に置換し、すべてドットの name を潰すが、`reportFallbackRoot` を注入する既存テスト（`test/verify-report-register.test.ts` のフォールバック 4 本、`verify-report-nudge.test.ts` の 1 本）はすべて素の変更名（`alpha`/`beta`）を通すだけ。コメント自身が「保険」と書いているので重大度は下げるが、保険の分だけテストが要る。
証拠: `rg fallbackDirName packages/spirits/test` → 該当なし

### SUGGESTION S-1 — 同梱スキルが D16 の代償を言っていない

`SKILL.md:386` は印と保存規則を書くが、「印の立ったあとの無関係な入力の応答も保存される（許容した代償）」を書いていない。spec 376・design 169・README 117 と揃えないと、モデルが「続き以外の入力が保存されたのは不具合」と誤解する。`test/bundled-skills.test.ts` のピンにも無い。

### SUGGESTION S-2 — `/reload` を名指しした条項が無い

spec 376・design 169・README 117 は「セッションの開始／session start」と書く。reload も `session_start` の 1 種だが、D13 が「reload で引き取った検証は自動保存される」と別途書いているため、読者は reload でも印が残ると受け取りうる（W-1 の実測は逆）。名指しして検証可能にする。

### SUGGESTION S-3 — `tasks.md` 9.7 の sha256 が差し替え前のものを指している

`process-exit.json` を 8 MB 版から本文長プレースホルダ版へ差し替えた（`verify-report-exit.ts` で `body` を evidence に載せない）。tasks.md に記録した `099ce034…` は旧ファイル。新 sha256 は `f622a662a92d42879f920a86475e71debe12b4fdee6b02f581d5a2afac6995f8`。

### UNVERIFIED U-1 — 「Ctrl-C を続けて押して spirits を終了させる」が再現できない

応答 streaming 中に Ctrl-C を 6 回（間隔 1〜3 s）押してもプロセスは終わらず、画面は `Working`/`Retrying` のままだった（`processExitCode: null`、`presses: 6`）。残ったのは `d-verify1.md`（途中版）だけで、告知は画面に出なかった。つまり path 2 の「終了」は Ctrl-C では達成できず、`/exit` か Ctrl-D が要る。**アイドル時の Ctrl-C 2 回で終了する pi のキー割り当て**と、そのときの保存状態は今回未測定。
証拠: `evidence/tmux/ctrlc2.json` `s3_stop_then_ctrl_c_to_quit`

### UNVERIFIED U-2 — `tmux-verify.sh check` の residue が片付いていない

今回起こした 3 セッションすべてで `check` は `residue … kind=process … reason=scope-pane`、`kind=scope … reason=procs-remain`、`kind=temp … reason=exists` を返し exit 1（run が生きたまま kill-session されたため）。製品のリーク判定は未確定。
証拠: `ctrlc2.json`（`checkExit: 1`、`checkOutput`）、`reload-mark.json`（同じ）

### UNVERIFIED U-3 — `print` / `json` モードでの継続・中断告知（stderr 経路）と、2 つのセッションが同じ変更のフォールバック先へ同時書く場合

今回のラウンドでは再実測していない（単体テスト側の主張に依存）。`d-verify2.md` の U-2 と同じ残件。

---

## 結論

- D16 の 3 本柱（`agent_end` での書き込み・変更ごとの退避先・続きを待つ印）は、**clean abort された対話 run と、シグナルで殺した RPC セッションで、実測どおり動く**。途中版も完成版も、告知付きで disk に残る。
- ただし**「中断」の定義が host 側のイベントに依存する**ため、対話でリトライを経た中断（W-2）と `/reload`（W-1）では印が立たず、完成版が消え、告知も出ない。ユーザー決定の「どんな終わり方でも disk に残す」に対して、この 2 経路が穴として残る。
- D16 の代償の文言は spec・design・README で揃っており、スキル本文だけが欠く（S-1）。

---

## 修正（同じ日、design Decision 17 / tasks 10）

- **W-2 解消**。未完了の判定を `agent_settled(aborted)` から host の verdict（`agent_end` の末尾 `stopReason` と `agent_before_settle.outcome`）へ置き換えた。リトライを経た中断の再実測（`evidence/tmux/ctrlc4.json` s1）は `ends=[error,error,error,error]`・`settles=[error,completed]`・`settled=[false,false]` で、途中版 `d-verify1.md`（「did not complete」告知）と完成版 `d-verify2.md`（自動保存告知）が揃って disk に残る
- **W-1 解消**。印を session entry（`spirits_verify_continuation`）に書き、`session_start` の `reason === "reload"` でだけ引き取る。`evidence/tmux/ctrlc4.json` s2 は reload 後の `続けて` で「still waiting for its continuation」→「saved automatically to …/d-verify2.md」の順に出て、完成版が届く。告知は続きの入力に乗せる（セッション開始の最中の `ui.notify` は TUI の画面に残らない。その穴がこのレポートの測定で見つかった）
- **並べた保存でレポートを失う問題**（本报告では未指摘、`report-name.ts` のプローブで判明）を floor 付きの採番直しで解消。同じ番号を選んでも全ファイルが残る（`VERIFY_REPORT_LINK_RETRY_MAX` は 32）
- **U-1 は回答済み**: アイドル時は 500 ms 内の Ctrl-C 2 回で終了（`processExitCode: 0`）、離した 2 回では終わらない。`d-verify2.md` の「Ctrl-C 連打では終了しない」は約 1 秒間隔で押していたための実測誤り
- **U-2 は product の漏れではない**: `/exit` は host のコマンドではなく model への入力として届くだけだった。`/quit`・Ctrl-D・500 ms 内の Ctrl-C 2 回で終えた 4 セッションはすべて `tmux-verify.sh check` exit 0・`clean`（`evidence/tmux/tmux-exit.json`）
- **W-3・S-1・S-2 対応**: `fallbackDirName` のサニタイズ検査、スキル version 1.11 の代償文言、spec・design・README の `/reload` 明示
- **残る未測（U-3）**: `print` / `json` での復元・継続告知の stderr 到達と、公式プロセスを実際に競走させたフォールバック先への同時保存（tasks 10.8）
