# Spec Delta

## MODIFIED Requirements

### Requirement: ペイン専用 scope の検出
検証ランナーは、ペイン専用 scope の有無を、ペインのプロセスの実際の cgroup を観測することで判定しなければならない。(SHALL)
ランナーの環境 (`PATH` 上の `systemd-run`、`$XDG_RUNTIME_DIR` 配下の socket など) からの推測では判定してはならない。(MUST NOT)
観測はペインの起動ゲートが開いた後に 1 回行う。(SHALL)
判定と観測結果の実行記録への確定は、検証コマンドの起動より前に行わなければならない。(SHALL)
回収の経路は実行記録の scope 欄で選ぶ。観測後に専用 scope が現れても切り替えてはならない。(MUST NOT)
専用 scope が観測されない場合、ランナーは実行記録の scope を空のままとして、セッション ID と開始時刻による回収にフォールバックしなければならない。(SHALL)
scope 検出は、run が数秒単位で scope の出現を待ってブロックしてはならない。(MUST NOT)
run の起動ゲートの握手の待ちは、scope の出現待ちではない。

#### Scenario: systemd のユーザマネージャが無い環境
- **GIVEN** tmux がペインを専用 scope へ移さない環境
- **WHEN** `scripts/tmux-verify.sh run` で検証コマンドを起動する
- **THEN** scope 検出待ちの時間は発生せず、実行記録の scope は空で、回収はセッション ID と開始時刻で行われる

#### Scenario: systemd のユーザマネージャが有る環境
- **GIVEN** tmux がペインを専用 scope へ移し、その移動がペインのコマンドの実行前に完了する環境 (tmux が cgroup 移動を行い、systemd のユーザマネージャが在る)
- **WHEN** `run` を実行する
- **THEN** 実行記録にはペイン専用の scope とその cgroup が記録され、回収はその scope 経由で行われる

#### Scenario: ランナーの環境推測と実観測が食い違う
- **GIVEN** tmux サーバが systemd のユーザマネージャに到達できペインを専用 scope へ移す環境で、その移動がゲートの観測より前に完了する。ランナーの `PATH` には `systemd-run` が無く `$XDG_RUNTIME_DIR` が空である (つまりランナーの環境推測では scope が在らないように見える)
- **WHEN** `run` を実行する
- **THEN** 実行記録にはその専用 scope とその cgroup が記録され、回収はその scope 経由で行われる

#### Scenario: 観測後に専用 scope が現れる (遅着 scope)
- **GIVEN** ペインの専用 scope が起動ゲートの観測後に現れる構成 (cgroup 移動が child の exec と並行する tmux 3.5 系など)
- **WHEN** `scripts/tmux-verify.sh run` を実行し回収を行う
- **THEN** 実行記録の scope は空のまま、回収はセッション ID と開始時刻で行われ、その回収から離脱したプロセス (setsid など) は残存として報告される

### Requirement: 検証プロセスの回収
実行記録の scope 欄にペイン専用 scope が在る場合、回収はその scope に属するすべてのプロセスへ SIGKILL を送り、scope にプロセスが残らない状態で完了しなければならない。(SHALL)
ペイン専用の scope とは、ペインのために作られた `tmux-spawn-*.scope` のうち、tmux サーバとランナーを含まないものをいう。

実行記録の scope 欄が空の場合、回収は、ペインのセッション ID に属し、かつ開始時刻がペインの開始時刻以降のプロセスだけに SIGKILL を送らなければならない。(SHALL)
この場合、ペインより前に起動したプロセスと、他のセッションのプロセスを終了させてはならない。(SHALL)

検証コマンドから起動されたプロセスのうち、セッションから離脱し(setsid)、上記のどちらでも回収できなかったものは、残存として報告しなければならない。(SHALL)

ランナーが SIGINT、SIGTERM、SIGHUP のいずれかを受けた場合も、同じ回収を行ってから非ゼロで終了しなければならない。(SHALL)

#### Scenario: シグナルを無視するプロセスの回収
- **WHEN** ペインで `strace -f` により `sleep 300` を起動し、`tmux kill-session` で検証を終える
- **THEN** `run` の終了後、`strace` と `sleep` はどちらも残っていない

#### Scenario: ランナーの中断
- **WHEN** `run` の実行中に、ランナーへ SIGTERM を送る
- **THEN** ペインのプロセスは残らず、`run` は非ゼロで終了する

#### Scenario: ペインより前のプロセスを終了させない
- **WHEN** ペイン専用の scope が無い環境で、ペインより前に起動した同じユーザのプロセスがある状態で回収を行う
- **THEN** そのプロセスは回収後も生存している

#### Scenario: セッションから離脱したプロセス
- **WHEN** ペイン専用の scope が無い環境で、検証コマンドが setsid で別セッションの `sleep 300` を起動し、検証を終える
- **THEN** その `sleep` の PID が残存として出力され、`run` は非ゼロで終了する