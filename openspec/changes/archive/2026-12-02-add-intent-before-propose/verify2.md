## 検証レポート: add-intent-before-propose

### サマリー
| 観点 | 状態 |
|---|---|
| 完全性 | 24/24 タスク完了、要件 12 件（ADDED 12 / MODIFIED 0 / REMOVED 0 / RENAMED 0） |
| 正確性 | ADDED 12/12 要件をカバー、44 シナリオ中 42 を確認（2 件は「併記」の指示が不足） |
| 一貫性 | 設計 D1〜D9 にほぼ準拠（D9 の「併記」部分に不足）、コードパターンは既存層に一致 |

確認に使った証拠:
- `openspec status --change add-intent-before-propose --json` → tasks 24/24、remaining 0
- `openspec validate add-intent-before-propose --strict` → 有効（exit 0）
- `cd packages/spirits && bun test` → 1678 pass / 0 fail（131 ファイル、7192 expect）
- `bun run check` → exit 0（biome 29 ファイル報告なし、tsc scripts / spirits とも報告なし）
- 対象テスト: `test/harness-intent-prompt.test.ts`、`test/bundled-skills.test.ts`、`test/extension-degradation.test.ts`、`test/architecture-conventions.test.ts` → 全 pass
- 実装: `packages/spirits/src/harness/intent/prompt.ts`、`src/index.ts:174`、`bundled-skills/definition.ts:28,43`
- 実機記録: `tasks.md` の 4.1〜4.5、5.1〜5.3

### 要件実装マッピング
| 要件 | 実装証拠 |
|---|---|
| 意図ファイルの置き場（opsx-intent） | `sprt-opsx-intent/SKILL.md:16-20`、archive は change ディレクトリごと移動する既存動作 |
| 意図ファイルの内容 | `sprt-opsx-intent/SKILL.md:25-57` |
| 意図ファイルの行数上限 | `sprt-opsx-intent/SKILL.md:59-63`、`sprt-opsx-review-change/SKILL.md:63`、`sprt-opsx-verify-deep/SKILL.md:44`、一致検査 `bundled-skills.test.ts:320-325` |
| 節の追加 | `harness/intent/prompt.ts:35-38,63-80`、`test/harness-intent-prompt.test.ts` |
| 節を足さない条件 | `harness/intent/prompt.ts:58-61,84-111`、同テストの失敗系 |
| 意図の質問範囲 | `sprt-opsx-intent/SKILL.md:16,21,55-57` |
| 意図の改訂 | `sprt-opsx-intent/SKILL.md:20`、`sprt-opsx-review-change/SKILL.md:57` |
| 同梱スキルの配布 | `bundled-skills/definition.ts:17,28,43`、`bundled-skills.test.ts:297-315` |
| 既存の propose の起動経路 | 入力書き換え・新ステップ・保存ツールなし（差分は節の登録と同梱スキルのみ） |
| review の意図照合 | `sprt-opsx-review-change/SKILL.md:50-63,292-296` |
| review の数え方 | `sprt-opsx-review-change/SKILL.md:63` |
| deep-verify の意図照合 | `sprt-opsx-verify-deep/SKILL.md:34-44,113` |

### シナリオの対象範囲
- 節の追加・節を足さない条件・利用者スキル優先・ステップの開閉・無効化・読み取り/解析失敗は `test/harness-intent-prompt.test.ts` と `test/extension-degradation.test.ts` で直接確認できる。
- 意図ファイルの 5 項目、原文の写し、変更名だけの依頼、添付の有無、質問しないこと、未決事項、改訂、2 段照合、範囲外の次の候補、行数超過はスキル本文で指示されている。
- 「同じ項目に既存の判定と意図の照合が当たるときは既存の判定を採り、意図の指摘は別に併記する」は review / deep-verify のどちらの本文にも明記がない（下記 W-1）。review は出力節 `意図からの照合` で分離を部分的に満たすが、deep-verify の出力形式には対応する節がない。
- 「archive の後も残る」は専用テストがなく、change ディレクトリを移動する openspec の既存動作に依存する（下記 S-2）。

### 警告
- **W-1: 同一項目の「併記」規則が review / deep-verify の本文にない**
  仕様 `sprt-opsx-review-change` と `sprt-opsx-verify-deep` は「同じ項目に既存の判定と意図の照合が当たるときは、既存の判定を採り、意図の指摘は別に併記する (MUST)」とし、シナリオ「既存の重大度を下げない」も併記を THEN に含む。実装は「既存の重大度を下げない」だけを述べる。
  - `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:60`
  - `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:41`
  - 推奨: 両本文に「既存の判定と意図の照合が同じ項目に当たるときは既存の重大度・判定を採り、意図の指摘は別に併記する」を 1 文追加する。deep-verify は出力形式にも意図の指摘欄を足す（S-1 と同時に解消できる）。

- **W-2: 依頼文を参照できないときの明記が意図スキルにない**
  仕様「意図ファイルの内容」は「依頼文を参照できないときは、参照できないことを依頼の原文の節に明記する (MUST)」とするが、`sprt-opsx-intent/SKILL.md:39` は変更名だけの入力しか扱わず、参照不能のケースを述べていない。
  - 推奨: `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:39` に「依頼文を参照できないときは、参照できないことを依頼の原文の節に明記する」を追加する。

### 提案
- **S-1: deep-verify の出力形式に「次の候補」の節がない**
  規則 `sprt-opsx-verify-deep/SKILL.md:38-40` は次の候補として分けることを求めるが、出力形式 `同:232-296` には review の `次の候補: …`（`sprt-opsx-review-change/SKILL.md:295`）に相当する節がない。
  - 推奨: deep-verify の出力形式に「次の候補」節を追加し、範囲外の指摘と WARNING の次の候補をそこへ分ける。

- **S-2: archive 後の intent.md 残存は自動テストがない**
  仕様「意図ファイルの置き場」のシナリオ「archive の後も残る」は実装コードを持たず、openspec の archive 動作に依存する。
  - 推奨: archive を実行するテストを足すか、`tasks.md` に自動化していない既知の確認として明記する。

- **S-3: 範囲拡大時の原文追記を意図スキルにも書くと基準が一箇所で完結する**
  仕様「意図の改訂」は「範囲を広げるときは、利用者が依頼の原文の節に追記する」とする。review の 2 択には現れる（`sprt-opsx-review-change/SKILL.md:57`）が、意図スキル側は直接編集としか述べていない（`sprt-opsx-intent/SKILL.md:20`）。
  - 推奨: `sprt-opsx-intent/SKILL.md:20` に「範囲を広げるときは依頼の原文の節に追記する」を加える。

### 一貫性
- 設計 D1（節を 1 つ足すだけ）、D2（`before_agent_start` と phase 判定）、D3（`pi.getCommands()` の有効スキル解決）、D4（3 点の指示と本文・場所）、D5（60 行と共通文）、D6（原文を最後にフェンスで囲む）、D7（質問しない）、D8（直接編集で改訂）に準拠。
- D9 は重大度を下げない点と範囲外を次の候補にする点に準拠するが、「既存の指摘を別に併記する」の本文指示が不足（W-1）。
- 新しい `harness/intent/prompt.ts` は harness 層の既存構成に沿い、`config` / `constants` / 同梱定義を参照する。`IntentPromptOptions` は非 export、`opsx-propose` とスキル名は定義側から導出されており、6.5 の指示どおり。`test/architecture-conventions.test.ts` は 6 pass。

### 最終評価
重大な問題はありません。考慮すべき警告は 2 つあります。アーカイブの準備ができました（改善点が指摘されています）。提案は 3 件です。
