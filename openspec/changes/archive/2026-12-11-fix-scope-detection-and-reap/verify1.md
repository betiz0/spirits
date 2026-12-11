# 検証レポート: fix-scope-detection-and-reap

検証対象: OpenSpec 変更 `fix-scope-detection-and-reap` (schema: spec-driven)。
実装は作業ツリーの未コミット差分 3 ファイル (`scripts/tmux-verify.sh` +46/-54、`scripts/tmux-verify.test.sh` +151/-27、`docs/spirits-host-upgrade.md` +2/-1)。全計画作成物 (proposal / specs / design / tasks) を全文読み、実装差分と照合したうえで、タスクが挙げる検証コマンドをこのホストで独立に再実行した。

## 検証レポート: fix-scope-detection-and-reap

### サマリー
| 観点         | 状態             |
|--------------|------------------|
| 完全性       | 6/6 タスク完了 (残 0)、MODIFIED 要件 1 件 (追跡設定あり・追跡不能ファイルなし) |
| 正確性       | 1/1 MODIFIED 要件を実装にマッピング、シナリオ 3/3 カバー。削除 0 件・改名 0 件 (該当なし) |
| 一貫性       | 準拠 (設計決定 5/5 遵守、コードパターンの逸脱なし) |

未検証のチェック: なし。対象外: REMOVED/RENAMED 要件のチェック (差分に ADDED/MODIFIED 以外の要件がないため)、設計アーティファクト欠落による未検証 (design.md は存在し全文確認した)。

### 測定条件 (この検証での実測)

- ホスト: このコンテナは検証時点では tmux 3.6 + 稼働中の systemd ユーザマネージャを持つ (`/run/user/1000/bus` あり、`systemctl --user is-system-running` = running、`systemd-run`/`systemctl`/`strace` あり)。`tmux new-session -d 'sleep 20'` の probe で pane の cgroup が `/user.slice/user-1000.slice/user@1000.service/tmux-spawn-<uuid>.scope` になることを確認した。つまり tasks.md が記録する「systemd ホスト」と同じ区分で、**scope 経路 (SCOPE_UNIT 非空・kill_scope・systemctl shim) が実際に通る**。tasks.md の spirits-sandbox (マネージャ無し・tmux 3.5a) 記録より強い証拠をこのホストで直接得られた。
- `bash scripts/tmux-verify.test.sh` → **144 passed / 0 failed**、skip 0 件、exit 0 (3 回実行)。2 回目は `kill-session-during-wait: recovery is quick during the wait (expected 0..2000, got -296)` で 143/1 になったが、負の経過時間は壁時計が後戻りしたことの記録であり (このケースは本差分で無変更、`timedatectl` は同期済み・コンテナ内 NTP サービス無し)、1 回目と 3 回目は 144/0。スコープ関連ケースはすべて ok:
  - `scope-detection-observed` (9 件): 敵対的な `XDG_RUNTIME_DIR` (空ディレクトリ) のまま、記録の `CGROUP_PATH`/`SCOPE_UNIT` が pane の実 cgroup の oracle と一致。stage1 通知 1500..3500ms、kill-session 後 exit 0・pane と子が死んだことも確認。
  - `systemctl-failure` (10 件): 失敗 systemctl shim のマーカが立ち (kill_scope に到達)、回収前 scope に生存 PID あり、two-stage timeout で **exit 124**、`procs-remain`/`reason=scope-pane` の残留報告なし、子と pane は死んでいる。skip は出ていない (scope 経路が通るため)。
- `bash scripts/test-clean-env.sh tmux-verify` → **suite_exit 0**、`scrubbed 10 spirits/pi variable(s)`、summary 行 **`144 passed, 0 failed`** (`M failed` = 0)、最終行 `ok - all suites passed with no spirits or pi variables in the environment`。skip 0 件。この実行でも scope 経路の 19 アサーションすべて ok。
- `openspec validate fix-scope-detection-and-reap --strict` → exit 0、出力 `変更 'fix-scope-detection-and-reap' は有効です` (tasks.md 3.2 の記録と一致)。
- `bun run check` → biome `Checked 32 files ... No fixes applied`、両 tsc とも報告 **0 件**・exit 0 (tasks.md 3.3 の記録と一致)。`packages/spirits` は本変更で無変更 (git status で 3 ファイルのみ確認) なので `bun test` は本検証では実行していない (タスクも要求していない)。

### 完全性

**タスクの完了**: `taskTrackingConfigured: true`、`progress` 6/6・`remaining` 0、`unavailableTrackingFiles` なし。各タスクは検証ノートを具体的に持つ (ホスト条件・skip の非合格・3 実装比較の失敗行つき)。ノートの主張は上記の独立再実行で裏付けられた (特に 1.1/2.1/2.2/3.1 はこのホストで scope 経路込みで再現)。

**仕様範囲**: 仕様差分 `specs/verification-harness/spec.md` は可読。MODIFIED 要件 1 件 (「ペイン専用 scope の検出」) とシナリオ 3 件。ADDED/REMOVED/RENAMED は無いので、REMOVED の「実装残存」チェックと RENAMED の基準要件チェックは対象外 (該当要件なし)。MODIFIED 要件の全 7 条項を実装にマッピングした (次節)。本仕様 `openspec/specs/verification-harness/spec.md:118` の旧要件 (環境推測) は差分で位置のまま置換される形になっており、follow-up の同期手順 (MODIFIED のみ・位置置換) と整合。

### 正確性

**要件実装マッピング** (MODIFIED「ペイン専用 scope の検出」の条項ごと、行番号は現在の作業ツリー):

1. 「実際の cgroup の観測で判定 (SHALL)」→ `cmd_run` が `/proc/$PANE_PID/cgroup` を 1 度読む (`scripts/tmux-verify.sh:581`)。
2. 「環境からの推測では判定してはならない (MUST NOT)」→ `systemd_user_manager_present()` とその呼出を削除。スクリプト内に環境推測の残留なし (`SCOPE_WAIT_SECONDS` も削除、grep で参照残留なし。テストの歴史的コメントと docs は意図された記述)。
3.「起動ゲート開封後に 1 回 (SHALL)」→ 書き込み fd のブロッキング open `exec 4>"$FIFO_PATH"` (`tmux-verify.sh:579`) がゲート側 `cmd_gate` の読み書き両用 open (`exec 3<>`、無変更) で解除された後に一読。ポーリングループなし。
4. 「記録への確定は検証コマンドの起動より前 (SHALL)」→ scope 欄を確定する 2 件目の `write_record` (`tmux-verify.sh:591`) が `go` 書き込み (`tmux-verify.sh:599`) の前。1 件目は open の前 (`tmux-verify.sh:576`) で、open 待ち中の SIGKILL でも記録が残る (既存「検証実行の記録」要件を満たす、design Q-1)。
5. 「回収の経路は記録の scope 欄基づき (SHALL)」→ `recover`/`check_record` は記録の `SCOPE_UNIT`/`CGROUP_PATH` で分岐 (`tmux-verify.sh:393-403`)。回収時に pane の cgroup を再導出しない (既存の安全性検査 `scope_is_pane_specific`・ディレクトリ存在は温存、task 2.1 の「変えない」リストと一致)。
6. 「scope 非観測なら scope 空のままセッション ID + 開始時刻へ (SHALL)」→ `SCOPE_UNIT` 空のとき `recover_session_members` (`tmux-verify.sh:400-403`)。
7. 「run を数秒ブロックして待ってはならない (MUST NOT)」→ 待機ループ・`SCOPE_WAIT_SECONDS` 削除。FIFO open のブロックはペインが開かない場合の従来分類 (design Decision 3、新しい中止条件なし)。

**シナリオのカバー** (3/3):

- 「ユーザマネージャが無い環境」: タイミング窓 1500..3500ms がポーリング不在を全ホストで主張。マネージャ無しホストでは oracle が空期待に縮退し、tasks.md の spirits-sandbox 記録 (139/0、skip 2 件は非合格扱い) で実施済み。セッション ID 回収経路は `force_session_path` 系ケース (timeout-with-residue 等) で継続カバー。
- 「ユーザマネージャが有る環境」: このホストで直接確認 (上記 `scope-detection-observed` の実 scope 一致・scope 経由回収・exit 0)。
- 「環境推測と実観測が食い違う」: このホストで直接確認 — `XDG_RUNTIME_DIR` を空ディレクトリに保ったまま記録が実観測 scope と一致 (旧実装 dcd8f8a2d がここで fail することは tasks.md に失敗行付きで記録済み)。

### 一貫性

**設計の遵守** (design.md Decision 1〜5、すべて実装・テスト・ドキュメントと整合):

- D1 (観測 + FIFO open 順付け・2 段記録・`scope_is_pane_specific` 再利用・`cmd_gate` 無変更): 実装は (1) 既知項目の記録 → (2) `exec 4>` ブロッキング open → (3) 一読 + 既存除外判定 → (4) 記録再書き込み (原子的 tmp+mv は既存 `write_record`) → (5) 保持 fd への `go` + close (`exec 4>&-`) の順序どおり (`tmux-verify.sh:574-601`)。`cmd_gate` は差分に影響なし。
- D2 (再観測なし・遅着 scope はセッション ID 回収・経路は記録基準): 実行中の cgroup 再読みなし。`recover` は記録基準。
- D3 (新しい中止条件なし): `go` 書き込み失敗は `trap 'gate_open=0' PIPE` + `|| gate_open=0` (`tmux-verify.sh:598-600`) で生存し、待機ループ (`tmux-verify.sh:609`) をスキップして既存の `recover` → 残存報告 → `finalize_record` → 既存終了コード分類へ進む。trap と `||` の両方が必要な点はメモリ記載の FIFO/SIGPIPE 実測 (exit 141 の回避) と一致。
- D4 (kill_scope の内容判定・読取失敗はループ終了): `procs=$(cat ... 2>/dev/null) || procs=` → 非空なら続行・空/読取不可なら break (`tmux-verify.sh:293-294`)、`local procs` 追加。`systemctl` 先行・`REAP_WAIT_SECONDS`・残存報告形式は不変。既知の制約 (成功後の読取不能時の報告取りこぼし) は design に明記どおり未変更。
- D5 (oracle テスト + 実測条件 + systemctl 失敗ケースの二段階 timeout + skip 非合格): テストは記述どおり (環境強制ケースの差し替え、敵対的 `XDG_RUNTIME_DIR` 維持、kill-session 無しの timeout 回収、マーカによる到達証拠、`assert_dead` は後始末確認への格下げコメント、テスト冒頭のMeasurement condition 段落と `force_session_path` の競合しない不変条件の明記)。

**コードパターンの一貫性**: 新規ヘルパ `pane_cgroup_path`/`pane_scope_unit` はファイル既存のスタイル (local 宣言・コメント・命名) を遵循。実装側もタブ・コメントブロック・命名規約を維持。逸脱なし。

**ドキュメント (Workflow follow-up)**: proposal は docs 是正をコードスコープ外として follow-up に回し、follow-up は利用者の選択で apply 時反映を記録。差分は follow-up の記述と一致 — §8 は「変数を残す理由」を scope 経路の通過 (観測・記録・scope 経由回収) に差し替え、旧「scope 待ち満走」の因果と秒数を削除、現行の順序と `SCOPE_WAIT_SECONDS` 削除を 1 文で明記 (`docs/spirits-host-upgrade.md:411`)。§12 は本文を書き換えず 1 行の注記を追加 (`docs/spirits-host-upgrade.md:716`)。

### 優先度別の問題

1. **重大** (アーカイブ前に修正する必要があります): なし。

2. **警告** (修正する必要があります): なし。

3. **提案** (修正すると良いでしょう):
   - **oracle ケースの順序仮定が未測定ホスト組み合わせで誤 fail しうる** — `case_scope_detection_matches_observed_cgroup` (`scripts/tmux-verify.test.sh:567`) は、記録 (ゲート開封時の一読) と、約 2 秒後の oracle 読みを比較する。マネージャ有 + tmux 3.5 系 (parent 側・並行移動) のホストでは、開封時の記録は通常空のままだが、約 2 秒後の oracle 読み時点ではスコープはすでに tmux によって作られており、両者は一致しない (design Decision 2 は遅着 scope を安全方向のセッション ID 回収へのフォールバックとして追跡しない)。実測ホスト (3.6 系 + マネージャ有、3.5a + マネージャ無し) はどちらも該当しないため現状の合否には影響しない。該当ホストが出回る見込みなら、ケースのコメントにこの限界を明記するか、「記録が空で oracle が scope を見る」組合せを許容する判断をテストに入れることを検討してください。
   - **`kill-session-during-wait` の壁時計境界 (本変更無関・既存)** — 3 回実行のうち 1 回、経過時間 -296ms で境界外 (負値は壁時計の後戻り。このケースは本差分で無変更、再実行は合格)。`docs/spirits-host-upgrade.md` §12 にも同一ケースの境界 flake (2067ms) の前例がある。将来の安定化として、`date` の代わりに単調な時計 (例: `/proc/uptime`) で測ることを検討してください。本変更のアーカイブの前提ではありません。

### 最終評価

重大な問題や警告はありません。検討すべき提案が 2 件あります。アーカイブの準備ができました（改善点の指摘あり）。

補足: 実装は未コミット (作業ツリー差分 3 ファイル + 未追跡の変更ディレクトリ)。アーカイブ時の本仕様同期 (MODIFIED 要件の位置置換 + `openspec validate --strict`) は follow-up に記載どおり未実施で、これは利用者の依頼に基づく意図的な保留です。