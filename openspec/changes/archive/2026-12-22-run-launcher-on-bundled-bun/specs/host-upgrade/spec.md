# Spec Delta

## MODIFIED Requirements

### Requirement: ホスト版の更新手順
リポジトリは、ホスト版の更新手順書 `docs/spirits-host-upgrade.md` を保持しなければならない。(SHALL)
手順書は、対象版の選定から、devDependency と `tsc`、npm の依存ツリーの組み立て、manifest の固定値の更新、managed 入力の生成、bundle・manifest・起動役・Bootstrap の再生成、互換性実測、tmux 検証、コマンド語の照合、文書の更新、承認済み commit の正式な再測定までをこの順で、各手順に実行コマンドと作業ディレクトリを付けて記載しなければならない。(MUST)
互換性実測は一次検証と正式再測定の2回で、正式は承認済み commit から再生成し、終了コード0・必須観測の `confirmed`・`failed` 0 を完了条件とする。(MUST)
失敗時の中止、相対パス、起動役と Bootstrap の生成と記録の扱いは、この要件の scenario に従う。(MUST)

#### Scenario: 手順の順序とコマンド
- **WHEN** `docs/spirits-host-upgrade.md` を読む
- **THEN** 対象版の選定から、devDependency と `tsc`、npm の依存ツリーの組み立て、manifest の固定値の更新、managed 入力（`bun.tgz` を含む）の生成、bundle・manifest と起動役・Bootstrap 成果物の再生成、互換性実測、tmux 検証、コマンド語の照合、文書の固定値更新、承認済み commit からの正式な再測定がこの順に並び、各手順に実行コマンドと作業ディレクトリが付いている

#### Scenario: 手順をそのまま再実行できる
- **WHEN** 手順書のコマンドを、その手順に書かれた作業ディレクトリで順に実行する
- **THEN** 各コマンドは読んだそのままで実行でき、存在しないファイルや実行できない相対パスを要求される手順が無く、依存の導入はライフサイクルスクリプトを実行せず、overlay SHA256 は生成された overlay `package.json` の本文から計測した値になる
- **AND** 通常の起動役（シェル入口と JS payload）はコンパイルせず、Bootstrap だけをコンパイルし、その `.sha256` が検証される。公開前の版確認はローカル成果物を導入した隔離 HOME で行い、未公開 Release に依存しない

#### Scenario: 記録値の照合コマンド
- **WHEN** 手順書の文書更新の手順を読む
- **THEN** 手順書・design・managed-pi・default-launch・README から旧版の版番号と旧配布物サイズ、旧形式の起動役資産を検索し、0 件であることを以て更新完了とするコマンドが記載されている。完了条件に公式依存ファイル欠落時の棄却・採用時の digest 記録・実測値と旧値の照合を含める

#### Scenario: 失敗時の中止
- **WHEN** 手順書の失敗時の扱いを読む
- **THEN** `tsc` による型検査、npm の依存ツリーの組み立て、起動役・Bootstrap 成果物の生成またはチェックサム検証、または npm 版 artifact での互換性実測が失敗した場合は更新を中止し、固定値の変更をコミットしない旨が記載されている
- **AND** コミット後に承認した commit からの正式な再測定が失敗した場合は、リリースと `openspec` の archive を行わず、修正した差分を改めて承認するか変更を差し戻すことを、コミット前の中止と分けて記載している

#### Scenario: コマンド語の照合
- **WHEN** 手順書の host コマンド語の扱いを読む
- **THEN** 新版 host の `--help` が並べる語のうち起動役が先に分類する語を除いた集合と語表を突き合わせ、追加漏れと削除漏れを別の判定として示す手順が記載されている
- **AND** 語表を変更した場合は起動役を再生成したうえで `spirits <word>` の拒否と `<host> <word>` の実行を確認し、拒否から model への入力へ扱いが動く語は利用者に見える変化として記録することが記載されている

#### Scenario: 検証の前提条件
- **WHEN** 手順書の tmux 検証と自己更新の検証の節を読む
- **THEN** ヘッダが画面に収まる pane のサイズ、修飾キーをホストに届ける tmux の設定、対象版の一式を据えた隔離環境とその agent dir / session dir の扱い、ネットワークを要求しない provider の準備が、検証の前提として記載されている
- **AND** python3 とネットワークを要求する検証は、それらを実行できる環境で走らせ、終了コード 0 の記録を受け取るまで合格として扱わないことが記載されている

#### Scenario: 記録値の更新
- **WHEN** 手順書の最後に読む
- **THEN** 手順書・`docs/spirits-design.md`・`docs/spirits-managed-pi.md`・`docs/spirits-default-launch.md`・README (4言語版) に記録した固定版・配布物のサイズ・実測結果と、新しい起動役・Bootstrap 成果物の資産名と digest を対象版へ更新する手順が記載されている

#### Scenario: 正式再測定の完了条件
- **WHEN** 正式再測定を実行する
- **THEN** 一次検証と正式再測定の2回で、対象の承認済み commit から成果物を再生成し、終了コード0・必須観測の `confirmed`・`failed` 0 が確認される

#### Scenario: 失敗時とパスの扱い
- **WHEN** 依存導入・overlay digest・相対パスのいずれかで手順が失敗する
- **THEN** 固定値はコミットされず、ライフサイクルスクリプトは走らず、overlay は生成された `package.json` から測り、パスは絶対パスか確定する変数で示される

#### Scenario: Bootstrap の生成と記録
- **WHEN** 起動役と Bootstrap 成果物を再生成する
- **THEN** 通常の起動役はコンパイルせず、Bootstrap だけがコンパイルされ、その `.sha256` と資産名・digest が記録される

### Requirement: 自己更新経路の検証
システムは、ホストの版と起動役を更新したとき、実際の直前リリース（この change では公開済み最新の `spirits-v0.9.14`）のコンパイル済み `spirits` 実行ファイルから `spirits update` を実行し、新しいスクリプト形の起動役へ更新され、同じリリースの managed 一式が導入されることを確認しなければならない。(SHALL) 段1・段2は main に入っているが未リリースのため、移行元の条件に含めない。検証では実際の前リリースを用い、隔離 HOME の `~/.spirits/bin/spirits` と fixture の release URL を全起動に渡さなければならない。(MUST)
更新後は既定経路・隔離経路の双方が新しいシェル入口で動き、`scripts/self-update-smoke.sh` が終了コード 0 になることを確認しなければならない。(MUST)

#### Scenario: 旧版からの更新
- **WHEN** 公開済み最新リリース `spirits-v0.9.14` のコンパイル済み実行ファイルで `spirits update` を実行する
- **THEN** 新しいシェル入口へ置き換わり、同じリリースの manifest と bundle が managed root に導入され、取得・保存状態を確認したうえで隔離 HOME の `~/.spirits/bin/spirits` が既定経路・隔離経路で動き、`scripts/self-update-smoke.sh` が終了コード 0 になる


