## Deep Verification Report: fix-scope-detection-and-reap

- 検証対象: `dcd8f8a2d7d9f598e1ff95403094dba7dcc103fc`..`dcd8f8a2d7d9f598e1ff95403094dba7dcc103fc`（`origin/main` との merge-base、未コミット変更あり）。開始時と判定直前の指紋はともに `14d3682295fbad6a9ab99812ce0a0058d82e7e3255e3475ed218f61339bacac2`。`suite-run.log` による補完なし。
- テストコマンド: `env -u TMUX HOME=/tmp/spirits-deep-dv3.OkBJjt PATH=/usr/local/bin:/usr/local/sbin:/usr/bin:/usr/sbin:/bin:/sbin bash scripts/test-clean-env.sh`。W-1 追試: `env -u TMUX -u DBUS_SESSION_BUS_ADDRESS HOME=/tmp/spirits-deep-dv3-nobus.3UEWVF PATH=/usr/local/bin:/usr/local/sbin:/usr/bin:/usr/sbin:/bin:/sbin bash scripts/test-clean-env.sh tmux-verify`。Bun 1.4.2、tmux 3.6、systemd 259 のユーザマネージャ稼働、`XDG_RUNTIME_DIR=/run/user/1000`。起動上限の拒否は 0。
- strict 検証: `openspec validate fix-scope-detection-and-reap --strict`（成功、exit 0）。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）。
- verify1 レポート: なし。
- モード: 再検証（前回: `openspec/changes/fix-scope-detection-and-reap/d-verify3.md`）。依頼どおり前回の指摘だけを確認。前回と同じ HEAD かつ前回も未コミットのため、厳密な前回差分は復元できない。前回の指摘箇所とタスク 5.1〜5.4 で照合し、対象外の結論は引き継いだ。

### 判定
**FAIL（アーカイブ不可）**。strict と全スイートは合格した。C-1 は部分改善したが、ゲート開封ではなく記録 2 の公開を基準にするため、固定順序ホストで誤記録を検出しない経路が残る。CRITICAL 1、WARNING 2、SPEC 0、未検証 0。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 全体 exit 0。check 成功、Bun 1932 成功 / 0 失敗（137 ファイル）、install 97 / 0、tmux-verify 179 / 0（skip 0）。D-Bus 未指定の追試は 174 / 0、exit 0（正経路 skip 1、W-1） |
| 規約検査 | 成功 83 / 失敗 0（全 Bun スイート内、本体 6・fixtures 77、必須 9 ID）。`git diff --check` と両 tmux スクリプトの `bash -n` も成功 |
| 未検証 | なし |
| 要件 | 意図どおり 2 / 2（製品挙動に関する前回の結論を引き継ぎ） |
| シナリオ | 挙動確認 8 / 8、実質的なテスト 5 / 8（前回の対応付けを引き継ぎ。ゲート前後の区別と環境不一致・負経路の証拠には引き続き不足。実際の遅着移動を新たに観測したとは数えない） |
| spec 外の変更 | 今回確認した指摘の修正範囲で、挙動変化あり 0 / なし 0 |
| 継ぎ目 | 追加 0 件（Decision あり 0 / なし 0）、対価が未実現 0 件 |
| 重複 | 前回の 2 組とも解消、今回確認の範囲で新規 0 件 |
| タスク | チェック済み 17 / 17。5.1 は部分対応（C-1）。4.1・4.2 の検証上の残りは W-1・W-2・C-1 に記載 |

### 継ぎ目一覧
なし。Decision 1 の既存 FIFO と `__gate` を再利用。監視・比較の追加は同じテストファイル内で、製品の API・依存・拡張点を増やさない。

### 前回の指摘の再検証
| `d-verify3.md` | 状態 | 根拠 |
|---|---|---|
| C-1 ゲート順の回帰検出 | **未解消（部分改善）** | 記録 2 より前に移動を見た場合は不一致を検出する。同じ観測反復で両方を初めて見た場合は検出しない。詳細は C-1。 |
| W-1 共有サーバ接続 | **未解消** | 先行セッションによるサーバ保持と PID 照合がなく、D-Bus 未指定で正経路 skip を再現。 |
| W-2 マーカー・回収条件 | **一部解消** | `scripts/tmux-verify.test.sh:302–311,1015–1020,1048–1049` で起動前の値を取得し、不在を `absent` として 0 と区別する。通常と追試で負側のマーカー検査が合格。開始時刻の識別・HUP 耐性は未解消。 |
| W-3 2 組の重複 | **解消** | 比較は `scripts/tmux-verify.test.sh:410` の 1 定義を 3 ケースから呼ぶ。負荷は同 `:297` の 1 定義を 4 箇所で使用。比較の正しさは C-1 に分けた。 |
| W-4 `awk` とメモリ通知 | **解消** | `scripts/tmux-verify.test.sh:933–939,975–976` は `awk` を farm に戻しつつ `systemd-run` を含まず、メモリ値の数字をアサートする。通常・D-Bus 未指定でともに合格。 |
| G-1 EPIPE の再現手順 | **変更なし（提案）** | 現行の 6 アサーションは合格。読み手終了を直接確認しない時間差の治具は残る。 |
| X-1 内側のペインと共有 scope | **変更なし（数えない）** | テストの期待はパス名だけ、本体はサーバ・ランナーの所属を除外する。 |

### 指摘

#### CRITICAL
- **[C-1] 固定順序ホストでもゲート前の誤った scope 記録を見逃す**
  - 場所: `scripts/tmux-verify.test.sh:326–391,410–429`、`scripts/tmux-verify.sh:574–589`、`openspec/changes/fix-scope-detection-and-reap/tasks.md:79–83,90–99`、同 `specs/verification-harness/spec.md:8–10,29–33`。
  - 根拠: 監視の境界はゲート開封や cgroup 読み取りではなく、`CGROUP_PATH` が入った記録 2 の公開。固定順序ホストで、①監視が記録 1 と移動前のパスを見る、②次の反復までにペインの移動・ゲート開封・記録 2 の公開がすべて済む、③監視が移動と記録 2 を同じ反復で初めて見る、と両方の時刻に同じ `$now` が入り、ゲート前観測で出来た空の `SCOPE_UNIT` と誤ったパスがあっても `skip` になる。その後、通常・shim ケースは誤記録に従ったセッション側の結果を期待し、hostile 正ケースも scope 回収を skip できる。逆に、正しい一読の後・記録 2 の公開前に scope が現れると、移動を先に見た監視は有効な遅着を固定順序と誤判定する。現行比較関数をファイルから抽出し、同じ誤記録で `OBS_SAW_REC1=1`・`OBS_MOVE_AT=OBS_FINAL_AT` を与えると `skip`、失敗 0。同じ値で移動を 1 反復前とすると、両フィールドの不一致で失敗 2。これは比較分岐の実行証拠で、実ホストの遅着を作った実測ではない。タスク 5.4 のゲート前ミューテーション 6 失敗は、後者の順に観測できた一回を裏付けるが、前者を排除しない。固定順序での検査弱体化が残り、製品実装そのものの不具合とは別。
  - 修正先: テスト（タスク 4.2・5.1）。
  - 推奨: テスト治具で移動が開封前に完了する条件を独立に固定し、その条件では監視が同じ反復で見た場合も実 scope と記録を必ず比較する。遅着は記録 2 の公開時刻から推定せず、一読後であると独立に確定できる枝だけで受理する。正しい一読とゲート前の一読を、同時観測でも別の合否にできることを確認する。対象外にすると、固定順序ホストでも比較を飛ばせるため現在の FAIL は変わらない。

#### WARNING
- **[W-1] hostile 正ケースの共有サーバ接続は未保証**
  - 場所: `scripts/tmux-verify.test.sh:940–950,977–988`、`openspec/changes/fix-scope-detection-and-reap/tasks.md:99`。
  - 根拠: 正ケースに保持用セッションもサーバ PID 照合もない。D-Bus アドレスだけ除いた追試では、通常環境の `systemctl-failure` が shim 到達・exit 124 を確認した一方、hostile 正ケースは `no tmux-spawn scope observed under the hostile runner, so the scope path cannot be identified` で skip。タスクでは未対応と明記されている。
  - 修正先: テスト（タスク 4.1）。
  - 推奨: 元の環境で scope を作れるサーバを保持用セッションで先に起動し、正ケースが同じサーバ PID へ接続したとアサートする。対象外にすると scope 対応ホストでもこの経路を試さない構成が残り、C-1 の FAIL は変わらない。
- **[W-2] hostile 負ケースが開始時刻・セッション ID 照合を独立に識別しない**
  - 場所: `scripts/tmux-verify.test.sh:297,1008–1049`、`scripts/tmux-verify.sh:304–328,416–418`、`openspec/changes/fix-scope-detection-and-reap/tasks.md:99`。
  - 根拠: マーカー基準値の起動後読み・不在の 0 化は修正済み。ただし `pre` はペインと別セッションのままで、開始時刻ガードを外しても生存しうる。子は HUP を無視せず、回収末尾の `tmux kill-session` でも消えうる。空欄・escapee 報告・マーカー不変は確認できるが、この二つの PID の結果だけでは回収条件を識別できない。
  - 修正先: テスト（タスク 4.1）。
  - 推奨: 同セッションに HUP を無視する子を置き、開始時刻は既存の PID 再利用ケース（`scripts/tmux-verify.test.sh:687–710`）と同様に記録を意図的にずらす対照で区別する。対象外にすると負ケース単体からは開始時刻ガードとセッション回収を独立に証明できず、C-1 の FAIL は変わらない。

#### SPEC
なし。

#### SUGGESTION
- **[G-1] EPIPE 治具は読み手の終了を直接確かめない**
  - 場所: `scripts/tmux-verify.test.sh:1058–1083`、`scripts/tmux-verify.sh:900–910`。
  - 根拠: 現行の 6 アサーションは通ったが、引き続き 10 秒対 11 秒の時間差で順序を作る。今回、読み手が閉じたこと自体をアサートしたわけではない。
  - 推奨: 治具の書き込みを進める前に読み手の終了を待つ。対象外にすると再現は時間差に依存したままだが、判定は変わらない。

### 判定に数えない指摘
- **[X-1] 内側のペインが既存の `tmux-spawn-*.scope` を共有する構成**（参考: WARNING / 置き理由: まれな構成）
  - 場所: `scripts/tmux-verify.test.sh:286–290,410–423`、`scripts/tmux-verify.sh:272–282`。
  - 理由: 既に tmux の scope 内にいるランナーが、独自 scope に移動できない内側のサーバを立てると、テストは scope の名前だけで専用と期待しうるが、本体はランナーまたはサーバを含む scope を除外する。通常の利用・今回の正負シナリオの構成ではない。
  - 推奨: この構成を検証するなら、独立に専用と確認した治具だけで basename を期待し、共有 scope を別ケースにする。対象外にするとその組み合わせでの偽失敗の余地が残るが、判定は変わらない。

### 未検証の項目
なし。追試の一件の skip は環境による実行拒否ではなく、正ケースのサーバ前提が成立しないことを示す実行結果（W-1）。

### 意図からの照合
`intent.md` の非空本文 21 行（Anchor 4、やること・やらないこと 11、完了条件 5、未決事項 1、上限内）。今回の確認範囲では比較・負荷・マーカー・通知の変更は A-4 の回帰テストに辿れる。C-1 は A-1 の順序を検証するテストの不足であり、意図外の変更ではない。`.spirits/settings.json` は前回どおり明示的な対象外で、未追跡・未ステージ。新たな範囲外項目なし。

### verify1 との突き合わせ
verify1 レポート未指定のため省略。今回の再検証対象は `d-verify3.md` の指摘のみ。

### 次の手順
1. apply で C-1 の比較をゲート開封・一読の順序に結び付け、同じ反復で観測した場合でも固定順序の回帰を検出できることを確認する。
2. このレポートを指定して再検証する。それまではアーカイブしない。