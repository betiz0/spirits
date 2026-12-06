## Deep Verification Report: fix-verify-load-sync

- 検証対象: `7bde2d7f66c58057491f22beaf143d9cea59c56b..7bde2d7f66c58057491f22beaf143d9cea59c56b`（未コミット変更あり。既定ブランチ `origin/main` との merge-base は HEAD と同じ）。対象は変更成果物と、`register.ts`・`extension-degradation.test.ts`・`bun.lock` の差分。
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh`（`check`、`cd packages/spirits && bun test`、installer、tmux-verify）。`bash scripts/test-clean-env.sh check install` と、関連3ファイルの `bun test` も個別実行。
- strict 検証: `openspec validate fix-verify-load-sync --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。検査側も差分なし）
- verify1 レポート: `openspec/changes/fix-verify-load-sync/verify1.md`（独立検証後に参照）
- モード: 通常

### 判定
**UNVERIFIED** — archive 不可。実装の回帰テストと公式 Pi 1.6.0 の起動確認は成功。tmux-verify **スイート**の完走は未確認。CRITICAL 0、WARNING 2、SPEC 0、SUGGESTION 1。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1826 成功 / 0 失敗（135 ファイル）、installer 97 成功 / 0 失敗、tmux-verify は82アサーション成功後に中断（完走・終了コード未取得）。関連3ファイル 68 成功 / 0 失敗は再実行分 |
| 規約検査 | 正本の SHALL 9 規約すべて成功 / 失敗 0。`architecture-conventions.test.ts` の実リポジトリ検査を全 Bun スイート内で実行し、層・宿主境界・循環・重複の基数を確認。`bun run check` も exit 0 |
| 未検証 | 1 件 |
| 要件 | 意図どおり 1 / 全 1 |
| シナリオ | 挙動を確認 2 / 全 2、テストが実質的 2 / 全 2 |
| spec 外の変更 | 挙動変化を確認 0 件 / 挙動変化未確認の依存解決差分 1 件（W-1） |
| 継ぎ目 | 製品への追加 0 件、対価未実現 0 件 |
| 重複 | 1 件（テスト内のホスト例外文言） |
| タスク | チェック済み 6 / 全 6。3.2 の tmux-verify スイートのみ今回の完走未確認 |

### 要件・設計・タスクの照合
- **ロード窓中にアクティブ集合へのアクセスを拒否する環境での読み込み**: `packages/spirits/src/verify/register.ts:344-371` はツールとプロンプト節を登録して `wired` を立てるが、ファクトリ内でアクティブ集合を読まない。同期呼び出し5箇所（同 `:200,209,277,287,296`）はすべてイベント内。`packages/spirits/src/index.ts:124-155,254` の `optional()` と劣化通知は不変。本当に購読が拒否される既存テストは登録されず通知1件、新規テストは登録あり・通知0件を検査する。基点のアーカイブを一時領域に展開し、新テストだけを載せた実行では新ケースの `extension-degradation.test.ts:332` が通知1件（期待0件）で赤。現在は緑。リロードケースは両方で緑。タスク 1.1、1.2、2.1 と D1、D2 に一致する。
- **ロード完了後の有効化と無効化**: `packages/spirits/src/routing/register.ts:272` → `packages/spirits/src/routing/phase.ts:322-353` がステップを更新し、`packages/spirits/src/verify/register.ts:190-212` が集合へ反映した後で拡張由来入力を振り分ける。新テストの `extension-degradation.test.ts:338-344` は実際のルーティングと verify ハンドラを使う。CLI だけを通らない。未解決のステップは次の素の入力で閉じ、同じツール名だけが除去される。ツール登録自体は `packages/spirits/src/verify/tool.ts:92` の `defaultActive: false` で区別される。既存テストでも継続・中断・別ツールの保持を確認した。
- **最初の同期と復元（D1）**: `packages/spirits/src/index.ts:213,254` の順で登録し、`packages/spirits/src/commands/register.ts:573-588` が先に branch のステップを復元、`packages/spirits/src/verify/register.ts:280-287` が pin・督促状態を初期化してから同期する。次入力前の復元を `extension-degradation.test.ts:350-360` が検査する。逆向き（ステップなしで古い有効集合に残ったツールの除去）は既存 `a session start takes the tool back out` が検査する。並行処理の追加、保存・採番・CLI・通知ポリシーの変更はない。
- **タスク 3.1〜3.3**: 型・整形ゲート、全 Bun テスト、installer は上記の通り。公式 Pi 1.6.0 の起動を別途再測した。fresh temp に `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-fix-verify-load-sync --out /tmp/spirits-deep-fvl.IcJPZPyJ/bundle` で生成した bundle の SHA-256 は `e84fb2b63f4d965e10ee661ef909ae5ffb761d9d6185ac6e3847945a0e705ad7`。隔離 HOME・`PI_*`/`SPIRITS_*` 除去・別 tmux ソケットで official launcher を起動し、(1) 200×60 の画面に `spirits v0.0.0-fix-verify-load-sync` と `spirits-extension.js`、(2) 同画面の全履歴に `verification report saving is unavailable` が0件、(3) C-d で終了し `tmux-verify.sh run` は exit 0、隔離状態での `tmux-verify.sh check` は `clean`（exit 0）。この起動確認と、U-1 のランナー自体の試験は別。
- **archive 時の差分**: ADDED 1件だけ。既存要件の見出しは `openspec/specs/verification-report-saving/spec.md:9` と一致し、既存要件の置換・削除を要求しない。既存検査の削除、skip、アサーション緩和、規約の例外追加なし。

### 継ぎ目一覧
なし。D1 は既存 `session_start` の所有を明示するだけ。D2 の `HostWithLoadRestrictedActiveTools` は既存 `FakePi` を継承するファイル内専用のテスト代役で、公開・共通拡張点にしない。追加された import 名は既に import 済みだった2モジュールの export であり、型・値とも新しいモジュール間依存なし。`bun.lock` の新しい推移依存は W-1 で扱い、spirits から新たに呼び出す境界とは区別した。

### 指摘

#### CRITICAL
なし。

#### WARNING
- **[W-1] 未宣言の推移依存更新が作業ツリーに混在**
  - 場所: `bun.lock:35,147-159,327,345-369`。
  - 根拠: `@aws-sdk/core` 3.981.0→3.981.2、`standardwebhooks` 1.1.1→1.4.1 と `@stablelib` の7パッケージ追加（binary、ed25519、hash、int、random、sha512、wipe）など。新しいインストールで解決される依存グラフは変わるが、製品の挙動差や新規直接依存は確認していない。`package.json`、Pi の公式 artifact・ピン、`pi-ai`・`typebox` のピンに差分なし。proposal の Impact や intent で説明されず、起因は未特定。
  - 修正先: 実装差分（依存変更の分離）。
  - 推奨: `bun.lock` をこの修正のコミットへ含めず、差分の持ち主を確認する。意図した更新なら別変更としてレビューする。対象外にすれば本修正の配布範囲は登録と回帰テストに戻り、作業ツリーの依存差分は別件に残る。いずれも U-1 が残る限り総合判定は変わらない。
- **[W-2] ロード拒否のホスト例外文言をテスト内で二重管理**
  - 場所: `packages/spirits/test/extension-degradation.test.ts:299,304`。
  - 根拠: 同じ API 制限を再現する両 override が同じホスト文言を別々に保持する。次のホスト更新で片方だけ直しても、新テストは例外本文を比較しないため、両 API の代役の記述が異なるまま通る。製品の挙動差はない。
  - 修正先: テスト。
  - 推奨: 例外文言を同ファイル内の単一定数にする。対象外にするなら、throw の有無の回帰検出は保たれるが文言が2箇所に残る。総合判定は変わらない。

#### SPEC
なし。

#### SUGGESTION
- **[G-1] 実ホスト測定の証拠を一時ファイルに依存させない**
  - 場所: `openspec/changes/fix-verify-load-sync/tasks.md:18`。
  - 根拠: verify1 の画面採取元は `/tmp` であり、消えると表示版・警告件数・後片付けを元画面から確認できない。今回分は上の実測節に版・bundle ハッシュ・警告件数・チェック結果を記録した。
  - 修正先: 検証証拠。
  - 推奨: 生の画面が後日必要なら対象変更に最小限の採取結果を残す。対象外にするならこのレポートの要約は残るが、生の画面を確認し直すには再測定が必要になる。総合判定は変わらない。

### 判定に数えない指摘
なし。

### 未検証の項目
- **[U-1] `bash scripts/test-clean-env.sh tmux-verify` の完走**
  - 場所: `openspec/changes/fix-verify-load-sync/tasks.md:17`、`scripts/tmux-verify.test.sh:271-294,629-648`。
  - 理由: 全スイート実行はツールの180秒制限で `extend-after-deadline` の途中に打ち切られた。`/tmp/pi-bash-f82c21b7fd7d909f.log` では当該スイートの成功82アサーションまでで、終了判定なし。再実行は、隔離サーバーであっても tmux の kill を禁止する利用者指示と、後続ケースの `python3` 実行を禁じる現在の実行制約に抵触するため行っていない。打ち切り時のソケットは後続確認でサーバーなし。verify1 の完走記録は今回のスイート証拠に採用しない。指紋に一致する `suite-run.log` は存在しない。
  - 決着に必要なもの: 許可された隔離環境でタイムアウトに余裕を持たせて当該スイートを完走させ、対象変更の `suite-run.log` に作業ツリー指紋・コマンド・終了コードまたは件数を記録する。対象外にして一部の成功だけを採っても、全スイート要件が残るため archive 不可のまま。

### 意図からの照合
- 辿れる: `register.ts` の除去は Anchor 2–4 と「やること」、2本の回帰テストは「やること」と「完了条件」。`optional()` と本当の登録失敗の1回通知は維持。公式ホストの起動確認は「完了条件」。
- 範囲外: W-1 は依存変更を求めない固定範囲から辿れず、公式ホストの成果物やピン自体は変えていない。次の候補は依存の別レビュー。変更由来とは断定しない。
- 4項目の本文は18行（空行・節見出し・依頼原文を除外）、上限60行以内。

### verify1 との突き合わせ
- W-1 と実装・テストの成立を独立に確認した。verify1 の「証拠が一時領域のみ」は G-1 として採用し、今回の実測要約を本文に残した。
- W-2 は新旧差分の同一文言を突き合わせて初めて数えた。判断理由は警告に記載。
- verify1 の tmux-verify 125/0 は前回の観測。今回は実行環境に完走を確認できず、規定の照合ログがないため、verify1 の archive 可判定を引き継がない。開始時・判定直前の作業ツリー指紋はともに `c6c73b67957654bf153fd8e39bd58d8fea62b00188901cf6ee03bfd172d5c1c4`（スイートの補完には未使用）。

### 次の手順
- archive は保留。U-1 を許可された環境で完走させ、指紋付きの `suite-run.log` で再検証する。`bun.lock` の差分は本修正と分離してレビューする。