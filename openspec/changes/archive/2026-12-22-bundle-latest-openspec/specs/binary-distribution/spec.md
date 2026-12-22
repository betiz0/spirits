# Spec Delta

## REMOVED Requirements

### Requirement: インストーラによる OpenSpec の導入
**Reason**: OpenSpec 固有の `[y/N]` 確認と固定版の取得を、自動試行と動的 release 解決へ置き換えるため。
**Migration**: 新しい「インストーラによる OpenSpec の自動取得」を使う。実行可能な既存 CLI は取得成功時だけ選択版へ置換し、失敗時と、配置先が実行不可能な通常ファイルまたはシンボリックリンクの場合は元のファイルを保持する。旧要件が定めていた、OpenSpec の失敗で本体の実行ファイルの配置と managed の導入をやり直さない保証も新要件が引き継ぐ。

## MODIFIED Requirements

### Requirement: 起動役による OpenSpec 実行ファイルの配置
起動役は、`spirits openspec install` または自動呼び出しを受け、「OpenSpec のリリース解決と archive 検証」で選んだ release の archive を、同じ release の `SHA256SUMS` の該当 digest と照合した場合に限り、`openspec` を `~/.spirits/bin/openspec` へ配置しなければならない。(SHALL)
起動役は、動的取得対応を識別する表示を公開 `--help` に含めなければならない。(SHALL)
手動コマンドの取得・検証・配置の失敗時は非ゼロで終了し、既存ファイルを変えない。(MUST) 自動呼び出しの失敗処理は、インストーラと自己更新の要件に従う。(SHALL)
このサブコマンドをホストの CLI 解釈へ透過してはならない。(MUST NOT)
成功時は配置先、`PATH` で先に解決される別の CLI（あれば）、および `spirits -- openspec …` を別々に案内しなければならない。(SHALL)

#### Scenario: 検証成功で配置
- **WHEN** `spirits openspec install` を実行し、選択した release の archive が同じ release の `SHA256SUMS` に該当する digest と一致する
- **THEN** `~/.spirits/bin/openspec` が実行可能ファイルとして存在し、終了コードは 0 で、配置先を案内する

#### Scenario: 公開 help に動的取得対応の表示がある
- **WHEN** 新起動役の `spirits --help` を実行する
- **THEN** `openspec install` と動的取得対応を識別する表示が含まれ、手動の OpenSpec 取得を受け付ける

#### Scenario: ほかの場所の openspec との関係を案内する
- **WHEN** `PATH` の先に spirits の配置先より先に解決される `openspec` があり、`spirits openspec install` が成功する
- **THEN** 案内は配置した実行ファイルの場所と先に解決される別の `openspec` の場所をそれぞれ示し、ホストへ入力を渡す手段として `spirits -- openspec …` を別に挙げる

#### Scenario: 検証失敗では配置しない
- **WHEN** ダウンロードした archive が `SHA256SUMS` の該当 asset の digest と一致しない状態で `spirits openspec install` を実行する
- **THEN** 終了コードは非ゼロになり、`~/.spirits/bin/openspec` は作成されず、既存があれば元の内容のまま残る

#### Scenario: checksum list に該当 asset が無い
- **WHEN** 選択した release の `SHA256SUMS` に `openspec-linux-x64.tar.gz` の entry が無い
- **THEN** archive を展開・配置せず、手動コマンドは非ゼロで終わり、既存ファイルは変わらない

#### Scenario: 未知のサブコマンドを拒否する
- **WHEN** `spirits openspec list` を実行する
- **THEN** 使い方を示すメッセージが出て終了コードは非ゼロになり、ファイルは作られない

### Requirement: 後段フェーズ機能への非依存
起動役の JS エントリとインストーラは、M3 以降の機能(rlm、Continual Harness、Phase 2)を import・参照してはならない。(MUST)
起動役の JS エントリは、「起動役の版と自己更新を処理する」責務、「ホスト一式の導入状態を確認し、検証して起動する」責務、「OpenSpec の実行ファイルを配置する」責務、「`--help` / `-h` の help を出す」責務だけを持ち、拡張内にどのツールが登録されているかを知ってはならない。(MUST)
インストーラは、起動役の内部構成や同梱機能に依存してはならず、リリース成果物の名前とチェックサム、配布形式を識別する先頭行のマーカー、起動役に埋め込まれた spirits の版、`--version` の表示結果、および配置した起動役の公開 `--help` に動的取得対応を識別する表示にだけ依存しなければならない。(SHALL)
形式識別子と埋め込み版は配布メタデータとしてだけ読み、起動役 JS の内部構成や登録内容には依存してはならない。(MUST)

#### Scenario: 後段機能の非参照
- **WHEN** 起動役の JS エントリとインストーラの参照を列挙する
- **THEN** rlm / harness / phase2 のモジュールやコマンドへの参照が存在しない

#### Scenario: 登録内容に依存しない起動
- **WHEN** 起動役の JS エントリのソースを確認する
- **THEN** 登録済みツールの名前・一覧を参照する記述が存在しない

#### Scenario: 導入確認は起動役の表示で判断する
- **WHEN** インストーラが OpenSpec の自動取得を試みるかどうかを判定する
- **THEN** 配置した起動役の公開 `--help` に動的取得対応を識別する表示がある場合だけ自動取得し、表示が無ければ確認も取得もせず、managed の中身や拡張の登録を読まない

## ADDED Requirements

### Requirement: インストーラによる OpenSpec の自動取得
インストーラは、OpenSpec の有無や対話端末の有無によらず、 spirits 本体と managed 一式の導入を完了した経路、および spirits が最新で本体の配置を省略した経路で、配置済みの起動役の公開 `--help` に動的取得対応を識別する表示があり、かつ配置先が「自動取得が置換する既存ファイルの範囲」の取得前の除外条件に当たらない場合だけ、その起動役の OpenSpec サブコマンドを自動で呼び出し、`~/.spirits/bin/openspec` への取得を試みなければならない。(SHALL)
動的取得対応の表示が無い起動役では、既存の `openspec install` marker だけがあっても確認も取得も置換もせず、既存ファイルを変えない。(SHALL)
取得失敗時は失敗の理由を表示して処理を継続し、インストーラは成功して終了する。(SHALL) そのため終了コード、spirits、managed 一式を変えてはならず、取得失敗によって実行ファイルの配置と managed の導入を再実行してはならない。(MUST)

#### Scenario: 新規インストールで自動配置する
- **WHEN** OpenSpec が無く対話端末も無い環境で、配置した起動役の公開 help に動的取得対応の表示がある状態でインストーラを実行し、取得が成功する
- **THEN** 起動役の OpenSpec サブコマンドが自動で呼ばれ、`~/.spirits/bin/openspec` が実行可能ファイルとして存在し、インストールは成功して終わる

#### Scenario: 最新のため本体を配置しない実行でも自動取得する
- **WHEN** `VERSION` を指定せずインストール済み spirits が最新で、配置済みの起動役の公開 help に動的取得対応の表示があり、OpenSpec の取得が成功する
- **THEN** 本体を置き換えずに OpenSpec の取得を試み、`~/.spirits/bin/openspec` へ配置する

#### Scenario: 既存 CLI は成功時だけ置換する
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、動的取得対応の表示がある起動役で取得が成功する
- **THEN** 選択した最新 stable の実行ファイルへ置換する

#### Scenario: 既存 CLI は失敗時も残す
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、動的取得対応の表示がある起動役でリリース解決・ダウンロード・検証・展開・配置のいずれかが失敗する
- **THEN** 元のファイルの内容は変わらず、失敗の理由が表示され、インストーラは処理を継続して成功して終わり、spirits と managed 一式も変わらない

#### Scenario: 検証済み archive の展開・配置失敗でも既存 CLI を保持する
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、同じ release の `SHA256SUMS` と一致する archive の展開または配置が失敗する
- **THEN** 元の `~/.spirits/bin/openspec` の内容は変わらず、失敗の理由が表示され、インストーラは処理を継続して成功して終わり、spirits と managed 一式も変わらない

#### Scenario: 旧版の起動役では確認も取得もしない
- **WHEN** 既存の `~/.spirits/bin/openspec` がある環境で、配置された起動役の公開 help が既存の `openspec install` marker だけを示し、動的取得対応の表示が無い
- **THEN** 確認を表示せず、OpenSpec の取得も既存 CLI の置換も行わず、元ファイルを変えずにインストールを完了する

#### Scenario: 取得失敗でも本体と managed 一式は有効なまま
- **WHEN** OpenSpec が無く、動的取得対応の表示がある起動役で取得が失敗する
- **THEN** `~/.spirits/bin/openspec` は作られず、失敗の理由が表示され、`~/.spirits/bin/spirits` と managed 一式は有効なままで、実行ファイルの配置と managed の導入はやり直されておらず、インストーラは処理を継続して成功して終わる

### Requirement: 自動取得が置換する既存ファイルの範囲
インストーラと自己更新の自動取得が `~/.spirits/bin/openspec` を置換してよいのは、その場所にある実行可能な通常ファイルだけである。(SHALL)
その場所が実行不可能な通常ファイル、またはシンボリックリンク（リンク先が消えているものを含む）の場合は OpenSpec の取得を呼び出さず、そのファイルの内容とリンクの指す先を保持しなければならない。(MUST NOT)
手動の `spirits openspec install` の既存の失敗契約と置換の挙動は変えない。(SHALL)

#### Scenario: 実行不可能な通常ファイルは自動取得しない
- **WHEN** `~/.spirits/bin/openspec` に実行ビットの無い通常ファイルがある状態で、動的取得対応の表示がある起動役を置くインストーラを実行する
- **THEN** 起動役の OpenSpec サブコマンドは呼ばれず、そのファイルの内容は変わらず、インストーラは成功して終わる

#### Scenario: シンボリックリンクは自動取得で失わない
- **WHEN** `~/.spirits/bin/openspec` がシンボリックリンク（リンク先が消えているものを含む）である状態で、動的取得対応の表示がある起動役を置くインストーラを実行する
- **THEN** 起動役の OpenSpec サブコマンドは呼ばれず、リンクの指す先は変わらず、インストーラは成功して終わる

### Requirement: OpenSpec のリリース解決と archive 検証
システムは、公式 `Fission-AI/OpenSpec` の `v*` release から draft と prerelease を除き、公開日時が現在より 172800 秒以上前の最新 stable を選ばなければならない。(SHALL) メジャー版の上昇を制限してはならない。(MUST)
archive は選択した release の `openspec-linux-x64.tar.gz` と同じ release の `SHA256SUMS` を使い、該当 asset の digest と archive のバイト列を照合しなければならない。(SHALL)

#### Scenario: newest が年齢門を通らない
- **WHEN** 最も新しい stable release の公開から 172800 秒未満で、その前の stable release は 172800 秒以上経過している
- **THEN** newest ではなく、その前の適格な stable release を選択する

#### Scenario: 年齢門の境界
- **WHEN** 公開からちょうど 172800 秒経過した stable release と、それより新しい release がある
- **THEN** ちょうど 172800 秒経過した release を適格として扱い、新しい release は選択しない

#### Scenario: draft・prerelease を除外しメジャー更新も許す
- **WHEN** 新しい draft・prerelease と、古いメジャー版の stable release が混在する
- **THEN** draft と prerelease を除いた中で最新の適格 stable release を選択する

#### Scenario: checksum list の該当 entry を使う
- **WHEN** `SHA256SUMS` に複数の asset の digest が載っている
- **THEN** `openspec-linux-x64.tar.gz` に対応する entry の digest だけを archive の検証に使う

#### Scenario: 公開日時が読めない release は選択しない
- **WHEN** release の `published_at` が無い、または解析できない
- **THEN** その release を適格とせず、適格な release が無ければ取得を失敗させる

#### Scenario: 適格な release や checksum が得られない
- **WHEN** Releases API、archive、または `SHA256SUMS` の取得に失敗する、または適格な release が無い
- **THEN** 取得を失敗として扱い、既存の OpenSpec ファイルを変更しない

### Requirement: 検証済み archive のリンクを配置しない
「起動役による OpenSpec 実行ファイルの配置」について、digest と照合できた archive の中身の `openspec` がシンボリックリンク（リンク先が消えているものを含む）である場合、起動役はそれを `~/.spirits/bin/openspec` へ配置してはならず、そのリンクの指す先およびその先の実行権限を変更してはならない。(MUST NOT) 手動コマンドはこの場合に非ゼロで終わり、配置先の既存ファイルを変えない。(SHALL)

#### Scenario: 検証済みでも openspec がシンボリックリンクなら配置しない
- **WHEN** 同じ release の `SHA256SUMS` と一致する archive の中身の `openspec` が、実行権限の無い通常ファイル（0o600）を指すシンボリックリンクである状態で `spirits openspec install` を実行し、配置先に実行可能な既存の `openspec` がある
- **THEN** 終了コードは非ゼロになり、配置先の内容は変わらず、リンク先の内容と 0o600 の権限は変わらない
