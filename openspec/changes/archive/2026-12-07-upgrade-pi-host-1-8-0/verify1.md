## 検証レポート: upgrade-pi-host-1-8-0

検証対象ブランチ: `/home/betiz/projects/spirits-host180` @ `feat/upgrade-pi-host-1-8-0` (`e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d`)
スキーマ: `spec-driven` (proposal / specs / design /tasks すべて存在)、`taskTrackingConfigured` = true、`unavailableTrackingFiles` なし
`openspec validate upgrade-pi-host-1-8-0 --strict` → 有効 (exit 0)

### サマリー

| 観点 | 状態 |
|--------------|------|
| 完全性 | 43/47 タスク、5 要件 (ADDED 1 / MODIFIED 4) をすべて実装確認。REMOVED 0 件、RENAMED 0 件 |
| 正確性 | 5/5 要件をカバー (34 シナリオすべて実装または実測の証拠あり) |
| 一貫性 | 設計 D1〜D9 すべて準拠。逸脱 0 件 |

対象外・未検証のチェックは 0 件 (タスク追跡あり、仕様差分 2 ファイルが読める、design.md に決定 D1〜D9 あり、実装変更を `git diff main...HEAD` の 43 ファイルで特定できた)。

### 独立に再実行した検査 (当セッションの実測)

| 検査 | 実測 |
| --- | --- |
| `bun run check` (worktree ルート、フル出力) | biome 0 件 / `tsc -p tsconfig.scripts.json` 0 件 / `packages/spirits` の型検査 0 件、exit 0 |
| `cd packages/spirits && bun test` | **1852 pass / 0 fail** (8,181 expect() calls、136 files、118.55s)。タスク 8.2 の記録 (1852 / 0) と一致 |
| 変更した 10 テストファイルを明示実行 | 120 pass / 0 fail (`managed-pi-agent-dir-arg` / `-agent-dir` / `-default-route` / `-agent-backup` / `-bootstrap` / `-overlay` / `-host` / `-manifest` / `architecture-conventions` / `update-routing`) |
| `evidence/primary-result.json` の再解析 | `compatibilityMet` true / `mode` official / `confirmed=46 limited=0 unavailable=0 not-run=3 failed=0` / 必須観測 32 件すべて confirmed (未確認 0 件) |
| 主仕様との差分整合 (4 MODIFIED 要件) | 本仕様側のシナリオを 1 件も失っていない (追加 11・4・2・0)。`host-upgrade` へ ADDED する「tmux 検証の隔離と証拠」と同名的な既存要件は無い → archive 時の同期は成立 |

## 重大 (アーカイブ前に修正する必要あり) — 4 件

1. **タスク 10.3 が未実施 (tasks.md:351)**。承認済み commit からの正式な再測定が走っていない。`openspec/changes/upgrade-pi-host-1-8-0/evidence/` に有るのは `host-1.8.0-help.txt` / `managed-pi-compat-result.md` / `primary-result.json` の 3 点だけで、`final-result.json` はリポジトリ内に存在しない (find で 0 件)。一次結果の来歴は `targetCommit` = `runnerProvenance.commit` = 基点 `06abb9ee6…`、`runnerProvenance.clean` = **偽** (untracked に実装 2 ファイル・fixture・evidence) で、10.3 が要求する「両方が 10.2 の SHA と一致し `clean` が真」を満たさない。
   推奨: `git worktree add --detach <dir> e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d` → `bun install --frozen-lockfile --ignore-scripts` → `bun scripts/build-managed-pi-inputs.ts` / `bun scripts/build-binaries.ts` → `bash scripts/test-clean-env.sh -- bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root /tmp/pi-artifacts --commit e6fae03dc… --out openspec/changes/upgrade-pi-host-1-8-0/evidence/final-result.json` を実行し、`targetCommit` と `runnerProvenance.commit` が `e6fae03dc…`、`runnerProvenance.clean` が真であることを取って tasks.md:351 に記録する。
2. **タスク 10.4 が未実施 (tasks.md:353)**。10.3 の結果待ちのため記録不能。完了確認は「一次と正式の 2 つの結果 JSON のパス、正式の `targetCommit` / `runnerProvenance.commit` / `runnerProvenance.clean` が手順書の記録に並ぶこと」「使った worktree を `git worktree remove --force` で外したこと」「正式結果の追記差分を別コミットにするか作業ツリーに残すか」の 3 点。
   推奨: 10.3 完了後、同じ行に 3 点を記録して `[x]` にする (正式測定の結果なしで本変更を完了扱い・archive にしない)。
3. **タスク 10.2 が未チェック (tasks.md:349)**。コミット自体は成立している — `e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d` (`feat(spirits): pin the managed Pi host at 1.8.0 and honour --agent-dir`) が `git log` に在り、`bun.lock` (30 行移動) を含み、worktree の `git status --porcelain` は空。足りないのはタスク行への SHA の記録だけ。
   推奨: tasks.md:349 に上記 SHA・`bun.lock` を含む旨・`git status --porcelain` が空であることを実行記録として追記し `[x]` にする (design D7 で残した detached HEAD の注意はブランチ `feat/upgrade-pi-host-1-8-0` を切る形で解消済み、その旨も一行残す)。
4. **タスク 8.2 が未チェック (tasks.md:284)**。要求された検査は両方とも実行済みで、結果も同じ行に記録されている — (a) `bun test` 1852/0 と `bash scripts/test-clean-env.sh check test` の `ok - all suites passed…`、(b) `bash scripts/test-clean-env.sh install tmux-verify` の install 97/0・tmux-verify 125/0・suite_exit 0 (利用者の明示許可により当セッションで実行)。一方、行頭が「** (a) は完了 / (b) は外部受領待ち**」のままなので、読む人は (b) が未実行だと誤る。
   推奨: 行頭の「(b) は外部受領待ち」を実測済みへ書き換え、`[x]` にする。あわせて `tmux-verify` の 3 回中 1 回の `kill-session-during-wait` 2067 ms (境界 2000 ms) 落ちが検証ランナー自身の壁時計境界であることを明記する (手順書 8 節と `docs/spirits-host-upgrade.md:700` はすでに同じ説明)。

## 警告 (修正する必要あり) — 4 件

1. **タスク 4.2 / 4.4 の実行記録が永続化した証拠 JSON と食い違う**。tasks.md:157 (4.2) と tasks.md:171 (4.4) は `confirmed 45 / limited 1` と `diffSha256 adc8aad6…`、`untracked` 2 件を書いているが、`evidence/primary-result.json` の現在値は `confirmed=46 / limited=0`、`diffSha256 ad207f32dc04a43719281ee6ffd616c397e451fe27931eeca610fc4981725346`、`untracked` 4 件 (`evidence/` と `scripts/managed-pi-compat/fixtures/redacted-agent/models.json` が増えた)。`docs/spirits-host-upgrade.md:599` は修正後の正しい値を持っている。4.4 の末尾は「`auth read compatibility` の `limited` を修正して 4.2 を回し直すか記録だけでよいかは利用者の判断にする」と残っているが、判断は行われ `scripts/managed-pi-compat/data.ts` + `fixtures/redacted-agent/models.json` (コミット済み) で解決済み。
   推奨: tasks.md の 4.2 / 4.4 の内訳・`diffSha256`・`untracked` を JSON の現在値へ更新し、4.4 の判断依頼を「fixture を実在 provider 定義付きへ直して 4.2 を再実行し `limited` 0 にした (コミット `e6fae03dc` に含まれる)」へ確定させる。
2. **実装がブランチ `feat/upgrade-pi-host-1-8-0` にしか無く、主作業ツリーは計画アーティファクトのまま**。`main` = `06abb9ee6` は依然 Pi `1.6.0` 固定で、`/home/betiz/projects/spirits/openspec/changes/upgrade-pi-host-1-8-0/` は `openspec list --json` で 0/47、`evidence/` も無い。主ツリーで `status` / `validate` / `archive` を実行すると古いコピーを読む。
   推奨: 10.3 の正式結果を取ったあと、`feat/upgrade-pi-host-1-8-0` を main へ取り込む (マージ方法は利用者に確認) か、同期・アーカイブを明示的に worktree 側 (--store ではなく nearest ルートが worktree になるディレクトリ) で実行すると手順に書き残す。他のセッションの主ツリー変更 (`M bun.lock`、`?? .spirits/`) には触れない。
3. **6.3 の事故で実 HOME に残った残骸が未処分 (tasks.md:269 事故記録 2)**。`/home/betiz/.spirits/managed-pi/agent-backup.json` のキー `/pas-agent` (`reason: missing-agent-dir`、`byteSize: 0`) と `/home/betiz/.spirits/agent/sessions/--tmp-work--/` (空ディレクトリ) が残り、「削除してよいか利用者に確認中」で止まっている。どのタスクボックスにも紐づいていない未完了の判断。
   推奨: 利用者に削除可否を確認し、結果 (削除した / そのまま残す) を 6.3 の同じ行に記録する。手順書 7b の教訓 (`HOME` を空にしない、`env -i … HOME=$iso` は `:` `"${HOME:?}"` を先に置く) はすでに `docs/spirits-host-upgrade.md:189` に入っているので、追加の文書変更は不要。
4. **手順書 10 の正式結果の出力先が `/tmp` で、一次結果の保存規則と食い違う**。`docs/spirits-host-upgrade.md:447` の例は `--out /tmp/compat/final/result.json`。一方タスク 4.2 の記録は「正式の結果も同じ `evidence/` に `final-result.json` として並べ、手順書 9.2 の「実測の記録」から両パスを辿れるようにする」とし、タスク 10.4 の完了確認は「一次と正式の 2 つの結果 JSON のパスが手順書の記録に並んでいること」を要求する。`/tmp` に書くと再起動で消え、10.4 の確認を満たせない。
   推奨: 手順書 10 の例を `--out openspec/changes/<change>/evidence/final-result.json` (リポジトリ内の永続パス) に改め、`/tmp` 版は「一時に試す場合」として分ける。

## 提案 (修正すると良いでしょう) — 3 件

1. **5.3 の予備 run (`session=host180-a832e97c`) は「tmux 検証の隔離と証拠」の証拠にならない**。tasks.md に「このときは実終了コードをファイルへ書いていない (`check` は `clean`)」とある通り、ADDED 要件が要求する「`run` の実終了コード (正常終了 0、timeout 124、残留 1)」を欠く。証拠として並んでいる 7 run (b〜h) は `run` 実終了コード 0 と `check clean`、`--port` 予約、`ss -ltn` で予約ポート 8932〜8938 の非 listen を揃えており、要件自体は満たす。
   推奨: 予備 run の行に「実終了コード未取得のため証拠に数えない」と一文足す (run の名前を残したまま非証拠を明示するだけで、実測のやり直しは不要)。
2. **`host-upgrade`「tmux 検証」の規範強度のラベルが 1 箇所動く**。本仕様側は pane を終わらせるコマンドの文が `(MUST NOT)` になっており (誤記)、差分仕様は `(MUST)` に直している。意味の変わらない修正だが、archive 時の同期で規範ラベルが変わることを意図的な変更として残す。
   推奨: archive 時の同期サマリ (または tasks.md の 9.1 の記録) に「`/quit` 併記の文の `(MUST NOT)` 誤記を `(MUST)` に修正した」を一行追記する。
3. **手順書 7b の起動引数照合で測った host 実行ファイルの実体 SHA を 1 箇所に揃える**。6.1 は `72aa83c6…`、実測の記録 (`docs/spirits-host-upgrade.md:585` 付近) も `72aa83c6fbfb1ff3…` を持つが、照合節の側は sha の省略形で行っており、6.3 の「検証用ビルドの `spirits update` で本番実体に差し替わった事故」の再発検査がやりにくい。
   推奨: 手順書 7b の照合の節に「照合に使う host 実体の SHA256 (完全値) と `--version` の値を 1 行書いてから測る」を手順として足す。

## 実装と成果物の対応 (要件実装マッピング)

| 要件 (差分) | 実装 | 用例 / 実測 |
| --- | --- | --- |
| MODIFIED `既定経路の agent dir` (14 シナリオ) | `packages/spirits/src/managed-pi/agent-dir-arg.ts:132` `resolveLaunchAgentDir` (規則 1〜11 をモジュール冒頭に列挙)、`bin/bootstrap.ts:239` は `planLauncherArgs` 経由の列を渡す (先頭の `--` のみ除去)、`bin/bootstrap.ts:85` `hostArgs` は不変 | `test/managed-pi-agent-dir-arg.test.ts` の 12 test (11 パターン + 旧 `PI_CODING_AGENT_DIR` を読まない)、`test/managed-pi-bootstrap.test.ts:181/192/211`、`test/managed-pi-default-route.test.ts:321/356`、実測 5.2 の 9 パターン (host の `sessions` 作成位置と spirits の退避先が一致、test との食い違い 0 件) |
| MODIFIED `初回起動前の agent dir バックアップ` (8 シナリオ) | `packages/spirits/src/managed-pi/agent-backup.ts:148` `agentDirEntity` を記録キー・存在判定・`copyEntry` のコピー元に共用 (`default-route.ts:214` で値なし指定は呼び出し自体を省略) | `test/managed-pi-agent-backup.test.ts:312/356`、`test/managed-pi-default-route.test.ts:333/393/408`、実測 5.2 の (h) 値なしで `backups` 増 0・キー 0 件 |
| MODIFIED `managed 起動のパス指定引数の制限` (6 シナリオ) | `packages/spirits/src/managed-pi/agent-dir.ts:88` `GUARDED_OPTIONS` に `AGENT_DIR_ARG` を 1 項目追加 (`constants.ts:804`)。`guardedLaunchOptions` は不作成 (`rg` 0 件)、`assertManagedLaunchArgs` の signature・走査規則は不変 | `test/managed-pi-agent-dir.test.ts:200/221/246` (`=` 形式・`--` より後ろ・固定 dir 自身を含む 5 通り / 案内文 / 既存 4 語の文言不変)、実測 6.3 の `managed-pi --agent-dir` 拒否 (exit 1、dir 未作成) |
| MODIFIED `tmux 検証` (4 シナリオ) | `scripts/tmux-verify.sh` は `run --port` でポートを予約しセッション記録へ `PORT=` を保存 (196 行)、`check` は `--session` / `--prune` のみ受信 (810 行〜) で `check_port` が記録の値を検査 (370 行)。仕様側を実装契約へ直したもの | 手順 `docs/spirits-host-upgrade.md:202-224`、実測 5.3〜5.9 (7 run すべて `/quit` 終了・`run` 実終了コード 0・`check clean`・予約ポート非 listen)、5.4〜5.6 の描画観測 (`/spirits-clear` / `tsrepl` / role 一覧と badge / TODO 折りたたみ CSI-u) |
| ADDED `tmux 検証の隔離と証拠` (2 シナリオ) | 同じ隔離ソケット (`TMUX_TMPDIR=<iso>/tmux`) と `SPIRITS_VERIFY_STATE_DIR` を runner・pane 操作 (`tmux -S <iso>/tmux/tmux-$(id -u)/default`)・`check` で使う手順、`env -i` で `$TMUX` を断つ起動、`run` 実終了コード + `check` 出力を証拠とする規則 | `docs/spirits-host-upgrade.md:199-224`(手順)と 611-635(実測)、`scripts/tmux-verify.test.sh` 125 passed / 0 failed |

## 設計の遵守 (D1〜D9)

| 決定 | 判定 | 根拠 |
| --- | --- | --- |
| D1 対象版を 1.8.0 に固定し 1.7.0 を踏まない | 準拠 | `constants.ts` `PINNED_PI.version = 1.8.0`、型の pin 1.8.0、中間版の実測なし |
| D2 `--agent-dir` は managed-pi 層で再現 (`env-defaults.ts` を拡張しない) | 準拠 | `src/env-defaults.ts` は diff 外。`agent-dir-arg.ts` は `managed-pi` 層。host の `applyAgentDirArg` は import していない |
| D3 引数を書き換えず、解決値はバックアップと案内のみ / 子環境に注入しない | 準拠 | `default-route.ts:185-233` で `childAgentDir`(spawn/env) と `selection.agentDir`(backup/案内) を分離。用例 (iv) `the child environment keeps the launcher's agent directory` |
| D4 隔離経路は無条件拒否、一覧は `agent-dir.ts` に据え置き | 準拠 | `GUARDED_OPTIONS` は `agent-dir.ts` のみ、`guardedLaunchOptions` 0 件、既存 4 語の案内文不変の用例あり |
| D5 手順書 7b に起動引数照合の節、基準は 1.6.0 の実測 | 準拠 | `docs/spirits-host-upgrade.md:323` の節 (1.8.0 42 語 / 1.6.0 41 語の一覧、追加 1・削除 0・表記変更 3、判定表、照合漏れ 0 / 反映漏れ 0) |
| D6 overlay `1.8.0-spirits.1`、SHA256 は照合済み配布物から実測 | 準拠 | overlay sha `ed810c83…3fbd` を `readAndCreateOverlay` の実関数で生成後に pin。`evidence/primary-result.json` の overlay 値と一致 |
| D7 承認済み基点からの専用 worktree、主ツリーの drift に触れない | 準拠 | worktree `spirits-host180` @ 基点 `06abb9ee6`、主ツリーの `bun.lock` drift は diff 外 (worktree の lock 移動は host pin 8 件 + `minimatch`/`cross-spawn`/`@google/genai`/`@aws-sdk/credential-provider-node` のみ、それ以外 0 件) |
| D8 互換性マトリクスに新しい観測を増やさない | 準拠 | `scripts/managed-pi-compat/data.ts` の変更はコメント追加のみ、`fixtures/redacted-agent/models.json` は既存観測 `auth read compatibility` の fixture データ。新しい目的行・観測名は 0 件 |
| D9 python3 / network を要する検証は受領まで合格にしない | 準拠 | 7.1 の self-update smoke (exit 0) と 8.2(b) の install 97/0・tmux-verify 125/0 を実行・記録済み。host 版 `1.8.0` の実出力は smoke と独立の隔離一式で別に取っている |

コードパターン: 新設 2 ファイルは既存の managed-pi 層の書式 (Tab、モジュール冒頭の意図コメント、`import type`、パラメータプロパティ・enum なしの strip-only TS) と一致。固定値は `constants.ts` (`AGENT_DIR_ARG` を解決規則と `GUARDED_OPTIONS` で共用) に集約され、語のリテラル直書きは無い。`docs/architecture/convention-registry.md` と baseline の変更は不要で (`test/architecture-conventions.test.ts` が層帰属と重複基数の両方を証明)、`bun test` で確認済み。

## ガバナンス注記

- タスク 7.1 と 8.2(b) は AGENTS.md の「python を実行しない」の例外として利用者の明示許可を受けて実行しており、その旨が両タスク行と `docs/spirits-host-upgrade.md:700` に記録されている。記録どおりの例外で、未申告の実行は無い。
- 本検証では tmux の session / server を kill していない (既存 pane の観測もしていない)。

## 最終評価

**4 個の重大な問題が見つかりました。アーカイブする前に修正してください。**

重大はすべてタスクの残りで、うち 2 件 (10.2・8.2) は実作業と実測が同じ行に揃っているため記録とチェックボックスの更新で、2 件 (10.3・10.4) は承認済み commit `e6fae03dc…` からの正式な再測定とその記録が必要です。10.3 の正式結果 JSON (`targetCommit` と `runnerProvenance.commit` が `e6fae03dc…`、`runnerProvenance.clean` が真) が揃うまで、この変更は完了扱いにも archive もできません (tasks.md の Workflow follow-up および `docs/spirits-host-upgrade.md` 手順 10 と一致)。

警告 4 件 (4.2/4.4 の記録と証拠 JSON の食い違い、主ツリーと worktree の二重コピー、実 HOME の残骸の処分判断、手順書 10 の正式結果出力先)、提案 3 件。スキップしたチェックはありません。
