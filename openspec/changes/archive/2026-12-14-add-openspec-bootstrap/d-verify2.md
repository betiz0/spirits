## Deep Verification Report: add-openspec-bootstrap

- 検証対象: `f09ae7b061c3c4d6327ea6bffe82f5a71c57a2c9`..`f09ae7b061c3c4d6327ea6bffe82f5a71c57a2c9`（`origin/main` が基点、未コミット変更あり）。開始時と判定直前の作業ツリー指紋は `3abe3dfede8fb570a3b9196b3de839023c00e156bc47761a0c40b29a35230744` で一致。`suite-run.log` は不使用。
- テストコマンド: 隔離 HOME の `bash scripts/test-clean-env.sh`、再試行 `bash scripts/test-clean-env.sh test`。残った tsrepl ケースは同じ隔離を行って `bun test --cwd packages/spirits test/managed-pi-compat-tsrepl.test.ts` で単体確認。
- strict 検証: `openspec validate add-openspec-bootstrap --strict`（成功、終了 0）。
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。検査側も変更なし）。
- verify1 レポート: 指定なし。未読。
- モード: 再検証（前回: `openspec/changes/add-openspec-bootstrap/d-verify1.md`）。前回も未コミットで、前回 HEAD だけでは各編集を特定できない。前回の指摘箇所と今回の修正に直接関係するファイルを再検証し、それ以外の要件・シナリオの判定は前回から引き継いだ。

### 判定
**FAIL / UNVERIFIED — archive 不可。** 前回 CRITICAL 10 件のうち 7 件は解消。残る 3 件は、既存スキルの削除、既存リンクを保護できないこと、チェック済みの障害テストが対象経路を通らないこと。加えて既存ルートでの確認表示、成功案内の不足、差分 spec の矛盾、全テストの失敗がある。tmux の scope 専用経路は未検証。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（2 回、`git diff --check` も成功） |
| テスト | clean-env 初回: Bun 2155 / 21、install 130 / 0、tmux 174 / 0（scope の skip 出力 4 行）。Bun 全件再実行: 2175 / 1。残ったケースの単体: 8 / 0。最初の起動で PATH のハーネスラッパーがモデルを起動した出力はテスト証拠に含めず、その隔離 HOME の子を停止後、実行ファイルを絞った PATH で検査した。 |
| 規約検査 | 成功 7 / 失敗 0。層・公開ホスト境界・解決・循環・重複を検査。`bun run check`（Biome と 2 つの型検査）も成功。 |
| 未検証 | 1 群（tmux の scope 専用経路。U-1） |
| 要件 | 全 18。再検証対象の不一致は C-3・C-7・C-11・C-12・SPEC 参照。範囲外を再採点していないため、全件の成功数は更新しない。 |
| シナリオ | 全 65。実機で肯定・否定両方の経路を確認。前回の数値を今回の一括検証数には流用しない。 |
| spec 外の変更 | 再照合範囲で挙動変化あり 0 / なし 0。C-8 の端末上書きは削除。新規依存またはロック変更なし。 |
| 継ぎ目 | 現在の差分を 14 群に整理（Decision あり 13 / なし 1）。使われない上書き 1（S-7）。 |
| 重複 | ARCH-DUP の一致 0。前回の意味上の重複 3 群のうち設定解決は解消、期限処理と help は残存（W-2）。 |
| タスク | 22 / 22 がチェック済み。4.3 と 5.3 の一部は完了条件未達（C-10）。 |

### 前回指摘の再検証
| ID | 結果 | 根拠 |
|---|---|---|
| C-1 | 解消 | `scripts/install.sh:218–223`。実装の関数を実制御端末で呼び、回答を送る前に `[y/N]` を観測。同意後だけ配置呼び出し。 |
| C-2 | 解消 | `init-prompt.ts:174–175,218–233` は exit 1 の JSON を読む。固定バイナリ 2.4.1 と固定 Pi 1.8.0 の実 TUI で 1 回確認し、同意後に `openspec/` と共有スキル 7 個を作成。ただし spec のエラーシナリオに古い記述がある（S-9）。 |
| C-3 | 未解消 | 前回の project `.agents/skills` と `.claude/skills` は新たに検査する。しかし 2.3.0 の専用グローバル置き場で削除を実測（下記）。 |
| C-4 | 解消 | 固定アーカイブの SHA-256 を確認し、そのアーカイブを返す fetch で本物の検証と展開を実行。`/tmp` のデバイス 70 に対し、隔離した `/var/tmp` 側のデバイス 59 に成功。展開物とバイト一致、実行ビットあり、残存ステージなし。 |
| C-5 | 解消 | 上記の同じ Pi プロセスで `strace -f -e trace=execve` を使用。起動・同意・`/reload` を通じて実 CLI の `--version`、`list`、`init` が各 1 回。初回の同梱プロンプトは 0 本、`/reload` 後は core の 6 本。モデルへの入力は送っていない。 |
| C-6 | 解消 | `init-prompt.ts:348–355` が両経路の通知前に診断を無害化。成功分岐の ESC を含むテストも通過。 |
| C-7 | 未解消 | 実行ビット無しの通常ファイルは保護。リンク先が無い既存リンクは `-e` が偽になり、質問と配置呼び出しを実測（下記）。 |
| C-8 | 解消 | `scripts/install.sh:56` は `/dev/tty` 固定。制御端末を持たない `setsid` 下で標準入力に `y` を渡しても、表示・配置なし、終了 0。 |
| C-9 | 解消（今回の観測） | `scripts/tmux-verify.test.sh:188,719–730` は単調時刻と開始ゲートを使い、元の範囲はそのまま。一括実行で当該ケース成功。 |
| C-10 | 未解消 | PATH 案内は fixture fetch から配置まで通るようになり 8.4 は確認。4.3 の confirm は実行されず、5.3 の失敗テストは既存不変を検査せず不一致の作り方も不定（下記）。 |
| W-1 | 未解消 | mock の置換および未使用の project fixture が残る（下記）。 |
| W-2 | 未解消 | タイマーと help の重複が残る。スイッチの重複だけは S-6 で解消。 |
| W-3 | 未解消 | digest の入力名に `.md` が含まれない（下記）。 |
| W-4 | 解消 | design F-9/F-10・末尾と tasks 3.3 / 5.1 が実応答、配布物の記録と未導入時の供給なしを記載。Decision 2 の別モジュールに関する別の矛盾は W-6。 |
| W-5 | 解消 | `README.md:114` に既存ルートで自分のスキルを入れて `/reload` する手順あり。 |
| S-1 | 解消 | `specs/binary-distribution/spec.md:110–112` は `openspec` と `--help` の両方を順を変えずに透過すると明記。分類テストと一致。 |
| S-2 | 一部解消 | spec 本文の対象は 3 呼び出しに限定。README の every と、シナリオの「どちら」は残る。 |
| S-3 | 未解消 | 要件本文では成功時限定になったが、シナリオは完了全般のまま。 |
| S-4 | 未解消 | 要件本文では展開可能な starter が無いときだけに絞ったが、シナリオは skill の欠如だけで run が開かないと約束。 |
| S-5 | 解消 | `specs/bundled-skills/spec.md:14–17` がスキルのロードと同名不在を条件にした。 |
| S-6 | 解消 | `index.ts:346–363` に `loadConfig(process.env).openspec.enabled` の唯一の登録ガード。無効時に両イベントを登録しないテストが成功。 |
| S-7 | 一部解消 | extractor・finder・installer の置換は削除。fetch と digest で検査前の入力に収束したが、不要な `archiveUrl` の公開上書きが残る。 |
| S-8 | 解消（仕様） | placement、PATH、ホスト入力を別の事実に修正し、shadow 有りの出力も実装・fixture と一致。shadow 無しでの第 3 の案内は未実装（C-12）。 |

差分の逆照合: shell と launcher の変更は Decision 5、entry/config/detect は 1・10、供給と paths / bundled-skills は 2–4・9、init と診断は 6–9。tmux の差分は前回 C-9 の測定器修正で、本番ランナーには差分なし。変更テストに削除・skip/only 追加・既存表明の緩和はなく、規約正本・検査の許可表／例外も変わっていない。新規 fixture の表明不足は C-10 と W-7。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | entry → OpenSpec harness・`node:os` | 境界 | `packages/spirits/src/index.ts:40` | 9 | ARCH-SPIRITS-LAYER | なし |
| N-2 | version runner・result・PATH の CLI | 外部依存／抽象型 | `packages/spirits/src/harness/openspec/detect.ts:26` | 1 | ARCH-RESOLVE | W-2 |
| N-3 | reload をまたぐプロセススロット | 境界 | `packages/spirits/src/harness/openspec/detect.ts:88` | 1 | なし | なし |
| N-4 | `resources_discover`・command 一覧・frontmatter | 拡張点 | `packages/spirits/src/harness/openspec/supply.ts:20,136` | 2・3・4 | ARCH-PI-BOUNDARY | W-1 |
| N-5 | `bundled-prompts` の集合境界・登録/書き出し型、`STEP_DEFINITIONS` の派生型 | 境界／抽象型 | `packages/spirits/src/harness/openspec/supply.ts:44`、`packages/spirits/src/constants.ts:1863` | 2・3・9 | ARCH-SPIRITS-LAYER | W-3・W-6 |
| N-6 | supply → paths、同梱スキルの書き出し・掃除 | 境界 | `packages/spirits/src/harness/openspec/supply.ts:23–24` | 2・9 | ARCH-CYCLE / ARCH-DUP | なし |
| N-7 | startup の confirm / notify | 拡張点 | `packages/spirits/src/harness/openspec/init-prompt.ts:144` | 6・7 | ARCH-PI-BOUNDARY | C-11 |
| N-8 | init/list runner と result、共通の子 env、CLI | 抽象型／外部依存 | `packages/spirits/src/harness/openspec/init-prompt.ts:103–126` | 6 | ARCH-RESOLVE | C-3・W-2 |
| N-9 | per-directory の拒否記録 | 境界 | `packages/spirits/src/harness/openspec/init-prompt.ts:296` | 6・9 | ARCH-SPIRITS-LAYER | X-1 |
| N-10 | config の `OpenspecConfig` と登録スイッチ | 拡張点／抽象型 | `packages/spirits/src/config.ts:79`、`packages/spirits/src/index.ts:346` | 10 | ARCH-SPIRITS-LAYER | なし |
| N-11 | launcher の分類・usage と実行分岐 | 境界／抽象型 | `packages/spirits/bin/bootstrap.ts:18,122` | 5 | ARCH-SPIRITS-LAYER | なし |
| N-12 | launcher → artifact → tar・固定 GitHub 資産・既存 downloader/cleanup | 境界／外部依存 | `packages/spirits/src/update/openspec-artifact.ts:17–32,115` | 5・9 | ARCH-SPIRITS-LAYER / ARCH-RESOLVE | C-12、X-2・X-3 |
| N-13 | launcher からの SHA fixture 注入 | 拡張点 | `packages/spirits/bin/bootstrap.ts:155,240` | 5（tasks 5.2–5.3 の検証前入力） | なし | C-10 |
| N-14 | 配布 URL の任意上書き（呼び出しなし） | 拡張点 | `packages/spirits/src/update/openspec-artifact.ts:45,135` | なし | なし | S-7 |

### 指摘

#### CRITICAL
- **[C-3] 同意後の保護が専用グローバルスキルを覆わない。**
  - 場所: `packages/spirits/src/harness/openspec/init-prompt.ts:68–73,242–259,287–292`。
  - 根拠: 対応範囲の fork 2.3.0 を隔離 HOME で使用。プロジェクトの対象ディレクトリと `~/.agents/skills` が空でも、専用置き場の `~/.gemini/config/skills/openspec-ff-change/SKILL.md` が存在する場合、spirits の handler が同意後に `init` を発行した。CLI は終了 0 で profile から外れた 1 スキルを削除したと報告し、実ファイルも消えた。`core/global-skills.js:34–49,58–84` は専用置き場も列挙し、`core/init.js:368–395` は project の生成コマンドを含む移行も行う。祖先の `stat` は引き続き全エラーを不在扱いする。
  - 満たされていない条件: 使用中の CLI が変更しうる既存のプロジェクト生成物・共有または専用スキルを保護できると確認できたときだけ init を起動する。
  - 修正先: 実装。推奨: 既存 preflight の判定対象を実際の移行・削除先に揃え、不在と判定不能を区別し、安全を確認できない場合は既存の手動案内で止める（規則 2・3）。
- **[C-7] 配置先にある切れたシンボリックリンクを保護しない。**
  - 場所: `scripts/install.sh:206–209,273–275`、`packages/spirits/src/update/openspec-artifact.ts:147–149`。
  - 根拠: 質問前の検査は `-e` のみ。隔離端末でリンク先のない `openspec` を置くと、質問し、同意で配置処理を呼ぶ。成功時の `rename` はリンクそのものを置き換える。アンインストール案内でも同じリンクが表示されない。
  - 満たされていない条件: 配置先の名前に既存のファイルまたはリンクがあるなら任意導入を提案せず変更しない。
  - 修正先: 実装。推奨: shell が配置先の存在を調べる両箇所でリンク自体も既存扱いとする（規則 2・3）。
- **[C-10] チェック済み 4.3 / 5.3 の障害条件を検査しない。**
  - 場所: `packages/spirits/test/extension-degradation.test.ts:613–649`、`packages/spirits/test/managed-pi-bootstrap.test.ts:291–309`、`openspec/changes/add-openspec-bootstrap/tasks.md:23,30`。
  - 根拠: 4.3 は最初の PATH に CLI がないため共有 detector が `false` を保持する。その後 PATH を直して `throwing` を登録しても同じ結果が返り、`brokenDialog.ctx.ui.confirm` は呼ばれない。5.3 はテスト開始時に配置済みファイルを作らず、不一致の生成は digest の末尾を `0` に置換するだけ（元の末尾が `0` なら一致）。
  - 満たされていない条件: confirm が実際に失敗することと、不一致の実アーカイブを launcher が拒否し既存ファイルを変えないことを、それぞれ測る。
  - 修正先: 実装（テスト）。推奨: 同一ケース内でも別プロセス相当の detector 状態で confirm を呼んだと表明し、launcher の失敗ケースには入力と必ず異なる digest と保存前後を比較する既存ファイルを使う（規則 2）。
- **[C-11] 祖先に `openspec/` があっても確認が出る。**
  - 場所: `packages/spirits/src/harness/openspec/init-prompt.ts:174–189,262–270`、`openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:116–119`。
  - 根拠: 固定 2.4.1 で空の `openspec/` が祖先にある場合、実 CLI は終了 1 と `no_openspec_root` を返す。実 handler は先に質問してから、同意後に祖先を調べて `init` を止めた。既存ツリーで質問しないというシナリオに反する。
  - 満たされていない条件: CLI が有効なルートを返さなくても、現在地または祖先に既存の `openspec/` があるなら確認しない。
  - 修正先: 実装。推奨: 既存の祖先チェックを質問前にも適用し、同意後の再チェックは残す（規則 2）。
- **[C-12] shadow がない成功時はホスト入力の案内が出ない。**
  - 場所: `packages/spirits/src/update/openspec-artifact.ts:103–110`、`packages/spirits/test/openspec-artifact.test.ts:143–147`、`openspec/changes/add-openspec-bootstrap/specs/binary-distribution/spec.md:54`。
  - 根拠: 改訂仕様は成功時に配置先と透過の書き方を案内し、先に解決される `openspec` の場所は該当時のみとする。実装は shadow がないと早期 return して `spirits -- openspec …` を省略し、テストもそれを期待する。
  - 満たされていない条件: 配置成功時は PATH の競合の有無とは独立に、既存のホスト入力の移行方法を知らせる。
  - 修正先: 実装。推奨: 配置先とホストへの透過案内を常に表示し、別 CLI の行だけを条件付きにする（規則 2）。
- **[C-13] Bun 全テストの実行に失敗が残る（機械的停止）。**
  - 場所: `packages/spirits/test/managed-pi-compat-tsrepl.test.ts:65,80`、下表の既存テスト。いずれも基点からテストファイルに差分なし。
  - 根拠: clean-env 初回は子プロセス起動の SIGABRT・待機期限などで 21 失敗。試行環境に過負荷の兆候があり、子を整理後の全 Bun 再実行で 20 件以上が再現しなかったが、別の `cell failure is not reported as a load failure` が SIGABRT で失敗。単体では成功した。既存の失敗または実行環境の可能性あり。対象変更に原因があるとは確認できない。
  - 満たされていない条件: 隔離した全スイートが失敗 0 で完走する。
  - 修正先: 実装（検証環境）。推奨: 他の実行負荷を分けた CI 相当環境で全件実行し、SIGABRT が再発した場合に限り子の起動診断を採取して原因を切り分ける。期待値や期限は緩めない（規則 3）。

| 初回 Bunny テストの失敗ファイル（`packages/spirits/test/`） | 失敗したケース |
|---|---|
| `rlm-hostfn.test.ts:202–1149` | maxDepth raised is clamped; `rlm` の終了後に子の終了が呼ばれる; child tool exposes rlm at depth plus one; child tool context isolated; nested depth 0-1-2; resolution failure is catchable in the cell; nested host fn receives the same resolver |
| `tools.test.ts:202–480` | tsrepl via extension without timeout; 子実行のフィールドが載る; 後着の注記の集約が tsrepl_cell エントリに載る; child tsrepl records no tsrepl_cell; success result; error result; two calls serialized; dev log enabled |
| `update-cleanup.test.ts` | SIGINT during a download removes the temp directory; SIGTERM during a download removes the temp directory（各 5000 ms timeout） |
| `managed-pi-compat-tsrepl.test.ts:65` | direct execute probe is auxiliary and optional |
| `role-approvals.test.ts:320,348` | an approval that loses the lock fails and leaves the record alone; two concurrent approvals keep both keys |
| `harness-intent-html-serve.test.ts:554` | the listening server does not keep the process alive |

#### WARNING
- **[W-1] 供給と子環境のテストは一部の境界を通らない。** 場所: `packages/spirits/test/openspec-supply.test.ts:157–172,209–222`、`packages/spirits/test/openspec-init-prompt.test.ts:174–179`。project fixture を実際の cwd にせず、引数展開はテスト自身の `replace`。子 env は init のみを確認する。修正先: 実装（テスト）。推奨: 既存の表明を Pi の実展開、実際に渡す cwd と 3 呼び出しの子 env に向ける（規則 4）。
- **[W-2] 期限処理と help の重複が残る。** 場所: `packages/spirits/src/harness/openspec/detect.ts:141–166`、`packages/spirits/src/harness/openspec/init-prompt.ts:379–400`、`packages/spirits/src/constants.ts:1913`、`packages/spirits/bin/bootstrap.ts:54`。正常終了後にも両方の runner で race の第 2 タイマーを解除しない。help の定数と bootstrap の文字列が別。修正先: 実装。推奨: bootstrap 内の runner は期限処理を共有して終了時に全タイマーを解除し、help 行は既存定数を参照する（規則 4）。
- **[W-3] digest に渡す相対名と実ファイル名が違う。** 場所: `packages/spirits/src/harness/openspec/supply.ts:79,111`。ハッシュは `opsx-propose`、ファイルは `opsx-propose.md`。同じ集合の分離性能は保つ。修正先: 実装。推奨: 相対ファイル名を一度決め、ハッシュと書き出しで共有する（規則 2）。
- **[W-6] 供給モジュールの配置理由が design 内で矛盾する。** 場所: `openspec/changes/add-openspec-bootstrap/design.md:58,101–112`。Decision 2 は別モジュールにしないと書くが、Decision 9 は既存 harness 内の `harness/openspec/` へ供給を置く判断を記録し、コードは後者どおり。修正先: 文書のみ。推奨: Decision 2 に「既存 harness 層の `harness/openspec/supply.ts` に置き、書き出しと掃除は共通化する」と書く（規則 2）。
- **[W-7] 対話テストの表明は回答より前に聞くことを検査しない。** 場所: `scripts/install.test.sh:288–299,726–736,810–815`。PTY を使うようになったが回答を最初から供給する。また「up-to-date」ケースは空の HOME に明示 VERSION 付きで 1 回呼び、新規配置を通る。挙動 C-1 は別の実測で確認。修正先: 実装（テスト）。推奨: 既存の各ケースで質問を観測してから回答を渡し、同版ケースは配置済み fixture を VERSION 無しで再実行する（規則 2）。

#### SPEC
- **[S-2] telemetry の残存表記。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:191–194`、`README.md:116`。本文と実装は bootstrap の 3 呼び出しに限定する一方、シナリオは「どちら」と書き、README は every として既存の `pi.exec` 経路まで含める（`packages/spirits/src/index.ts:257`）。修正先: spec と README。推奨: 両方で「版検出・ルート判定・初期化の 3 呼び出しすべて」に揃える（規則 1）。判断: 決定。
- **[S-3] 失敗通知まで profile / reload を約束している。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:170–178`。WHEN が「実行が済む」のままで、失敗を含み、成功時のみとする本文に反する。修正先: spec。推奨: WHEN を「同意して実行した初期化が成功する」とする（規則 2）。判断: 決定。
- **[S-4] スキルの不在と starter の不在が混同されている。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:226–239`。利用者の `/opsx-ff` template がロードされていれば、スキルが無くても step を開ける。両者が無くても `routing/phase.ts:398–423` は Pi の通常入力を抑止しない。修正先: spec。推奨: WHEN を「Pi が展開可能な `/opsx-ff` starter が無い」、THEN を「OpenSpec step を開かない。通常の Pi 入力は対象外」とする（規則 1・2）。判断: 決定。
- **[S-7] 固定 URL の未使用の上書きが残る。** 場所: `packages/spirits/src/update/openspec-artifact.ts:45,135`（N-14）。fetch 自体で fixture を返せるため、上書きする呼び出しが 0 であり Decision 5 の固定 URL と異なる継ぎ目。修正先: 実装。推奨: `archiveUrl` を除き固定 URL を渡す。fetch と fixture digest のみ残す（規則 4）。判断: 決定。
- **[S-9] 未初期化の JSON を返す実 CLI を同じ spec が成功条件とエラー条件の両方に入れる。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:111–124`。2.4.1 と 2.3.0 はともに未初期化を終了 1 で明示する。「エラーで終わる」を一律抑止にすると C-2 が再発する。修正先: spec。推奨: 判定不能の WHEN を「未初期化を明示しない別のエラー、または出力を読めない」とする（規則 2）。判断: 決定。
- **[S-10] shell の表示判定シナリオが同じ spec の既存ファイル保護を除外している。** 場所: `openspec/changes/add-openspec-bootstrap/specs/binary-distribution/spec.md:7–9,128–130`。後段非依存のシナリオが help と `/dev/tty` の「だけ」で決めるとするが、同じ spec では設置先が無いことも必要。修正先: spec。推奨: THEN に配置先の不在も条件と明記し、managed や拡張の登録は読まない約束を保つ（規則 2）。判断: 決定。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 拒否記録の同時更新は後勝ち**（参考: WARNING / 置き理由: まれな構成）。場所: `packages/spirits/src/harness/openspec/init-prompt.ts:316–323`。異なる 2 プロセスの同時拒否が read/write の窓に重なる場合のみ。必要になれば既存のロック付き記録方式を使う。
- **[X-2] 手製の PATH 検索は特殊な PATH と一致しない**（参考: WARNING / 置き理由: まれな構成）。場所: `packages/spirits/src/update/openspec-artifact.ts:69–86`。空エントリ・`.`・ディレクトリ名 `openspec` など、通常の PATH と列挙シナリオにない構成。必要になれば実行時と同じ探索で通常ファイルを選ぶ。
- **[X-3] 容量制限のあるインストール先では圧縮物と展開物が同じデバイスを消費する**（参考: WARNING / 置き理由: まれな構成）。場所: `packages/spirits/src/update/openspec-artifact.ts:124–143`。最大 63 MiB の `/dev/shm` を HOME にすると実アーカイブの展開が ENOSPC で止まり、既存は変更しない。通常の別デバイス `/var/tmp` では C-4 を確認済み。必要になれば最終実行ファイルだけを同一デバイスにステージする。

### 未検証の項目
- **[U-1] tmux-verify の systemd scope 専用サブ経路。**
  - 理由: `scope-detection-observed`、`systemctl-failure`、`hostile-env-paths` のログに実 pane scope なしの skip が 4 行。session-id 経路と stage-1 ケースは実行済み。
  - 決着に必要なもの: tmux が `tmux-spawn-*.scope` を実際に作る環境で同じ suite を実行し、その結果（または同一指紋の `suite-run.log`）を確認する。

### 意図からの照合
`intent.md` なし。範囲は proposal の Why / What Changes。既存生成物の保護、固定 CLI の任意導入、未初期化時だけの確認、既存ホスト入力の移行は範囲内。

### verify1 との突き合わせ
verify1 のパス指定がないため省略。`d-verify1.md` の再検証は上表のとおり。

### 次の手順
修正指示の項目だけを apply で直す。全スイートと実 scope を実行できる環境で確認したうえで、本レポートを指定して再検証する。archive、sync、git 操作は行わない。

### 修正指示
~~~text
/skill:openspec-apply-change add-openspec-bootstrap
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 決めた事項
- [S-2] `specs/openspec-integration/spec.md:191` と `README.md:116`：telemetry は版検出・ルート判定・初期化の 3 呼び出しすべてに限定する（規則 1）。
- [S-3] `specs/openspec-integration/spec.md:175`：profile と reload の案内シナリオは成功時に限る（規則 2）。
- [S-4] `specs/openspec-integration/spec.md:236`：展開可能な同名 starter がないときに OpenSpec step が開かないことだけを要求する（規則 1・2）。
- [S-7] `packages/spirits/src/update/openspec-artifact.ts:45`：未使用の URL override を除き固定 URL を使う。fetch と fixture digest は残す（規則 4）。
- [S-9] `specs/openspec-integration/spec.md:121`：判定不能のシナリオから、明示された未初期化応答を除く（規則 2）。
- [S-10] `specs/binary-distribution/spec.md:128`：help、制御端末に加え配置先の不在も条件とし、managed や拡張は読まないと書く（規則 2）。

## 実装を直す
- [C-3] `packages/spirits/src/harness/openspec/init-prompt.ts:242`：使用中 CLI の project 移行対象、共有・専用のグローバルスキル、祖先を保護し、変化が無いと確認できないときは既存の手動案内で止める（規則 2・3）。
- [C-7] `scripts/install.sh:206,273`：既存リンクはリンク先が無くても配置済み扱いで保護し、同じ条件で案内する（規則 2・3）。
- [C-10] `packages/spirits/test/extension-degradation.test.ts:613` と `packages/spirits/test/managed-pi-bootstrap.test.ts:291`：confirm の実呼び出しを表明し、必ず不一致となる digest と既存ファイルの前後比較で launcher の失敗を検査する（規則 2）。
- [C-11] `packages/spirits/src/harness/openspec/init-prompt.ts:174`：既存の祖先チェックを質問前にも適用し、同意後の再確認は維持する（規則 2）。
- [C-12] `packages/spirits/src/update/openspec-artifact.ts:103`：配置先・透過方法は成功時に常に表示し、PATH の別 CLI の行だけを条件付きにする（規則 2）。
- [C-13] 隔離した CI 相当環境で全スイートを再実行する。SIGABRT が再発したら起動診断を採取し、検査は緩めない（規則 3）。

## 文書を直す
- [W-6] `design.md:58`：供給を既存 harness の `harness/openspec/supply.ts` に置く判断と、共通の書き出し・掃除を使う判断を Decision 9 と揃える。

## 直さないもの
- 次の候補: W-1、W-2、W-3、W-7、X-1、X-2、X-3。

## 完了したら
- `openspec validate add-openspec-bootstrap --strict` と隔離 HOME の `bash scripts/test-clean-env.sh` を実行し、修正したファイルと結果を項目ごとに報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~