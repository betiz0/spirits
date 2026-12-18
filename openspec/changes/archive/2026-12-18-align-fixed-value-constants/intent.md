# Intent: align-fixed-value-constants

## Anchor

1. 直前の監査(この会話で 170 ファイル 48,282 行をスキャンして報告した一覧)の P1-a・P1-b・P2・P5 を実施する。P3(Layer 3 の欠落)と P4(命名・文書・配置)は実施しない。
2. 外部から観測可能な挙動は変えない。通知・エラー文言・配布物名・設定キー・ホストに送る値・REPL の結果はすべて現在どおり。定数名の導入とリテラルの import 置換だけをする。
3. `scripts/` は dev ファイルなので `../packages/spirits/src/constants.ts` を import できる(`scripts/build-binaries.ts:21` が既に実践済み)。P1-a の置換はこの実在の経路だけを使う。
4. 置換先は既存の Layer 2 定数。新しい Layer 2 定数は、監査で写しと判定した語彙と、単位換算・プラットフォーム上限に限定する。
5. import できない複製(`scripts/install.sh:21,24`、`scripts/self-update-smoke.sh:54,55`、release workflow)は値を書いたまま置き、一致だけを見る契約テストを `packages/spirits/test/theme-assets-contract.test.ts` と同型で増やす。
6. 語彙の統一は narrow を失わせない。`AgentActivityOutcome` と `InputSource` は `@earendil-works/pi-coding-agent` の entry から export 済みなので、型は `src/types/host.ts` で公開 export から alias を導いて定数に付くようにする。
7. 置き換えない語を先に決める。`"error"` は EventEmitter のイベント名・`ctx.ui.notify` のレベル・JSON Schema の型語・製品の内部語彙と同名。置換はホスト由来の値に限定し、内部語彙は現在のリテラルのまま残す。
8. 除外対象は docs に記録して、次の変更が同じ指摘を繰り返さないようにする。除外の記録は P5 の一部であり、常設検査のことではない。

## In and Out of Scope

やらないこと(以下は Anchor・やること・完了条件のすべてに優先する):
- P3: `src/tools.ts:101` の `process.env.SPIRITS_DEV` を `ENV_*` 定数化して `config.ts` 経由にすること、`src/guard/rules.ts:41-43` の `stageThreshold` に settings/env の入口を足すこと
- P4: file-local 定数をファイル先頭へ寄せること(40 行以上下にある定義 129 箇所)、doc コメントの欠落 3 件(`repl/cell.ts:34`、`repl/format.ts:20,21`)、定数名の変更
- 汎用の常設検査(「`constants.ts` の定数値と一致するリテラルを禁止する」検査)をこの change で実装すること
- 外部から観測可能な変更: 文言、配布物名、設定キー、ホストとの間でやり取りする値、REPL の出力、検査の合格・失敗の判定基準そのもの
- `packages/spirits/test/**` と compat fixtures の fixture 値の置換、`"utf8"`・`parseInt` の radix 10・正規表現の capture index・`pi.on(...)` のホスト イベント名・JSON Schema の `"string"/"object"/"number"` の置換
- `openspec/specs/` 本体の編集、sync、archive、git 操作、`bun run build` と release workflow の実行

やること(P1-a: 既存 Layer 2 定数への置換):
- `scripts/managed-pi-compat/run.ts:215-223` の `ROUTING_PROVIDER` `"spirits"`・`ROUTING_MODEL` `"auto"`・`SKILL_COMMAND_PREFIX` `"/skill:"`・`STRONG_PHASE_SKILL` `"sprt-opsx-review-change"` を import に替える(run.ts は現在 `constants.ts` を import しない)
- `scripts/build-binaries.ts:31,49` の `spirits-linux-x64`・`spirits-v` を `RELEASE_ARTIFACT_NAME`・`RELEASE_TAG_PREFIX` に替える
- `"settings.json"` の 5 箇所(`fit-gate-preconditions.ts:258`・`runner.ts:83`・`run.ts:2104,2469`・`verify-report.ts:511`)を `SETTINGS_FILE_NAME` に替える
- `verify-report.ts` の `"spirits_verify_report_save"` 10 箇所と `"openspec"` 3 箇所を `TOOL_NAME_VERIFY_REPORT_SAVE`・`OPENSPEC_CLI_NAME` に替える
- 上記以外に `scripts/*.ts` で既存定数値と一致するリテラル(写し 35 組のうち import できるもの)を同じ方針で替える

やること(P1-b: src 側の語彙を 1 とおりに):
- 同名のリテラルと定数が並存している語彙を定数に寄せる: `RUN_OUTCOME_ABORTED`/`RUN_OUTCOME_ERROR`(ホスト outcome の比較のみ)、`INPUT_SOURCE_EXTENSION`、`SETTINGS_KEY_ROLE`/`SETTINGS_KEY_THINKING`、`MODEL_ROLE_STRONG`/`MODEL_ROLE_NORMAL`、`ROUTING_PROVIDER_ID`/`ROUTING_MODEL_ID`
- openspec のレイアウト名で定数化されていないものを Layer 2 へ: `"proposal.md"`(3 ファイル)・`"changes"`(2 ファイル)・`"specs"`・`"spec.md"`・`"design.md"`

やること(P2: 意味のある数値リテラルの定数化):
- `harness/intent/serve.ts:223,249,258,328` の HTTP ステータス 405/200/500/404 と `"GET"`/`"HEAD"`、`:302` の route 深さ 3、`scripts/serve-static.ts:77,82,87` の同じ値
- 単位換算とプラットフォーム上限: `1024`(src+scripts 計 11 箇所)、`config.ts:663` の `minutes * 60000`、`MS_PER_DAY`、`MILLISECONDS_PER_SECOND`、`config.ts:649` と `repl/cell.ts:34` に二重定義された `2147483647`
- `managed-pi/agent-backup.ts:111,116-121`、`repl/child-entry.ts:462`、`guard/lex.ts:366,375,380,384`、`shared/failure-patterns.ts:207,223,224`、`harness/openspec/init-prompt.ts:332`、`commands/apply-chunk.ts:93`、`commands/intent-apply.ts:105,108,116`、`commands/role-panel.ts:423,426,430`、`commands/role.ts:157,182,186`

やること(P5: 除外の記録と契約テスト):
- `packages/spirits/test/theme-assets-contract.test.ts` と同じ型で、`install.sh`・`self-update-smoke.sh`・release workflow の値が `constants.ts` と一致することを見る検査を足す
- 除外対象(上記「やらないこと」に挙げた語と、多義な `"error"` の内訳)を docs に記録する

## Completion Criteria

- `rg -n 'GIT_TAG_PREFIX|spirits-linux-x64' scripts/build-binaries.ts` と `rg -n 'ROUTING_PROVIDER = |SKILL_COMMAND_PREFIX = ' scripts/managed-pi-compat/run.ts` が 0 件
- `rg --glob 'scripts/**/*.ts' -F '"settings.json"'` と `rg --glob 'scripts/**/*.ts' -F '"spirits_verify_report_save"'` が 0 件
- 使い捨ての確認で、`scripts/*.ts` に `constants.ts` の string 定数値と一致するリテラルが残っていない(除外語を除く)
- `packages/spirits/src` のホスト outcome・input source・設定キーの比較が、除外語を除いて定数経由になっている。置換後の比較で型 narrow が壊れていないことが `bun run check` の 0 件で確認できる
- 追加した契約テストは、`install.sh` の `TAG_PREFIX` を別値へ一時的に書き換えると失敗し、戻すと成功する
- `serve.ts` と `serve-static.ts` の HTTP ステータス、`1024` と `60_000` の単位換算、`2147483647` の二重定義が命名定数になり、`rg -n '2147483647' packages/spirits/src` が 1 箇所の定義になる
- 除外対象の一覧が docs に載り、`docs/architecture/convention-registry.md` を参照している
- `bun run check`、`bash scripts/test-clean-env.sh check test`、`openspec validate align-fixed-value-constants --strict` が成功する

## Open Questions

- 汎用の常設検査(定数値と一致するリテラルを報告する検査)を別 change として起こすか、永久に入れないまま除外記録だけで運用するか
- 契約テストが照合する対象の範囲。`install.sh` と `self-update-smoke.sh` までに留めるか、`.github/workflows` の release job が持つ値まで照合対象に含めるか
- 多義語の除外リストの広さ。`"error"` はホスト outcome だけを置換するが、`"aborted"` の 34 箇所にある製品内部の語彙(検証レポートの状態語など)を除外へ明記する範囲はコードを読んでも決めきれない

## Original Request

依頼の原文は次の 1 行です(添付ファイルはありません)。「上記 P1-a / P1-b / P2 / P5」は、同じセッションでこの change の前に報告した監査結果(監査前提・P1〜P5 の表・優先度別の作業量目安)を指します。その項目一覧は上の `In and Out of Scope` に file:line 付きで写し込みました。原文には作業の指定しか無く、参照先の実体はテキストとして残っていないため、ここに再現はしません。

```text
Propose a new change - create the change and generate all artifacts in one step.

**入力された引数**: 上記P1-a, P1-b, P2, P5を実施。 intent.md には上記結果も保存すること
```
