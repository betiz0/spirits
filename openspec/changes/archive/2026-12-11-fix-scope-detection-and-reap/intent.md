# Intent

## Anchor

- A-1: scope の検出は、ペインの起動ゲートが開いた後にペインの実際の cgroup を読む。ランナーの環境 (PATH の systemd-run、$XDG_RUNTIME_DIR の socket) からの推測はやめる (案の 1 点目)
- A-2: kill_scope の再試行ループの終了判定を、cgroup.procs のファイルサイズではなく内容の PID の有無にする (案の 2 点目)
- A-3: 現状の意図を変えず、幅を広げない: 回収対象・記録形式・設定キー・CLI 経路・systemctl を先に試す順序・再試行時間は変えない (案の制約)
- A-4: 成果物は verification-harness 仕様「ペイン専用 scope の検出」の更新と回帰テスト (期待する成果物)

## やること・やらないこと

やること:

- ランナーが起動用 FIFO の書き込み fd を保持し (ブロッキング open)、ゲート開封を確認してからペインの実際の cgroup を一度だけ読み、scope を判定する (A-1)
- kill_scope の `[[ -s ... ]]` 判定を、内容の PID の有無の判定に置き換える (A-2)
- 回帰テストを足し、verification-harness 仕様を同期する (A-4)

やらないこと:

- 起動中止の新しい条件は追加しない: ペインが FIFO を開かない従来の起動失敗時の挙動は変えない (A-3)
- 実行中の再観測・遅着 scope の追跡はしない: 一読後に現れる scope はセッション ID 回収へフォールバックする (A-3)
- 回収対象を広げない: scope の安全確認 (scope_is_pane_specific)、セッション ID による回収条件、残存報告は変えない (A-3)
- 記録形式・設定キー・CLI 経路・終了コードの分類は変えない (A-3)
- systemctl を先に試す順序と再試行時間は変えない (A-2, A-3)
- 意図表示 (opsx-intent) など他の層には触れない (A-3)

## 完了条件

- 記録の SCOPE_UNIT が、その時点のペインの実際の cgroup と一致する。systemd のユーザマネージャと tmux 3.6 以降があるホストでは、ランナー環境に systemd-run がなくても専用 scope が記録され、回収は scope 経由になる (A-1, A-4)
- ユーザマネージャの無いホストでは記録の scope が空で、回収はセッション ID と開始時刻で行われ、scope 検出の待ちは発生しない (A-1, A-4)
- systemctl --user kill が失敗しても scope に PID が残っている間、ランナーは cgroup.kill を試し、scope にプロセスがない状態で終わる (A-2, A-4)
- scripts/tmux-verify.test.sh の追加回帰ケースが通り、bash scripts/test-clean-env.sh tmux-verify が通る (A-4)
- openspec validate fix-scope-detection-and-reap --strict が通る (A-4)

## 未決事項

- CI とこのコンテナに systemd のユーザマネージャが在るかはコードから決まらない。マネージャの無いホストでは「systemd-run が無くても scope が記録される」ケースは決め打ちできず、systemd ホストでの実測条件として記録する。主回帰は oracle ケース (記録と観測 cgroup の一致) とゲート順付けのタイミングケースでどのホストでも決着させる。

## 依頼の原文

````
上記案でproposeを実施
````

「上記案」とは、この会話の直前ターンに示された 2 点の修正提案を指す。承認済み案の該当部分は次のとおり (Q-3 の利用者決定 1 で補足。挙動は変えない)。

1. scope 検出 (案の 1 点目 → A-1): ペイン側ゲートで起動を待ち合わせ (ランナーが起動用 FIFO の書き込み fd をブロッキング open で保持し、ゲート開封を確認)、その後に実際の cgroup を一度読んで scope を判定する。ランナーの環境 (`PATH` の `systemd-run`、`$XDG_RUNTIME_DIR` の socket) からの推測はやめる。
2. kill_scope の再試行ループ (案の 2 点目 → A-2): 終了判定を `cgroup.procs` のファイルサイズではなく内容の PID の有無にする。

制約 (両方 → A-3): 「現状の意図を変えず、幅を広げず、最低限で」。具体的には回収対象・記録形式・設定キー・CLI 経路・終了コードの分類・`systemctl` を先に試す順序・再試行時間を変えず、起動中止の新しい条件も追加しない。

成果物 (→ A-4): verification-harness 仕様「ペイン専用 scope の検出」の更新と回帰テスト。