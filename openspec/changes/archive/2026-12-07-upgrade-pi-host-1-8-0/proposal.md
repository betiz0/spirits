# Proposal

## Why

spirits は公式 Pi `1.6.0` に固定しているが、上流は `1.7.0` (2026-11-27) と `1.8.0` (2026-12-03、現行の最新安定版) を公開しており、`1.8.0` は公式 Linux x64 配布物とリリースの `SHA256SUMS`、`@earendil-works/pi-coding-agent` / `@earendil-works/pi-tui` の型パッケージが揃い、公開から 48 時間の待機門も過ぎている (2026-12-06 実測で約 83 時間)。固定版を上げないと、利用者は spirits 経由では 1.7.x / 1.8.x の修正 (読み込んだ skill 全体の常駐メモリの解消、`modifyOtherKeys` / Kitty CSI-u 端末でのダイアログのシフト文字入力、`--session-dir` を使わない session の保存先の修正、多数の provider エラーの再試行) に届かない。

同時に、`1.7.0` が追加した起動引数 `--agent-dir <dir>` が spirits の保存先の決め方と食い違う。host はこの語を「後から環境変数を上書きする」形で適用する (`v1.6.0` の `cli/args.ts` には無く、`v1.7.0` と `v1.8.0` に在ることを実測)。ところが spirits は agent dir を環境変数と home からのみ決めており、隔離経路の引数ガード (`--session`、`--fork`、`--session-dir`、`--export`) にも入っていない。そのまま `1.8.0` へ上げると、隔離経路は隔離 agent dir の外を指す起動を拒否できず、既定経路は host が実際に使うのと違うディレクトリを初回バックアップとしてコピーし、そのまま実行済みとして記録する。

## What Changes

- 固定ホストを Pi `1.6.0` から `1.8.0` へ上げる (`packages/spirits` の devDependencies を完全一致、`PINNED_PI` の版・artifact SHA256・overlay 版・overlay SHA256)。対象版は本変更で `1.8.0` に固定し、実測中に新しい stable が出ても対象を変えない。
- `docs/spirits-host-upgrade.md` の手順を実行順に通す: 候補の門の確認 → 型の pin と型検査 → 公式 tarball の取得と `SHA256SUMS` 照合 → overlay SHA256 の実測と `PINNED_PI` の更新 → bundle と manifest の再生成 → 公式モードの互換性実測 (一次) → ビルドした起動役の tmux 対話検証 → host の `--help` と起動役が予約する語の照合 → `bun run check` と `bun test` → 文書の記録値の更新 → 利用者が承認した commit からの正式な再測定。
- **BREAKING**(隔離経路の起動引数): `spirits managed-pi --agent-dir <dir>` を spawn 前に拒否する。`1.6.0` にはこの語自体が無く今は起きていないが、`1.8.0` へ無対策で上げると引数がそのまま host に渡り、host が `SPIRITS_CODING_AGENT_DIR` を上書きして隔離 agent dir の外の設定・認証・session を使ってしまう。拒否メッセージは固定の隔離 agent dir と安全な開始手順を示す。
- 既定経路は `--agent-dir` を書き換えずに通し、**専用 Pi に渡す引数列** (起動役が自分の先頭で受け取る `--` を除いたうしろの列) から agent dir を host の解決規則と同じ規則で解決する: `--agent-dir` が環境変数に勝ち、複数のときは最後が勝つ、その列の最初の `--` で走査を止める、`~` と `~/...` を展開し `file://` をパスへ変換し絶対パスにする。値を伴わない指定と `--agent-dir=<dir>` は読まない。`SPIRITS_CODING_AGENT_DIR` の値も host が読るときと同じ展開をする (`~` と `~/...` を home に展開、`file://` をパスへ変換。host の `getAgentDir()` は相対を絶対化しないので、環境変数側は絶対化しない)。初回起動前の agent dir バックアップと失敗時の案内は、その「host が実際に使うディレクトリ」を対象にし、バックアップ元のコピー先ルートは実行済み記録のキーと同じ実体にする (選択先が symlink ならその実体)。解決した値を子プロセスの環境には先行注入しない。
- 本変更では host の `--help` が並べる**起動引数**を前回の固定版 `1.6.0` の記録 (手順書の実測値) と突き合わせ、保存先・identity・起動役が先に分類する語に関わる追加・削除・変更を一覧化して手順書に記録する。照合漏れ (新版で増えた語を判定表に入れていない) と反映漏れ (変更要否が要なのに解決規則・引数ガード・語表を変えていない) を別の判定として分ける。**これは本変更の実測と記録であり、次回の bump へ適用する恒久の契約は `host-upgrade` 仕様へ追加しない** (利用者の判断 Q-3)。
- `1.8.0` が連れてくる推移依存を対象版の宣言どおり採用し (`@earendil-works/pi-schema` が host 直下の依存へ、`@google/genai` 2.32.0 → 3.6.1、`minimatch` 11.0.3 → 11.0.9、`cross-spawn` 7.0.6 → 7.1.2 など)、spirits 側にラッパーや互換層を追加しない。差分と利用者に見える上流の挙動変更を記録する。導入後の容量と導入時間は前回と同じ測定範囲で実測して記録・報告するが、**採用の条件にはしない** (利用者の判断 Q-1)。
- 対象外: spirits のリリース発行 (自己更新の検証は手順書どおり行うが公開はしない)、新 host API (`pi.appendUsage()`、MCP `2026-07-28`、decision model など) の採用、host の program resume (OSC 7577) の実装、`managed-pi-compatibility` の観測項目の追加。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `managed-pi`:
  - 「既定経路の agent dir」に `--agent-dir` の優先と host と同じ解決規則を加える (専用 Pi に渡す引数列で読み、環境変数より勝ち、その列の最初の `--` で走査を止め、`~` と `file://` を展開し、値なしと `=` 形式は読まない。環境変数の値も同じ規則で展開する)。
  - 「初回起動前の agent dir バックアップ」の対象を「host が実際に使う agent dir」に確定し、コピーするルートと実行済み記録のキーを同じ実体にする (`--agent-dir` 指定時はそのディレクトリの realpath)。実行済みの記録が agent dir ごとなのは既存の実装どおり。
  - 「managed 起動のパス指定引数の制限」の拒否語に `--agent-dir` を加える (隔離経路だけ)。
- `host-upgrade`: 「tmux 検証」の本体が「ポートを予約して `run` と `check` の両方に渡す」という実装不能な契約になっていたのを直し、検査するポートを `run --port` のセッション記録から読む形へ改める。同じ隔離 tmux サーバーと検証ランナーの状態置き場を runner・pane 操作・回収確認で使うことと、`run` の実終了コードを証拠に残すことは、新設の「tmux 検証の隔離と証拠」へ分ける。他の 5 要件は変更しない。

`host-upgrade` は tmux 検証の契約のみ変更する。起動引数の照合は本変更の実測と手順書の記録にとどめ、恒久の契約は追加しない (利用者の判断 Q-3。次回の bump で仕様化するかは別の判断として残す)。`managed-pi` の「既定経路の引数透過」も変更しない。あの要件の語一覧は「を含む」で開いており、「引数を `--` なしでそのまま受け付け、専用 Pi へ渡す」が書き換えないことを既に覆うため、新しい振る舞いを足さない (design D3)。`managed-pi-compatibility` も変更しない。`--agent-dir` は起動役の保存先の契約で、RPC 経路から駆動する目的ではない。描画・対話の壊れは既存の互換性マトリクスと tmux 検証で担保する。

## Impact

**ホストの公開面への依存 (使う exports)**

- `@earendil-works/pi-coding-agent` の exports map は `.` と `./rpc-entry`、`@earendil-works/pi-tui` は exports map を持たず `main: dist/index.js` で、`1.6.0` と `1.8.0` の公開 `package.json` が同じことを npm registry で実測した。spirits が読む host 公開名 (`pi-coding-agent` 41 箇所、`pi-tui` 10 箇所) に対する `tsc --noEmit` が `1.8.0` の型で通ることを手順 3 で確認する。
- 共有する schema ライブラリ `typebox` は導入済み lock で `1.3.27`。extension externals (`pi-coding-agent`、`pi-tui`、`typebox`) は変えない。
- 1.6.0 → 1.8.0 の宣言差分として host 直下へ `@earendil-works/pi-schema@1.8.0` が増える (`1.6.0` でも推移的には在った) ほか、`pi-ai` 直下で `@google/genai` が 2.32.0 → 3.6.1、`@aws-sdk/credential-provider-node` が増える。spirits はこれらを import せず、ラッパーも増やさない。
- 破壊的変更のうち spirits が触れる面: `getShellConfig()` の `commandTransport` は Git Bash など Windows の `bash.exe` のみ (spirits は Linux x64 だけを配布)。`SessionManager.open(path)` の sessionDir 変更は rlm が使う `SessionManager.inMemory(cwd)` には乗らないが、**通常の session 経路は `open` を通るので利用者に効く** (実測項目へ移した。タスク 5.10)。
- 利用者に効く上流の挙動変更のうち、**tmux 検証で実測するもの**: `modifyOtherKeys` / Kitty CSI-u 端末でダイアログ・検索・`/tree` のシフト文字 (大文字・`"`・`:`) と Shift+Backspace / Shift+Delete が効くようになる (#12727)、`/model <term>` など初期値の入力欄がカーソル手前に入力される不具合の修正で、打ち込みが初期値の途中に挿さらなくなる (#12676。修正**前**の挙動が観測される場合は後退)、`models.json` の不正が print / JSON / RPC でも diagnostics として出る (#12523)、TODO の折りたたみキー `ctrl+alt+p` が CSI-u で届くこと、`--session-dir` を指定した起動でセッションの置き換え (`/new`・resume・fork) 後も指定先の session dir に書き続けること (`agent-session-runtime.js` が 1.8.0 で `getCustomSessionDir()` を引き回し、1.6.0 は `SessionManager.open(sessionPath, undefined, …)` で既定 dir に落としていた。タスク 5.10)。
- 同上のうち、**本変更の検証手順では観測できない非該当として記録するもの**: terminal が消えたときの後始末と exit 129 (#12317。pane を `/quit` / `C-d` の正常終了で終えるため、端末消失そのものを作らない)、`getShellConfig()` の `commandTransport` 変更 (Windows の Git Bash のみ、spirits は Linux x64 のみ配布)。`SessionManager.open(path)` の sessionDir 変更は利用者に効く実測項目 (上記) へ移し、非該当にしているのは **互換性ランナーの RPC 経路から観測できない**範囲だけである。

**固定値・配布物への影響**

- `packages/spirits/src/constants.ts` の `PINNED_PI`: 版 `1.8.0`、`pi-linux-x64.tar.gz` の SHA256 `acb943e33e71fe6f4db786f869724d3f43fa20dccac5d6b6b7e0d7461831a2f0` (2026-12-06 にリリースの `SHA256SUMS` と、取得した実体のストリームハッシュで一致を確認。サイズ 59,026,468 バイト)、overlay 版 `1.8.0-spirits.1`。overlay SHA256 は照合済み tarball を展開して `overlay.ts` の実関数で生成してから実測する (推定で書かない)。
- `packages/spirits/package.json` の devDependencies と `bun.lock`。本変更の実装・install・正式測定は、利用者に承認してもらった基点 commit から作る**専用の git worktree** で行う (利用者の判断 Q-6)。**現在の作業ツリーの `bun.lock` には本変更と無関係な宣言外 drift (`@aws-sdk/*` と `@smithy/*` の上げ) が既にあるため、触らず、本変更の diff にも持ち込まない。** worktree は基点で clean なので、そこで出る lockfile の移動は本変更の移動だけになる。`bun install --save-exact --ignore-scripts` で導入し、`scripts/check-lockfile-commit.mjs` の報告を見る。
- 生成物: `spirits-managed-pi-manifest.json` の `pi.version` / `pi.artifact.sha256` / `overlay.version` / `overlay.sha256`。検証・導入・互換性ランナーの版観測は同じ `PINNED_PI` を読む。

**影響するコードとテスト**

- `packages/spirits/src/managed-pi/agent-dir-arg.ts` (**新設**、managed-pi 層): 専用 Pi に渡す引数列から host と同じ規則で agent dir を解決する。`env-defaults.ts` の `resolveAgentDir` は拡張しない (利用者の判断 Q-4: host の引数解釈を shared 層へ広げず、`shared` → `managed-pi` の逆向き依存を作らない)。新設ファイルなので `docs/architecture/convention-registry.md` と baseline の更新が要る (タスク 9.6)。
- `packages/spirits/src/managed-pi/agent-dir.ts` (既存の `GUARDED_OPTIONS` へ `--agent-dir` と代替案内を追加する。`HostDescriptor` への移設は行わない — 利用者の判断 Q-5)、`packages/spirits/src/managed-pi/default-route.ts` (解決した agent dir をバックアップと失敗案内に使い、子プロセスへ渡す値は現行どおりにする)、`packages/spirits/src/managed-pi/agent-backup.ts` (コピーするルートを実体へ揃える)。`packages/spirits/src/env-defaults.ts` と `packages/spirits/src/managed-pi/host.ts` は変更しない (語表 `commandWords` を 1.8.0 で変えない場合)。
- `scripts/managed-pi-compat/fixtures/redacted-agent/models.json` (**新設**。互換性ランナーの redacted fixture へ `compat-redacted` の provider 定義を足すもの) と `scripts/managed-pi-compat/data.ts` のコメント。1.8.0 の `getProviderAuthStatus` が保存済みの鍵を provider の解決経由でないと `configured` にしない変更 (上流 #12164) で既存観測 `auth read compatibility` が意味を失ったための修正で、**新しい観測項目でも判定関数でも足場でもない** (design D8)。
- `packages/spirits/test/managed-pi-agent-dir-arg.test.ts` (**新設**、host と同じ入力で同じ結果になることの照合表)、`env-defaults.test.ts`、`managed-pi-default-route.test.ts`、`managed-pi-agent-dir.test.ts`、`managed-pi-launch.test.ts`、`managed-pi-host.test.ts`、`update-routing.test.ts`、`agent-backup` 系。agent dir の解決規則とバックアップ対象の用例を追加する。`extension-degradation.test.ts` は版 bump で動くホスト例外文言の二重管理を単一定数へ寄せる (タスク 3.7、fix-verify-load-sync の d-verify1 W-2)。
- 版と SHA256 を独立した期待値として持つテスト (`managed-pi-fixtures.ts`、`managed-pi-manifest`、`managed-pi-release-assets`、`managed-pi-repair`、`managed-pi-cli`、`managed-pi-compat-env`、`managed-pi-compat-host-version`、`managed-pi-compat-data`、`managed-pi-compat-runner`、`managed-pi-integration`、`managed-pi-overlay`、`managed-pi-host`) を `1.8.0` と新しい SHA256 へ追従させる。アーキテクチャ検査の fixture の版リテラルは検査の証拠ではないため据え置く。
- 文書: `docs/spirits-host-upgrade.md` (手順と実測の記録。手順 6 と 10 の互換性ランナーのコマンド例を、`/tmp` ではなく対象変更ディレクトリの `evidence/` を指す形へ改める — タスク 9.7、fix-verify-load-sync の d-verify1 G-1)、`docs/spirits-design.md`、`docs/spirits-managed-pi.md` (対応表と拒否引数の一覧)、`docs/spirits-default-launch.md`、README 4 言語版が持つ tarball サイズと導入後の容量。`docs/agent-data-compat/`、`docs/spirits-managed-pi-design.md`、`docs/spirits-upstream-issues.md` は 1.6.0 の一次資料として残す。
- 検証環境の制約: `scripts/self-update-smoke.sh` と `scripts/install.test.sh` と `scripts/tmux-verify.sh` の一部は検証用配信元に `python3 -m http.server` を使う。本変更を進めるセッションは python3 を実行できないため、当該手順は実行できる環境での終了コードの受領を完了条件にし、受け取れるまで未実行として残す (design D9)。適用では利用者が python3 実行を明示許可したので、install / tmux-verify suite と自己更新 smoke は当セッションで実行し、終了コード 0 と実行環境の実測をタスク 7.1 と 8.2 に残した (規則は「実行できる環境で走らせて終了コード 0 を取る」で、実行側が当セッションでも外部でも満たす)。tmux の検証 pane は kill せず、pane 内の終了コマンド (`/quit` / `C-d`) で終わらせる。
