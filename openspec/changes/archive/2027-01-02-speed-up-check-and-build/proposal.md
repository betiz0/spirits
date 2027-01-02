# Proposal

## Why

型チェックと配布用ビルドの反復が遅い。この環境の実測では `bun run check` が約 1.3 秒、配布用の managed inputs ビルドが約 6.7 秒かかり、そのうち `Bun.build` は約 0.02 秒しかない。時間の大半は、毎回の Pi 依存ツリーの `npm ci`・tar・gzip（約 5.3 秒）と Bun tarball の取得（約 1.3 秒）に消えている。一方、Bun 1.5.0 の内蔵型チェッカーでは同じ 2 プロジェクトの型検査が約 0.44 秒で終わり、既存の `tsc` の約 1.2 秒から短縮できる。変更を重ねるたびにこの待ち時間を払うため、結果を変えずに入口とキャッシュで短縮する。

## What Changes

- ローカル開発用の高速な型チェック入口 `check:fast` を追加する。Biome と Bun 1.5.0 の内蔵型チェッカーで `tsconfig.scripts.json` と `packages/spirits/tsconfig.json` を検査し、失敗時は非ゼロで終了する。既存の `bun run check`（Biome + `tsc`）は正本・CI・リリースの検査として維持し、置き換えない。`check:fast` は Bun 1.5.0 以上を要求し、下限の Bun 1.4.x では理由を示して拒否する（`check` は従来どおり使える）。
- **BREAKING**（リリース工程の生成義務のみ）: `scripts/build-managed-pi-inputs.ts` に任意の `--cache-dir <dir>` を追加する。Pi と Bun を独立に判定し、検証済みの Pi ヒット時に限り従来必須の `npm ci`・tar・gzip による生成を省略し、overlay 用のホスト package.json も復元する。Bun ヒット時は tarball 取得を省略する。ミスした側だけ従来どおり生成し、保存可能なら途中状態が採用されないように公開する。利用者向け配布形式に非互換はない。
- キャッシュの有無で配布成果物のバイト列と manifest の digest が一致することを検証し、キャッシュのパスやメタデータが成果物に混入しないようにする。キャッシュを指定しない既存のビルドは挙動を変えない。
- 実装前に型チェック・ビルド・全テスト件数の基準を取得し、変更後と比較する。起動は隔離環境に一式がある場合に前後で計測する。各測定結果と未測定の理由を `openspec/changes/speed-up-check-and-build/evidence/` に記録する。起動時の Bun・空設定の digest 検証は managed-pi の起動前検証要件であり、その削除や検証地点の移動は行わない。
- Bun の置き換え、別バンドラー（Oxc / Rolldown）やネイティブ AOT（tsrs / scriptc / tsn）への移行は行わない。

## Capabilities

### New Capabilities

- `fast-type-check`: ローカル開発用の高速な型チェック入口、正本の `check` との関係、Bun 1.5.0 未満での扱い、型エラー時の終了コードを定める。
- `build-input-cache`: managed Pi の配布入力を作るビルドキャッシュの指定方法、キャッシュキーと検証、キャッシュミス時の挙動、キャッシュありとなしの成果物一致を定める。

### Modified Capabilities

- `managed-pi`: リリース工程の Pi npm 依存ツリーの組み立てに、検証済みのビルドキャッシュを任意で再利用できることを追加する。キャッシュなしの既存手順と配布物の契約は変えない。

## Impact

- スクリプト: `scripts/build-managed-pi-inputs.ts` にキャッシュ指定・キー計算・メタデータ検証・原子的な保存を追加する。高速な型チェック入口の実装（`package.json` の scripts と、必要なら小さなラッパースクリプト）を追加する。`tsconfig.scripts.json` に新しいスクリプトを載せる。
- 信頼境界: 利用者が管理する信頼済みローカルキャッシュだけを対象とする。共有・外部キャッシュは対象外とし、キャッシュと出力領域の重複を禁止する。キャッシュ障害と生成失敗を区別する。CI・リリース workflow にキャッシュを導入しない。
- テスト: `packages/spirits/test/managed-pi-host-artifact.test.ts` の installer・fake npm を拡張してビルド入力のキャッシュヒット・ミス・破損・入力変更・出力一致を確かめるテストと、`check:fast` の成功・失敗・Bun 版ゲートを確かめるテストを追加する。既存のビルド・起動テストの期待値は変えない。
- 文書: `AGENTS.md` と必要な README / `CONTRIBUTING.md` に `check:fast` とキャッシュ付きビルドの使い方を追記する。
- ホストの公開面: `@earendil-works/pi-coding-agent`、`./rpc-entry`、`@earendil-works/pi-tui` の追加 export や deep import は使わない。拡張本体のコードとホスト向けの挙動は変えない。
- 固定値・配布物: `PINNED_PI`（Pi 版、Bun 版、Bun npm パッケージ）は変えない。`bun.lock` と依存関係は変えない。`dist` の配布アセット名・manifest 形式・`.sha256` は変えず、キャッシュのメタデータはリリース成果物に含めない。起動役・Bootstrap・インストーラ・起動時の検証は変えない。
- 追加する固定値: 既存の配布名定数は再利用し、キャッシュ形式の版・メタデータ名などキャッシュ専用の値はビルドスクリプト内の局所定数として定義し、`constants.ts` や `PINNED_PI` には置かない。
