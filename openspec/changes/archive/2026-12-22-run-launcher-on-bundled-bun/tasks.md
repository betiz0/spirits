# Tasks

## 1. Bootstrap の内部操作

- [x] 1.1 Bootstrap ヘルパが、既存の set preparation と repair のポリシーを共有する内部操作を持つ。欠落・旧 id/旧形式は動作中のリリースから導入し、同じ id で検証を通らない現行 set は通常起動時に自動置換せず refusal を返す。現行形式の Bun/空設定の改変はネットワークや helper 取得を使わずローカルで拒否し、その他の破損は起動役 JS の既存検証で Pi を拒否する。破損した `<set>/bun` でも、余分な引数を付けない明示的な `spirits managed-pi repair` は既存の保存済み manifest repair を呼べ、通常起動の自動 repair は行わない。既存の `managedSetIsCurrent` / `installManagedSetFromRelease` / `verifyManagedSet` / `repairManagedSet` に対応する処理を再利用し、第三の set 判定を作らない。agent dir の backup や isolated agent dir の作成は行わない。`docs/spirits-managed-pi.md` の準備・破損・repair の記載をこの挙動へ合わせる。検証: `cd packages/spirits && bun test test/managed-pi-default-route.test.ts test/managed-pi-launch.test.ts test/managed-pi-install.test.ts test/managed-pi-repair.test.ts` が、欠落・移行・現行形式の破損・明示 repair の各ケースで pass する。

## 2. 起動役とリリース資産の生成

- [x] 2.1 `scripts/build-managed-pi-inputs.ts` で managed 入力（`bun.tgz` を含む）を先に生成し、その後 `scripts/build-binaries.ts` を、通常の起動役をコンパイルしない形へ改める。シェル入口・自己完結の JS payload・移行専用 Bootstrap 成果物・それぞれのチェックサムを生成し、通常の起動役はコンパイルせず Bootstrap だけをコンパイルする。リリースビルドが期待する set id と、同じ `bun.tgz` から展開した Bun実行ファイルおよび空設定の digest を入口へ埋め込む。`docs/spirits-host-upgrade.md` の managed 入力先行生成・シェル入口/Bootstrap 生成手順をこの建て付けへ合わせる。検証: 既存の `test/managed-pi-build-inputs.test.ts`、`test/constants-steps.test.ts`、`test/fixed-value-contract.test.ts` と `bun run check` が pass し、生成物に通常エントリの `compile` が無く、JS にホストソース/パッケージが無く、Bootstrap が別資産で digest が fixture と一致することを確認する。
- [x] 2.2 Bootstrap 資産名とリリース生成の期待値を固定値・配布物の記録へ登録する。Pi 1.10.0・Bun 1.5.0・`pi-npm-<pi-version>` と既存 manifest の Pi/Bun/extension/overlay メンバーを変えない。検証: `cd packages/spirits && bun test test/constants-steps.test.ts test/fixed-value-contract.test.ts test/managed-pi-build-inputs.test.ts` が pass し、`docs/architecture/fixed-value-constants.md` に新資産と生成元が記載されている。

## 3. 起動役 JS の実行と版表示

- [x] 3.1 `SPIRITS_VERSION` だけで `compiled` を推定する現行の判定を、インストール済みリリースとソース実行を区別する明示的な内部 context へ置き換える。ソース実行の自動取得拒否・自己更新/OpenSpec 拒否は変えず、インストール済みスクリプトだけが release スコープの処理を許す。検証: `cd packages/spirits && bun test test/version.test.ts test/bun-gate.test.ts test/managed-pi-bootstrap.test.ts test/update-routing.test.ts` が pass する。
- [x] 3.2 シェル入口が実行に使う set id と Bun/空設定の digest、および旧形式/現行形式を区別するために最小限必要な保存状態だけを起動役 JS より前に検査する。欠落・旧形式は取得・導入できるインストール済みスクリプトだけが Bootstrap へ委譲し、現行形式の runtime 改変はネットワークや helper 取得を使わず JS を実行せず拒否する。その他の破損は JS 内の既存検証に委ねる。JS 起動前に、`--` 透過と余分な引数付き repair を含む不可避な引数分類だけを列挙し、既存分類との重複理由を記録する。一式の Bun で `--no-env-file`・`--config=<set>/bunfig.toml`・`run` を付けて一時 JS を実行し、引数・標準入力・終了コードを保ち、一時ファイルを通常終了とシグナル終了で掃除する。余分な引数を付けない明示的な `managed-pi repair` だけが helper の既存 repair 経路を呼ぶ。既存の Bash dotenv smoke に、プロジェクト側 `bunfig.toml` の preload がマーカー文件を作成しないかを判別する条件を追加し、検証済みローカル set を導入した隔離 HOME で生成入口を実行する。新規テストファイルは追加しない。`docs/spirits-default-launch.md` と `docs/spirits-design.md` の実行・環境隔離の記載を合わせる。検証: `cd packages/spirits && bun test test/managed-pi-launch.test.ts` と `bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64` が隔離 HOME で pass し、生成 entry の command prefix、`--` 透過、余分な引数付き repair の拒否、stdin、終了コード、掃除を確認する。
- [x] 3.3 `spirits --version` / `-v` が spirits の埋め込み版と、検証済み一式の Bun が報告する版を表示する。README 各言語版と `packages/spirits/README.md` の版表示・起動役形式の記載を合わせる。検証: `cd packages/spirits && bun test test/version.test.ts` が pass し、fixture の一式で `dist/spirits-linux-x64 --version` が spirits の検証版と `Bun 1.5.0` を返す。

## 4. CI とリリース workflow

- [x] 4.1 CI とリリース workflow を、managed 入力の先行生成、シェル入口・Bootstrap 資産・既存の managed 資産・互換用テーマ資産を検証・添付する形へ更新する。通常の起動役コンパイル step は残さない。公開前の版確認はローカル成果物を隔離 HOME に導入して行い、未公開 Release に依存しない。検証: `rg -n "spirits-bootstrap-linux-x64|spirits-linux-x64|bun.tgz" .github/workflows/spirits-ci.yml .github/workflows/spirits-release.yml` が各資産を示し、`sh -n scripts/install.sh` と `sh -n scripts/self-update-smoke.sh` が通り、CI/release の fixture でローカル成果物だけを使った `--version` 検証が成功する。

## 5. インストーラ

- [x] 5.1 `scripts/install.sh` を、新形式リリースでは検証済みの一時 Bootstrap ヘルパで managed 一式を導入する形へ更新する。検証済みシェル入口の atomic placement、managed 導入失敗時の入口保持・repair/rollback 案内・非ゼロ、PATH Bun 非依存を保つ。`VERSION` で managed 導入を備えた実在の旧コンパイル済みリリース（例: 0.8.14）を明示した再配置では、実リリースから版・由来・managed 導入対応を確認したうえで、そのリリースの既存の検証済み実行ファイルによる managed 導入を維持し、helper 不在を要求しない。新形式と旧形式の判定は helper 取得・検証失敗とは独立し、新形式の helper 取得・検証失敗を旧形式への切り替え条件にしない。`docs/spirits-default-launch.md` と README 各言語版・`packages/spirits/README.md` のインストール手順を合わせる。検証: `sh -n scripts/install.sh` と `sh scripts/install.test.sh` が既存の全アサーションで pass し、新形式の fixture と実在の旧リリースの明示再配置を確認する。

## 6. Bootstrap の取得と自己更新

- [x] 6.1 シェル入口とインストーラが、必要なときだけ同じリリースの Bootstrap ヘルパを一時ディレクトリへ取得し `.sha256` を照合して実行する。取得対象は欠落・旧形式の準備と余分な引数を付けない明示 repair に限定し、現行形式の runtime 改変はネットワークや helper 取得を使わず拒否する。自己更新の拒否形と `--` 透過形式では、自己更新・repair 用の helper を取得せず、`PI_OFFLINE` の拒否を helper 取得より前に行い、無 set でも要求 0 件にする。既存の `scripts/install.test.sh` の fixture を新形式へ対応させ、取得失敗・照合・実行・掃除、環境隔離・破損拒否、checksum 不一致時、明示復旧、`PI_OFFLINE` の無 set ケースに加え、生成入口で拒否形・`--` 透過・余分な引数付き repair を確認する。インストーラが配置した生成入口でも、検証済みローカル set を導入した隔離 HOME で同じ既存の Bash dotenv smoke を実行する。`docs/spirits-managed-pi.md` の Bootstrap・repair・オフラインの記載を合わせる。検証: 既存の installer fixture と smoke が pass し、helper の取得範囲と環境隔離を観測できること。
- [x] 6.2 既存の managed 検証・identity・agent dir 保護・host コマンド拒否・compat runner の契約を維持する。検証: `cd packages/spirits && bun test test/managed-pi-env.test.ts test/managed-pi-agent-dir.test.ts test/managed-pi-agent-backup.test.ts test/managed-pi-command.test.ts test/managed-pi-overlay.test.ts test/managed-pi-compat-runner.test.ts` が pass する。
- [x] 6.3 自己更新の置換対象を実行中の Bun ではなく、既存の home/install dir 定数から解決した `~/.spirits/bin/spirits` へ変える。起動役のダウンロード・置換処理で Bun を対象にしない保証に限定し、更新後に同じリリースの managed 一式を導入する既存契約を維持する。シェル入口の事前分類で自己更新形と拒否形を区別し、`PI_OFFLINE` の拒否を helper 取得・リリース解決・ダウンロードより前に行い、有効値・解除案内・要求 0 件を維持する。既存の update fixture を生成入口でも確認し、自己更新形・拒否形・`--` 透過をカバーする。`docs/spirits-design.md` の自己更新対象・分類の記載を合わせる。検証: `cd packages/spirits && bun test test/update-run.test.ts test/update-apply.test.ts test/update-guard.test.ts test/update-cleanup.test.ts` が pass し、起動役置換処理で Bun を対象にしないケースと無 set のオフラインケースが含まれる。

## 7. 移行確認と配布文書の整合

- [x] 7.1 `scripts/self-update-smoke.sh` の fixture にシェル入口・Bootstrap 資産を追加し、配置先を隔離 HOME の `.spirits/bin/spirits` に統一する。smoke 前に、公開済み最新リリース `spirits-v0.9.14` の版・由来・公開資産を確認し、旧起動役・新シェル入口・Bootstrap 資産・managed 入力が取得できることを確認する。対象成果物を取得できない場合は該当移行確認を未完了とする。段1・段2は main に入っているが未リリースのため、移行元の条件に含めない。利用者が実際に通る移行は、`spirits-v0.9.14` のコンパイル済み起動役から今回のリリースへ更新する経路だけとし、疑似旧版や他の版の結果で代替しない。`spirits-v0.9.14` の実コンパイル済み起動役からの更新、インストール直後の無 set 起動、既定経路・隔離経路を確認し、版確認を含む全起動に隔離 HOME と fixture URL を渡す。`docs/spirits-host-upgrade.md` の smoke 手順をこの前提へ合わせ、結果を `evidence/self-update-smoke-0.9.14.md` に記録する。検証: `sh scripts/self-update-smoke.sh <old-bin> <new-bin> <ver>` が終了コード 0 で、一式の Bun 1.5.0・既定/隔離の起動・取得・保存状態・一時ディレクトリなしが観測される。
- [x] 7.2 `docs/spirits-design.md` の残っているコンパイル済み起動役の配布記述（報告で挙げた 29/41/53/289/373 行付近）を、今回の「POSIX sh の入口が managed 一式の Bun で起動役 JS を実行し、通常の起動役はコンパイルしない形」へ直す。`docs/spirits-default-launch.md`、`docs/spirits-managed-pi.md`、`docs/spirits-host-upgrade.md`、`docs/architecture/fixed-value-constants.md`、README 各言語版と `packages/spirits/README.md` については配布経路全体の文書整合だけを確認し、本文の個別更新は該当グループへ戻さない。検証: 文書に記載された build/install/update/smoke の各コマンドが存在し、`rg -n "spirits-bootstrap-linux-x64|no-env-file|bunfig.toml"` が該当文書で一致する。
- [x] 7.3 既存 capability の delta では運べない `openspec/specs/binary-distribution/spec.md` の Purpose を、シェル入口と一式の Bun で起動役を配布する記述へ直接更新する。検証: `openspec validate run-launcher-on-bundled-bun --strict` が exit 0 で、Purpose と delta の要求が矛盾しない。

## 8. 統合確認

- [x] 8.1 リポジトリルートで `bun run check` を full output で実行し、`cd packages/spirits && bun test` と `bash scripts/test-clean-env.sh` を実行する。検証: それぞれ exit 0 で、失敗や未解決の型/lint/テスト報告が無い。
- [x] 8.2 必要な installer スイートと `scripts/self-update-smoke.sh` の結果をこの change に記録し、`openspec validate run-launcher-on-bundled-bun --strict` と `openspec status --change run-launcher-on-bundled-bun --json` で計画 artifact の完整性を確認する。検証: validate が exit 0、status の proposal/specs/design/tasks がすべて done で、追加の公式互換性測定や tmux マトリクスを要求していない。
