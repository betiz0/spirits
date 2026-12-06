# 検証レポート: verify-save-before-display

## サマリー

| 観点 | 状態 |
|------|------|
| 完全性 | 9/9 タスク完了、要件 6 件 (ADDED 2 / MODIFIED 4) |
| 正確性 | 6/6 要件を実装でカバー、シナリオ 44 件すべてカバー |
| 一貫性 | 準拠 (設計 Decision 1-5 すべて遵守、コードパターン一致) |

スキップしたチェック: なし (taskTrackingConfigured=true、仕様・設計アーティファクトとも存在し非空、REMOVED/RENAMED 要件なしのため対象外のチェックはない)。

## 完全性

**タスクの完了**: `openspec instructions apply` の progress は 9/9 (remaining 0)、`taskTrackingConfigured: true`。`tasks.md` の全 9 タスクが完了済み。

**仕様範囲**: `specs/verification-report-saving/spec.md` (ADDED 2 / MODIFIED 2) と `specs/sprt-opsx-verify-deep/spec.md` (MODIFIED 2) の両方が存在し非空。全 6 要件に実装を確認 (正確性の表参照)。REMOVED / RENAMED 要件なし。

**タスク 3.2 の docs 側**: `docs/spirits-managed-pi.md` に検証レポートの説明は存在しない (grep で verify / 検証レポート関連の記述なしを確認)。同期対象の記述がなく、README のみ更新が完全なスコープである。欠落ではなく事実上のスコープ確認。

## 正確性

**要件実装マッピング** (ADDED + MODIFIED 6/6):

| 要件 | 実装 |
|------|------|
| ADDED: 検証対象が一意なら確認なしで検証へ進む | `packages/spirits/src/verify/pin.ts:120` (autoSelect: selected / candidates / unresolved の 3 outcome、凍結 pin は CLI reads 0)、`packages/spirits/src/verify/register.ts:80` (isOmittedName: 空または `--` 始まりの第 1 引数を名前省略として扱う)、`register.ts:188-194` (selected のみ対象名を 1 回表示、interactive=notify / print・json=stderr) |
| ADDED: レポートを先に保存し保存済み本文をモード分担で表示する | `packages/spirits/src/verify/tool.ts:73-99` (成功 content=`saved: <path>`+本文 1 回、失敗 content=header+理由+本文、isError)、`register.ts:286` (onSaveFailed で obligation 消費) |
| MODIFIED: 検証対象は入力から固定し、モデルの申告では動かない | `pin.ts:101` (offer は固定済みなら no-op)、`register.ts:154-197` (保存先は開行の関数、自然文・モデル申告では動かない、`--store` は開行から保持) |
| MODIFIED: 検証プロンプトの再生成に依存しない | `register.ts` は lifecycle イベントのみ購読 (テスト `verify-report-nudge.test.ts:240`「the layer subscribes to lifecycle events only」) |
| MODIFIED (deep): 検証レポートの出力 | `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:376-382` (保存先行、モード分担の表示、全文再出力なし、失敗時は理由と未保存を報告、未固定拒否時の開き直し案内) |
| MODIFIED (deep): 保存手段がある環境では検証を開いた行から変更名を取る | `SKILL.md:26,60-61` (自動選択・複数なら問い合わせ・名前省略・停止、保存手段なし環境は従来どおり会話推定を維持) |

**シナリオの対象範囲** (44 件すべてカバー):

- verification-report-saving (28 件):
  - 自動選択 3 境界: `test/verify-report-pin.test.ts:182,192,202,212` (単一 selected / 複数 candidates / CLI 失敗・空リストは unresolved で停止)、store 境界 `:220-236`。
  - 開行からの統合: `test/verify-report-register.test.ts:364` (自動選択+1 回表示)、`:382` (stdout モードは stderr)、`:395` (複数なら non-pin、回答 beta で固定)、`:412` (不正な明示名は自動選択へフォールバックしない)、`:425` (一覧失敗は un-pinned)、`:439` (store のみの開行は store 内で自動選択、listChangeNames に s1 のみ到达)。
  - 保存先行と本文一致: `test/verify-report-tool.test.ts:125` (成功時 path+本文 1 回)、`:145` (失敗時 reason+本文、obligation 消費)、`test/verify-report-save.test.ts` (排他作成・I/O 失敗)。
  - 督促境界: `test/verify-report-nudge.test.ts:105` (pinned 未保存は 1 回督促)、`:172` (明示失敗後は督促・通知なし)、`:257` (pending settle は督促せず nudge slot も消費しない)。
  - モード分担の実測: `mode-split-verify.md` §2 (TUI tmux: 結果行に全文・verify1.md バイト一致、JSON/RPC: tool_execution_end が本文+details.path、print: stdout は最終 assistant テキストのみ・保存のみ)、§自動選択・§問い合わせの実機観測記録あり。
  - 互換Runner: `compat-verify-report-evidence.json` で `saved-body-on-tool-result-event` / `auto-select-no-name-saved-the-store-change` / `auto-select-notice-on-the-wire` / `pending-settle-demanded-nothing` がすべて true、`all-holds: true`。旧 `chat-echoes-saved-body` はコード側に残存なし (差し替え済み)。
- sprt-opsx-verify-deep (16 件): SKILL.md 本文の規定 (`:26,60-61,376-382`) でカバー。自動選択・問い合わせ・保存先行表示は `mode-split-verify.md` §d-verify 起動の実機観測 (同梱スキル配送、`d-verify1.md` への prefix 正しい着地、本文バイト一致) と `test/bundled-skills.test.ts` で確認。

## 一貫性

**設計の遵守** (Decision 1-5 すべて準拠):

- Decision 1 (対象決定は verify 内、routing 拡張なし、ツールに変更名パラメータなし): `tool.ts` の parameters は `body` のみ。routing への新拡張点なし。
- Decision 2 (開行で決定した対象を保存先へ引き継ぐ、自然文・モデル申告では動かない): `register.ts:154-197`、テスト `verify-report-register.test.ts:255` (後続入力の別名で保存先不动)。
- Decision 3 (ツール結果からの表示、カスタム renderer 導入なし): verify 層は `host:pi-coding-agent` のみ import (`tool.ts:12-13`)。`convention-registry.md` の `spirits:verify` 許可表どおり (pi-tui 不可)。
- Decision 4 (失敗時は本文+理由を表示して終え、督促は未attemptのみ): `tool.ts:83-95` + `register.ts:286-290`。督促は obligation が残る (未attempt) のみ発火。
- Decision 5 (d-verify の本文条件を保存手段の有無別に更新): `SKILL.md:26` に「保存手段が有効でない環境では、従来どおり省略時に会話から推定する」を維持。

**コードパターンの一貫性**: 新規文言・しきい値はすべて `src/constants.ts:976-1030` に集約 (auto-selected 通知、no-active-changes 理由、save-failed header)。フラグ接頭辞は file-local (`register.ts:74`)。既存の verify 層のスタイル (注入点、結果型、doc comment 慣例) と一致。逸脱なし。

## 検証コマンド (本次再実行)

- `openspec validate verify-save-before-display --strict` → exit 0 (「変更 'verify-save-before-display' は有効です」)
- `bun run check` → exit 0 (biome 29 files / tsc scripts / tsc spirits)
- `cd packages/spirits && bun test` → 1805 pass / 0 fail (134 files)
- verify 関連 8 テストファイル単体 → 116 pass / 0 fail

## 問題

**重大**: なし。

**警告**: なし。

**提案**:

1. `packages/spirits/src/verify/register.ts:188-197`: `autoSelect()` が `unresolved` を返すとき reason が破棄され、製品側は無表示になる。仕様シナリオ「解決できない対象は停止する」の THEN は「候補または理由を表示する」であり、現在はモデル指示で実現されている (深い検証: `SKILL.md:61`「理由を伝えて終わる」、既定検証: 生成プロンプトの聞き返し)。MUST 級の「別候補へ切り替えずに止まる」は充足済み。製品側で保証するなら、unresolved 分岐に `outcome.reason` の stderr / notify 表示を 1 行追加する (candidates 分岐はモデルが一覧を出して問い合わせるため追加不要)。

## 最終評価

重大な問題や警告はありません。検討すべき提案が 1 件あります。アーカイブの準備ができました (改善点の指摘あり)。