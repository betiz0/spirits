# Tasks

## 1. 規約正本と検査（`host:pi-tui` の許可を先に足す）

- [x] 1.1 `docs/architecture/convention-registry.md` の `registry:layers` で `spirits:verify` に `host:pi-tui` を追加し、同じ変更で層の一覧を述べる本文（「`routing` と `verify` はホストのうち `host:pi-coding-agent` のみを許可」）と host 依存の例外文を新しい許可に揃える。検証: `cd packages/spirits && bun test test/architecture-conventions.test.ts` が通る（表と本文の食い違いを報告しない）
- [x] 1.2 `packages/spirits/test/architecture-conventions.test.ts` に「verify may import pi-tui」を `commands may import pi-tui` と対で追加し、`routing may not import pi-tui` がそのまま通ることを確認する。検証: 同上で新規ケース 1 件 success・既存ケース不変

## 2. 固定値

- [x] 2.1 `packages/spirits/src/constants.ts` に検証レポートの画面表示用 session entry の型名とブロック見出しの文言を追加し、`INTENT_TRANSCRIPT_ENTRY_TYPE` と並ぶ位置に置く。検証: `bun test test/constants-verify-report.test.ts` に追加ケースが通り、`bun run check` が型エラー 0 件

## 3. run 単位の保存成功の記録（保存受受）

- [x] 3.1 `packages/spirits/src/verify/register.ts` の `SaveWindow` に「この run が最後に保存成功したパス」を持たせ、保存ツールの成功時に記録する。記録を受けるのはモデルの保存手段の成功だけで、run の境界の spirits によるフォールバック保存（`writeRunReport` が `failedBody` を書く経路）は入れない。検証: `bun test test/verify-report-register.test.ts` に「同じ run では最後の保存先が残る」「新しい検証は前の run の記録を持たずに始まる」「明示保存が失敗しフォールバック保存した run は記録が残らない」ケースが通る
- [x] 3.2 実装中の発見への対応: run を `phase.runId()` の鍵で数えると、深い検証のステップ閉鎖後の run（`runId()` が `undefined`）での明示保存が画面に出ず、仕様「保存が成功した run の終端で保存先を読み戻す」に反する（compat の `save-worked-after-the-step-closed` が測る経路）。鍵をやめ、保存受受 `pendingDisplay` を保存ツールが書き・`agent_before_settle` が読んで即消費・`agent_settled` が成果を問わず消す形へ変更した（design Decision 3・5 を改訂、spec にシナリオ 2 本追加、entry の data から `runId` を削除）。検証: `bun test test/verify-report-transcript.test.ts` の「ステップ閉鎖後の保存はその run に出る」「中断 run の保存は次の run に出ない」「保存する run ごとに 1 ブロック」「reload は前の run を繰り返さない」が通る

## 4. 画面表示の entry

- [x] 4.1 `packages/spirits/src/verify/transcript.ts` を追加し、`registerEntryRenderer` を購読より先に登録したうえで、`agent_before_settle` で TUI 限定・この run の保存受受を**取れたときだけ**（取ったら空にする）保存先ファイルを読み戻して `appendEntry` する。読み取り失敗は entry を出さず run を失敗させない。検証: 新規 `bun test test/verify-report-transcript.test.ts` の「TUI では entry が増える」「RPC / print / json では entry と `entry_appended` が増えない」「保存なしの run は entry が増えない」「読み戻し失敗で run は成功し entry も無い」が通る
- [x] 4.2 1 run 高々 1 本を「終端の境界が保存受受を消費する」で決める（run 識別子もセッション記録の位置も読まない）。同じ run が複数回終端に達しても entry が増えないことを確認する。検証: 同上の「自動リトライで 2 回終端」「督促で続いた run だけに出る」ケースが通る
- [x] 4.3 自動保存された run、中断された run、保存に失敗した run では entry を出さない。保存に失敗した run は、run の境界でフォールバック保存されていても出さない。検証: 同上の 4 ケースが通り、`bun test test/verify-report-nudge.test.ts` が従来どおり通る
- [x] 4.4 描画は `Box` + `Text(保存先)` + `Markdown(本文)` とし、`expanded` を無視して常に全文を出し、例外時は `undefined` を返す。読み戻した本文は画面境界で制御文字を無害化し改行は保つ（ファイルは変えない）。検証: 上記テストのレンダラーケース「保存先と本文全文が描画される」「制御文字を含む本文でも描画が壊れない」「例外で `undefined`」が通る
- [x] 4.5 既定の検証（`verify<N>.md`）でも同じ規則が効くことを確認する。検証: 上記テストに既定の検証の run のケースが通る
- [x] 4.6 保存・連番採番・衝突防止・督促・自動保存・フォールバック・告知が表示の導入で変わらないことを確認する。検証: `bun test test/verify-report-save.test.ts test/verify-report-tool.test.ts test/verify-report-pin.test.ts` が従来どおり通る

## 5. スキルとドキュメント

- [x] 5.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の「レポートの保存」節にある表示の所在の説明（「TUI はツール結果行に全文」）を、run 終端のブロックで全文を出しツール行は host 既定のプレビューである実態に更新し、frontmatter の `metadata.version` を上げる。モデルへの指示（本文をまず保存手段へ渡す、成功後に全文を再出力しない、拒否・失敗時は本文を出す）は変えない。検証: `rg -n "TUI はツール結果行に全文" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が 0 件で、`bun test test/bundled-skills.test.ts` が新しい版で通る
- [x] 5.2 `docs/spirits-design.md` の検証レポート保存の説明に、run 終端の画面表示（保存先ファイルの読み戻し・TUI 限定・1 run 高々 1 本・自動保存と中断と失敗では出さない）を追記する。検証: 記載した内容が実装と一致することを `rg` と 4 系のテストで確認
- [x] 5.3 `scripts/managed-pi-compat/verify-report.ts` に残る「TUI はツール結果行に全文を出す」という host 1.6.0 の計測申告を、ツール行は host 既定の 10 行プレビューで全文表示は run 終端の entry が担う実態に更新する（ファイル冒頭の説明と `saved-body-display-modes` の申告の両方）。検証: `rg -n "shows the same saved body on the tool result line" scripts/managed-pi-compat/verify-report.ts` が 0 件で、`rg -n -A 2 "saved-body-display-modes" scripts/managed-pi-compat/verify-report.ts` の申告文がツール行は host 既定の 10 行プレビュー・全文は run 終端の entry と述べることを確認する。加えて `bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root <dir> --commit HEAD --out <file>` が完走する

## 6. 統合確認

- [x] 6.1 `bun run check` をリポジトリルートで実行し、biome・`tsc -p tsconfig.scripts.json`・パッケージ型検査の報告が 0 件であることを確認する
- [x] 6.2 `bash scripts/test-clean-env.sh check test` が check 報告 0 件・テスト全 pass であることを確認する
- [x] 6.3 tmux で既定の検証と深い検証を実行し、保存成功時に run の応答の後ろへ保存先ファイルの全文が 1 回表示されることを確認する。検証: `scripts/tmux-verify.sh run --session vr2 -- <公式 pi 1.8.0 の実行ファイルに -e で本変更の bundle と fixtures/custom-provider.ts を読ませた対話起動>`（`createCompatRunner` による隔離 HOME・最小 openspec プロジェクト、モデルは互換ランナーと同じローカル fake provider。本文 20 行超の先頭・末尾マーカーで全文表示を判定）→ `evidence/tmux/01-default-verify.txt` と `02-deep-verify.txt` に見出し 1 本ずつと先頭・末尾行、`scripts/tmux-verify.sh check` は clean。手順と表は `evidence/tmux/README.md`
- [x] 6.4 tmux で自動保存された run、中断した run、保存に失敗した run を作り、ブロックが増えないことを確認する。検証: 同上の画面キャプチャで本文の表示が 1 回ずつであること（`evidence/tmux/03-auto-save-and-interrupt.txt` = 自動保存と中断でブロック追加なし・応答 1 回ずつ、`04-failed-save-and-fallback.txt` = EACCES で明示保存が失敗し run 境界で `<agent dir>/verify-reports/beta/` へフォールバック保存されてもブロック 0 本）

## Workflow follow-up

- 実装完了後に `openspec validate show-verify-report-at-run-end --strict` を再実行し、`/opsx-verify` と深い検証（`d-verify<N>.md`）を通してからアーカイブする
- 実機確認で数百行のレポートの描画が画面運用上困ることが分かれば、表示上限を別の変更として起こす
