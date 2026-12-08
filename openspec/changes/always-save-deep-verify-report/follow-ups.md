# Follow-ups: always-save-deep-verify-report

この変更で **修正しなかった指摘** と **意図的に実施しなかった検証** を、アーカイブ後に引き継ぐ一覧。
出所は `d-verify4.md`（深い検証・通常モード）と `tasks.md` 10.8。重大度は `d-verify4.md` のままとし、アーカイブの判定には数えない。
場所が `design.md` / `specs/...` のものは成果物側、それ以外は `packages/spirits/src/verify/` 側の実装。

## 実装側

| # | 重大度 | 内容 | 場所 | 証拠 |
|---|---|---|---|---|
| F-1 | UNVERIFIED | `print` / `json` モードで `/reload` 後に引き取った印の告知と未完了 run の継続告知が stderr に届くことの確認、および公式プロセスを実際に競走させたフォールバック先への同時保存。`/reload` は対話専用で print/json 経路では発生しない。stdout モードの自動保存告知そのものは測れている | `packages/spirits/src/verify/register.ts`（`adoptContinuationRecord`・`tell`） | `tasks.md` 10.8 / `evidence/verify-report.json`（stdout モードの告知キー） |
| F-2 | WARNING | モデル自身の保存で完成した検証でも、後の失敗 run が続きを待つ印を立てる。`owesContinuation` が `modelSaved` を読まないためで、現在のランタイムでは gate の `modelSaved` が書き込みを止めるが、`/reload` 後の新 runtime は `modelSaved` を持たないので次の無関係な応答が `d-verify<N>.md` になる。推奨は `owesContinuation` に `&& !window.modelSaved` を足すこと。コード追跡のみで未実測 | `packages/spirits/src/verify/register.ts:686`、`:659` | `d-verify4.md` W-1 |
| F-3 | WARNING | 復元した印の告知が `input` ハンドラの先頭（開閉の分岐より前）で出るため、その入力が別ワークフローを開始して印を下ろした場合にも「次の応答は保存される」と告げる。flush を素の入力の経路へ移すのが最小の修正 | `packages/spirits/src/verify/register.ts:793` | `d-verify4.md` W-2 |
| F-4 | WARNING | モード分担の分岐が 3 か所に増え、うち `adoptContinuationRecord` のローカル `tell` は引数順が逆（`notice, stderr`）で外側の `tell(ctx, stderr, notice, level)` を同名で影に隠す。書き写した瞬間に対話と stderr の文が黙って入れ替わる。外側 1 本へ統一するのが最小 | `packages/spirits/src/verify/register.ts:413`、`:723`、`:549` | `d-verify4.md` W-3 |
| F-5 | WARNING | spec の 2 シナリオに対応テストが無い（挙動は実装済み）。① 「取り直しが尽きたときは理由を返して断る」は `VERIFY_REPORT_LINK_RETRY_MAX`（32）越えの同時衝突を要し、seam は 1 回の取り直ししか踏まない。② 「/reload では保存手段も対象も戻る」の store 付き半边（`pin.restore` の `recordedStore`）は store 無しでしか通っていない | `packages/spirits/src/verify/report-name.ts:141`、`packages/spirits/src/verify/pin.ts:168` | `d-verify4.md` W-4 |
| F-6 | SUGGESTION | `treatRunAsStopped` の直前に文档注释の開始子 `/**` が 1 行重複している | `packages/spirits/src/verify/register.ts:692` | `d-verify4.md` G-1 |
| F-7 | SUGGESTION | `adoptContinuationRecord` が既存の窓の `series` を確認せずに印を乗せる（現状は到達不能。窓種が増えると `verify` 窓に d-verify の印が乗る余地）。series のガード 1 行で潰せる | `packages/spirits/src/verify/register.ts:567` | `d-verify4.md` G-2 |
| F-8 | 参考（判定に数えない） | 変更ディレクトリとフォールバックの両方が書けない run のあと、同じ本文は `writtenBodies` で弾かれ、書き込みも告知もない（初回の未保存告知は出る）。前提が希な構成なので通常欄には載せていない | `packages/spirits/src/verify/register.ts:668` | `d-verify4.md` X-1 |
| F-9 | 参考（判定に数えない） | 実行中の run への Ctrl-C はプロセスを終えず run を abort するだけ（アイドル時は 500 ms 内の 2 回で終了）。host 側の規則で spirits の実装範囲外 | host `modes/interactive/interactive-mode.js` | `evidence/tmux/ctrlc4.json` s3 / `d-verify4.md` X-2 |
| F-10 | 参考（既存の不一致） | セッション開始の最中に呼んだ `ctx.ui.notify` は TUI のチャット再構築で画面に残らない。spirits 側は D17 で告知を次の入力へ移して回避済み。host 側の性質として残る | host（`session_start` の描画順） | `evidence/tmux/ctrlc3.json` s2 / `d-verify4.md` X-3 |

## 成果物側

| # | 重大度 | 内容 | 場所 | 証拠 |
|---|---|---|---|---|
| F-11 | SPEC | design D17 の撤回条件が実在しない互換性ランナーのキーを指す（`incomplete-run-*`、`mark-survived-the-reload`）。実名は `errored-run-filed-its-version` / `errored-run-called-its-report-a-version` / `errored-run-ended-on-the-host-error-outcome-without-an-abort` / `continuation-after-an-error-filed-its-answer` で、reload は RPC モードで駆動できないため該当キーは存在し得ない。reload 半边は対話実測を指すのが正しい | `openspec/changes/always-save-deep-verify-report/design.md`（D17 撤回条件） | `evidence/verify-report.json` / `d-verify4.md` S-1 |
| F-12 | SPEC | design の Migration Plan がスキルの版を「1.6 → 1.7」、Open Questions が「タスク 9.7」と前の番号のまま書いている。現実は version 1.11、対話 Ctrl-C の実測は 9.8 と 10.7 | `openspec/changes/always-save-deep-verify-report/design.md`（Migration Plan、Open Questions） | `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:7` / `d-verify4.md` S-2 |
| F-13 | SPEC | python→bun 置き換え（`scripts/free-port.ts`・`scripts/serve-static.ts`・skip 削除）が design に判断として無く、tasks 6.3 にしか書かれていない継ぎ目（N-6）。design へ 1 判断追記、または python 版へ戻す | `scripts/free-port.ts`、`scripts/serve-static.ts`、`tsconfig.scripts.json` | `tasks.md` 6.3 / `d-verify4.md` S-3 |
| F-14 | SPEC | 印の消除条件の列挙に「モデルの保存が成功した検証」が無く、`MUST NOT`（モデル保存済みなら自動保存しない）が reload 後の新 runtime でも効くかどうか ambiguous。F-2 と同じ箇所の仕様の側。列挙へ加えるか、実装を「立てない」へ寄せて 1 シナリオで書く | `openspec/changes/always-save-deep-verify-report/specs/verification-report-saving/spec.md`（`終わらなかった run は続きを待つ印を残す`） | `d-verify4.md` S-4 |

## 数え方

実装側 8 件（F-1〜F-8。うち 3 件は判定に数えない参考）、成果物側 4 件（F-11〜F-14）、host 側の性質 2 件（F-9、F-10）。合計 **14 件**。
