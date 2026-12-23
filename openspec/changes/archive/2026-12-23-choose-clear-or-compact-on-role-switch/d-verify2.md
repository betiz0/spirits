## Deep Verification Report: choose-clear-or-compact-on-role-switch

- Verification target: 1cf53955556209c9d27406801260af0a2f02895f..1cf53955556209c9d27406801260af0a2f02895f (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、`bun run check`（隔離 HOME、管理ディレクトリ指定解除）
- strict validation: `openspec validate choose-clear-or-compact-on-role-switch --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/choose-clear-or-compact-on-role-switch/d-verify1.md`)

### Verdict
PASS WITH WARNINGS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2662 / 失敗 0（169 ファイル、11872 assertions）、`bun run check` exit 0 |
| convention check | 成功 9 / 失敗 0（全 SHALL、全テストに含む） |
| unverified | None |
| requirements | 意図どおり 8 / 8 |
| scenarios | 挙動確認 38 / 38、実質的なテスト 34 / 38 |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 6（Decision あり 6 / なし 0）、費用未回収 0 |
| duplication | 新規 0 |
| tasks | 完了 12 / 12 |

集計対象は CRITICAL 0、WARNING 2、SPEC 0。前回も main と同じ HEAD で未コミットだったため、`git diff 1cf53955556209c9d27406801260af0a2f02895f` と未追跡ファイルは変更全体であり、前回以降の差分とはしなかった。前回の指摘箇所とその修正を照合し、その他は前回の結論を引き継いだ。spec-driven の成果物4種は完了。以下の `src/`、`test/` は `packages/spirits/` 起点、変更文書は対象変更ディレクトリ起点。

前回指摘の再判定：
- **C-1 解消**。`src/routing/fit.ts:105-110,222-248,295-317` は system の本文を連結し、同名節を置換、null で削除、ツールを名前で削除・追加する。Pi 1.10.0 の `pi-ai/dist/utils/transcript.js:41-85` と照合。基準時点の状態を比の分母に使い、後続は増分だけ、基準失効時と要約先では有効状態だけを計上。`test/routing-fit.test.ts:261-300` の clear 後 8001（閾値 15616 以下）、削除後の比 4、後続増加時 720、`test/routing-direct-summary-model.test.ts:243-260` の置換後の候補維持が成功。
- **C-2 解消**。`src/routing/router.ts:196-228` で実圧縮中の direct は `summary ?? plan.model` を `answer()` より先に返し、thinking を維持。`test/routing-direct-summary-model.test.ts:109-150,223-237,264-270` は候補なし・対象内・代替成功で両通知が増えず、確認中は従来の報告があることを検証。既存の決定件数 2→1 は仕様の報告不変に合致し、解決回数の断言も追加されている。弱体化ではない。
- **W-1 解消（前回指定の3箇所）**。`design.md:11`、`docs/spirits-managed-pi.md:267`、`src/routing/router.ts:152-160` は要約先の決定が本文組み立てより前と訂正済み。固定ホスト `agent-session.js:292-300,2362-2365` と一致。別箇所の旧説明は X-3。
- **W-2、W-3 未解消**。前回の修正指示でも対象外。下記のとおり実装不良ではなくテストの不足。
- **S-1 解消**。`specs/dual-model-routing/spec.md:126,177,205-209` に未登録時の除外・案内・時間切れを明記。`src/routing/register.ts:439-486` と `src/constants.ts:901-914` で選択肢と質問が一致。有効なら圧縮・送らない、無効なら送らないのみ。`test/routing-fit-gate.test.ts:902-933` は両方の選択肢と案内を断言し、境界の有無に依存しない時間切れ分岐は同 `:766-824` が別に検証。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | FitMeasurement / FitMeasureScope | abstract type | `src/routing/fit.ts:114,122` | D1 | ARCH-PI-BOUNDARY | None |
| N-2 | GateState と状態取得 | abstract type | `src/routing/router.ts:89` | D2 | ARCH-LAYER | None |
| N-3 | 共用待機 | boundary | `src/shared/step-confirm-wait.ts:20` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | FitConfirmFields | abstract type | `src/constants.ts:876` | D4 | ARCH-LAYER | None |
| N-5 | FitBoundary / RoutingFitDeps の注入 | boundary | `src/routing/register.ts:124,136`、`src/index.ts:243` | D5、D9 | ARCH-SPIRITS-LAYER | None |
| N-6 | 境界登録・肩代わり通知 | extension point | `src/commands/register.ts:191,692` | D5、D6 | ARCH-CYCLE | None |

修正で増えた system 状態計算は内部関数で測定と要約先が共用。新たな公開依存、設定、ホスト変更なし。規約正本は `git show` と一致。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属・依存・解決・循環・重複検査、許可表、基数に変更なし。

### Findings

#### CRITICAL
None

#### WARNING
- **[W-2] 圧縮成功後の会話先と thinking の検証不足**
  - Location: `test/routing-fit-gate.test.ts:1534-1567`、`test/routing-integration.test.ts:794-813`
  - Evidence: 2 回目の成功側は圧縮回数・中間 entry・continue・通知までで、統合ケースも要約先を呼んで終わる。続く normal への会話 1 件と thinking 維持は断言しない。
  - Fix target: Implementation
  - Recommendation: 既存の圧縮成功ケースを会話ルートまで進め、normal への 1 件と圧縮前と同じ thinking を断言する（規則2）。
- **[W-3] 待機解除の実体をテストしていない**
  - Location: `test/routing-fit-gate.test.ts:1143,1334`、`src/index.ts:251`、`src/commands/apply-run.ts:250-255`
  - Evidence: 製品は `apply?.release()` で待機状態を消すが、テストは `releases.push(1)` の件数だけを検証する。
  - Fix target: Implementation
  - Recommendation: 既存の clear 成功ケースに待機済み apply の release を接続し、待機が残らないことを断言する（規則2）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] apply 内部の既存の境界記録** (reference: SUGGESTION / reason: Next candidates)
  - Location: `src/commands/apply-run.ts:542`
  - Reason: D5 の共用対象はコマンドと gate。前回の結論を維持し、apply 内部の記録を次回変更するときに `recordClearBoundary` へ寄せる。
- **[X-2] 実機証拠の永続保管** (reference: SUGGESTION / reason: Next candidates)
  - Location: `tasks.md:30`
  - Reason: 実機 1 回の前回確認を引き継いだ。永続保管は要件外。後日の照合が必要なら判定値を変更記録へ残す。
- **[X-3] 要約先解決の入力に関する旧前提が別箇所に残る** (reference: SPEC / reason: Out of reverification scope)
  - Location: `specs/dual-model-routing/spec.md:121`、`design.md:47`
  - Reason: 前回 W-1 の指定箇所外で、前回からこの行が変わった証拠はない。固定ホスト `agent-session.js:295` と `messages.js:119-123` は assistant を保持した列を渡すため、文字列化済みで usage が必ずないという前提は不正確。比を適用する結果は変わらない。次回は GIVEN を「渡された列の文字数推算だけでは閾値内に見える」とし、D2 の代替案も「列だけから境界・失効を含む基準を再現できない」に直す（規則2）。

### Unverified Items
None

### Intent Comparison
- traceable: 測定・有効 system 集約・比と要約先の無報告は Anchor 2–4、確認と未登録時の選択肢は 5–8、11、共用待機は 6、境界の配線は 8、再圧縮・拒否・在職は 9–12。関連テスト、射影 fixture、運用文書は In scope。追加設定・ホスト改変・対象外入力への適用なし。
- Lines: 36 / 60、超過なし。
- シナリオ順の挙動／実質テストは先行圧縮 7/7・4/7、拒否 4/4・4/4、理由 4/4・4/4、要約先 5/5・5/5、設定 3/3・3/3、在職 5/5・5/5、確認 6/6・6/6、clear 4/4・3/4。前回から未変更の部分は結論を継承し、追加シナリオは共通経路の分割検証を含めた。

### Comparison with verify1
今回の指定は前回の深い検証 `d-verify1.md` のみ。軽量版との比較は省略。

### Failure Patterns
差分履歴と有効状態の混同 | review, apply | 置換・削除を含む履歴を使い、基準時点と現在の有効状態をそれぞれ一度だけ計上することを確認する。 | C-1
代替先なしでの通常通知への落下 | review, apply | 内部要求の通知抑止は代替先の有無ではなく要求の種類で分け、対象内・候補なしでも通知件数を確認する。 | C-2

### Next Steps
PASS WITH WARNINGS: archive 可。前回の修正指示対象は解消済み。W-2、W-3 はテスト上の残課題。

### Fix Instructions
今回の修正指示対象および利用者判断が必要な項目はない。