# 検証レポート: fix-verify-load-sync

検証日時: 2026-12-07 (UTC)。対象: `openspec/changes/fix-verify-load-sync/` (proposal / specs / design / tasks)。スキーマ: spec-driven。`openspec validate fix-verify-load-sync --strict` は exit 0。

## サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 6/6 タスク完了 (残数 0)、ADDED 要件 1 件を確認。ゲート 3.1〜3.3 をすべて再実行して裏取り |
| 正確性 | 1/1 要件を実装でカバー、2/2 シナリオをテストでカバー |
| 一貫性 | 準拠 (D1・D2 の決定、Non-Goals の範囲維持を確認) |

スキップしたチェックはない。

## 検証内容

### 完全性

- **タスクの完了**: `taskTrackingConfigured: true`、progress 6/6、remaining 0。未完了タスクなし。
- ゲートタスクはすべて検証側で再実行して確認した:
  - **3.1**: `bun run check` → exit 0 (biome + tsc、書き換えなし)。
  - **3.2**: `cd packages/spirits && bun test` → 1826 pass / 0 fail。`bash scripts/test-clean-env.sh` → 全スイート ok、tmux-verify スイート 125 passed / 0 failed、summary 「all suites passed with no spirits or pi variables in the environment」。スイート後も `scripts/tmux-verify.sh check` が clean (exit 0)。
  - **3.3**: 実測証拠として `/tmp/fvl-capture2.txt` (2026-12-07 00:44) を確認。(1) TUI ヘッダに `spirits v0.0.0-fix-verify-load-sync` が表示され、ビルド注入版と一致。(2) 画面・記録の grep で "verification report saving" は 0 件。(3) `scripts/tmux-verify.sh check` は clean。
- **仕様範囲**: 仕様差分は ADDED 1 件 (「保存手段の登録はロード窓中のホスト能力に依存しない」、シナリオ 2 件)。REMOVED・RENAMED なし。要件は実装済み: `src` 全体で `getActiveTools`/`setActiveTools` の呼び出しは `syncActive` (packages/spirits/src/verify/register.ts:177-186) のみで、その呼び出し残 (200, 209, 277, 287, 296) はすべて `input` / `agent_settled` / `session_start` / `session_tree` ハンドラ内。ファクトリ末尾 (register.ts:366-371) はコメントのみ。

### 正確性

- **要件実装マッピング**: 要件 1/1 が実装に対応。登録末尾の `syncActive()` 除去 (design D1) によりロード窓中はアクティブ集合に一切触れない。初期同期は `session_start` ハンドラ (`resetStepState()` の後の `syncActive()`) が担当し、コマンドサーフェース (index.ts:213) が verify レイヤー (index.ts:254) より先に登録されているため、リロード時のステップ復元後も最初のセッション開始で集合が収束する。
- **シナリオの対象範囲**: 2/2 がテストでカバー (packages/spirits/test/extension-degradation.test.ts):
  - シナリオ「ロード窓中にアクティブ集合へのアクセスを拒否する環境での読み込み」: テスト "a host that refuses the active set during loading keeps the save tool and stays quiet" の (a) ファクトリ non-throw、(b) `TOOL_NAME_VERIFY_REPORT_SAVE` 登録、(c) `session_start` 2 回で "verification report saving" 通知 0 件、(d) 素の入力で `pi.errors` 空。
  - シナリオ「ロード完了後の有効化と無効化」: 同テストの (e) `source: "extension"` のスタータでステップを開くとツールが active 集合に入る (verify ハンドラは source 判定で CLI を読まず返回するため openspec CLI の実呼出を避けている)、(f) 素の入力でステップが終わるとツールが外れる。
  - 回帰の赤も再現確認した: HEAD (修正前) の作業ツリーを `git worktree` で切り出して新テストを走らせたところ、(c) の箇所 `Expected length: 0, Received length: 1` (誤った劣化通知 1 件) で失敗し、リロード復元テストは通る。tasks 1.1/1.2 の主張と一致。修正後のツリーでは全て pass。

### 一貫性

- **設計の遵守**:
  - D1: 登録末尾の `syncActive()` 除去とコメント更新が実装どおり。コメントは「初期同期は `session_start` ハンドラが所有し、リロード時のステップ復元はコマンドサーフェースが先に走る」事実を记载し、design Decision D1 を参照している。
  - D2: テストは extension-degradation.test.ts に置き、`HostWithLoadRestrictedActiveTools` (FakePi subclass、`restricted` フラグ中のみ throw) でロード窓を再現。ファクトリ呼び出し中は true、`session_start` fire までに false へ戻す。検査項目 (a)〜(f) とリロード復元ケース (`STEP_ENTRY_TYPE` 記録の branch で `reason: "reload"`、次の入力より前に active 集合を確認) が設計と一致。
  - Non-Goals の範囲維持: `optional()` / `DEGRADED_NOTICE` (index.ts) の差分なし、FakePi 本体の差分なし、宿主ピン `@earendil-works/*@1.6.0` は bun.lock で HEAD と同一 (drift なし)。
- **コードパターンの一貫性**: 新規テストは同ファイルの既存パターン (Fake subclass の doc コメント、spec/design の参照コメント、expect スタイル) に従う。逸脱はなし。

## 優先度別の問題

### 重大

なし。

### 警告

1. **変更の宣言スコープ外の作業ツリー変更: `bun.lock`** — `git status` に `bun.lock` の未コミット差分 (74 行) があり、`@aws-sdk/*` (3.981.0→3.981.2 等) と `@babel/runtime` (7.29.14→7.29.17) の推移依存のバージョン上げが含まれる。proposal の Impact は「コード: register.ts とテスト。固定値・配布物への影響なし」であり、依存変更は宣言されていない。宿主ピンは不変だが、発生源は未帰属 (並行セッションまたは frozen でない `bun install` の可能性)。推奨: 発生源を確認し、意図する変更であれば別途レビューしてコミット (`PI_ALLOW_LOCKFILE_CHANGE=1` が必要)、無関係であれば復元してから本変更をコミットする。本変更のコミットに混入させないこと。

### 提案

1. **task 3.3 の証拠が /tmp にのみ存在する** — `/tmp/fvl-capture2.txt` / `fvl-run.out` / `fvl-run2.out` は一時的な場所であり、アーカイブ後に再確認できない。必要であれば capture を変更ディレクトリまたはリリースノートに残してから進める (任意)。

## 最終評価

重大な問題はありません。考慮すべき警告は 1 つあります (bun.lock のスコープ外 drift)。アーカイブの準備ができました (改善点が指摘されています)。検討すべき提案は 1 件あります。