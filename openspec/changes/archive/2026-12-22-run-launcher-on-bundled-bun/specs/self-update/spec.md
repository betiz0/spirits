# Spec Delta

## MODIFIED Requirements

### Requirement: spirits update による自己更新
インストール済みのスクリプト形 `spirits` は、`update` の引数が次の自己更新形のいずれかである場合、インストール先のシェル入口を最新の stable リリースへ置き換えなければならない。(SHALL)
前リリースのコンパイル済み起動役（この change では公開済み最新リリース `spirits-v0.9.14`）から更新した場合は、新しいシェル入口へ置き換わり、同じリリースの managed 一式が導入されて既定経路・隔離経路が起動しなければならない。(SHALL) 段1・段2は main に入っているが未リリースのため、これを含む版を移行元の条件に含めない。
自己更新形は `update`、`update self`、`update pi`、`update --self`、およびこれらに `--force`、`-a` / `--approve`、`-na` / `--no-approve` を加えた形である。`-a` / `--approve` / `-na` / `--no-approve` は受け付けるが、自己更新の挙動を変えない。
起動役は Pi の `update` の文法を解釈してはならない。(MUST)
拒否と案内は「自己更新形以外の引数の拒否」に従う。(MUST)

#### Scenario: 最新版への更新
- **WHEN** 0.2.0 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update` を実行する
- **THEN** シェル入口は 0.3.0 に置き換わり、終了コードは 0 になる

#### Scenario: project trust 指定付きの自己更新
- **WHEN** 0.2.0 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update -a` を実行する
- **THEN** シェル入口は 0.3.0 に置き換わり、終了コードは 0 になる

#### Scenario: 公開済み最新リリース spirits-v0.9.14 のコンパイル済み起動役からの更新
- **WHEN** 公開済み最新リリース `spirits-v0.9.14` のコンパイル済み起動役で `spirits update` を実行する
- **THEN** 新しいシェル入口へ置き換わり、同じリリースの managed 一式が導入され、既定経路・隔離経路が起動して終了コード 0 になる

#### Scenario: 拡張更新の指定は案内して終了する
- **WHEN** インストール済みの `spirits update --extensions` を実行する
- **THEN** シェル入口は変更されず、ホストは起動せず、`spirits managed-pi update` と導入済みの host 実行ファイルの `update --extensions` の案内が表示され、`spirits -- update ...` は host のコマンドにならない旨も表示され、終了コードは非ゼロになる

#### Scenario: all 指定は案内して終了する
- **WHEN** インストール済みの `spirits update --all` を実行する
- **THEN** 自己更新は行われず、同じ案内が表示され、終了コードは非ゼロになる

#### Scenario: 未知のオプション
- **WHEN** インストール済みの `spirits update --unknown` を実行する
- **THEN** 自己更新は行われず、同じ案内が表示され、終了コードは非ゼロになる

### Requirement: 自己更新できない環境での案内
ソースからの未コンパイル実行、Linux x86_64 以外、配置先ディレクトリが書き込み不可の場合、自己更新は実行ファイルを変更せず、理由とインストーラ再実行の手段を表示して非ゼロで終了しなければならない。(SHALL)
インストール済みのスクリプト形は、検証済みの managed 一式の Bun で動いている場合に自己更新を許可するが、ソースからの実行をインストール済みの実行とみなしてはならない。(MUST)
環境変数 `PI_OFFLINE` が有効(`1`、`true`、`yes` のいずれか。`true` と `yes` は大文字小文字を区別しない)な場合、自己更新はネットワークアクセスを行わず、実行ファイルを変更せず、オフライン指定のため更新しない旨と、`PI_OFFLINE` を解除して再実行する手段を表示して非ゼロで終了しなければならない。(SHALL)
リリース解決、ダウンロード、または無通信タイムアウトで失敗した場合、自己更新は実行ファイルを変更せず、失敗の理由とインストーラ再実行の手段を表示して非ゼロで終了しなければならない。(SHALL)

#### Scenario: 未コンパイル実行
- **WHEN** ソースから `bun packages/spirits/bin/spirits.ts update` を実行する
- **THEN** 自己更新は実行されず、ソース実行では更新できない旨とインストーラ再実行の手段が表示され、終了コードは非ゼロになる

#### Scenario: 書き込み不可
- **WHEN** インストール先ディレクトリが書き込み不可の状態で `spirits update` を実行する
- **THEN** シェル入口は変更されず、書き込み不可である旨とインストーラ再実行の手段が表示され、終了コードは非ゼロになる

#### Scenario: 最新版で書き込み不可
- **WHEN** インストール済み版が最新 stable と等しく、インストール先ディレクトリが書き込み不可の状態で `spirits update` を実行する
- **THEN** シェル入口は変更されず、書き込み不可である旨とインストーラ再実行の手段が表示され、終了コードは非ゼロになる

#### Scenario: オフライン指定
- **WHEN** `PI_OFFLINE=1` を設定して `spirits update` を実行する
- **THEN** Releases API への要求は発生せず、シェル入口は変更されず、オフライン指定のため更新しない旨と `PI_OFFLINE` を解除して再実行する手段が表示され、終了コードは非ゼロになる

#### Scenario: 一式がない状態のオフライン指定
- **WHEN** managed 一式が未導入の状態で `PI_OFFLINE=1` を設定し `spirits update` を実行する
- **THEN** Releases API と Bootstrap 成果物への要求は発生せず、シェル入口と一式は変更されず、オフライン指定のため更新しない旨と `PI_OFFLINE` を解除して再実行する手段が表示され、終了コードは非ゼロになる

#### Scenario: ネットワーク失敗
- **WHEN** Releases API へ到達できない状態で `spirits update` を実行する
- **THEN** シェル入口は変更されず、失敗の理由とインストーラ再実行の手段が表示され、終了コードは非ゼロになる

## ADDED Requirements

### Requirement: スクリプト形の更新対象
スクリプト形の自己更新は、起動役のダウンロード・置換処理の対象を実行中の Bun ではなく、インストール先の `~/.spirits/bin/spirits` としなければならない。(MUST)
この保証は更新後の managed 一式導入まで Bun ファイルを不変にすることを意味せず、後続の managed 一式導入は既存契約を維持する。(MUST)
置換は既存のチェックサム検証・原子的 rename・実行ビット・一時ファイルの掃除の規則を保たなければならない。(MUST)

#### Scenario: 起動役置換で Bun を対象にしない
- **WHEN** 一式の Bun で動いているスクリプト形の `spirits update` を実行する
- **THEN** 起動役のダウンロード・置換処理は実行中の Bun と managed set の Bun を対象にせず、インストール先の `~/.spirits/bin/spirits` だけを検証済みの新しいシェル入口へ置き換える。更新後の managed 一式導入は既存契約を維持する

#### Scenario: 置換失敗時の元ファイル維持
- **WHEN** 新しいシェル入口のチェックサム検証または配置が失敗する
- **THEN** 元の `~/.spirits/bin/spirits` と実行ビットは保たれ、一時ファイルは残らない

### Requirement: 自己更新形以外の引数の拒否
自己更新形以外の引数 (`--extensions`、`--models`、`--extension <source>`、`--all`、`self` / `pi` 以外の位置引数、`-h` / `--help`、未知のオプション、これらの組み合わせ) では、自己更新とホスト起動を行わず、ホストと拡張 bundle は `spirits managed-pi update`、host の installed package と model catalog は導入済み host の `update` で更新する旨を非ゼロで案内しなければならない。(MUST)
案内は `spirits -- update <引数>` が host の `update` として処理されないことも示さなければならない。(MUST) `--` を付けた場合は起動役の自己更新分類を行わず、ホストへ透過する。(SHALL) host は bundle を先に読み込むため `update` を第一引数として dispatch しないことを、Pi 1.5.0 の既存観測記録に基づいて定める。(MUST)

#### Scenario: 非自己更新形の拒否
- **WHEN** `update` に自己更新形以外の引数を指定する
- **THEN** 自己更新とホスト起動は行われず、`spirits managed-pi update` と導入済み host の `update` の案内が表示され、終了コードは非ゼロになる

#### Scenario: host update の案内
- **WHEN** `spirits update --extensions` を実行する
- **THEN** host の `update` として処理されない旨と、host の直接実行による更新手段が案内される。Pi 1.5.0 の過去の実測記録では `spirits -- update --extensions` が unknown option、`spirits -- update` が model への prompt になる
