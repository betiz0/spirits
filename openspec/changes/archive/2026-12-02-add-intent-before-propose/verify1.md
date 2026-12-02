## 検証レポート: add-intent-before-propose

### サマリー
| 観点 | 状態 |
|---|---|
| 完全性 | 19/19 タスク完了、要件 12 件（ADDED 12 / MODIFIED 0 / REMOVED 0 / RENAMED 0） |
| 正確性 | ADDED 12/12 要件をカバー、44 シナリオ（コード・スキル本文・実機記録で確認） |
| 一貫性 | 設計 D1〜D9 に準拠。提案 2 件 |

確認に使った証拠:
- `openspec validate add-intent-before-propose --strict` → 有効（exit 0）
- `bun test test/harness-intent-prompt.test.ts test/bundled-skills.test.ts test/extension-degradation.test.ts` → 50 pass / 0 fail
- `bun test test/architecture-conventions.test.ts` → 6 pass / 0 fail
- 実装: `packages/spirits/src/harness/intent/prompt.ts`、`src/index.ts:174`、`bundled-skills/definition.ts`
- 実機記録: `tasks.md` の 4.1〜4.5、5.1〜5.3

### 要件実装マッピング（主要）
| 要件 | 実装証拠 |
|---|---|
| 意図ファイルの置き場・内容・質問範囲・改訂 | `sprt-opsx-intent/SKILL.md:14-59` |
| 行数上限の共有 | `sprt-opsx-intent/SKILL.md:61`、`sprt-opsx-review-change/SKILL.md:63`、`sprt-opsx-verify-deep/SKILL.md:44`、一致検査 `test/bundled-skills.test.ts:322` |
| 節の追加 | `src/harness/intent/prompt.ts:63-78` |
| 節を足さない条件 | `src/harness/intent/prompt.ts:58-61, 84-104`、`test/harness-intent-prompt.test.ts` |
| 同梱スキルの配布 | `bundled-skills/definition.ts:17,34`、`test/bundled-skills.test.ts:298` |
| 既存の propose の起動経路 | 入力書き換え・新ステップ・保存ツールなし（差分は節の登録と同梱スキルのみ） |
| review の 2 段照合 | `sprt-opsx-review-change/SKILL.md:52-63,293` |
| deep-verify の照合 | `sprt-opsx-verify-deep/SKILL.md:36-44,113` |

### 提案
- **意図スキルに「範囲を広げるときは依頼の原文の節に追記する」規則が無い**
  `sprt-opsx-intent/SKILL.md:20` は改訂を「利用者が直接編集する」とだけ述べ、範囲拡大時の原文追記を明示していない。仕様「意図の改訂」と設計 D8 は追記を要求しており、review 側の 2 択（`sprt-opsx-review-change/SKILL.md:57`）には現れる。意図スキルにも 1 文追加すると基準が一箇所で完結する。
- **プロンプト指示型シナリオの自動テストは限定的**
  archive 後の `intent.md` 残存、添付の有無だけの記録、変更名だけの依頼、61 行時の超過指摘、強制プロンプトで節が描画されないこと、はスキル本文と実機記録（`tasks.md` 4.1〜4.5）に依存し、自動テストでは直接確認していない。現在のテストは節の追加条件・利用者スキル優先・共通文言を確認している。archive 時の残存は archive 動作で確認するか、`tasks.md` に既知の未自動化として明記するとよい。

### 最終評価
重大な問題や警告はありません。検討すべき提案が 2 件あります。アーカイブの準備ができました（改善点の指摘あり）。