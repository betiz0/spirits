## 検証レポート: contain-tsrepl-async-errors

### サマリー
| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 23/23 タスク、20 要件 (ADDED 16 / MODIFIED 4) すべてに実装対応。REMOVED / RENAMED なし |
| 正確性 | 20/20 要件を実装。56 シナリオのうち 53 をテストまたは互換ランナー項目で確認、3 を未カバー |
| 一貫性 | design D1〜D12 に準拠。軽微な逸脱 2 件 (いずれもアーティファクト側の記述) |

### 検証で再実行したゲート

| コマンド | 結果 |
|---|---|
| `openspec instructions apply --json` | 23/23、`remaining: 0` |
| `openspec validate contain-tsrepl-async-errors --strict` | 有効 |
| `bun run check` | exit 0 (biome・tsc の報告 0 件) |
| `cd packages/spirits && bun test` | 1648 pass / 0 fail (130 ファイル) |
| `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-test --out /tmp/spirits-inputs-check` | 生成物 4 ファイルのみ、`Embedded cell child body: 42052 bytes` |
| `bun scripts/check-managed-pi-bundle-version.ts …` | exit 0 |
| `rg -n "プロセス全体が応答\|await null" packages/spirits/src docs` | 0 件 (タスク 4.2 の併せて確認どおり) |

### 要件 → 実装マッピング (抜粋)

| 要件 | 実装 | テスト / 互換項目 |
|---|---|---|
| tsrepl の実行プロセス | `repl/supervisor.ts`、`repl/child-entry.ts:120-560`、`tools.ts:139-191` | `child-entry.test.ts:19`、`supervisor.test.ts`「初回セルで 1 度だけ起動する」、`rlm-hostfn.test.ts:289` |
| 子の起動と終了の時期 | `supervisor.ts:212-229` (close は非永続)、`tools.ts:217-221`、`child-entry.ts:502-523` (見張り Worker)、`rlm/hostfn.ts:163-225` | `tools.test.ts:40`、`child-entry.test.ts:404`、互換項目 `no orphan cell child when the host is killed` (`run.ts:1141`) |
| 子の起動環境にセッションの起動ファイルを読み込まない | `supervisor.ts:84` (`--no-env-file run -`)、`:303` 中立 cwd、`:509` 削除 | `child-entry.test.ts:256`、`supervisor.test.ts`「中立の作業ディレクトリと --no-env-file」、互換 `cell child ignores the project .env and preload` |
| 失敗の発生元による帰属 / 確定前の失敗 / 発生元を証明できない失敗 | `child-entry.ts:123` (AsyncLocalStorage)、`:147` (guards)、`:338` (`setTimeout(…,0)` → `setImmediate`) | `child-entry.test.ts:34/107/122/134/171/186/246` |
| 子を失ったセルの結果・outcome・進行中の呼び出し | `supervisor.ts:55` (猶予 1000ms を局所定数に)、`:66` (`PARENT_CUTOFF_MARGIN_MS`)、`:458`、`:826`、`:395` | `supervisor.test.ts:236-330`、`tools.test.ts:223`、互換 `tsrepl cell cut short by timeout loses its state` |
| ホスト関数の中継と値の境界 | `protocol.ts:164-199` (encode/decodeArgs)、`:277-310` (Untransferable)、`child-entry.ts:484/556`、`supervisor.ts:516-545` | `protocol.test.ts`、`child-entry.test.ts:279/311/322/341/365/381` |
| ログの子実行フィールド / 中身を含めない | `metrics.ts:90-96`、`format.ts:63-100` | `tools.test.ts:181/223/274`、`child-entry.test.ts:228` |

アーカイブ安全性: MODIFIED 4 要件 (`timeout`、`同期実行の watchdog`、`セルの直列実行と出力の分離`、`セル実行ログに中身を含めない`) は本仕様に同名があり、差分ブロックは本仕様の既存シナリオをすべて含んだ supersets (欠落 0)。ADDED 要件名の本仕様との重複もなし。

### 重大
なし。

### 警告

1. シナリオ未カバー: 相対 import の 2 件 — `specs/tsrepl/spec.md:49` (相対 import はセッションの作業ディレクトリが基準) と `:193` (chdir の後の相対 import は子の変更を追う)。実装は存在する (`child-entry.ts:383-386` の `cellToolContext.cwd` が子自身の `process.cwd()` を返し、`:199/:269` の `#follow()` がセッション cwd を追う) が、子プロセスの中で `use("./x.ts")` を実行するテストが無い。既存の相対 import テストは in-process の `Repl` を直接叩いている (`hostfns.test.ts:70`、`cell.test.ts:441`)。
   推奨: `packages/spirits/test/child-entry.test.ts` に、セッションディレクトリへ `cell-utils.ts` を置いて `await use("./cell-utils.ts")` するケースと、セルで `chdir` した先の `moved-utils.ts` を読むケース (Pi 側同名モジュールを読まないこと) を 2 件追加する。
2. シナリオ未カバー: 環境変数の変更は Pi に及ばない — `specs/tsrepl/spec.md:197`。cwd 側は `child-entry.test.ts:352` で検証済みだが、env は `.env` 非継承のみ (`:256`) で、セルが `process.env` を書いた後に `sh()` 側が空であることを確認する検査が無い。
   推奨: 同上テストに `p.env.SPIRITS_PROBE = "in-child"` → 次セルの `sh("printf '%s' \"$SPIRITS_PROBE\"")` が空、を追加する (互換項目 `cell child ignores the project .env and preload` にも同じ観測を載せられる)。
3. tasks.md の確認ケースの所在が実テストと食い違う — tasks 3.1 / 3.2 / 3.3 と 4.1 は `packages/spirits/test/hostfns.test.ts` と `test/cell.test.ts` にケース名を挙げるが、`hostfns.test.ts:26-330` に `goal()`・IPC・分割要求・越えられない値のケースは無く、`cell.test.ts` にも「後着は注記を載せたセルに記録され…」は無い。実カバーは `child-entry.test.ts:279/311/322/341/381`、`rlm-hostfn.test.ts:289`、`tools.test.ts:223`、`format.test.ts` にあり、挙動自体は検証済み。
   推奨: `openspec/changes/contain-tsrepl-async-errors/tasks.md` の 3.1 / 3.2 / 3.3 / 4.1 の「確認」を実ファイル名・実ケース名へ書き換える。

### 提案

1. design.md D2 の重複記述 — `design.md:62` に「`close()` は持っている子を止めるだけで…`session_before_switch` / `session_before_fork` は同じツールを使い回す…」が同一段落内に 2 回ある。1 回に統合する。
2. design.md:62 の簡体字混入 — 「同じツール实例を使い回す」を「同じツール実体 (インスタンス) を使い回す」へ修正する。
3. pid の直接比較が無い — シナリオ「子は Pi プロセスと別である」「同じ tsrepl の 2 つのセルは同じ子で走る」の THEN は pid を基準にしているが、`child-entry.test.ts:406` は `pid > 0` と消滅のみを確認している。`expect(childPid).not.toBe(process.pid)` と 2 セル間の pid 一致を 1 行ずつ足すと、仕様の THEN と検査が一致する。

### 最終評価
重大な問題はありません。考慮すべき警告は 3 件あります。アーカイブの準備ができました (改善点が指摘されています。提案 3 件)。

未検証のチェックはありません (タスク追跡・仕様範囲・要件実装マッピング・シナリオの対象範囲・設計の遵守・コードパターンの一貫性のすべてを実行)。警告 1・2 は実装の欠落ではなく子プロセス経由のテスト欠落、警告 3 と提案 1・2 は成果物側の記述修正で、いずれも `/opsx-sync` とアーカイブ前に直せば証跡が揃います。