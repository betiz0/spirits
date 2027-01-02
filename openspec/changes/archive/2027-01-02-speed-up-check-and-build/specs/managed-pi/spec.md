# Spec Delta

## MODIFIED Requirements

### Requirement: managed 一式の Pi の npm 版
システムは、managed 一式の Pi を、spirits のリリース工程で組み立てた npm 版 `@earendil-works/pi-coding-agent` の依存ツリーとして配布しなければならない。(SHALL)
リリース工程は、その Pi 版について Pi 公式インストーラが使う `package.json` と `package-lock.json` を固定的に使い、対応する検証済みの Pi キャッシュを再利用しない場合は `npm ci --ignore-scripts --omit=dev --include=optional` で依存を導入して `node_modules` を tar.gz にする。(MUST)
manifest はその tar.gz の SHA256 を固定し、導入・起動時の検証・repair は既存の取得・検証・repair の規則で扱わなければならない。(MUST)
利用者の側で npm または registry を使わせてはならない。(MUST NOT)

#### Scenario: 一式の Pi の導入
- **WHEN** managed 一式を導入する
- **THEN** 固定した npm の tar.gz が取得され、その SHA256 が manifest の値と照合され、一式に配置される

#### Scenario: Pi のチェックサム不一致
- **WHEN** 取得した npm の tar.gz の SHA256 が manifest の値と一致しない
- **THEN** 配置は行われず、既存の導入済み一式は変更されず、終了コードは非ゼロになる

#### Scenario: repair が Pi を復旧する
- **WHEN** 一式の Pi が欠落している状態で同じ版を repair する
- **THEN** 固定した npm の tar.gz が再配置され、managed 経路が再び起動できる

#### Scenario: 利用者の npm 非依存
- **WHEN** 利用者が spirits を導入し、managed 経路で起動する
- **THEN** npm も registry も呼ばれず、取得は spirits のリリース資産から行われる

## ADDED Requirements

### Requirement: Pi npm 依存ツリーのビルドキャッシュ再利用
リリース工程は明示指定された信頼済みローカルキャッシュを `build-input-cache` に従い成果物別に検証し、一致する Pi は依存導入・アーカイブ作成を、一致する Bun は取得を省略して再利用しなければならない。(SHALL) 未指定または検証できない成果物だけを既存手順で生成する。(MUST)

#### Scenario: 片側だけ再利用できる
- **WHEN** Pi の lockfile だけが変わり Bun は検証に通る
- **THEN** Pi だけを再生成し、Bun は再取得しない

#### Scenario: Bun だけを再取得する
- **WHEN** Bun tarball だけが破損し Pi は検証に通る
- **THEN** Bun だけを取得し、Pi の依存導入とアーカイブ作成を省略する

#### Scenario: 一致するキャッシュをリリースビルドで使う
- **WHEN** 固定した Pi 版と Bun 版に対応する両方の検証済みキャッシュを指定して、リリース工程が managed inputs をビルドする
- **THEN** Pi の npm 依存ツリーと Bun tarball はキャッシュから再利用され、manifest は既存の手順で生成した場合と同じ digest を記録する

#### Scenario: キャッシュがなければ既存手順で生成する
- **WHEN** キャッシュを指定しない、または両方とも一致するキャッシュがない状態でリリース工程が managed inputs をビルドする
- **THEN** Pi 公式 installer の package.json と package-lock.json を使った npm ci とアーカイブ作成、および Bun tarball の取得が実行される

#### Scenario: 破損したキャッシュでは既存手順に戻る
- **WHEN** キャッシュされた tarball の digest が記録と一致しない状態で managed inputs をビルドする
- **THEN** そのキャッシュは再利用されず、既存の要件の手順で成果物が生成される

### Requirement: キャッシュは配布契約を変えない
キャッシュの利用は、リリースに添付する成果物の名前、manifest の形式と digest の決め方、起動時の検証、インストール手順を変えてはならない。(MUST NOT) リリース工程はキャッシュのメタデータとキャッシュディレクトリのパスを配布物に含めてはならない。(MUST NOT)

#### Scenario: キャッシュありでも配布物の契約が同じ
- **WHEN** 同じ固定入力でキャッシュありとなしの managed inputs ビルドを行い、出力される配布物を比べる
- **THEN** 成果物の名前、manifest の形式、overlay の版と digest、全成果物の digest、`.sha256` の内容は同じであり、キャッシュのメタデータやパスは含まれない
