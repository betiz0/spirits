## Deep Verification Report: fix-scope-detection-and-reap

- 検証対象: `dcd8f8a2d7d9f598e1ff95403094dba7dcc103fc`..`dcd8f8a2d7d9f598e1ff95403094dba7dcc103fc`（基点 `origin/main`、未コミット変更あり）。前後の作業ツリー指紋: `34d87bb872126728c650675c1928b804c0ab7c42dfd464a844606b5455d6acdd`。`suite-run.log` による補完なし。
- テストコマンド: `env -u TMUX HOME=/tmp/spirits-deep-home.wgcY49 bash scripts/test-clean-env.sh`（check / test / install / tmux-verify）。隔離 HOME、Bun 1.4.2、tmux 3.6、systemd ユーザマネージャ稼働。
- strict 検証: `openspec validate fix-scope-detection-and-reap --strict`（exit 0、変更は有効）。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）。
- verify1 照合枠: `openspec/changes/fix-scope-detection-and-reap/d-verify1.md`。
- モード: 再検証（前回レポート: `openspec/changes/fix-scope-detection-and-reap/verify2.md`）。前回レポートに HEAD と未コミット差分のスナップショットがないため、そこに記録されたファイル・行を再確認候補とした。指定された `d-verify1.md` の各指摘も照合した。候補外の未変更部分は前回の結論を引き継いだが、総合判定は今回の結果から出し直した。

### 判定
**FAIL / BLOCKED / UNVERIFIED** — アーカイブ不可。記録の競合（`d-verify1 C-2`）と旧測定の注記（`d-verify1 S-2`）は解消。全 Bun スイートの失敗と遅着 scope の仕様矛盾は残る。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | check 成功、Bun 1786 成功 / 65 失敗、installer 97 / 0、tmux-verify 144 / 0（skip 0）。全体 exit 1 |
| 規約検査 | 単独実行 83 成功 / 0 失敗。全体実行での起動失敗 2 件は上の 65 件に含む |
| 未検証 | 1 件（全 Bun スイート内で子プロセス・スレッド起動を拒まれたケース群） |
| 要件 | 差分の設計意図どおり 1 / 1。ただし同期後の回収要件には S-1 が残る |
| シナリオ | コードで挙動を確認 4 / 4、うち今回実測 3 / 4。GIVEN と THEN を自動回帰単体で識別 1 / 4（安定した専用 scope を timeout で回収） |
| spec 外の変更 | 挙動変化あり 1 件（未追跡の設定を取り込む場合、C-2）、なし 0 件 |
| 継ぎ目 | 追加 0 件、Decision なし 0 件、対価が未実現 0 件 |
| 重複 | 1 組（scope 判定規則の本体とテストでの重複） |
| タスク | 7 / 7 チェック済み。対応する実装と記録あり |

### 前回レポートの再検証
`verify2.md` の CRITICAL / WARNING / SPEC はいずれも 0 件。末尾の提案 3 件は次のとおり。

| 提案 | 状態と根拠 |
|---|---|
| 1. EPIPE 回帰テスト | **未解消（提案）**。`scripts/tmux-verify.sh:593–609` には PIPE trap と失敗分岐があるが、`scripts/tmux-verify.test.sh:1029–1058` に開封後・`go` 前に読み手を落とすケースはない。G-1 参照 |
| 2. task 3.1 に失敗観測を追記 | **未解消（提案）**。`tasks.md:39–42` は合格記録のみ。今回は 144/0 で、前回の 143/1 の失敗行は特定できない。壁時計が原因とは断定しない。G-2 参照 |
| 3. scope 待ちと FIFO 握手を区別 | **未反映（提案）**。差分 spec の `spec.md:12` は変更されず、無期限になりうる FIFO open は design Decision 3 にのみ明記。文言は scope の出現待ちを禁じており、FIFO 握手を禁じてはいない。G-3 参照 |

### 挙動と差分の確認
- scope 未観測: 隔離 tmux サーバに存在しない D-Bus と空の `XDG_RUNTIME_DIR` を指定。`SCOPE_UNIT=''`、`CGROUP_PATH` は `run-….service`。TERM 後 exit 143、ペイン消滅、`STATUS=clean`、`check` は exit 0（`/tmp/spirits-deep-noscope.m4V2oM/state/records/review-noscope-544f2e87.env`）。記録の空欄からセッション ID と開始時刻で回収する経路は `scripts/tmux-verify.sh:304–329,389–404`。
- scope 観測・ランナー環境との食い違い: `systemd-run` を含まない専用 PATH と空の `XDG_RUNTIME_DIR` にし、ユーザ D-Bus を維持。レコードには `tmux-spawn-….scope` と cgroup が入り、TERM 後の `execve` に `systemctl --user kill --signal=SIGKILL`、exit 143、ペイン消滅、`STATUS=clean` を確認（`/tmp/spirits-deep-hostile.Fa2kXy/exec.log:173` と同ディレクトリの `state/records/review-hostile-8bfef519.env`）。全スイートの失敗 shim ケースも「回収前に scope に PID」「shim 呼出」「exit 124」「scope 残存なし」がすべて成功。実際の scope 回収を識別しており、末尾の `kill-session` 後の死活だけを根拠にしていない。
- 遅着 scope: `scripts/tmux-verify.sh:574–609,389–410` の空欄記録 → FIFO open → 一読と原子的更新 → `go` → 記録を読む回収を追跡。観測後の scope は採用せず、回収できない setsid 子は `escapee`。今回は移動時点を制御した実測なし。既存の空欄書き換えケースは回収の分岐を検査するが、遅着そのものは作っていない（W-2）。
- 順序競合: `scripts/tmux-verify.test.sh:488–534,783–806` の 3 ケースで、ペインコマンドの `started` / `escapee.pid` の確認から書き換えへ進む。ペインがマーカーを作るのは記録 2 と `go` より後なので上書き競合がなくなった。マーカー欠落は失敗として記録され、今回全ケースが成功。意図したセッション ID 経路のアサーションは削除されていない。タスク記録の反復・旧順序比較は今回の再実行とは区別した。
- 逆方向: `scripts/tmux-verify.sh` の差分は Decision 1–4、テスト差分は Decision 5 とタスク 1.2/2.2、`docs/spirits-host-upgrade.md:411,716` は承認済み follow-up。新規依存、CLI、ホストパッケージ、記録形式、設定キー、規約と検査の許可表の変更なし。`git diff --check` と両 tmux スクリプトの `bash -n` は成功。

### 継ぎ目一覧
なし。設計どおり既存 FIFO と安全確認を再利用。失敗 shim は製品の拡張点ではない。

### 指摘

#### CRITICAL
- **[C-1] 全 Bun テストが再び失敗（`d-verify1 C-1` 未解消）**
  - 場所: `scripts/test-clean-env.sh:41`、`packages/spirits/test/architecture-conventions.test.ts:25`。
  - 根拠: Bun 1786 pass / 65 fail、全体 exit 1。`Failed to start HTTP Client thread: Resource temporarily unavailable (os error 11)` と `failed to create new OS thread (… errno=11)` を実測。変更とは無関係な既存の失敗または環境制約の可能性がある。失敗全件の名前・エラーは `/tmp/pi-bash-54dfdaf7629cd940.log` の `65 tests failed` 以下に記録。`packages/spirits/test/` 内の失敗内訳: `rlm-hostfn` 6、`tools` 10、`update-cleanup` 1、`update-routing` 9、`managed-pi-compat-rpc` 3、`managed-pi-compat-tsrepl` 6、`architecture-conventions` 1、`architecture-conventions.fixtures` 1、`managed-pi-integration` 1、`managed-commands` 3、`guard-integration` 1、`child-entry` 23（いずれも `.test.ts`）。規約 9 ID は `GOMAXPROCS=4 bash scripts/test-clean-env.sh -- bun --cwd packages/spirits test test/architecture-conventions.test.ts test/architecture-conventions.fixtures.test.ts` で個別に 83/0、exit 0。個別合格で全体の失敗は相殺しない。
  - 修正先: 検証環境。環境を整えても再現する場合のみ実装またはテスト。
  - 推奨: 子プロセス・スレッドを正常に起動できる隔離環境で全スイートをやり直す。対象外にしても全テスト失敗は機械的停止条件なので判定は変わらない。
- **[C-2] [要確認] 意図外のモデル設定が未追跡のまま混在（`d-verify1 C-3` 未解消）**
  - 場所: `.spirits/settings.json:2`、`packages/spirits/src/commands/role-settings.ts:94–117`、対象変更 `intent.md:24`。
  - 根拠: 設定は存在が診断に出て、承認後はモデルとステップのルーティングを変える。tmux の変更には紐づかない。未追跡なので今回の取り込み外とする合意は確認できず、作業ツリーを候補とした条件付き指摘。
  - 修正先: 取り込み範囲。
  - 推奨: このファイルをステージせず、今回の取り込み対象外と明示する。対象外ならローカル設定だけが残りこの指摘は解消するが、C-1 と S-1 によりアーカイブ不可は変わらない。
  - 要確認: 個人設定または別変更として取り込まないことを利用者が確認する。

#### WARNING
- **[W-1] 環境不一致と回収経路を一つの自動テストで識別できない（`d-verify1 W-1` 未解消）**
  - 場所: `scripts/tmux-verify.test.sh:588–638,642–706`、対象差分 spec `:14–27`。
  - 根拠: oracle ケースは空の XDG だけで `systemd-run` 不在を作らず、セッション削除後の PID 消滅では経路を特定できない。timeout ケースの shim は別の通常環境で動く。今回は手動実測で組み合わせを確認したが、自動検査の欠落は残る。
  - 修正先: テスト。
  - 推奨: 実 scope を作れるサーバに空の XDG と `systemd-run` なしの PATH から接続し、ペインが生存したまま TERM/timeout で回収し scope 経路をアサートする。負ケースでは空の記録とセッション ID 経路をアサートする。対象外にすると組み合わせの証拠は手動に限られ、今回の判定は変わらない。
- **[W-2] [要確認] 遅着を許す仕様に対し、回帰テストは後で読んだ cgroup との一致を要求（`d-verify1 W-2` 未解消）**
  - 場所: `scripts/tmux-verify.test.sh:605–621,669–675`、対象変更 `design.md:103`。
  - 根拠: 開封時に scope なし → oracle の読み取り前に移動、の順では、正しい空の記録が不一致になる。記録を空欄にする別ケースは遅着を作らず、この誤判定を検出しない。今回の tmux 3.6 ではこの順を実測していない。
  - 修正先: テスト。
  - 推奨: 完全一致は移動順が固定された構成でだけ比較し、遅着を制御するケースでは空欄の維持と escapee 報告を確認する。対象外にすると遅着が起きる構成での偽失敗と未試験が残り、今回の判定は変わらない。
  - 要確認: ゲート観測後・oracle 読み取り前に cgroup 移動を起こせる構成で実測する。
- **[W-3] scope の判定規則が本体と oracle に重複（`d-verify1 W-3` 未解消）**
  - 場所: `scripts/tmux-verify.test.sh:237–259`、`scripts/tmux-verify.sh:272–282,581–590`。
  - 根拠: `0::` の解析、scope 名、サーバとランナーを除外する規則を独立に持ち、一方だけ名前の許容条件を変えると同じ観測で期待と実装が食い違う。oracle が本体から独立していること自体には利点がある。
  - 修正先: テスト。
  - 推奨: 正負の既知条件で観測値と期待する回収経路を別々に主張し、振り分け規則の再実装を減らす。対象外にすると独立 oracle と規則の二重保守が残り、今回の判定は変わらない。

#### SPEC
- **[S-1] 遅着 scope の回収契約が同期後も矛盾する（`d-verify1 S-1` 未解消）**
  - 場所: `openspec/specs/verification-harness/spec.md:91–97`、`openspec/changes/fix-scope-detection-and-reap/specs/verification-harness/spec.md:8–12,24–32`、対象変更 `design.md:59–66`。
  - 根拠: 本仕様は「ペインが専用 scope に属する場合」に scope 全体を回収すると書く。差分は観測時に空なら、回収時に所属していてもセッション ID へ進む。Decision 2 とコードは記録を基準とするが、差分は検出要件だけを置換するため回収要件が曖昧なまま残る。さらに差分の環境不一致 GIVEN は移動の完了時点を限定しないので、同じ hostile PATH/XDG で移動が観測後なら遅着シナリオの GIVEN と重なり、THEN が逆になる。strict はこの意味の矛盾を検出しない。
  - 修正先: 仕様。
  - 推奨: 同期される回収要件に「起動時の実行記録で専用 scope が確認されている場合」と明記し、環境不一致ケースは移動がゲート観測までに完了した場合に限定する。対象外にすると同じ遅着条件に二つの回収契約が残り、BLOCKED は解消しない。

#### SUGGESTION
- **[G-1] EPIPE の手動実測を回帰ケースにできる**
  - 場所: `scripts/tmux-verify.sh:593–609`、対象変更 `tasks.md:8`。
  - 根拠: コードで失敗から回収に進むが、suite で PIPE trap の削除を検出するケースはない。
  - 推奨: FIFO 開封後に読み手が消えるケースで exit 141 でないことと記録の最終化を主張する。対象外にすると根拠はコードと手動実測のまま、今回の判定は変わらない。
- **[G-2] 前回の一時失敗は原因を断定せず測定記録に残せる**
  - 場所: 対象変更 `tasks.md:39–42`、`verify2.md:77`。
  - 根拠: 前回の 143/1 は失敗行なし。今回は 144/0 で、壁時計による失敗とは確定できない。
  - 推奨: 追記するなら失敗数と「失敗行・原因不明」を明記し、次の失敗で該当行を採取する。対象外にすると過去の一時失敗はレポートにのみ残り、今回の判定は変わらない。
- **[G-3] scope 出現待ちとゲート握手を読み違えないようにできる**
  - 場所: 対象差分 `specs/verification-harness/spec.md:12`、対象変更 `design.md:69–76`。
  - 根拠: `exec 4>` の前にペインが消えたときの待ちは基点 `dcd8f8a2d:scripts/tmux-verify.sh:608–610` から存在し、新規スコープ待ちではない。Decision 3 で維持することが明示されている。
  - 推奨: 必要なら仕様に「scope の出現を待たない。起動ゲートの既存の握手待ちは別」と一文を足す。対象外にすると設計を読まない人の誤読余地だけが残り、判定は変わらない。

### 判定に数えない指摘
- **[X-1] 壁時計の一般的な変更への耐性**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `scripts/tmux-verify.test.sh:145,767–781`。
  - 理由: `date` による既存の測定は今回の intent の対象外。今回再現なし。必要なら別変更で単調時計を使う。対象外なら壁時計補正時の不安定さが残るが、今回の判定は変わらない。

### 未検証の項目
- **[U-1] Bun 全スイート中、OS が子プロセス・スレッドの起動を拒んだケース群**
  - 場所: `packages/spirits/test/child-entry.test.ts`、`packages/spirits/test/managed-pi-compat-tsrepl.test.ts` など（C-1 のログ）。
  - 理由: 起動失敗を 65 件のテスト失敗から除外していないが、起動できなかった側の挙動は未検証。必須規約の単独検査のみ今回の実行で補えた。
  - 決着に必要なもの: 子プロセス・スレッドを起動できる環境での全実行、または作業ツリー指紋が一致する所定の `suite-run.log`。対象外にしても未検証と機械的停止条件が残るため判定は変わらない。

### 意図からの照合
- 本文 21 行（Anchor 4 / やること・やらないこと 11 / 完了条件 5 / 未決事項 1、上限 60 以内）。二段記録と一読は A-1/A-3、内容判定は A-2、回帰と承認済み運用文書は A-4 に辿れる。`.spirits/settings.json` を取り込む場合だけ「他の層には触れない」に反する（C-2）。

### verify1 との突き合わせ
- `d-verify1 C-2` は**解消**。ペイン側のマーカーより後の書き換えになり、3 ケース全て今回成功。
- `d-verify1 S-2` は**解消**。`tasks.md:27` が sandbox の exit 0 を旧 `kill-session` ケースの測定と明記し、現行の timeout 測定は `:28` に分けている。
- `d-verify1 C-1/C-3、W-1/W-2/W-3、S-1、U-1` は**未解消**。合否の変動はあるが、全テスト失敗件数の環境間の違いを実装の悪化とは判断しない。X-1 は範囲外のまま。
- `verify2.md` の「アーカイブの準備ができました」は採用しない。tmux の直接測定が合格でも、全 Bun スイートと同期後の回収要件は別の関門。今回、実機証拠と自動回帰が識別する条件も区別した。

### 次の手順
1. 遅着 scope の回収契約を差分 spec で統一し、`.spirits/settings.json` を今回の取り込みに含めないことを確認する。
2. 子プロセス・スレッド作成が可能な隔離環境で全 clean-env スイートを実行し、このレポートで再検証する。それまではアーカイブしない。