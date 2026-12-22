# openspec-integration Specification

## Purpose

spirits のワークフローが前提とする OpenSpec を、導入済み環境では `/opsx-*` が打てる状態に供給し、未導入環境ではインストールと自己更新で検証済みの最新 stable を自動取得できるようにする。取得は best-effort で、成功時にだけ配置先の既存 CLI を選択版へ置き換え、失敗時は既存ファイルを保持して spirits と Pi の起動を変えない。プロジェクトの `openspec init` への同意は維持する。既存プロジェクトの生成物を壊さず、OpenSpec が無い環境でも他の機能が落ちないようにすることを目的とする。

## Requirements

### Requirement: OpenSpec CLI の検出

システムは、`PATH` 上の `openspec` を実行して版を読み、その版が 2.1.0 以上であるときに限って OpenSpec を導入済みと判定しなければならない。(SHALL)
判定はパッケージ名 (`@ayumuwall/openspec` と `@fission-ai/openspec` のどちら由来か) に依存してはならない。(MUST NOT)
実行できない、版を読み取れない、版が 2.1.0 未満のいずれかの場合は未導入と判定しなければならない。(SHALL)
検出は 1 プロセスにつき 1 回までとし、設定した上限時間内に終わらなければならない。(SHALL)

#### Scenario: fork 由来のインストールを検出する

- **WHEN** `PATH` 上の `openspec --version` が `2.3.0` を返す環境で spirits を起動する
- **THEN** OpenSpec は導入済みと判定され、導入の確認は表示されない

#### Scenario: 旧版は未導入として扱う

- **WHEN** `PATH` 上の `openspec --version` が `2.0.4` を返す環境で spirits を起動する
- **THEN** OpenSpec は未導入と判定され、prompt template は供給されない

#### Scenario: 実行できなければ未導入

- **WHEN** `PATH` 上に `openspec` が無い、または実行が失敗する環境で spirits を起動する
- **THEN** OpenSpec は未導入と判定され、セッションは正常に開始する

#### Scenario: 検出が上限時間を超えた場合

- **WHEN** `openspec --version` が応答せずに上限時間に達する
- **THEN** OpenSpec は未導入として扱い、セッションは開始し、そのプロセスでは検出を繰り返さない

### Requirement: `/opsx-*` の供給

OpenSpec が導入されていて、かつ手順の対応スキルが pi に読み込まれている場合に限り、システムは prompt template を `<agentDir>/bundled-prompts/` 配下のそのセッションの置き場に書き出し、供給すると決めたファイルを 1 本ずつ pi の prompt 探索へ渡さなければならない。(SHALL)
供給する名前は `opsx-` に手順名を続けたものだけとし、システムは `<agentDir>/prompts/` とプロジェクトの `.pi/prompts/` に OpenSpec の prompt template を書き出してはならない。(MUST NOT)
OpenSpec が導入されていない場合、システムは名前を供給してはならない。(SHALL)

#### Scenario: 導入済み環境で `/opsx-propose` が使える

- **WHEN** `openspec-propose` が読み込まれている環境で spirits を起動し、`/opsx-propose add-example` と入力する
- **THEN** 展開される本文は `openspec-propose` のスキル本文を含み、`add-example` がその後に残る

#### Scenario: 対応スキルが読み込まれていない名前は出さない

- **WHEN** OpenSpec が導入されているが手順の対応スキルが pi に読み込まれていない環境で spirits を起動する
- **THEN** その手順の名前の prompt template は書き出されず、他の手順の供給は続く

#### Scenario: 初期化に成功したその起動では書き出さない

- **WHEN** `openspec/` が無いプロジェクトで同意して初期化に成功した、その起動の `resources_discover`
- **THEN** 新しいスキルはまだ読み込まれていないので prompt template は書き出されず、`/reload` 以降の起動で書き出される

#### Scenario: 未導入環境では何も供給しない

- **WHEN** OpenSpec が導入されていない環境で spirits を起動する
- **THEN** spirits は prompt template を 1 本も書き出さず、`<agentDir>/bundled-prompts/` は作成されない

#### Scenario: 利用者領域のプロンプトには書かない

- **WHEN** OpenSpec が導入されている環境で spirits を起動する
- **THEN** `<agentDir>/prompts/` とプロジェクトの `.pi/prompts/` に新しいファイルは作られない

### Requirement: 供給する名前の判定

システムは、手順ごとに用意された対応スキルが pi に読み込まれていない名前を供給してはならない。(SHALL)
システムは、spirits が供給しない出所がすでに同じ名前を持つ場合、その名前を供給してはならない。(SHALL)
供給した名前について、その prompt template の説明は対応するスキルの説明と一致しなければならない。(SHALL)

#### Scenario: 手順がインストールされていない場合は出さない

- **WHEN** OpenSpec が導入されているが `openspec-new-change` と `openspec-propose` だけが読み込まれている環境で spirits を起動する
- **THEN** 書き出されるのは `opsx-new.md` と `opsx-propose.md` だけで、`opsx-ff.md` は書き出されない

#### Scenario: プロジェクト自身の template が勝つ

- **WHEN** プロジェクトの `.pi/prompts/opsx-propose.md` がある環境で spirits を起動する
- **THEN** `opsx-propose` は供給されず、同名の衝突を示す診断が増えない

#### Scenario: template の説明がスキルと揃う

- **WHEN** OpenSpec が導入されている環境で書き出された prompt template を読む
- **THEN** `opsx-propose` の説明は `skill:openspec-propose` の説明と同じである

### Requirement: プロンプト本文はスキルの本文から作る

システムは、供給する prompt template の本文を、対応するスキルの `SKILL.md` の本文に、既存の step starter のテンプレートと同じ形の引数欄を足したもので作らなければならない。(SHALL)
引数欄は、呼び出しに付けた入力を本文の末尾に渡さなければならない。(SHALL)
同じ手順の本文を spirits のソースに複製してはならない。(MUST NOT)

#### Scenario: 本文は読み込んだスキルから来る

- **WHEN** 供給した prompt template の本文を読む
- **THEN** その本文は対応する `SKILL.md` の本文を含み、spirits のソースにはその本文が存在しない

#### Scenario: 変更名付きの入力が展開後に残る

- **WHEN** 供給した `opsx-propose` を `/opsx-propose add-example` として展開する
- **THEN** 展開結果はスキル本文の続きに `add-example` が現れ、それが消えているために手順が変更名を尋ね返すことがない

### Requirement: OpenSpec が無いプロジェクトの初期化の確認

システムは、対話 TUI での起動時に限り、`openspec list --json` が「ルートが無い」ことを明示的に示したディレクトリで、セッション 1 回だけ導入するかを尋ねなければならない。(SHALL)
ルートが見かる場合、CLI が別の理由で失敗する場合、出力から判定できない場合は確認を表示してはならない。(MUST NOT)
確認と CLI の呼び出しには期限を持たせ、期限を超えた場合は同意が得られなかったものとして扱う。(SHALL)
同じセッションで確認を 2 回表示してはならない。(MUST NOT)

#### Scenario: ルートが無いプロジェクトで確認する

- **WHEN** OpenSpec が導入されていて `openspec/` が無いディレクトリで対話 TUI のセッションを開始し、`openspec list --json` が未初期化を示す
- **THEN** OpenSpec を導入するかを確認する表示が 1 度だけ出、その文言にスキルを `~/.agents/skills` に置いて他のエージェント製品からも見えることが含まれる

#### Scenario: ルートがあるプロジェクトでは聞かない

- **WHEN** OpenSpec が導入されていて `openspec/` (またはその祖先に `openspec/`) があるディレクトリで対話セッションを開始する
- **THEN** 確認は表示されず、`openspec init` は実行されない

#### Scenario: 判定できないときは聞かない

- **WHEN** `openspec list --json` が未初期化を明示しない別の理由で失敗する、またはその出力を読めない
- **THEN** 確認は表示されず、`openspec init` も実行されない

#### Scenario: 対話 UI が無いときは聞かない

- **WHEN** OpenSpec が導入されていて `openspec/` が無いディレクトリで、RPC など対話 TUI ではない形でセッションを開始する
- **THEN** 確認は表示されず、`openspec init` も実行されない

#### Scenario: 確認が期限を超えたら同意なしとして続ける

- **WHEN** 確認に対する応答が無いまま期限に達する
- **THEN** 同意が無かったものとして記録され、`openspec init` は実行されず、セッションはそのまま使える

### Requirement: 同意したときだけ初期化する

システムは、同意が得られたときに限って、既存のプロジェクト生成物と共有スキルが変化しないことを確認できた場合に `openspec init --scope global --tools pi <現在のディレクトリ>` を実行しなければならない。(SHALL)
その確認ができない場合は実行せず、手動でのセットアップ手順を案内に表示しなければならない。(SHALL)
同意が得られなかった場合、システムは `openspec init` を実行してはならず、プロジェクトにも `~/.agents/skills` も変化させてはならない。(MUST NOT)
拒否または無応答のときは、そのディレクトリについて以後の確認を行わないように記録しなければならない。(SHALL)

#### Scenario: 同意すると共有スコープで初期化する

- **WHEN** `openspec/` が無いプロジェクトで確認に同意する
- **THEN** `openspec init --scope global --tools pi <cwd>` が実行され、そのプロジェクトに `openspec/` が作られ、スキルは `~/.agents/skills` に置かれ、結果が 1 回の通知になる

#### Scenario: 既存の生成物が変わりうるときは実行しない

- **WHEN** 同意したが、プロジェクトに OpenSpec の旧生成物がある、または共有スキルが消されうる
- **THEN** `openspec init` は実行されず、手動セットアップの案内が表示される

#### Scenario: 拒否すると何も起きない

- **WHEN** 同じプロジェクトで確認に同意しない
- **THEN** `openspec/` も `~/.agents/skills` の中身も作られず、次回以降のセッションでそのディレクトリの確認は出ない

#### Scenario: 失敗時は既存を変えないが一部の新規配置は残る

- **WHEN** 同意して実行した `openspec init` が非ゼロで終わる
- **THEN** 既存のファイルは変更されず、成功分の新しいスキルや記録が残ることがあり、成功として扱わず再試行も強制もしないままセッションが使える

#### Scenario: skill を飛ばされたら再試行しない

- **WHEN** 同意した init がスキルのスキップを返す
- **THEN** そのメッセージが表示され、同じコマンドの再実行・強制・上書きは行われず、そのスキルに対応する名前は供給されない

### Requirement: 初期化の結果を 1 回の通知で伝える

システムは、初期化の実行結果を 1 回の通知にまとめ、成功・失敗にかかわらずその通知に OpenSpec の診断を含めなければならない。(SHALL)
profile を変える手順 (`openspec config profile`) と供給を反映させる `/reload` への案内は、成功した実行の通知だけを含めなければならない。(SHALL)
通知の文言は、既存の表示用処理で制御文字を無害化してから表示しなければならない。(SHALL)
初期化がスキルを飛ばしたときは失敗として扱い、再試行・強制・上書きをしてはならない。(MUST NOT)

#### Scenario: 同意時の通知に案内が揃う

- **WHEN** 同意して実行した初期化が成功する
- **THEN** 通知は 1 回で、`openspec config profile` と `/reload` への参照を含む

#### Scenario: 通知は制御文字を防ぐ

- **WHEN** `init` がパスを含む診断を返す
- **THEN** 既存の表示用処理で制御文字を無害化した文言が 1 回の通知に出る

### Requirement: OpenSpec の呼び出しは利用統計を送らない

導入・供給・初期化の確認が裏で起動する `openspec` プロセス（版の検出、ルート判定、同意後の `init`）には、`OPENSPEC_TELEMETRY=0` を渡さなければならない。(SHALL)
Pi 自身の仕組みが起動する `openspec` はこの対象に含まれない。
その際、spirits 自身の環境と OpenSpec のユーザー設定は変更してはならない。(MUST NOT)

#### Scenario: 検出でも判定でも init でも送らない

- **WHEN** 版の検出のために `openspec --version` を実行し、初期化の確認のために `openspec list --json` を実行し、同意後に `openspec init` を実行する
- **THEN** 3 つの呼び出しはすべて `OPENSPEC_TELEMETRY=0` の環境で起動される

#### Scenario: 親の環境はそのまま

- **WHEN** 初期化の確認を終えたあとの spirits プロセスの環境を読む
- **THEN** `OPENSPEC_TELEMETRY` の値は起動前と変わらず、OpenSpec の設定ファイルも変更されない

### Requirement: OpenSpec の設定を変えない

システムは OpenSpec のグローバル設定と profile を書き換えてはならない。(MUST NOT)
システムが供給する名前は、pi に読み込まれた OpenSpec のスキルが持つ名前だけとする。(SHALL)

#### Scenario: core profile ではコア手順だけが出る

- **WHEN** pi に読み込まれた OpenSpec のスキルがコア手順だけの環境で spirits を起動する
- **THEN** 書き出される prompt template はコア手順の名前だけで、読み込まれていない手順の名前は書き出されない

#### Scenario: 設定ファイルはそのまま

- **WHEN** OpenSpec が導入されている環境で spirits を複数回起動する
- **THEN** OpenSpec のグローバル設定ファイルの内容と profile は起動前と同じである

### Requirement: 無効化スイッチ

システムは、環境変数 `SPIRITS_OPENSPEC` に `0` が設定された場合、OpenSpec の検出・供給・初期化の確認を行わない。(SHALL)
無効時は `<agentDir>/bundled-prompts/` 配下に置き場を新たに作成してはならない。(MUST)

#### Scenario: 無効時は供給も確認もしない

- **WHEN** `SPIRITS_OPENSPEC=0` を設定して、OpenSpec が導入され `openspec/` が無いディレクトリで対話セッションを開始する
- **THEN** spirits は prompt template を書き出さず、`openspec list --json` も `openspec init` も実行されず、確認も表示されない

### Requirement: OpenSpec の有無でほかの機能が落ちない

OpenSpec の取得、存在しない、検出できない、供給が失敗した場合でも、システムはセッションの開始と他の機能を維持しなければならない。(SHALL)
取得に失敗した場合は既存ファイルを保持し、CLI の使用可否は「OpenSpec CLI の検出」の PATH・実行可否・2.1.0 以上の検出要件に従う。(SHALL)
Pi が展開できる同名の step starter を持たない OpenSpec 手順について、システムはその step を開始しない。(SHALL) 保証するのは step が開かないことだけで、入力のそのあとの扱い（他の出所の同名 prompt が展開される場合を含む）は扱わない。

#### Scenario: OpenSpec が無くてもセッションは動く

- **WHEN** OpenSpec が導入されていない環境で spirits を起動する
- **THEN** セッションは開始し、`tsrepl` とメモリ・スキル関連の機能はそのまま使える

#### Scenario: 自動取得に失敗してもセッションは動く

- **WHEN** `install.sh` または `spirits update` で OpenSpec のリリース解決・download・checksum・展開・配置のいずれかが失敗する
- **THEN** 既存ファイルは保持され、`PATH` 上で実行可能かつ版が 2.1.0 以上の OpenSpec があればそれを使い続け、それ以外は従来の未導入として扱い、Pi と spirits の起動と他の機能は維持される

#### Scenario: 展開できる starter が無い step は開かない

- **WHEN** Pi が展開できる `/opsx-ff` の prompt template を持たない環境で step starter の `/opsx-ff` を入力する
- **THEN** その OpenSpec の step は開かず run も始まらず、セッションはそのまま続く
