# self-update Specification

## Purpose

インストール済みの spirits 実行ファイルを、CLI の `spirits update` だけで最新の stable リリースへ安全に置き換えられるようにする。版の解決、実行ファイルのチェックサム検証、原子的な置換、一時ファイルの後始末、失敗時の案内、および更新と同じリリースからの managed 一式の導入を定める。自己更新はホストの `update` 文法を解釈せず、自己更新形以外の引数には案内だけを出す。

## Requirements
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

### Requirement: 自己更新の版比較
インストール済みバージョンが解決された最新版と等しく、`--force` が指定されていない場合、自己更新は置換を行わず、最新である旨を表示して終了コード 0 で終わらなければならない。(SHALL)
インストール済みバージョンが解決された最新版より新しく(prerelease ビルドなど)、`--force` が指定されていない場合、自己更新は置換を行わず、stable の最新版より新しいバージョンである旨を表示して終了コード 0 で終わらなければならない。(SHALL)
`--force` が指定された場合、インストール済みバージョンが最新版と等しい場合も新しい場合も、自己更新は最新版のダウンロードと置換を実行しなければならない。(SHALL)

#### Scenario: 最新時の置換なし
- **WHEN** 0.3.0 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update` を実行する
- **THEN** 実行ファイルは変更されず、最新である旨が表示され、終了コードは 0 になる

#### Scenario: --force による再取得
- **WHEN** 0.3.0 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update --force` を実行する
- **THEN** 成果物がダウンロードされ、実行ファイルは検証済みの 0.3.0 で置き換えられる

#### Scenario: 最新より新しい場合
- **WHEN** 0.4.0-rc.1 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update` を実行する
- **THEN** 実行ファイルは変更されず、stable の最新版より新しいバージョンである旨が表示され、終了コードは 0 になる

#### Scenario: --force による stable への置換
- **WHEN** 0.4.0-rc.1 がインストール済みの環境で最新 stable が 0.3.0 のとき `spirits update --force` を実行する
- **THEN** 実行ファイルは検証済みの 0.3.0 で置き換えられ、終了コードは 0 になる

### Requirement: 自己更新のリリース解決
自己更新は、`VERSION` を指定しないインストーラと同じ規則で最新版を解決しなければならない。すなわち、Releases API が返す作成日時の新しい順の一覧(1 ページ 100 件)から、draft と prerelease を除いた `spirits-v*` タグのリリースの先頭を最新として使わなければならない。(SHALL)
自己更新は、解決したリリースのタグを、呼び出し側が managed の一式の取得元に使えるよう結果に含めなければならない。(SHALL)

#### Scenario: prerelease と pi リリースの除外
- **WHEN** `spirits-v0.3.0` より新しい prerelease の `spirits-v0.4.0-rc.1` と、pi のリリース `v1.0.0` がある環境で `spirits update` を実行する
- **THEN** `spirits-v0.3.0` の成果物が更新対象になる

#### Scenario: stable リリース未検出
- **WHEN** 通常の(draft でも prerelease でもない)`spirits-v*` リリースが存在しない状態で `spirits update` を実行する
- **THEN** 解決に失敗した旨が表示され、終了コードは非ゼロになり、実行ファイルは変更されない

#### Scenario: 解決したタグの返却
- **WHEN** 自己更新が `spirits-v0.7.0` を最新として解決する
- **THEN** 返されるタグは `spirits-v0.7.0` であり、managed の一式はこのリリースから取得される

### Requirement: 自己更新の原子性
自己更新は、置換のどの時点でも、インストール先のパスが元の実行ファイル全体か、検証済みの新しい実行ファイル全体のいずれかになるように置換しなければならない。(SHALL)
置換が完了するまで、インストール済みの実行ファイルは元の内容と実行ビットを保たなければならない。(SHALL)
置換後の実行ファイルは実行ビットを持たなければならない。(SHALL)
複数の自己更新、または自己更新とインストーラが同時に実行された場合も、インストール先はいずれかの実行が配置した検証済みの実行ファイル全体でなければならない。(SHALL)

#### Scenario: 成功時の置換
- **WHEN** チェックサム検証済みの自己更新が完了する
- **THEN** インストール先の実行ファイルは新しい内容で実行ビットを持ち、次回起動から新しいバージョンが使われる

#### Scenario: 置換失敗時の元ファイル維持
- **WHEN** インストール先ディレクトリへの書き込みが置換の完了前に失敗する
- **THEN** 終了コードは非ゼロになり、インストール済みの実行ファイルは元の内容と実行ビットを保つ

#### Scenario: 同時実行
- **WHEN** 同じインストール先に対して 2 つの `spirits update --force` を同時に実行する
- **THEN** 両方の終了後、インストール先は検証済みの実行ファイル全体で実行ビットを持つ

### Requirement: 自己更新の一時ファイルの後始末
自己更新は、失敗した場合、および SIGINT または SIGTERM を受けて中断した場合、自身が作成した一時ファイルを削除して非ゼロで終了しなければならない。(SHALL)
自己更新は、実行環境の拒否判定(未コンパイル実行、非対応プラットフォーム、配置先ディレクトリの書き込み不可、`PI_OFFLINE`)をすべて通過した後、最新リリースの解決より前に、インストール先ディレクトリに残っている過去の自己更新またはインストーラの一時ファイルを削除しなければならない。(SHALL)
実行中の別の自己更新またはインストーラが使用している一時ファイルは削除してはならない。(MUST)

#### Scenario: 失敗時の削除
- **WHEN** チェックサム不一致で自己更新が失敗する
- **THEN** インストール先ディレクトリに自己更新の一時ファイルは残らない

#### Scenario: SIGINT による中断
- **WHEN** ダウンロード中の `spirits update` に SIGINT を送る
- **THEN** 終了コードは非ゼロになり、インストール済みの実行ファイルは元の内容と実行ビットを保ち、一時ファイルは残らない

#### Scenario: 残った一時ファイルの削除
- **WHEN** 既に終了したプロセスが残した一時ファイルがインストール先ディレクトリにある状態で `spirits update` を実行する
- **THEN** その一時ファイルは削除される

#### Scenario: 最新版での残骸削除
- **WHEN** インストール済みバージョンが最新 stable と等しく、終了済みプロセスが残した一時ファイルがインストール先ディレクトリにある状態で `spirits update` を実行する
- **THEN** その一時ファイルは削除され、最新である旨が表示され、終了コードは 0 になる

#### Scenario: 実行中の一時ファイルの保護
- **WHEN** 実行中の別のインストーラが使用している一時ファイルがインストール先ディレクトリにある状態で `spirits update` を実行する
- **THEN** その一時ファイルは削除されない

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

### Requirement: 自己更新の無通信タイムアウト
自己更新は、Releases API への要求と成果物のダウンロードのそれぞれで、要求の送信後、または最後にデータを受信してから、データを受信しない状態が上限時間続いた場合、その要求を失敗として扱わなければならない。(SHALL)
データの受信が続いている間は、要求全体の所要時間が上限時間を超えても失敗として扱ってはならない。(MUST)
上限時間の既定値は 10 秒とし、環境変数 `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` に正の整数が設定されていれば、その秒数を上限時間として使わなければならない。(SHALL)
`SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` が未設定、または正の整数でない場合は、既定値を使わなければならない。(SHALL)

#### Scenario: 応答の停止
- **WHEN** `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` を設定せず `spirits update` を実行し、ダウンロード中にサーバがデータの送信を止めたまま 10 秒が経過する
- **THEN** 無通信タイムアウトである旨とインストーラ再実行の手段が表示され、実行ファイルは変更されず、終了コードは非ゼロになる

#### Scenario: 上限時間の上書き
- **WHEN** `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS=2` を設定して `spirits update` を実行し、Releases API がデータを返さないまま 2 秒が経過する
- **THEN** その時点で要求は失敗として扱われ、終了コードは非ゼロになる

#### Scenario: 低速でも受信が続く場合
- **WHEN** 上限時間より短い間隔でデータを送り続け、全体では上限時間より長くかかるダウンロードで `spirits update` を実行する
- **THEN** タイムアウトにはならず、自己更新は完了する

#### Scenario: 不正な上書き値
- **WHEN** `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` に `0`、`-1`、`1.5`、`abc` のいずれかを設定して `spirits update` を実行する
- **THEN** 上限時間は既定の 10 秒になる

### Requirement: 後段フェーズ機能への非依存
自己更新は、M3 以降の機能(rlm、Continual Harness、Phase 2)を import・参照してはならない。(MUST)

#### Scenario: 後段機能の非参照
- **WHEN** 自己更新の実装の参照を列挙する
- **THEN** rlm / harness / phase2 のモジュールやコマンドへの参照が存在しない

### Requirement: 自己更新に伴う managed 一式の導入
自己更新は、実行ファイルの更新処理が成功した後、更新後に起動するバイナリの版が属するリリースの manifest から managed の一式（公式 Pi artifact と spirits 拡張 bundle）を取得し、manifest のチェックサムを検証して導入しなければならない。(SHALL)
すなわち置換を行った場合は解決したリリースのタグを、置換を行わなかった場合はインストール済みの版から導出したタグを使う。(SHALL)
自己更新が置換を行わなかった場合（最新、または stable より新しい）も、同じ規則で managed の一式の取得・導入をしなければならない。(SHALL)
自己更新が失敗した場合、managed の一式の取得・導入を行ってはならない。(MUST)

#### Scenario: 更新と同じリリースから導入
- **WHEN** 0.6.0 がインストール済みで最新 stable が 0.7.0 のとき `spirits update` を実行する
- **THEN** 実行ファイルは 0.7.0 に置き換わり、`spirits-v0.7.0` の manifest と bundle で managed の一式が導入される

#### Scenario: 最新時にも導入
- **WHEN** 0.7.0 がインストール済みで最新 stable が 0.7.0 のとき `spirits update` を実行する
- **THEN** 実行ファイルは置換されず、`spirits-v0.7.0` の一式が取得・導入される

#### Scenario: stable より新しい場合も同じ規則
- **WHEN** 0.8.0-rc.1 がインストール済みで最新 stable が 0.7.0 のとき `spirits update` を実行する
- **THEN** 実行ファイルは変更されず、`spirits-v0.8.0-rc.1` の一式の取得・導入を試みる

#### Scenario: 自己更新失敗時は導入しない
- **WHEN** 実行ファイルのダウンロードに失敗して自己更新が失敗する
- **THEN** managed の一式の取得・導入は行われない

### Requirement: managed 一式の導入失敗の報告
managed の一式の取得または導入が失敗した場合、自己更新は理由、修復コマンド `spirits managed-pi repair`、および旧版への戻し方を表示し、自己更新全体の終了コードを非ゼロにしなければならない。(MUST)
失敗を理由にフォークや別ホストを既定の起動経路へ切り替えてはならない。(MUST)

#### Scenario: チェックサム不一致
- **WHEN** ダウンロードした拡張 bundle が manifest のチェックサムと一致しない
- **THEN** 終了コードは非ゼロになり、理由と `spirits managed-pi repair` と旧版への戻し方が表示される

#### Scenario: 取得の失敗
- **WHEN** manifest の取得に失敗する
- **THEN** 終了コードは非ゼロになり、理由と修復手段が表示される

#### Scenario: 一部成功時の報告
- **WHEN** 実行ファイルの更新は成功したが managed の導入が失敗する
- **THEN** 更新された旨と導入失敗の理由の両方が表示され、終了コードは非ゼロになる

### Requirement: 自己更新の実行ファイル取得
自己更新は、実行ファイルを置換する場合、解決したリリースの `spirits-linux-x64` と `spirits-linux-x64.sha256` を取得し、配置前にチェックサムを検証しなければならない。(SHALL)
自己更新は、リリースに添付されたテーマ資産を取得してはならない。(MUST)
チェックサム検証に失敗した場合、インストール済みの実行ファイルを変更せず、非ゼロで終了しなければならない。(MUST)

#### Scenario: チェックサム不一致
- **WHEN** ダウンロードされる実行ファイルが `.sha256` と一致しない状態で `spirits update` を実行する
- **THEN** 終了コードは非ゼロになり、インストール済みの実行ファイルは元の内容のまま残る

#### Scenario: テーマ資産を取得しない
- **WHEN** テーマ資産を添付したリリースへ `spirits update` で更新する
- **THEN** `dark.json` と `light.json` はダウンロードされず、既存の `~/.spirits/bin/theme/` は変更されない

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

### Requirement: 自己更新に伴う OpenSpec CLI の取得
実行中の起動役の公開 `--help` に動的取得対応を識別する表示があり、配置先が「自動取得が置換する既存ファイルの範囲」の除外条件に当たらない場合だけ、spirits 本体と managed 一式の導入成功後の自己更新で、置換しない最新・新しい版も含めて OpenSpec CLI の取得を best-effort で試み、その場所への配置を求めなければならない。(SHALL)
動的取得対応の表示が無い起動役が実行する自己更新では OpenSpec CLI を取得せず、既存の `~/.spirits/bin/openspec` を保持しなければならない。(SHALL)
OpenSpec の取得が失敗しても、自己更新の終了コード、既存の OpenSpec ファイル、およびその後の Pi・spirits の起動を変えてはならない。(MUST)
自己更新自体が失敗した場合は OpenSpec の取得を行わない。(MUST) 通常の起動や裏での更新確認では、OpenSpec の Releases API や archive を取得してはならない。(MUST)

#### Scenario: 置換した自己更新で自動取得する
- **WHEN** 実行中の起動役に動的取得対応の表示があり、古い spirits から新しい spirits へ置換し、managed 一式の導入も成功し、OpenSpec の取得が成功する
- **THEN** `~/.spirits/bin/openspec` へ選択版を配置し、自己更新は成功して終わる

#### Scenario: 非対応旧版からの初回更新では取得しない
- **WHEN** 動的取得対応の表示が無い旧起動役が `spirits update` を実行し、新しい起動役と managed 一式の導入に成功する
- **THEN** OpenSpec の取得は行わず、既存の `~/.spirits/bin/openspec` は保持され、次の動的取得対応版での `spirits update` から取得を試みる

#### Scenario: CLI でない既存ファイルは自己更新でも保持する
- **WHEN** 実行中の起動役に動的取得対応の表示があり、`~/.spirits/bin/openspec` が実行不可能な通常ファイルまたはシンボリックリンクである状態で、spirits 本体と managed 一式の更新が成功する
- **THEN** OpenSpec の Releases API や archive への要求は発生せず、そのファイルの内容とリンクの指す先は変わらず、自己更新の終了コードは変わらない

#### Scenario: 置換なしの自己更新でも自動取得する
- **WHEN** 実行中の起動役に動的取得対応の表示があり、インストール済み spirits が最新で置換しない、または stable より新しく置換しない
- **THEN** managed 一式の既存契約を保ったまま OpenSpec の取得を試みる

#### Scenario: OpenSpec の取得失敗は自己更新を失敗させない
- **WHEN** 実行中の起動役に動的取得対応の表示があり、spirits と managed 一式の更新は成功したが、OpenSpec の Releases API・download・checksum のいずれかが失敗する
- **THEN** 既存の `~/.spirits/bin/openspec` は変わらず、自己更新の終了コードは変わらず、警告を表示する

#### Scenario: OpenSpec が無い場合の失敗後も起動できる
- **WHEN** 実行中の起動役に動的取得対応の表示があり、OpenSpec が無い環境で自動取得が失敗する
- **THEN** `~/.spirits/bin/openspec` は作られず、その後の spirits 起動は通常どおり OpenSpec を未導入として扱い、他の機能は使える

#### Scenario: 本体の更新失敗時は OpenSpec を取得しない
- **WHEN** spirits 本体の release 解決・download・置換、または managed 一式の導入が失敗する
- **THEN** OpenSpec の Releases API や archive への要求は発生せず、既存の OpenSpec ファイルも変わらない

#### Scenario: 通常起動では更新確認しない
- **WHEN** OpenSpec の取得を実行していない通常の spirits 起動を行う
- **THEN** OpenSpec の Releases API や archive への要求は発生せず、起動は既存の検出結果だけで進む
