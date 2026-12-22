# Spec Delta

## ADDED Requirements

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
