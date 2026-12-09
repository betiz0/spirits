## Deep Verification Report: show-intent-after-propose

- 検証対象: `10b53d05d8884eeb5f9a15d32471496ad5d93664..10b53d05d8884eeb5f9a15d32471496ad5d93664`（既定ブランチ `origin/main` との merge-base。未コミット変更: あり）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh check`、`bash scripts/test-clean-env.sh install`、`bash scripts/test-clean-env.sh tmux-verify`、`bash scripts/test-clean-env.sh -- sh -c 'cd packages/spirits && bun test --test-name-pattern="^(?!.*off blocks nothing and records nothing)"'`。公式配布物による guard テストも個別実行。
- strict 検証: `openspec validate show-intent-after-propose --strict`（成功、終了 0。OpenSpec 2.2.0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。`git show` と現行ファイルの SHA-256 が一致）
- verify1 レポート: なし
- モード: 再検証（前回: `openspec/changes/show-intent-after-propose/d-verify2.md`）。前回と同じ HEAD で前回も未コミットなので、前回レポートの場所と今回の修正タスク 8.x、W-2 の追記を軸に B-2〜B-7 を再検証。対象外の経路は前回の結論を引き継ぐ。

### 判定
**FAIL / BLOCKED / UNVERIFIED**（CRITICAL 2 / SPEC 1 / WARNING 1 / 未検証 1）。アーカイブ不可。前回 C-1 の `/opsx-apply` を取り消す再現手順は直ったが、別の `/opsx-propose` を取り消すと同じ表示が再発する。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功。出力 `変更 'show-intent-after-propose' は有効です` |
| テスト | Bun 1.4.2: 1928 pass / 0 fail / 1 filtered（137 ファイル、118.29 秒）。関連 6 ファイルを個別再実行: 130 pass / 0 fail（transcript 31 件）。check: 報告 0、install: 97/0、tmux-verify: 131/0（別作業を含むツリー。前回 W-2 参照）。公式 guard: 1/0、4 expect、`not-run` なし |
| 規約検査 | 6 pass / 0 fail。ARCH 系 SHALL の違反なし。重複基数 0、規約・検査の緩和なし |
| 未検証 | 1 件。ログの指紋不一致のため補完なし |
| 要件 | 意図どおり 3 / 全 5（頻度に反例。発火条件の非 TUI 出力保証は S-1） |
| シナリオ | 挙動確認 14 / 全 16、期待結果の実質的な検査 14 / 全 16（頻度の復元経路および RPC 出力全体は既存テストでは押さえられない）。未変更分は前回の確認を引き継ぐ |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（対象差分内）。RPC の payload は計画された記録変更の副作用。S-1 で扱う |
| 継ぎ目 | 5 件（Decision あり 5 / なし 0）、対価が一部未実現 1 件（N-5） |
| 重複 | 新規 0 件。CLI 名の既存重複 1 件を解消 |
| タスク | チェック済み 24 / 全 24。2.1・8.1 の復元保証と 8.4 の現行指紋条件は未達 |

本体テストは `PI_*` / `SPIRITS_*` を除去して起動。初回の起動確認で REPL の PATH 上の別コマンドが Bun のオプションを拒否し、同 PATH の `biome` も引数を拒否した。正規の Bun 1.4.2 とリポジトリの check コマンドで実行し直した結果を上表に記録した。

### 前回指摘の解消状況
| 前回 | 結果 | 根拠 |
|---|---|---|
| C-1 別ステップの undo → reload で再表示 | **元の再現手順は解消。頻度の保証は未解消** | `/opsx-apply` を取り消すと記録は元の `runId` に戻り、再観測しても 1 件のまま。タスク 8.1 の 3 ケースと独立の対照実測で確認。別の `/opsx-propose` を取り消す経路と旧形式の記録に反例あり（今回 C-1・C-2） |
| W-1 ログの指紋不一致 | **未解消** | ログは更新されたが、Phase A 直後・判定直前とも現行指紋が先頭行と不一致。今回 W-1 / U-1 |
| W-2 tmux の測定結果の帰属 | **解消** | `tasks.md:47,64,93` に 131/0 は別作業を含む結果で、この変更単独の証拠としないと明記。現行ツリーの再実行も 131/0 |
| G-1 verify の CLI 名リテラル | **解消** | `packages/spirits/src/verify/change-root.ts:70` も `OPENSPEC_CLI_NAME` を参照。製品コードの CLI 名のリテラルは `packages/spirits/src/constants.ts:997` の 1 定義だけ |
| G-2 `~` / `~/` が未検査 | **解消** | `packages/spirits/test/harness-intent-transcript.test.ts:864` は home を渡して `~` 単体・`~/`・非対象の接頭辞・`@` を検査。pass |
| U-1 Python を起動する 1 件 | **未解消** | 今回も起動不可。現行指紋に一致する全件ログなし |

前回が解消済みとした `@` のホスト公開 read 経路、renderer と LLM 投影、通常の追加入力および実 routing の木移動ケースは関連テストで再確認。公式 guard（前回 U-2）は `/tmp/spirits-artifact-root` の tarball、SHA-256 `acb943e33e71fe6f4db786f869724d3f43fa20dccac5d6b6b7e0d7461831a2f0` を使って再測定し、公式ルートの判定が一致。前回の非 TUI の「新規表示 entry を出さない」は維持されているが、今回追加された `runId` の公開範囲は S-1 で別に扱う。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | transcript モジュール | 境界 | `packages/spirits/src/index.ts:42,218`、`packages/spirits/src/harness/intent/transcript.ts:19` | 4・5 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-RESOLVE | なし |
| N-2 | entry で 2 つの既存パーサーを注入 | 境界 | `packages/spirits/src/index.ts:38,49,218` | 3・5 | ARCH-SPIRITS-LAYER、ARCH-CYCLE、ARCH-DUP | なし。兄弟層を直接 import せず既存解析を使う |
| N-3 | input / tool_call / settle 購読 | 拡張点 | `packages/spirits/src/harness/intent/transcript.ts:142,157,165` | 1・2 | ARCH-PI-BOUNDARY | なし |
| N-4 | TUI 表示 entry と renderer | 拡張点 | `packages/spirits/src/harness/intent/transcript.ts:121,185` | 4 | ARCH-PI-BOUNDARY | なし |
| N-5 | 永続 `spirits_step.runId` と routing→commands / transcript への引き渡し | 境界 | `packages/spirits/src/routing/phase.ts:187,202,327,438`、`packages/spirits/src/routing/register.ts:211`、`packages/spirits/src/commands/register.ts:590` | 2・4・5、継ぎ目 5 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE | C-1・C-2・S-1 |

新規依存パッケージ・許可表の変更・ホストソース差分はなし。関連テストの差分は記録 payload の検査追加と登録失敗時の検査追加で、skip、削除、アサーションの緩和は確認されなかった。

### 指摘

#### CRITICAL
- **[C-1] 別の propose を取り消してから reload すると、元の propose の意図が再表示される**
  - 場所: `packages/spirits/src/routing/phase.ts:338-344,438-446`、`packages/spirits/src/commands/register.ts:586-590,613-619`、`packages/spirits/test/harness-intent-transcript.test.ts:657,780`。
  - 根拠: 実 routing・commands・transcript を FakePi に登録して測定。物理モデルで propose の開始確認を有効にし、propose A を通して 1 件表示 → propose B を確認でキャンセル（`action: handled`）→ 新 runtime の `session_start(reload)` → A のファイルを再観測 → settle。キャンセル直後の phase は A に戻るが、最新 `spirits_step` には B の ID が残り、reload が B を復元する。表示 ID は `[A, B]`、エラー 0。`changed` はステップ**名**だけを比較し、両方が `opsx-propose` のため A の訂正記録が出ない。既存の同名 undo テストには reload がなく、undo+reload テストは異名の `/opsx-apply` しか取り消さない。頻度の MUST とタスク 2.1 の検証条件に反する。
  - 修正先: 実装・回帰テスト。
  - 推奨: 訂正記録の要否に `runId` の差も含め、同名でも元の ID を書き直す。同名キャンセル → reload → 再観測のテストを追加する。対象外にするなら同名取消後の復元を例外とするよう意図と spec を狭める必要があり、取り消した ID の復元と 2 回目の表示が残る。
- **[C-2] `runId` のない旧セッションは、再読込のたびに同じ propose を未表示と扱う**
  - 場所: `packages/spirits/src/routing/phase.ts:209-215,327-329,466-475`、`packages/spirits/src/harness/intent/transcript.ts:175,246-249`、`openspec/changes/show-intent-after-propose/design.md:35,95-97`。
  - 根拠: 基点は `spirits_step` を `{ step }` で保存する。これを seed に実 phase・transcript で二つの新 runtime に順に復元し、毎回同じファイルを再観測した。表示は 1 → 2 件、両者の ID は異なり、開始記録は `{ step }` のまま。`restoreStep` が保存されない UUID を作るため、次回も照合が外れる。旧記録を復元する経路は design が扱っており、Decision 2 とタスク 8.1 の「真の開始だけが採番」に反する。
  - 修正先: 実装・回帰テスト。
  - 推奨: 旧形式を読む際だけ、同じ永続ステップ記録の `entry.id` から安定した識別子を導き、二度の復元で表示が増えないことを確かめる。対象外にするなら旧形式の進行中 propose を頻度保証から明示的に除外する必要があり、再観測のたびに再表示し得る挙動は残る。

#### WARNING
- **[W-1] 前回同様、`suite-run.log` は現在の作業ツリーに一致しない**
  - 場所: `openspec/changes/show-intent-after-propose/suite-run.log:1`、`openspec/changes/show-intent-after-propose/tasks.md:82`。
  - 根拠: Phase A 直後と判定直前はともに `11beda8ea1945bdac1ea8d13b886e827b504983eb3640ac6e64ca818929918c9`。先頭行は `ccda94ce3a1e8ac7b8ec4ec0b8987f56c9573ddf2f20d3b68453ef0094680e29`。ログには `bash scripts/test-clean-env.sh check test`、1929 pass / 0 fail と対象ケースの pass 行があるが、現行の証拠には採用しない。指紋には未追跡の `.spirits/settings.json` も含まれ、その mtime はログより後。ただし差がその 1 ファイルだけとは確認していない。
  - 修正先: 実行証拠。
  - 推奨: 別作業とローカル設定を含め検証対象の作業ツリーを固定し、その状態でログを取り直す。対象外にするなら U-1 が残り、今回のアーカイブ不可判定は変わらない。

#### SPEC
- **[S-1] 「RPC の出力は変更前と同じ」が、既存イベントの payload に適用されるか不明**
  - 場所: `openspec/changes/show-intent-after-propose/specs/opsx-intent/spec.md:10-11,27-30`、`openspec/changes/show-intent-after-propose/design.md:54-55`、`packages/spirits/src/routing/register.ts:211`、`packages/spirits/test/harness-intent-transcript.test.ts:516`。
  - 根拠: 表示 entry に対する TUI gate は機能する。一方、基点は RPC でも `spirits_step` に `{ step }` を append し、現在は同じ RPC 入力で `{ step, runId }` が書かれることを実登録＋FakePi で確認した。Pi は `entry_appended` の `entry` に永続記録を載せ、RPC で転送する（公開 host JSON 仕様と linked host の `agent-session.js:2889-2894`、`rpc-mode.js:240-242`）。既存イベント種別と件数を残すことと、データまで不変とすることは別。design は前者を読めるが、シナリオの THEN は後者も要求する。既存テストは transcript 単独で、routing の entry を観測しない。
  - 修正先: spec / design または実装（利用者判断）。
  - 推奨: 既存イベントのフィールド追加を許すなら、最小は THEN を「意図表示に由来する出力・イベントを増やさない」と明記して統合テストで固定する。N-5 の公開形式への影響も design に追記して残す。payload 不変が必要なら、非 TUI の `spirits_step` から追加フィールドを取り除き、復元時に識別できる経路を実装して実 RPC 出力を固定する。対象外にするなら既存 payload の比較を保証から外すと明記し、RPC クライアントには追加フィールドが見え続ける。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 別作業の tmux 変更とローカル設定**（参考: WARNING / 置き理由: 再検証の対象外）: `scripts/tmux-verify.sh:582`、`scripts/tmux-verify.test.sh:515`、`openspec/specs/verification-harness/spec.md`、`.spirits/settings.json:2`。前回も切り分けられた別作業。対象変更に取り込まず、tmux 合格の測定条件と指紋の入力としてだけ扱う。対象外のままなら、単独差分での tmux 合格を主張しない。

### 未検証の項目
- **[U-1] `off blocks nothing and records nothing`**
  - 場所: `packages/spirits/test/guard-integration.test.ts:207-215`。
  - 理由: `python3` を起動するため本 run の実行規則で除外した。`suite-run.log` の該当 pass 行は現行指紋と不一致（W-1）。
  - 決着に必要なもの: 実行できる隔離環境、または作業ツリーを固定した実行で先頭行が一致する `suite-run.log`。対象外にしても全件確認の欠落は残り、判定は変わらない。

### 意図からの照合
- 対象観測と表示は A-1〜A-4・A-6、runId の採番・復元は A-5、登録とテストは A-7・A-8 に辿れる。共有 CLI 名は補助解決（A-3）とタスク 8.3。新規ステップ・保存ツール・入力書き換え・ストア専用処理の追加なし。RPC 出力との食い違いの可能性は A-6 と S-1 で照合し、別に二重計上しない。
- 4 項目は 8 + 16 + 6 + 1 = **31 行 / 上限 60 行**。超過なし。

### verify1 との突き合わせ
verify1 は渡されていないため省略。前回の独立した結論を、今回変更していない箇所に限って引き継いだ。

### 次の手順
- C-1・C-2 を apply で修正し、同名取消→reload と旧形式の二度の復元を回帰テストにする。
- S-1 について既存 RPC イベントの payload を保証するかを決める。
- U-1 の全件ログは他の全編集の後に現在の指紋で取り直し、本レポートを指定して再検証する。