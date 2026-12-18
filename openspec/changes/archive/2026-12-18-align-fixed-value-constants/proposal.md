# Proposal

## Why

`packages/spirits/src/constants.ts` (2,282 行、string 226 件・数値 21 件の export) と `src/config.ts` (env 名は `ENV_*`、既定値は Layer 2 定数) という固定値の土台は出来ているが、同じ値が 2 とおり書かれている箇所が残っている。監査で `scripts/*.ts` に既存定数値と一致するリテラル 80 箇所 (ファイル・値の組で 35 組)、src 側に定数とリテラルの並存 (例: `INPUT_SOURCE_EXTENSION` を使う箇所が 2 箇所、`"extension"` を直接比較する箇所が 6 箇所) を見つけた。名前を変えたとき片方だけ更新され、**互換性を測るハーネスが製品の実語ではなく自分の写しを検証する**という、結果を偽る方向の壊れ方をする。

## What Changes

- 新しい capability `fixed-value-constants`: import できない複製 (`install.sh` など) の一致を検査で保つこと、置き換えで外部から観測する値を変えないこと、置換してはいけない対象を文書で公開することを定める。定義の置き場所と import の可否は実装方針なので design に書く。
- `scripts/` の写しを `constants.ts` の import に置き換える。`scripts/managed-pi-compat/run.ts:215-223` の provider id・model id・スキルコマンド前置語・スキル名 (このファイルは現在 `constants.ts` を import していない)、`scripts/build-binaries.ts:31,49` の配布物名とタグ前置語 (同じファイルが L21 で import 済み)、`"settings.json"` 8 箇所 (`verify-report-exit.ts:184`、`verify-report.ts:511`、`fit-gate-preconditions.ts:258`、`runner.ts:83`、`run.ts:2104,2469`、`rlm.ts:83,470`)、`verify-report.ts` のツール名 11 箇所、`openspec` の CLI 名 1 箇所 (`verify-report.ts:219`) を含む。
- src 側で 2 とおりになっている語彙を定数へ寄せる。ホストの run outcome (`"aborted"` / `"error"`)、入力の source (`"extension"`)、コマンドの source (同じ綴りの `SlashCommandSource`)、設定パスのキー (`models` と `models.thinking`。`/role` のコマンド語 `"role"` は同じ綴りの別事実として除外)、model role (`"strong"` / `"normal"` の比較と `settings.thinking` のキー)、routing の provider id と model id。定数にはホストの公開型 (`AgentActivityOutcome`、`InputSource`、`SlashCommandSource`) を付けて、定義側で host の union から外れたことを検出できるようにする。
- openspec のレイアウト名で定数化されていないものを Layer 2 へ寄せる。`commands/apply-prompt.ts:40,43,180` の file-local 3 件 (`proposal.md` / `design.md`、`specs`、`spec.md`) と、`"openspec"` ディレクトリ名の file-local 2 件 (`shared/failure-patterns.ts:49`、`harness/openspec/init-prompt.ts:95`)。`"tasks.md"` (`APPLY_TASKS_FILE_NAME`) と `"failure-patterns.md"` は既に定数がある。
- 意味のある数値リテラルを命名定数にする。`harness/intent/serve.ts:223,249,258,328` の HTTP ステータスと `:89` のメソッド列、`scripts/serve-static.ts:75,85` のメソッド名と `:76,81,84` のログ行の数値、単位換算 (`1024`、`minutes * 60000`、`MS_PER_DAY`、`MILLISECONDS_PER_SECOND`)、`config.ts:649` と `repl/cell.ts:34` に二重定義された `2147483647`、および URL 区切り数・多文字トークン長・ハッシュ前置長・行レイアウトの index など 12 箇所の file-local 定数。`"127.0.0.1"` (3 ファイル) は単一定義の写しでも単位換算でもないため Layer 2 に置かず除外文書へ書く。
- `packages/spirits/test/theme-assets-contract.test.ts` と同じ型で、`scripts/install.sh`・`scripts/self-update-smoke.sh`・`.github/workflows/spirits-release.yml` が持つ配布物名とタグ前置語が `constants.ts` と一致することを見る検査を足す。シェルスクリプトは TypeScript を import できないため、値は書いたまま、ドリフトだけを失敗させる。
- 置換しない対象を一覧化して docs に記録する。`"utf8"`、`parseInt` の radix、正規表現の capture index、`pi.on(...)` のホスト イベント名 (ホストの公開型で検査される)、多義な `"error"` の内訳 (EventEmitter のイベント名、`ctx.ui.notify` のレベル、JSON Schema の型語)、メッセージの `stopReason` (`routing/resolve.ts:121`、`rlm/spawn.ts:247,256`。host の activity outcome とは別の union)、製品内部の状態語 (`RunReportKind`、`RlmOutcome`、`waitTurn`、usage 記録、repl の cell outcome)、字句処理のトークン長 (`guard/lex.ts` の 1 文字進行)、dev ツールの既定アドレス、テストの fixture 値、compat 固有の語彙。
- **変えない**: 通知・エラー文言・配布物名・設定キー・ホストへ送る値・REPL の出力 (値は現在と同一)。P3 (`SPIRITS_DEV` の env 定数化と `config.ts` 経由化、guard の `stageThreshold` の設定入口) と P4 (file-local 定数の先頭集約、doc コメント欠落、命名変更) はこの change ではやらない。

## Capabilities

### New Capabilities
- `fixed-value-constants`: 配布物の契約語についての 3 つの契約。import できない複製 (`install.sh`、`self-update-smoke.sh`、release workflow) の一致を検査で保つこと (複製側の値を変えずにドリフトだけ失敗させ、失敗時にファイル・実値・定義の期待値を報告する)、置き換えによって外部から観測可能な値を変えないこと、置き換え対象を外から読める書式で公開する除外文書 (規約正本とは別、規約 ID を持たない)。

### Modified Capabilities

なし。既存 capability の要件は、この change で外部から観測する振る舞いを変えない。`host-upgrade` の「固定値はソース内の 1 か所に置く」はホスト版と SHA256 について既に成立しており、新しい capability はそれを一般化する (当該要件は変更しない)。`architecture-conventions` の重複の ratchet (ARCH-DUP) は関数本文の重複を数える規約で、リテラルの重複は対象外のまま据え置く (汎用のリテラル検査はこの change では導入しない)。

## Impact

- 定義側: `packages/spirits/src/constants.ts` に openspec のレイアウト名 (文書名 3・ディレクトリ名 1)・単位換算 (`BYTES_PER_KIBI`、`MS_PER_SECOND`、`MS_PER_MINUTE`、`MS_PER_DAY`)・HTTP ステータスとメソッド名・URL 区切り数を追加。配布物契約語 (`RELEASE_ARTIFACT_NAME:51`、`RELEASE_TAG_PREFIX:48`)、ルーティング語 (`ROUTING_PROVIDER_ID:360`、`ROUTING_MODEL_ID:363`)、`RUN_OUTCOME_ABORTED/ERROR:1221-1222`、`INPUT_SOURCE_EXTENSION:682`、`SKILL_COMMAND_PREFIX:564`、`REVIEW_STEP_NAME:609`、`SETTINGS_KEY_*`、`MODEL_ROLE_*` は既存で、追加するのは型注釈と `COMMAND_SOURCE_EXTENSION` の 1 件だけ。
- `packages/spirits/src/types/host.ts` にホストの公開 export からの型 alias を 2 つ追加 (`InputSource` と `SlashCommandSource`)。`AgentActivityOutcome` は `types/host.ts:68` に既存で `verify/register.ts:78` が既に読んでいるため追加しない。
- src 側の置換: `harness/intent/serve.ts`、`commands/role.ts`、`commands/role-panel.ts`、`commands/register.ts`、`commands/apply-chunk.ts`、`commands/intent-apply.ts`、`commands/apply-prompt.ts`、`commands/apply-run.ts`、`config.ts`、`guard/lex.ts`、`shared/failure-patterns.ts`、`harness/bundled-skills/index.ts`、`harness/openspec/init-prompt.ts`、`update/timeout.ts`、`managed-pi/agent-backup.ts`、`routing/plan.ts`、`routing/register.ts`、`verify/register.ts`。
- src 側で置換しない: `repl/**` は `constants.ts` を import しない (`ARCH-REPL`。design D2)。`repl/cell.ts` の `MAX_TIMEOUT` を `config.ts` が読む方向だけ新增する。`repl/protocol.ts:46` と `repl/child-entry.ts:462` の換算は repl 内の 1 か所に寄せる。`routing/resolve.ts:121`、`rlm/spawn.ts:247,256`、`rlm/hostfn.ts`、`verify/register.ts` の内部状態語は除外。
- scripts 側の置換: `scripts/build-binaries.ts`、`scripts/serve-static.ts`、`scripts/managed-pi-compat/{run,runner,matrix,verify-report,fit-gate-preconditions,verify-report-exit,cell-child,fit-gate,rlm}.ts`。`scripts/free-port.ts:16` と `scripts/managed-pi-compat/fake-provider.ts:444` の `"127.0.0.1"` は除外。
- 検査: `packages/spirits/test/` に契約テスト 1 ファイル (既存 `theme-assets-contract.test.ts` と同型)、および既存テストの期待値が定数経由に変わる箇所。新規 src ファイルは作らないため `docs/architecture/convention-registry.md` の `registry:layer-members` と重複の基数は変えない (tasks で確認する)。
- 文書: `docs/architecture/fixed-value-constants.md` を新規 (除外対象の公開)。規約正本 `convention-registry.md` は変更しない — この文書は正本ではなく、検査が報告する規約 ID を持たない。
- ホストの公開面への依存: 新しい exports は使わない。既存 specifier `@earendil-works/pi-coding-agent` から型のみの import で `AgentActivityOutcome`・`InputSource`・`SlashCommandSource` を読む (3 つとも entry の export 一覧に存在することを pin 済み 1.10.0 で確認済み)。型の辺は増えるが `spirits:shared` は `host:pi-coding-agent` を許可されている。Pi のソースへの差分は 0 を維持。
- 固定値・配布物への影響: `PINNED_PI` と `src/managed-pi/host.ts` は変えない。`install.sh`・`self-update-smoke.sh`・release workflow の本文は変えない (値の一致を見る検査だけが増える)。配布物名・リリースタグ・テーマ資産の値は現在と同一。
- テスト: `bun run check` と `bash scripts/test-clean-env.sh check test` がそのまま通ること (置換で値が変わっていないことの確認を兼ねる)。
