# Proposal

## Why

現行の spirits は、OpenSpec CLI を固定した `v2.4.1` の URL と SHA256 から、インストーラの対話確認を経てだけ配置する。問題は 2 つある。第 1 に、対話確認が無ければ導入されないため、非対話環境では OpenSpec は自動で入らず未導入のまま残る。第 2 に、取得元が固定版の `v2.4.1` のまま更新されず、手動の `spirits openspec install` を何度実行しても同じ固定版しか得られないため、新しい stable に追従できない。

Pi 1.10.0・Bun 1.5.0・spirits を固定して同梱する今回の一式に、OpenSpec CLI も自動で含める。版を固定せず、検証済みの最新 stable を取得できるようにする。

## What Changes

- `install.sh` と `spirits update` の成功経路で、OpenSpec CLI の取得を `~/.spirits/bin/openspec` へ自動で試行する。利用者が `spirits openspec install` を別に実行しなくてもよい状態にする。既存の `spirits openspec install` は残し、同じ取得処理を手動からも使う。
- OpenSpec の公式 GitHub release から draft と prerelease を除き、`published_at` が 172800 秒 (2 日) 以上前の最新 stable を選ぶ。メジャー版の上昇も許可する。spirits が自分の release を解決している `packages/spirits/src/update/release.ts` の仕組みを repository・tag prefix・経過時間の門に対応させ、新たな層は作らない。
- 選択した release と同じ release の `openspec-linux-x64.tar.gz` と `SHA256SUMS` を取得し、該当 asset の digest と archive のバイト列を照合してから展開・配置する。固定の `OPENSPEC_STANDALONE_URL` と `OPENSPEC_STANDALONE_SHA256` はこの解決に置き換え、下限確認の `OPENSPEC_MIN_VERSION` は残す。
- **BREAKING**: `install.sh` の OpenSpec 固有の `[y/N]` 確認は廃止し、自動試行にする。プロジェクトの `openspec init` への同意は維持する。取得に成功した場合は既存の CLI も選択版へ置換し、失敗した場合は既存ファイルを保持する。
- OpenSpec の取得に失敗しても Pi と spirits の起動は止めない。すでに入っている OpenSpec はそのまま使い、無い場合は従来の「openspec CLI が使えない」扱いにする。起動のたびの更新確認や裏での更新確認は足さない。
- Pi の版 (1.10.0)、Bun の版 (1.5.0)、対応環境 (Linux x86_64 のみ)、OpenSpec のテレメトリの扱い (`OPENSPEC_TELEMETRY`) は変えない。

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `binary-distribution`: インストーラと起動役の OpenSpec 取得を自動・動的 release 解決・同一 release の checksum 検証へ改め、既存コマンドと失敗時の原子性を保つ。
- `self-update`: `spirits update` の成功経路で OpenSpec の取得を best-effort で試行し、本体・managed 一式の更新失敗時と通常起動の挙動を変えない。
- `openspec-integration`: 自動取得に対応した Purpose と取得失敗時の縮退を定め、CLI 検出の下限、prompt 供給、プロジェクト初期化の同意は維持する。

## Impact

- ホストの公開面への依存: 新しい host export や Extension API は使わず、既存の起動役・ファイル配置・OpenSpec 検出の契約だけを使う。ホストのソース差分は作らない。
- 固定値・配布物への影響: `OPENSPEC_STANDALONE_URL` と `OPENSPEC_STANDALONE_SHA256` を削除し、OpenSpec の版と digest は実行時の release 解決結果とする。Pi 1.10.0、Bun 1.5.0、spirits の版、managed set の manifest と配置先は変えない。spirits の release に新規 asset を追加しない。
- コード: `packages/spirits/src/update/release.ts`、`packages/spirits/src/update/openspec-artifact.ts`、必要なら既存の `packages/spirits/src/update/download.ts`、`packages/spirits/bin/bootstrap.ts`、`packages/spirits/src/constants.ts`、`scripts/install.sh` を改修する。新しい層は作らない。
- 外部コマンド・ネットワーク: GitHub Releases API、同じ release の archive と `SHA256SUMS` を読む。npm や Node.js の新しい依存は追加しない。
- テスト: release 選択、checksum list の該当 asset 選択、配置失敗時の既存ファイル保持、自動インストール/自己更新、既存の検出下限を対象にした既存 suite の更新を行う。非対応旧版からの移行は既存の `scripts/self-update-smoke.sh` の旧版→対応版→対応版の再更新経路で確認し、現在の起動役を実行する `runLauncher` を旧版の実行の代用にしない。ブランチ管理・git 操作・archive・sync や、既存 spec の約束を超える計測・テストは入れない。
- 文書: `docs/spirits-design.md`、`docs/architecture/fixed-value-constants.md`、およびインストール・更新の利用者案内を新しい挙動に合わせる。
