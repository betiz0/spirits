# 検証レポート: fix-scope-detection-and-reap

検証日: 2026-12-10 / ホスト: Ubuntu コンテナ (tmux 3.6・systemd 259・`/run/user/1000/bus` あり = **scope 経路が観測できる systemd ホスト条件**)

## サマリー

| 観点 | 状態 |
|------|------|
| 完全性 | 7/7 タスク完了 (残 0)、MODIFIED 要件 1 件を全節で実装確認 |
| 正確性 | 1/1 MODIFIED 要件をコードでカバー。シナリオ 4 件は 3 件直接カバー + 1 件 (遅着 scope) は実装で充足・テストは間接カバー |
| 一貫性 | design Decision 1〜5 に準拠、逸脱なし。コードパターンも既存脚本と整合 |

削除 (REMOVED) 0 件・改名 (RENAMED) 0 件。差分は MODIFIED 1 件のみ。

## 検証した実装

### A-1: scope 検出を環境推測から観測へ (`scripts/tmux-verify.sh`)

仕様の各節と実装の対応:

| 仕様 Δ の節 | 実装 |
|---|---|
| 実際の cgroup を観して判定 (SHALL) | `scripts/tmux-verify.sh:581-590` — `/proc/$PANE_PID/cgroup` を 1 度読み、`*/tmux-spawn-*.scope` かつ `scope_is_pane_specific` を通れば `SCOPE_UNIT` |
| 環境推測で判定してはならない (MUST NOT) | `systemd_user_manager_present()` と `command -v systemd-run` / `$XDG_RUNTIME_DIR` socket 判定を削除。`XDG_RUNTIME_DIR` の残存利用は `STATE_DIR_BASE` (:41) のみで scope と無関係 |
| 観測はゲート開閉後 1 回 (SHALL) | `exec 4>"$FIFO_PATH"` (:579) の成功が観測点。その後の読みは 1 回きり |
| 記録への確定は検証コマンド起動前 (SHALL) | 記録 1 件目 :576 → open :579 → 読み :581-590 → 記録 2 件目 :591 → `go` :599 |
| 回収経路は記録の scope 欄基準 (SHALL) | `recover()` :388-403 が記録から読んだ `SCOPE_UNIT`/`CGROUP_PATH` で分岐。`/proc` から再導出しない |
| scope 無ければ空のままセッション ID フォールバック (SHALL) | `SCOPE_UNIT=` :574、`recover()` の else 節 :400-402 |
| 数秒単位の scope 待ちブロックなし (MUST NOT) | ポーリングループと `SCOPE_WAIT_SECONDS` を削除 (リポジトリ全体 grep で参照残なし) |

EPIPE 経路 (`scripts/tmux-verify.sh:593-601`, `:608-609`) は design の Risks 記載どおり、`trap 'gate_open=0' PIPE` と `|| gate_open=0` の両方で待機ループを飛び、`recover` → `finalize_record` → 既存の終了コード分類を通る。`cmd_gate` (:900-911) は無変更。

### A-2: kill_scope の終了判定 (`scripts/tmux-verify.sh:286-298`)

`[[ -s ... ]]` を `procs=$(cat ... 2>/dev/null) || procs=` の内容判定へ置き換え、空または読めなければループ終了。`local attempt procs` 追加。`systemctl` を先に試す順序・`REAP_WAIT_SECONDS`・`scope_is_pane_specific`・残存報告の形式はいずれも無変更 (Decision 4 のとおり)。

### A-4: テスト (`scripts/tmux-verify.test.sh`)

- オラクルヘルパ `pane_cgroup_path` / `pane_scope_unit` (:237-259) は `scope_is_pane_specific` と同じ除外条件 (tmux サーバ PID・ランナー PID) と同じ読み取り失敗扱いを使い、判定基準が実装と一致している。
- `case_scope_detection_matches_observed_cgroup` (:588-638) が旧環境強制ケースを置換。敵対的な `XDG_RUNTIME_DIR` を保ちつつ記録とオラクルの `SCOPE_UNIT`・`CGROUP_PATH` 両方の一致を主張。
- `case_systemctl_failure_still_reaps` (:642-710) は exit 1 する `systemctl` shim と二段階 timeout (kill-session 無し・exit 124) で `kill_scope` 到達を主張。
- `force_session_path` の順序競合 (d-verify1 C-2) は 3 ケースすべてがペインコマンドが書くマーカーの後に置かれた (:486-, :515-, :783-)。既存の `case_setsid_escapee_reported` (:539-) と `case_held_temp_kept` (:863-) は元からマーカー待ちで競合なし。

## 実測 (このホスト)

| コマンド | 結果 |
|---|---|
| `bash scripts/tmux-verify.test.sh` × 3 | **144 passed / 0 failed**・exit 0 (skip 0 件) |
| `bash scripts/test-clean-env.sh tmux-verify` × 2 | 1 回目 **143 passed / 1 failed**、2 回目 **144 passed / 0 failed**・suite_exit 0 |
| `openspec validate fix-scope-detection-and-reap --strict` | `変更 'fix-scope-detection-and-reap は有効です`・exit 0 |
| `bun run check` | biome 32 files / `tsc -p tsconfig.scripts.json` / `packages/spirits` の `tsc --noEmit`、報告 0 件・exit 0 |

skip 0 件は scope 経路が実際に通った証拠になる。`case_systemctl_failure_still_reaps` の `the scope still holds a pid before recovery` と `the failing systemctl was called` が両方 `ok` で、`SCOPE_UNIT` が非空・`kill_scope` に到達・残留報告なし・exit 124 を確認した。tasks.md に記録された systemd ホストの数値 (144/0) と一致する。

シナリオ網羅:

- 「ランナーの環境推測と実観測が食い違う」= 直接カバー (敵対的 `XDG_RUNTIME_DIR` + オラクル一致)。tasks.md の区別測定で旧実装 dcd8f8a2d がこのケースで fail することを記録済み。
- 「systemd のユーザマネージャが有る環境」= このホストで直接カバー (scope 非空・回収が scope 経由)。
- 「systemd のユーザマネージャが無い環境」= マネージャ無しのホストではオラクルの期待値が空に縮退してカバーされる。このホストでは該当しない (Host 依存で、実装の欠陥ではない)。
- 「観測後に専用 scope が現れる (遅着 scope)」= 実装は Decision 2 (再観測なし) で充足。テストは `case_timeout_with_residue` (:783-) が記録の `SCOPE_UNIT` を空書き換えした後に残留を主張することで、待機ループ中の再観測 absence を間接的に固定している (書き換えが再観測で復活すれば escapee が scope 経由で回収され exit 124 になる)。

## 重大

なし。

## 警告

なし。

## 提案

1. **EPIPE 経路の回帰テストを追加する** — `scripts/tmux-verify.sh:593-601` の「`go` 書き込み失敗でも `recover` を経て終わる」挙動は tasks.md 1.1 が `/tmp` の書き換えコピーでの手動実測 (開封待ち中に `tmux kill-session` → exit 0) で埋めているが、suite はカバーしない。ペインが FIFO を開いた後に `go` を読まず死ぬ状態を作れる方法が見つかったら、`case_*` として固定すると、`trap 'gate_open=0' PIPE` を外した回帰を検出できる。

2. **task 3.1 の gate 記録に wall-clock flake の観測を添える** — 今回 `bash scripts/test-clean-env.sh tmux-verify` の 1 回目が `143 passed, 1 failed`、以降の 4 回 (clean-env 1 + 直走 3) が `144 passed / 0 failed` だった。失敗行は取りこぼしており特定できていないが、`kill-session-during-wait` (`scripts/tmux-verify.test.sh:767-781`, 境界 0..2000 ms) は過去にも壁時計境界で稀に落ちると記録されている。再現条件として「1 回に 1 件の失敗を観測、5 回中 1 回」と 1 行残しておくと、次に同じ数字が出たときの判断が速くなる。

3. **仕様 Δ の MUST NOT に FIFO open の扱いを 1 文足す** — `specs/verification-harness/spec.md` の「scope 検出は、run が数秒単位で scope の出現を待ってブロックしてはならない」は scope の出現待ちを禁じているが、`scripts/tmux-verify.sh:579` の `exec 4>"$FIFO_PATH"` はペインが開かない場合 indefinitely にブロックしうる。design Decision 3 が「HEAD の `go` 書き込みと同じ既存分類」と明示しており実装は仕様違反ではないが、AR hive 側にはその旨がない。アーカイブ時の本仕様同期時に「ゲート_HANDSHAKE の待ちは scope 検出の一部ではない」と 1 文入れておくと誤読を避けられる。

## 最終評価

重大な問題や警告はありません。検討すべき提案が 3 件あります。スキップしたチェックはありません (完全性・正確性・一貫性の全チェックを実行し、いずれも対象外になる条件に該当しなかった)。**アーカイブの準備ができました (改善点の指摘あり)。**

補足 (アーカイブ前に確認しておくこと): 本変更は MODIFIED のみなので、アーカイブ時は `openspec/specs/verification-harness/spec.md:118` の「ペイン専用 scope の検出」要件を位置のまま置換し、その後に `openspec validate --strict` を実行する (tasks.md の Workflow follow-up に記載どおり)。`docs/spirits-host-upgrade.md:411` の更新と `:716` の注記は反映済みで、§12 の本文を据え置いたのは利用者の明示選択どおりです。