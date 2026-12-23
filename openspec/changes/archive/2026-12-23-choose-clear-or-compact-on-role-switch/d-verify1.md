## Deep Verification Report: choose-clear-or-compact-on-role-switch

- Verification target: 1cf53955556209c9d27406801260af0a2f02895f..1cf53955556209c9d27406801260af0a2f02895f (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME、管理ディレクトリ指定解除）、`bun run check`
- strict validation: `openspec validate choose-clear-or-compact-on-role-switch --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/choose-clear-or-compact-on-role-switch/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2656 / 失敗 0（169 ファイル、11850 assertions）。`bun run check` exit 0 |
| convention check | 成功 9 / 失敗 0（全 SHALL、全テストに含む） |
| unverified | None |
| requirements | 意図どおり 6 / 8 |
| scenarios | 挙動確認 35 / 37、実質的なテスト 33 / 37 |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 6（Decision あり 6 / なし 0）、費用に見合わないもの 0 |
| duplication | 新規 0 |
| tasks | チェック済み 12 / 12 |

基準は `main` との merge-base。spec-driven の contextFiles 全4種と intent、未追跡の共有モジュール・作業記録を確認。以下、製品パスは `packages/spirits/`、変更文書は `openspec/changes/choose-clear-or-compact-on-role-switch/`、ホストは固定 Pi 1.10.0 の `dist/core/` 起点。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | FitMeasureScope / FitMeasurement | abstract type | `src/routing/fit.ts:108` | D1 | ARCH-PI-BOUNDARY | None |
| N-2 | GateState と既存 getter の拡張 | abstract type | `src/routing/router.ts:89` | D2 | ARCH-LAYER | None |
| N-3 | 共用待機モジュール | boundary | `src/shared/step-confirm-wait.ts:20` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | FitConfirmFields | abstract type | `src/constants.ts:874` | D4 | ARCH-LAYER | None |
| N-5 | RoutingFitDeps / FitBoundary、entry から commands/clear への配線 | boundary | `src/routing/register.ts:124`、`src/index.ts:243` | D5、D9 | ARCH-SPIRITS-LAYER | S-1 |
| N-6 | 境界登録・肩代わり結果の通知 | extension point | `src/commands/register.ts:191,692` | D5、D6 | ARCH-CYCLE | None |

型は値の形または既存登録の引数で、実装選択のための単独クラスはない。D2 は状態取得を1本に維持し、D3 は2箇所から使用。D5 の通知は登録時と各圧縮時に既存 hook から渡される。routing → commands の逆依存、追加パッケージ、ホスト改変なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属・AST・解決・循環・重複検査に規約緩和なし。既存の境界書き込み2箇所は増えていない。

### Findings

#### CRITICAL
- **[C-1] 古い system 差分を重ねて数え、clear 直後の収まる入力を止める**
  - Location: `src/routing/fit.ts:149-161,225-237`、`src/routing/register.ts:392-401`、`test/routing-fit.test.ts:200-215`
  - Evidence: `scopedMessages` は除去数から system を外す一方、全履歴の system をそのまま加算する。Pi は `agent-session.js:1432` でセクション差分を記録し、pi-ai `dist/utils/transcript.js:58-84` は同名セクションを置換する。`compaction/compaction.js:162-167` も現在の system だけを数える。公開 `buildSessionProjection` と実装の `measureFit` で、同一セクションを各32000文字で2回設定→旧 user→clear→`ok`、dropCount=1 を実行。現行 system 8000 + 本文1に対し実測16001、閾値15616なら誤って確認が出る。逆に有効 usage があると古い差分が比の分母を膨らませ、圧縮後に消えた差分のため補正不足にもなる。既存テストの system は1件だけ。
  - Unmet condition: 境界後の会話に効いている system 状態を一度だけ数え、失効した差分を基準・推算へ残さないこと。
  - Fix target: Implementation
  - Recommendation: 非 system の除去と由来の対応は維持し、system はセクションの上書き・削除とツールの追加・削除を反映した有効状態で数える。基準時点までの分母と再測定の双方で履歴の単純加算をなくし、同名差分と clear を含む回帰例で確認する（規則1）。

- **[C-2] 要約先がロール対象のままだと、先行圧縮が直近の会話報告を書き換える**
  - Location: `src/routing/router.ts:156-169,192-221,250`、`src/routing/register.ts:312-317`、`src/index.ts:238-239`、`test/routing-direct-summary-model.test.ts:213-225`
  - Evidence: `specs/dual-model-routing/spec.md:98,115-118` は要約による位相・報告の変更を禁止。活性な比でも、補正後の量が対象の閾値内、または入る候補なしなら `gateSummaryModel` は undefined。`answer()` へ落ちて `onResolved` と `onRoute` が走る。実際に比1・15000の追加テストは decisions 1件を期待して成功。例えば strong の直近報告があり normal への切替で要約候補も収まらず、normal で要約が失敗すると、会話0件なのに最後の報告は normal になる。`undoInput` は `lastRequest` を戻さない。旧版にも同じ落下先があったが、今回この分岐と比付き判定を変更し新たな期待値も置いたため Pre-existing mismatch の条件3を満たさない。
  - Unmet condition: gate の実際の要約なら、代替先の有無に関係なく会話用の解決済み通知・報告を発生させないこと。
  - Fix target: Implementation
  - Recommendation: 実圧縮中の gate 要約は `gateSummaryModel(...) ?? plan.model` を報告なしで返す。確認中と通常の direct は従来どおりに保ち、候補なし・閾値内の gate 要約でも両フック0件を検証する（規則2）。

#### WARNING
- **[W-1] 固定ホストで要約先を決める時点の入力説明が違う**
  - Location: `design.md:11`、`docs/spirits-managed-pi.md:267`、`src/routing/router.ts:152-156`
  - Evidence: Pi の `agent-session.js:292-300,2362-2365` は `convertToLlm(this.messages)` を reason=direct で先に解決する。`messages.js:119-123` は assistant をそのまま残す。要約本文の文字列化は物理モデル決定後の `compaction/compaction.js:526-535`。比を掛ける指示自体は意図どおりだが、ルートが受け取る列が常に文字列化済みで usage がないという説明は実装と異なる。
  - Fix target: Documents only
  - Recommendation: 設計・利用文書・該当コメントの入力説明を、固定版では転送されたメッセージ列の文字数推算に圧縮前の比を掛け、送信用の要約本文はその後組み立てる、と直す（規則2）。

- **[W-2] 圧縮後の会話に対するモデル・thinking・要求件数の断言が不足**
  - Location: `test/routing-fit-gate.test.ts:289-301,1496-1538`、`test/routing-integration.test.ts:794-813`
  - Evidence: 成功側は `continue`、圧縮回数、末尾 entry までで止まる。integration も要約先のみを呼ぶ。仕様8・20・37行の切替後の会話先、thinking の維持、2回目後の normal 送信を同じ経路で検証していない。さらに fake は `:1169-1174` で履歴を直接削るため、Pi の最新 compaction 起点の射影と異なる。失敗側の handled と再試行上限には実質的な断言がある。
  - Fix target: Implementation
  - Recommendation: 既存の成功ケースで圧縮後の会話ルートまで進め、normal への1件と圧縮前と同じ thinking を断言する（規則2）。

- **[W-3] chunked apply 待機解除のテストが呼び出し記録までで止まる**
  - Location: `test/routing-fit-gate.test.ts:1106-1108,1298`、`src/commands/apply-run.ts:250-255`
  - Evidence: 仕様213行。`releases.push(1)` で待機の実体を置き換えている。製品は `index.ts:251` の `apply?.release()` が session、held、briefed、reserved を解除するが、この接続がなくてもテストは成功する。
  - Fix target: Implementation
  - Recommendation: 既存の clear 成功ケースで待機済み apply の実際の release を接続し、解除後に待機が残らないことを断言する（規則2）。

#### SPEC
- **[S-1] 境界処理を登録できない場合の選択肢が仕様にない**
  - Location: `specs/dual-model-routing/spec.md:126,177`、`src/routing/register.ts:438-455`、`src/constants.ts:894-900`
  - Evidence: D5 とタスク4.1は境界契約なしで clear を禁止。実装の選択肢は有効時 compact・送らない、無効時は送らないのみ。仕様は無条件に3択・2択で、質問文も存在しない clear を促す。
  - Fix target: spec
  - Recommendation: 境界処理登録済みの場合に通常の選択肢数を限定し、未登録時は clear を表示・案内せず他の選択肢と時間切れ規則を保つと両要件に明記する。質問文も表示可能な選択肢に合わせる（規則2、D5）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 既存の apply 独自の境界書き込み** (reference: SUGGESTION / reason: Next candidates)
  - Location: `src/commands/apply-run.ts:542`
  - Reason: D5 が共用するのはコマンドと gate。apply 内部の書き込みは差分外で増加なし。次回この処理を変更するとき `recordClearBoundary` に寄せる。
- **[X-2] 実機証拠の永続保管** (reference: SUGGESTION / reason: Next candidates)
  - Location: `tasks.md:30`、`apply-summary.md` のタスク6.1記録
  - Reason: 1回の実機確認は要求されるが保管場所・コミットは要求されない。`/tmp/spirits-gate-clear/evidence.json` の 60214、28000、fake-small、clear 先頭と `judgement.json` の要約0・会話1・旧本文なしを照合した。後日の参照が必要なら判定値だけを変更記録に残す。

### Unverified Items
None

### Intent Comparison
- traceable: `routing/fit.ts` とテスト・射影 fixture は Anchor 2–4、`router.ts` と direct テストは4、`shared/step-confirm-wait.ts` と commands 側移設は6、`commands/clear.ts`・`commands/register.ts`・`index.ts` は8–9、`routing/register.ts`・`constants.ts`・gate テストは1、5–12、運用文書は In scope。追加の既存要件変更は最大2回との矛盾解消。Out of scope に反する変更なし。
- Lines: 36 / 60、超過なし。
- シナリオ照合（delta 順、挙動／実質テスト）: 先行圧縮 6/7・4/7（C-1、W-2）、圧縮後拒否 4/4・4/4、理由 4/4・4/4、要約先 4/5・5/5（C-2 は代替成功時のみ不変性のテストあり）、設定 3/3・3/3、在職 5/5・5/5、確認 5/5・5/5、clear 4/4・3/4（W-3）。テストは同じ結果を分けて検証するケースも合算。`routing-fit.test.ts:157-271` の失効・比下限・出力、`routing-fit-gate.test.ts:305-704,717-981,1275-1651` の拒否・在職・時間切れ・境界・再圧縮、`routing-direct-summary-model.test.ts:100-251` の候補・確認中の切り分けを確認。既存の assertion 削除、skip、only、規約例外追加なし。
- D3–D9 の主要経路ではタイマー停止、在職の finally 解放、外部モデル名のエスケープ、RPC の確認省略、圧縮失敗・取消時の復元、通常圧縮後の再試行禁止を確認。データ移行・追加設定なし。実機は指定の1回を増やしていない。

### Comparison with verify1
- WARNING 1 は採用。delta の欠落なので S-1 とし無効時も含めた。WARNING 2 は証拠を確認したが保存義務まではなく X-2。WARNING 3 は W-2 として採用。
- SUGGESTION 1 は X-1。2 のコメントは一部略称でテストの判定を変えないため不採用。3 のコミットは意図の対象外で不要。
- C-1 は単一 system fixture では差分の累積を検出できない。C-2 は代替成功時だけの無報告を全経路の保証と読んだため。W-1 は固定版の要約認証と本文生成の順序、W-3 は解除の代役と本体の区別を追うと分かる。全テスト成功だけでは archive 可としない。

### Next Steps
- FAIL: 以下のみ apply で修正し、このレポートを渡して reverification mode で再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change choose-clear-or-compact-on-role-switch
深い検証のうち以下だけを直してください。記載のない修正・リファクタ・テスト追加はせず、intent.md は変更しないでください。

## Decisions
- [S-1] `specs/dual-model-routing/spec.md:126,177`: 境界処理未登録時は有効・無効とも clear を除き、残る選択肢と時間切れ規則を維持すると明記する。`packages/spirits/src/constants.ts:894` と `routing/register.ts:438` の案内も選べる内容に合わせる（規則2、D5）。
## Fix implementation
- [C-1] `packages/spirits/src/routing/fit.ts:149,225`: system 履歴の単純加算をやめ、セクションの置換・削除とツールの増減を反映した有効状態だけを基準の分母と測定に含める。非 system の除去と由来を維持し、同名セクション更新後の clear で収まる入力を誤拒否しない回帰例を確認する（規則1）。
- [C-2] `packages/spirits/src/routing/router.ts:214`: 実圧縮中の gate 要約では候補なし・対象内も含めて代替先または plan.model を会話報告なしで返す。両分岐で onResolved/onRoute が0件であることを検証し、確認中と通常の direct は変えない（規則2）。
## Fix documents
- [W-1] `design.md:11`、`docs/spirits-managed-pi.md:267`、`packages/spirits/src/routing/router.ts:152`: Pi 1.10.0 の要約先解決は本文文字列化より前で、渡されたメッセージ列の文字数推算に比を掛けると説明を訂正する。
## Not Fixing
- Next candidates: W-2, W-3, X-1, X-2
## When done
- `openspec validate choose-clear-or-compact-on-role-switch --strict`、`bun run check`、`cd packages/spirits && bun test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~