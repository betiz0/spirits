# Proposal

## Why

`scripts/tmux-verify.sh` の scope 検出 (直近の dcd8f8a2d が追加) は、systemd のユーザマネージャが在るか否かをランナーの環境 (`systemd-run` が PATH にあるか、`$XDG_RUNTIME_DIR` 配下に socket があるか) から推測している。ところが tmux 3.6 以降、scope はペインの child プロセス内で libsystemd 経由 (`StartTransientUnit`) で直接作られ、`systemd-run` は要らない。制限された `PATH` のランナーが既に起動している tmux サーバへ接続すると、実在する scope を見落としてセッション ID による回収に落ち、scope を経由して回収できたプロセス (setsid で離脱した子を含む) が残存として残る。加えて scope 回収ループの終了判定は `cgroup.procs` のファイルサイズを見ており、cgroupfs はサイズを常に 0 と報告するため、`systemctl --user kill` が失敗すると予備の `cgroup.kill` を一度も試みずに抜ける。「scope にプロセスが残らない状態で完了」という既存要件を実装が満たしていない。

## What Changes

- scope 検出を環境推測から観測へ変える (A-1)。ランナーはまず既知の項目 (ペイン PID・開始時刻・一時パスなど、scope 欄は空) で実行記録を書き (記録 1 件目)、次に起動用 FIFO の書き込み fd を保持するブロッキング open を行い、ゲート開封を確認してからペインの実際の cgroup を一度だけ読む。読み取り結果で記録の scope 欄 (`SCOPE_UNIT`/`CGROUP_PATH`) を確定ため再書き込みし (記録 2 件目・原子的・`go` の前)、保持した fd に `go` を書いて検証コマンドを起動する。開封待ちあいだも記録 1 件目が残るため、ランナーが SIGKILL されても既存の「検証実行の記録」要件 (記録残り・`check` での検出) を満たす。tmux 3.6 以降は専用 scope への child 側移動がペインのコマンド実行前に完了しているため、その読みで確定する。3.5 系は移動が child の exec と並行のため、読み後に現れる scope は追跡せずセッション ID 回収へフォールバックする (実行中の再観測は行わない)。`systemd_user_manager_present()` による推測と 3 秒のブロッキング・ポーリングは外し、使用箇所が無くなる `SCOPE_WAIT_SECONDS` も外す。起動中止の新しい条件は追加しない: ペインが FIFO を開かない従来の起動失敗時の挙動は変えない。
- scope 回収ループの終了判定をファイルサイズから内容の PID の有無へ変える (A-2)。`kill_scope` の `[[ -s ... ]]` 判定だけを置き換える。読み取り失敗は「もはや観測できない」として扱いループを終了する。ただし `scope_is_pane_specific` の成功後に `cgroup.procs` が読めなくなった場合、`recover` の最終残存検査も読み取り失敗を空とみなすため、その scope にプロセスが残れば報告は取りこぼしうる (Q-2 の利用者決定 2 で対象外。既知の制約として design Decision 4 に明記)。`systemctl` を先に試す順序、再試行時間、対象 scope の安全確認、残存報告の形式は変えない。
- verification-harness 仕様の「ペイン専用 scope の検出」要件を更新する (A-4)。判定の根拠を「ランナーの環境からの推測」から「起動ゲート開封後の実際の cgroup の一度の読み取り」にする。回収の経路 (scope 回収かセッション ID 回収か) は実行記録の scope 欄に基づいて選ぶことを明記する (一読後に現れる scope は追跡せずセッション ID 回収)。環境推測と食い違うケースと、遅着 scope (回収経路は切り替えない) のケースのシナリオを足す。回収の挙動そのもの (scope 経由の回収、セッション ID へのフォールバック) は変えない。
- verification-harness 仕様の「検証プロセスの回収」要件の条件文を記録基準へ置き換える (A-4、d-verify2 S-1)。本仕様は「ペインがペイン専用の systemd scope に属する場合」に scope 全体を回収とかいてあり、遅着 scope のシナリオと同期すると同じ条件に回収契約が二通り残る。条件を「実行記録の scope 欄にペイン専用 scope が在る場合」と「実行記録の scope 欄が空の場合」へ置き換えるだけで、回収の挙動は変えない (実装は既に記録基準)。

## Capabilities

### New Capabilities

(無し)

### Modified Capabilities

- `verification-harness`: **BREAKING**「ペイン専用 scope の検出」要件 — 判定根拠をランナーの環境からの推測 (`systemd-run` が実行可能であること、`$XDG_RUNTIME_DIR` 配下の socket) から、起動ゲート開封後のペインの実際の cgroup の一度の読み取りへ変える。旧推測が誤っていた環境 (scope が在るがランナーの環境推測では在らないよう見える) では、記録の SCOPE_UNIT/CGROUP_PATH と回収経路がセッション ID 回収から scope 回収へと観測上変化する。環境推測と食い違うケースと、遅着 scope (回収経路は切り替えない) のケースのシナリオを追加する。回収の挙動そのもの (scope 経由の回収、セッション ID へのフォールバック) は変えない。
- `verification-harness`: 「検証プロセスの回収」要件 — 回収経路の条件文を「ペインがペイン専用の systemd scope に属する場合」から「実行記録の scope 欄にペイン専用 scope が在る場合」へ置き換える。外部から見える挙動は変えない (実装は既に記録基準で、変えるのは契約の明示化)。あわせて検出要件の MUST NOT が run の既存の起動ゲートの握手の待ちを禁じていないことを明示する。

## Impact

- コード: `scripts/tmux-verify.sh` (`cmd_run`: `systemd_user_manager_present()` とポーリングループを外し、既知項目の記録 (scope 欄空) → FIFO 書き込み fd のブロッキング open → ゲート開封後に cgroup を一度読む → scope 欄を確定するため記録を再書き込み → 保持 fd に `go` を書く方式へ。`go` 書き込み失敗 (EPIPE) は即死せず既存の `recover` 経路へ進む。`SCOPE_WAIT_SECONDS` を削除。`kill_scope` の終了判定と読み取り失敗の扱い。ファイル先頭コメントの更新。`cmd_gate` は無変更)、`scripts/tmux-verify.test.sh` (環境を強制していたケースを「記録が観測した cgroup と一致する」oracle ケースへ置き換え、`systemctl` が失敗しても予備回収が試みられるケースを足す)。
- 仕様: `openspec/specs/verification-harness/spec.md` の「ペイン専用 scope の検出」と「検証プロセスの回収」の 2 要件を MODIFIED で置換 (ADDED / REMOVED / RENAMED は無く、どちらも位置のまま置換される)。
- ホストの公開面への依存 (使う exports): なし。拡張コード (packages/spirits) には触れず、Pi ホストの exports も OpenSpec CLI も現状どおり。
- 固定値・配布物への影響: なし。Pi の版・artifact の sha256・ホスト名・環境変数名は変えない。bundle と manifest も変えない。`SCOPE_WAIT_SECONDS` はスクリプト内の file-local 定数 (環境変数でも設定キーでもない) で、本変更で削除する。
- テスト: `scripts/tmux-verify.test.sh` (`bash scripts/test-clean-env.sh tmux-verify` の gate)。検査の基準はペイン自身の報告である。テスト側のラッパが `__gate` の最初の命令で `/proc/self/cgroup` を実行一時ディレクトリへ書かせ (製品コードは変えない)、ペインが専用 scope を報告したら記録の `SCOPE_UNIT` / `CGROUP_PATH` がそれに一致することを主張する (`scripts` の runner がいつ読むかと独立の基準なので、ゲート前に観測する実装を検出できる。design Decision 6)。報告に scope が無いホストでは空を強制せず、セッション ID 経路の帰趨 (setsid 残留の報告) を主張する。スイートの skip (tmux/strace 不在で exit 0) は合格と数えない。d-verify1〜d-verify3 による追加・改訂 (環境不一致と回収経路の識別、判定規則の重複解消、EPIPE 回帰、farm の `awk` とメモリ値、shim マーカーの基準値) は完了済み。d-verify4 (2026-12-10) の C-1 (比較の基準点が runner の成果物なので旧実装が通る) は tasks 6.1 で、W-1 (接続先サーバが未制御で、能性が継承した `DBUS_SESSION_BUS_ADDRESS` 頼みだった) は tasks 6.2 のスイート自身の環境で起動した保持用サーバへの固定と PID 照合で解消した。W-2 は tasks 6.3 で、同じセッションの子に HUP を無視させて回収経路の証拠を復元し、開始時刻の半分は構成的に検査できないこと (`session_members` は `SID == pane_pid` で絞り、ペインが自分のセッションのリーダなので「同セッションに属しペインより前に始まったプロセス」が存在しない) を design へ記録した。実測: 現行 185 assertions / 0 fail、旧実装 `dcd8f8a2d` は 12 fail (環境推測の回帰 4 行を含む)、ゲート前観測の変異は 6 fail、`DBUS` 無しの追試は skip 0 で 185/0、`XDG_RUNTIME_DIR` と `DBUS` を両方消した追試は 174/0・skip 4 (skip の根拠は保持用セッションのペインの実際の cgroup)。Bun 1932/0 と install 97/0 は d-verify4 で確認済み。このスイートは CI で実行されていない (tasks の Workflow follow-up)。アーカイブは利用者の依頼を待つ。
- 文書: `docs/spirits-host-upgrade.md` §8 の「scope 待ち (`SCOPE_WAIT_SECONDS=3`) が毎回満走する」記述と `env -i` 時の systemd 変数保持の推奨は、本変更で定数とポーリングが消えるため stale になる。是正は本変更のコードスコープ外で、Workflow follow-up として別同期 (または apply 時) に回す。
- 対象外: 回収対象の変更 (scope の安全確認、セッション ID による回収条件、残存報告)、記録形式、設定キー、CLI 経路、終了コードの分類、起動中止の新しい条件、実行中の再観測、意図表示 (opsx-intent) などの他の層。あわせて未追跡のローカル設定 `.spirits/settings.json` (モデル・ステップのルーティング) も対象外とする (利用者の決定、d-verify1 C-3 / d-verify2 C-2)。