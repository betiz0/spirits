# Proposal

## Why

固定ホスト公式 Pi は `1.10.0` で止まっており、上流は `1.11.0` と `1.12.0` を出している (`v1.12.0` は stable、公開 `2026-12-25T18:51:28Z`)。`1.12.0` は型パッケージの公開からまだ 48 時間を過ぎていないが、利用者の決定により、この change に限って門の例外として `1.11.0` を踏まず `1.12.0` へ直接上げる (A1, A2, A3)。

あわせて、`1.11.0` で file tools がパス先頭の `@` を外さなくなったことに伴い、意図表示の対象解決が `@` を取り除いていた点を新しい host の挙動へ揃える (A6)。

## What Changes

- 固定ホストを `1.10.0` から `1.12.0` へ直接上げる (A1, A2, A4): `packages/spirits/package.json` の devDependencies 2 件、`packages/spirits/src/constants.ts` の `PINNED_PI.version`、npm ツリー / overlay / bundle / 起動役 / Bootstrap / manifest の実測値と、手順 9 の文書。
- 門の例外を今回だけの手順として適用する (A3, A5): リポジトリの `bunfig.toml` は変更せず、`/tmp` へ写した `[install]` に `minimumReleaseAgeExcludes` を 8 パッケージ (`@earendil-works/` の `pi-agent-core`、`pi-ai`、`pi-codemode`、`pi-coding-agent`、`pi-mcp`、`pi-schema`、`pi-telemetry`、`pi-tui`) だけ足し、手順 2 の導入を `packages/spirits` で `bun install --config=<写しの絶対パス> --save-exact --ignore-scripts` で行う。以降の導入は通常どおり `--frozen-lockfile`。手順 1 の選定記録には「門の判定は不成立、利用者の決定による今回限りの例外」と実測の経過時間を残す。
- 版と SHA256 を独立した期待値に持つテストと、固定版として `1.10.0` を挙げるコメント・文言を追従させる (A4)。
- `1.10.0` → `1.12.0` の推移依存の増減 (`bun.lock`) と、`1.11.0` / `1.12.0` の両方の上流挙動変更、手順 7b の `--help` 照合結果を手順書の実測の記録に残す (A4)。
- **BREAKING** (host 側の挙動): `1.11.0` 以降、file tools がパス先頭の `@` を外さずにパスとして扱う。これに合わせ `packages/spirits/src/harness/intent/target.ts` の `observedPath` から `@` の除去をやめ、関連コメントと `packages/spirits/test/harness-intent-transcript.test.ts` の 2 件のテストを新しい挙動へ合わせる (A6)。先頭の `~` / `~/` のホーム展開は保つ。
- やらないこと: リポジトリの `bunfig.toml` と `host-upgrade` spec の門の要件の変更 (A5)、`1.11.0` / `1.12.0` で増えた host API (`ModelRuntime.dispose()`、`ToolDefinition.directCallError` など) の採用、手順書に無い計測・テストと互換性ランナーの項目追加、無関係な既存の問題・文書の修正 (`openspec/config.yaml` の未コミット変更を含む)、git 操作・リリース・OpenSpec の archive / sync、手順 10 のタスク化 (A4 の手順どおり `## Workflow follow-up` にのみ記載)。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `opsx-intent`: 意図表示の対象となる `intent.md` のパス観測で、先頭の `@` を除去せず host の file tools と同じパスとして扱うことを要求に加える (A6)。先頭 `~` / `~/` のホーム展開は従来どおり。

### 変更しない capability

- `host-upgrade`: 候補の門、一次実測、手順 7b の照合、手順 7c の自己更新という枠は変更しない (A3, A5)。今回の門の例外は `1.12.0` だけの一手順であり、恒久の要件にしない。
- `managed-pi` と `managed-pi-compatibility`: ランナーの観測項目を増やさない。

## Impact

### ホストの公開面への依存

- 型の pin: `@earendil-works/pi-coding-agent` と `@earendil-works/pi-tui` を `1.12.0` に完全一致で更新する。bun.lock の推移依存 (`@earendil-works/pi-ai`、`pi-agent-core`、`pi-codemode`、`pi-mcp`、`pi-schema`、`pi-telemetry`) の増減は実測して記録する (A4)。
- `1.11.0` の主な上流変更: file tools がパス先頭の `@` と Unicode スペースを保持するようになったこと (`@types/global.d.ts` や `会議　メモ.md` が読める)、`@` ファイル補完が平文パスを挿入すること、`ModelRuntime.dispose()` / `ToolDefinition.directCallError` の追加、decision / image models の宣言、Radius の既定モデル選択、compact 後の表示。`1.12.0` の変更: Radius MCP の説明と Google AI Ultra のサインイン文言、`semver` 7.8.6 への更新 (ReDoS 修正)、bash ツールの timeout メッセージ修正。利用者に見える挙動と型差分は対象版の公式 artifact で実測して記録する。
- 新しい host API は採用しない。spirits が使う公開 export (`@earendil-works/pi-coding-agent`、`@earendil-works/pi-tui`) の呼び出し形は変えず、`tsc --noEmit` で実型を照合する (host-upgrade の「公式型による型検査」)。
- 手順 7b で `commandWords` (`OFFICIAL_PI_HOST.commandWords`) と `GUARDED_OPTIONS` を対象版の `--help` と照合し、差分があれば記録と必要な成果物の再生成を行う。

### 固定値・配布物への影響

- `PINNED_PI`: `version` `1.10.0` → `1.12.0`。`bunVersion` (`1.5.0`) と `bunNpmPackage` は据え置き。set id は `managedSetId()` により `pi-npm-1.12.0` へ変わる。
- npm ツリー tarball (`pi-node-modules.tar.gz`)、同梱 Bun tarball (`bun.tgz`)、拡張 bundle、起動役 (`spirits-linux-x64`)、Bootstrap (`spirits-bootstrap-linux-x64`) のサイズと SHA256、および overlay (`1.12.0-spirits.<n>`) の版と SHA256 は、手順 4・4b・5 の実測値で更新する (A4)。manifest 自体のサイズは測定せず、`setId`・`pi.version`・各 artifact の SHA256・overlay の記録値が実測と一致することを確認する。
- `docs/spirits-host-upgrade.md`: 「本次元の対象版: 1.12.0 (固定)」、選定記録 (門不成立・今回限りの例外・実測経過時間)、「実測の記録 (Pi 1.12.0)」を追加し、`1.10.0` の記録は歴史として残す。手順 9 の対象文書 (`docs/spirits-design.md`、`docs/spirits-managed-pi.md`、`docs/spirits-default-launch.md`、`docs/architecture/fixed-value-constants.md`、README 4 言語) の固定版・サイズ・SHA256 を追従させる。
- 期待値として版を持つテストと固定版コメント (`packages/spirits/test/managed-pi-*.test.ts`、`managed-pi-fixtures.ts`、`managed-pi-release-fixtures.ts`、`managed-pi-compat-*.test.ts`、`src/branding/header.ts`、`src/commands/role-panel.ts`、`scripts/managed-pi-compat/data.ts`、`scripts/managed-pi-compat/verify-report.ts` など) を追従させる。過去の版の観測として残す文は書き換えない。
- 変更する実装コードは `packages/spirits/src/harness/intent/target.ts` と、対応する `packages/spirits/test/harness-intent-transcript.test.ts` の 2 件のみ (A6)。新しい層・interface・設定は足さない。
- 検証環境: 手順 10 の承認済み commit からの正式な再測定はコミット後にしかできないため、tasks にはせず `## Workflow follow-up` に実行コマンドだけを置く。自己更新 smoke の移行元は公開済み `spirits-v0.9.14` の実コンパイル済み起動役 (`spirits-linux-x64`) に戻し、既存 smoke の判定 (`spirits 0.9.14`) は変更しない (docs/spirits-host-upgrade.md 手順 7c)。
