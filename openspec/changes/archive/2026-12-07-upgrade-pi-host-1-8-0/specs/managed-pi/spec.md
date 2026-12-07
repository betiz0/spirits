# Spec Delta

## MODIFIED Requirements

### Requirement: 既定経路の agent dir
既定経路の managed は、host の起動引数 `--agent-dir <dir>` が指定済みならその値を、次に `SPIRITS_CODING_AGENT_DIR` が設定済みならその値を、どちらも無い場合は `~/.spirits/agent` を agent dir に使う。(SHALL) 旧名 `PI_CODING_AGENT_DIR` は保存先の指定として読まない。(MUST)
`--agent-dir` と環境変数の値の解決は host と同じ規則で行い、走査は専用 Pi に渡す引数列 (起動役自身の先頭の `--` を除いたうしろの列) に対して行い、その列の中の最初の `--` で止める。(MUST) 複数の指定は最後の値が勝つ。(MUST) 値を伴わない `--agent-dir` と `--agent-dir=<dir>` の形は保存先として読まず、起動役は host のエラー文を再現しない。(MUST)
既定経路は agent dir のコピー、移行、同期を行ってはならない。(MUST)

#### Scenario: 既定の保存先
- **WHEN** `--agent-dir` をも指定せず `SPIRITS_CODING_AGENT_DIR` も設定せずに既定経路で managed を起動する
- **THEN** 子プロセスの agent dir は `~/.spirits/agent` になり、`~/.spirits/managed-pi/agent` は使われない

#### Scenario: 明示された保存先
- **WHEN** `SPIRITS_CODING_AGENT_DIR=/tmp/spirits-agent` を設定して既定経路で managed を起動する
- **THEN** 子プロセスの agent dir は `/tmp/spirits-agent` になる

#### Scenario: 旧環境変数の無視
- **WHEN** `PI_CODING_AGENT_DIR=/tmp/old-agent` だけを設定して既定経路で managed を起動する
- **THEN** agent dir は `/tmp/old-agent` ではなく `~/.spirits/agent` になる

#### Scenario: 起動引数が環境変数に勝つ
- **WHEN** `SPIRITS_CODING_AGENT_DIR=/tmp/from-env` を設定したうえで `spirits --agent-dir /tmp/from-flag` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/from-flag` になり、環境変数の値は保存先として使われない

#### Scenario: 最後の指定が勝つ
- **WHEN** `spirits --agent-dir /tmp/first --agent-dir /tmp/second` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/second` になる

#### Scenario: 起動役の区切りを通した指定は host も読む
- **WHEN** `spirits -- --agent-dir /tmp/passed-agent` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/passed-agent` になる。起動役自身の先頭の `--` は除かれて host に渡るため、host も同じ値を保存先として読む

#### Scenario: 二重の区切りより後ろは引数として読まない
- **WHEN** `spirits -- -- --agent-dir /tmp/not-an-option` を実行する
- **THEN** 起動役は agent dir として `/tmp/not-an-option` を使わず、`SPIRITS_CODING_AGENT_DIR` または `~/.spirits/agent` を使う。引数はそのまま host へ渡り、host も走査を止めて model への prompt として扱う

#### Scenario: 区切りを通した通常の引数は現行どおり
- **WHEN** `spirits -- --version` を実行する
- **THEN** 起動役の agent dir は `~/.spirits/agent` のままで、`--version` はそのまま host に渡る

#### Scenario: 値を伴わない指定と `=` 形式は読まない
- **WHEN** 値を伴わない `spirits --agent-dir` および `spirits --agent-dir=/tmp/eq-agent` を実行する
- **THEN** どちらも保存先として読まず、`SPIRITS_CODING_AGENT_DIR` または `~/.spirits/agent` を使い、引数はそのまま host へ渡す。起動役は host のエラー文を出力しない
- **AND** 「値を伴わない」は引数列の末尾にある `--agent-dir` と空値 `--agent-dir ""` を指す。直後に別の語が在るときは host と同じくその語を値として読む (`spirits --agent-dir --continue` の保存先は `<作業ディレクトリ>/--continue`。対象版 host 実体でも exit 0 で同じディレクトリを使い、`--continue` を旗としては適用しないことを実測した)

#### Scenario: 展開と絶対化
- **WHEN** home 配下を指す `spirits --agent-dir ~/work/agent`、作業ディレクトリからの相対指定 `spirits --agent-dir rel-agent`、URL 指定 `spirits --agent-dir file:///tmp/url-agent` を実行する
- **THEN** 起動役が扱う agent dir はそれぞれ home 配下の絶対パス、作業ディレクトリから解決した絶対パス、`/tmp/url-agent` になり、host が実際に使うディレクトリと一致する

#### Scenario: 環境変数の値も同じ規則で展開する
- **WHEN** `SPIRITS_CODING_AGENT_DIR=~/from-env-agent` を設定した場合と `SPIRITS_CODING_AGENT_DIR=file:///tmp/from-url-agent` を設定した場合に既定経路で起動する
- **THEN** 起動役が扱う agent dir はそれぞれ home 配下の絶対パスと `/tmp/from-url-agent` になり、host が実際に使うディレクトリと一致する

#### Scenario: 環境変数の相対指定は絶対化しない
- **WHEN** `SPIRITS_CODING_AGENT_DIR=rel-agent` (相対指定) を設定して既定経路で起動する
- **THEN** 起動役が扱う agent dir はその相対指定のままで、`~/.spirits/agent` や絶対パスへは置き換えない (host の `getAgentDir()` も相対を絶対化しないため、host が実際に使うディレクトリと一致する)

#### Scenario: 読み取っても引数は書き換えない
- **WHEN** 既定経路で `spirits --agent-dir /tmp/spirits-agent` を実行する
- **THEN** 専用 Pi へ渡す引数に `--agent-dir` とその値がそのまま残り、削除も複製も並び替えも起きていない

#### Scenario: 解決した値を子プロセスの環境に先行注入しない
- **WHEN** `--agent-dir /tmp/spirits-agent` を付けた既定経路の起動で子プロセスを立てる
- **THEN** 子プロセスの環境に入れる agent dir は現行どおり環境変数か既定の値で、`--agent-dir` から解決した値は注入しない。保存先は host がその引数から決める


### Requirement: 初回起動前の agent dir バックアップ
システムは、既定経路で managed を初めて起動する前に、その agent dir のバックアップを 1 回だけ取得しなければならない。(SHALL)
対象は「その起動で host が実際に使う agent dir」とし、`--agent-dir` 指定時はそのディレクトリを指す。(MUST)
保存先は `~/.spirits/backups/agent-<UTC 時刻>/` とし、ファイルとディレクトリのパーミッションを保ち、実行済みであることを managed root に agent dir ごとに記録して、記録済みの agent dir では 2 回目以降取得しない。(SHALL)
コピーするルートと実行済み記録のキーは同じ実体とし、保存先が決まらない指定と存在しない agent dir では何もコピーしない。(MUST) 存在しない agent dir では実行済みだけを記録し、保存先が決まらない指定では記録も増やさない。(SHALL)
バックアップの保存先とサイズ、およびシンボリックリンクとその参照先を表示しなければならない。(SHALL)

#### Scenario: 1 回だけの取得
- **WHEN** 既存 agent dir がある環境で既定経路の managed を 2 回起動する
- **THEN** バックアップは 1 回目だけ取得され、2 回目は `~/.spirits/backups` に新しいディレクトリが増えない

#### Scenario: シンボリックリンクはリンクのまま
- **WHEN** agent dir に `skills -> ~/.pi/agent/skills` のシンボリックリンクがある状態でバックアップを取る
- **THEN** 保存先でもそれはシンボリックリンクであり参照先の内容はコピーされず、リンクと参照先が表示される

#### Scenario: 保存先とサイズ
- **WHEN** バックアップが完了する
- **THEN** 保存先のパスとコピーしたサイズが表示される

#### Scenario: 失敗時は起動しない
- **WHEN** バックアップの取得中に書き込みエラーが起こる
- **THEN** 専用 Pi は spawn されず、理由が表示され、終了コードは非ゼロになる

#### Scenario: 起動引数で変えた保存先がバックアップ対象
- **WHEN** `~/.spirits/agent` が在る環境で `spirits --agent-dir /tmp/other-agent` を初めて起動する
- **THEN** コピーされるのは `/tmp/other-agent` であり、`~/.spirits/agent` はコピーされない

#### Scenario: agent dir ごとの実行済み記録
- **WHEN** `/tmp/other-agent` のバックアップが記録済みの環境で、`--agent-dir` を付けない既定経路の起動を行う
- **THEN** `~/.spirits/agent` のバックアップが取得される (別ディレクトリの実行済み記録でスキップされない)

#### Scenario: 選択先がシンボリックリンクの実体
- **WHEN** `/tmp/link-agent` が `/tmp/real-agent` へのシンボリックリンクである環境で `spirits --agent-dir /tmp/link-agent` を初めて起動する
- **THEN** コピーされるのは実体 `/tmp/real-agent` の中身で、実行済み記録のキーも `/tmp/real-agent` である。同じ実体を指す別の指定 (別のリンクを含む) では 2 回目は取得しない。実体の配下に `skills -> ~/.pi/agent/skills` のリンクが在れば、保存先でもそれはリンクのままで参照先の内容はコピーされない

#### Scenario: 保存先が決まらない起動では退避しない
- **WHEN** 値を伴わない `--agent-dir` を付けた既定経路の起動を行う
- **THEN** バックアップは取得されず、実行済み記録も増えない。専用 Pi は spawn され、host が値を要求するエラーで終了する

### Requirement: managed 起動のパス指定引数の制限
システムは、隔離経路の起動引数のうち、既存データや外部 session、隔離 agent dir の外の設定・認証を指せる `--session`、`--fork`、`--session-dir`、`--export`、`--agent-dir` を拒否しなければならない。(MUST)
`--continue`、`--resume`、`--session-id` は固定された隔離 session dir の範囲で許可しなければならない。(SHALL)
拒否時は Pi を spawn せず、引数名と安全な代替を表示して非ゼロ終了しなければならない。(MUST)
この制限を既定経路に適用してはならない。(MUST)

#### Scenario: 外部 session dir の拒否
- **WHEN** `spirits managed-pi --session-dir ~/.spirits/agent/sessions` を実行する
- **THEN** 起動は拒否され、Pi は spawn されず、固定された隔離 session dir を使う案内が表示される

#### Scenario: 外部 session ファイルの拒否
- **WHEN** `spirits managed-pi` の `--session`、`--fork`、`--export` に既存 agent dir 配下のパスを指定する
- **THEN** 起動は拒否され、既存 session は読まれず、Pi は spawn されない

#### Scenario: 外部 agent dir の拒否
- **WHEN** `spirits managed-pi --agent-dir /tmp/agent` を実行する
- **THEN** 起動は拒否され、Pi は spawn されず、固定の隔離 agent dir と、`SPIRITS_CODING_AGENT_DIR` を使った安全な開始手順が表示される

#### Scenario: 隔離 session dir 内の再開
- **WHEN** `--continue`、`--resume`、`--session-id` を指定して隔離経路を起動する
- **THEN** session の探索と保存は隔離 agent dir 配下の session dir に限定される

#### Scenario: 区切りより後ろに置いても拒否する
- **WHEN** `spirits managed-pi -- --agent-dir /tmp/agent` を実行する
- **THEN** 起動は拒否され、Pi は spawn されない (走査は専用 Pi に渡す引数列全体で行い、`--` の前後を問わない。既存の `--session-dir` と同じ規則)

#### Scenario: 既定経路では拒否しない
- **WHEN** 既定経路で `--session`、`--fork`、`--session-dir`、`--export`、`--agent-dir` を指定する
- **THEN** 引数はそのまま専用 Pi へ渡り、拒否メッセージは出ない
