# Design

## Context

`note()` は `memory/notes.md` へ追記し(`harness/memory.ts`)、要約は `before_agent_start` で末尾 N 行を注入する(`buildMemorySummary`)。今回は TUI の `session_start` を起動点に、行の整形(名前付き化)と自動整理を加える。動機は proposal.md「Why」、要件は specs/continual-harness/spec.md に従う。設計の一次根拠は `docs/spirits-design.md` と `docs/spirits-m4-harness.md`(重複記述は避ける)。

制約:

- 規約 `ARCH-SPIRITS-LAYER`(正本 `docs/architecture/convention-registry.md` の registry:layers)で `spirits:harness` は `spirits:repl` / `spirits:shared` / ホストのみ許され、`spirits:rlm` へは import できない。既存の「後段フェーズ機能への非依存」要件は rlm の公開 API と子セッションの構成を変えさせない。
- 利用者のファイルを読む・書く処理は `shared/regular-file.ts` を使い、行を扱う処理は LF と CRLF で同じ結果にする(ハーネスの失敗の型)。画面に出す外部由来の文字列は `escapeTerminalControlChars` を通す。
- CI に `PI_*` / `SPIRITS_*` が無く、テストは fake host と faux provider で走る。
- ホスト依存の事実は固定版 1.10.0 の公式 artifact の型と実装で確認済み: `SessionStartEvent.reason` は `"startup" | "reload" | "new" | "resume" | "fork"`、`ExtensionMode` は `"tui" | "rpc" | "json" | "print"`、拡張イベントのハンドラは host 側で `await` される(`core/extensions/runner.js`)、`createAgentSession` の `noTools` 指定は公開 SDK の options に存在する、`withFileMutationQueue(filePath, fn)` は公開 export で、同一ファイルの操作をプロセス内で直列化し失敗時もキューを解放する(`core/tools/file-mutation-queue.js`)、`session_start` のハンドラが受け取る型は `ExtensionContext` で、`ExtensionToolContext` の下位型である(`core/extensions/types.d.ts`)。

## Goals / Non-Goals

- Goals: 整理の成否にかかわらず `notes.md` を常に読める状態に保つ(原文は archive に残り、書き換えは原子的)。セッション開始を整理の待ち時間で止めない。モデルの出力は常に検証し、疑わしい操作は当てない。
- Non-Goals: 整理のやり直しコマンド、設定項目、archive の自動削除、利用回数の記録、埋め込みによる類似判定(proposal の「やらないこと」)。要約の組み立ては変更しない。プロセス間の排他(別プロセスからの追記)は対象外。

## Decisions

### D1: 整理本体は harness 層の 1 ファイル。子セッションは公開 SDK を直接呼び、モデル解決は entry 層から注入する(harness/notes-compaction.ts)

継ぎ目の記録(F2):

- **N-1 専用モジュール `harness/notes-compaction.ts`**: 代替は整理ロジックを既存の `harness/memory.ts` に同居させること。`memory.ts` は追記と要約生成の 2 責務を既に持ち、行パーサ・操作検証・適用まで入れると検証対象(test/harness-memory.test.ts)と責務が 1 ファイルに 5 つ乗る。専用ファイルは層を増やさず harness 内の 1 ファイルで、撤去条件は整理機能自体が不要になったときファイルごと削除。
- **N-2 `session_start` の購読**: 代替は既存の `before_agent_start`(`harness/install.ts` に既にある)へ条件判定を載せること。`before_agent_start` はプロンプトごとに走るため、spec が定める startup/new の開始時 1 回と reason の区別ができず、起動条件の「1 プロセス 1 本」も意味を変えてしまう。費用は 1 つの `pi.on` で、整理の撤去時はこの購読と起動関数の削除で消える。
- **子セッションの呼び出し**: rlm の子と同じく `createAgentSession` / `SessionManager.inMemory` / `DefaultResourceLoader`(`noExtensions` / `noSkills` / `noPromptTemplates` / ツールなし)を**直接呼ぶ**。新しい抽象 interface は設けない。テストは既存の faux provider を `createAgentSession` の経路にそのまま使える。
  - 代替(seam を足さない案): (a) `rlm/spawn.ts` の `spawnChildSession` を汎化して tools をオプションにする → 兄弟層 import 禁止(`ARCH-SPIRITS-LAYER`)と「rlm の子セッションの構成を変えない」要件に反するので却下。(b) harness 層に `SpawnSdk` 型の複製を置く → これ自体が抽象型を追加し、`rlm/spawn.ts` の interface と重複するため却下(呼び出し側は 1 か所)。
- **N-4 モデル解決の注入**: 子セッションは拡張を読まないので仮想モデルを解決できない(`routing/child.ts` のコメントと実装)。entry 層(`index.ts`)が `createChildModelResolver` の結果を `registerContinualHarness` の options へ渡す。代替は harness が routing を直接 import すること → `ARCH-SPIRITS-LAYER` 違反で却下。費用は options の 1 フィールドで、rlm と整理の双方が同じ解決結果を持つことが利点(spec の Scenario「仮想モデルのセッションでも走る」)。撤去条件は将来 rlm と整理の子構成が entry 層で 1 か所に共有されるとき、注入ではなく共有モジュール化へ置き換える。解決が throw したときはモデルを呼ばず、失敗の 1 行を出す(spec「物理モデルを決められないときは整理しない」)。
- **解決関数のコンテキスト**: `session_start` のハンドラが受け取るのは `ExtensionContext` であり、現行の `createChildModelResolver` が要求する `ExtensionToolContext` はその上位(ツール実行用の `executeTool` 等を含む)で、イベントからは渡せない。resolver が実際に読むのは `modelRegistry` / `sessionManager` / `thinkingLevel` だけなので、`routing/child.ts` の引数型を `ExtensionContext` の必要フィールドへ狭める(rlm 側は据え置きで通る)。既存 rlm テストの回帰で確認する。

### D2: 名前は `note()` 呼び出し時の `scope.toolContext.cwd` から取る。先頭の `[名前] ` は常に名前と解釈する(利用者の決定 Q-1=3)

`createNoteHostFn` の callable は `HostFnScope` を受け取る(`rlm` が `scope.toolContext` を読むのと同じ口)。`path.basename(cwd)` を `[<名前>]` に書く。`basename` が空(ルートディレクトリなど)または `]` を含む場合は、名前なしの形 `- <ISO 8601> <text>` で書く。
行の読取りは `^- (<ISO8601>) \[([^\]]*)\] ` の正規表現で決まり、**先頭にこの形が見つかった行は旧形式かどうかにかかわらず名前付き行として扱う**。旧形式で本文が `[名前] ` で始まる行(例 `- <ISO8601> [acme] build command`)は名前 `acme` の行と解釈され、削除の対象になり得る(spec の Scenario「旧形式の先頭 [名前] は名前付きとして読む」)。利用者はこの保証の放棄(Q-1 オプション 3)を選んだ。
- 代替: 導入時点を記録して旧行を常に名前なし扱い → 状態ファイルかマーカーが増え、Q-1 で却下済み。

### D3: 行の文法は単一のパーサに集約する

`- <ISO 8601>[ <名前>][ (×n)] <本文>` を読むパーサと組み立て関数を整理モジュールに置き、`note()` と整理の両方が同じ組み立て関数を使う(`×` 印・ディレクトリ名・ファイル名 prefix は `constants.ts` の固定値)。行分けは `\n` で切り、末尾の `\r` を落として解釈する(一致・数えは `\r` を無視)。書き出しは `note()` と同じ LF に揃える。
- 代替: `note()` 側と整理側に別々の行組み立て → 同じ文法の実装重複(ARCH-DUP の対象になり得る)なので却下。

### D4: 前回の整理の時刻は archive のファイル名から復元する。名前の時刻はミリ秒精度

`memory/archive/notes-<UTC 基本形式+ミリ秒>.md`(例 `notes-20261218T114043.123Z.md`。`toISOString()` から `-` と `:` を落とした形)を名前順の最新から読み、ファイル名埋め込みの時刻を前回の整理の時刻とする。状態ファイルは増やさない。

- 条件 (b) の「前回の整理より後に追記された行」は、行頭タイムスタンプが前回の整理の時刻より後ろの行数。タイムスタンプを読めない行は新しい行に数えない。
- 前回の整理が「無い」とき(ディレクトリ無し・ファイル無し)は全行を数える。`memory/archive` の列挙が ENOENT 以外の失敗をしたときは起動しない(保存先が確かでないときに書き換えない)。
- **N-3 archive サブディレクトリの記録**: 代替は archive を `memory/` 直下に置くこと。`memory/` 直下の `*.md` は要約・整理候補・200 行上限の対象になるため、原文保存が要約へ漏れ、上限判定も狂う(spec「要約に archive が入らない」)。サブディレクトリは既存の `buildMemorySummary` の `entry.isDirectory()` 除外で仕組み上入らない。費用は `paths.ts` の組み立て関数 1 本で、撤去条件は要約の走査が明示的なファイル名リスト化されたとき(そのときは直下へ戻せる)。
- 代替: 秒精度の名前 + 等以上で比較 → 同一秒の追記の扱いがどちらに転んでも仕様シナリオと割れるため、ミリ秒を名前に埋める方を選ぶ。

### D5: 起動ハンドラは確認だけ同期。ファイル読み取りから全部裏

`session_start` のハンドラ(mode が tui かつ reason が startup / new のときだけ)は、mode・reason・セッションのモデルの有無・in-flight の有無という**メモリ上の確認だけ**をして戻る。`notes.md` の読み取り、条件 (a)(b) の判定、archive の作成、モデル呼び出し、適用はすべて裏の Promise(fire-and-forget)で走る。host 側はイベントハンドラを `await` するので(Context の確認事実)、ハンドラ内でファイルを触るとその分だけセッション開始が遅れる。
これにより

- 「整理を始めるときに元の全文を保存し、その時刻を前回の整理の時刻とする」は裏の処理の先頭で守られる。archive は D7 の原子的書き換えと同じ手順(一時ファイルへ全文 → 既存名の拒否 → rename)で作成し、**書き込みが失敗した中間状態のファイルは archive 名で残らない**。よって名前順の最新を前回時刻として復元することが、原文を保存していないファイルを採用する経路を持たない(spec「失敗しても直ちに再試行しない」の前提)。archive が書けない(名前の衝突、書き込み不可)場合はモデルを呼ばず、失敗の結果を返す(知らせは 3.4 の経路)。archive が書けた瞬間から次回起動の条件 (b) の基準が動く。
- プロセス内で in-flight の真偽 1 本を持ち(同期確認の対象)、走り終わるまで 2 本目の起動を開始しない(`/new` が整理中に来る通常の使い方の競合対策)。
- 代替: 条件判定と archive まで同期でやる → ハンドラが `await` されるためセッション開始を待ち時間に取り込まれる。spec「開始の処理は整理を待たない」に反するので却下。

### D6: モデルとの形は英語の指示 1 本と JSON 配列 1 つ

プロンプトは英語で書き、番号を付けた行一覧と次の形を渡す。答えは操作オブジェクトの JSON 配列 1 つ(`merge` は対象番号と統合後本文、`delete` は消す番号と置き換えた番号)。本文の言語は「元の行と同じ言語で書け」と指示する。配列の外側に説明文がある場合は最初の `[` から対応する `]` までを取り出し、JSON として読めなければ失敗(読み取り不能)とする。ファイルの全文をモデルに書かせず、spirits だけが書く。
- 代替: 答え全体が厳密に JSON であることを要求 → 説明文を添えるモデルで失敗が過剰になるため却下。

### D7: 検証順・スナップショット接頭一致・原子的置換・追記との直列化

**検証順**: (1) 操作ごとの単独妥当性 — 番号の存在、規則適合(同じ名前限定、名前なし行は統合のみ、`delete` の `replacedBy` は消さない行で、かつ**消す行より厳密に新しい**、`merge` の統合後本文は空白以外の 1 行文字列)。(2) 妥当な操作だけを回答順に受け付け、受け済み操作と行が重なる操作は捨てる。この順なら、妥当でない削除が同じ行の有効な統合を巻き込んで落ちない(spec「妥当でない削除は妥当な統合を巻き込まない」)。

**書き換え**: 整理開始時の `notes.md` を番号付きスナップショットにし、操作はスナップショットの行番号で受ける。書き込み前に `readRegularTextFileForUpdate` で読み直し、**読み直したファイルの先頭がスナップショットの行すべてとこの順で一致すること**(追記は末尾にしか起きないので、一致すれば読み直し前までの追記は末尾の余りとして残る)と、各操作の入力行が残っていることを確かめる。1 つでも満たさなければ何も書かない。
置換は `shared/regular-file.ts` に足す**原子的書き換え**(同一ディレクトリの一時ファイルへ `O_EXCL` で書き、`notes.md` の実体を lstat で確認して通常ファイルなら `rename`、でなければ中止)で行う。書き込みまたは置換が失敗しても元の `notes.md` の内容は変わらない(`writeRegularFile` の `O_TRUNC` は open の時点で原文を消すため使わない)。読み手が途中の状態を見るのは rename の原子的な切替だけで、切り詰められた状態は生じない。
**直列化**: `notes.md` に対する「`note()` の追記」「整理の最終読み直し→原子的置換」「archive の作成」を、ホストの公開 export **`withFileMutationQueue(notesPath, fn)`** で直列化する。整理がロックを持つ間に届いた追記要求は置換の後に完了し、spec の Scenario(最終読み直しの後に要求 → 置換後に完了 → 末尾に残る)どおりになる。
- 代替: harness 層に独自の Promise チェーンを持つ → 同一ファイルの更新直列化は固定版ホストの `withFileMutationQueue` が同じ責務を既に持ち、失敗時の解放まで実装済み(`src/commands/settings-store.ts:13` がこれを避けなかった理由はプロセス間排他が必要だったためで、本件の対象外とは事情が逆)。独自実装は重複(ARCH-DUP の観点)なので却下。
- LF/CRLF は読み取り時に `\r` を落として解釈し、書き出しは LF に統一する(D3)。

### D8: 知らせは `ctx.ui.notify` の 1 行。外部由来の文字列はエスケープ

成功は info で行数の変化(`61 行 → 41 行`)と archive のパス、失敗は warning で 1 行(失敗理由)。失敗の経路は archive 作成失敗・モデル解決失敗・呼び出し失敗・読み取り不能な答え・書き換え失敗の 5 つで、いずれも `notes.md` を変えない。パス・失敗理由など画面に出す外部由来の文字列はすべて `escapeTerminalControlChars` に通し、改行や制御文字を含む理由でも 1 行を保つ(既存の検証レポート通知と同じ口)。`notes.md` の行内容やモデルの答えは知らせに載せない。セッションが先に終わって知らせが描けないことがあるのは受け入れる(待たせないことの代償)。
- 代替: 生の理由をそのまま載せる → 1 行要件と画面安全を同時に失うため却下。

### D9: 既有要件への当て込み

- note の行形式は MODIFIED「note によるメモリ追記」。`buildNoteGuidance()` の案内文は呼び出し側の契約を変えないため据え置く(名前は spirits が付ける)。
- 代替: 案内文へ名前付き形式を追記する → 呼び出し側(`note(text)`)の契約は変わるので、既存テスト(`test/harness-guidance.test.ts`)が押す案内との差分を増やすだけ。却下。
- 「メモリの整理候補」の MUST は `notes.md` を除きにする。整理候補の表示・抜粋・切り詰め・`SPIRITS_MEMORY_*` の設定はすべて不変。
- 要約は `memory/` 直下のエントリだけを読む(`entry.isDirectory()` で弾く)ので、`memory/archive/` は仕組み上入らない。回帰テスト(ファイル名と本文の両方が要約に出ないこと)だけを足す。

## Risks / Trade-offs

- Q-1=3 の決定により、旧形式で本文が `[名前] ` で始まる行は名前付き行と解釈され、削除の対象になり得る → 発生は旧 notes.md の行が本文を `[...` で始める場合に限られ、原文は必ず archive に残る。利用者が保証の放棄を選択済み。発生したら archive から復元できる。
- 原子的置換でも、`rename` の直前まで別プロセスからの追記は検出できない(`withFileMutationQueue` はプロセス内のみ)→ 通常利用(1 プロセス)では起きず、起きた場合も archive が原文を保持する。プロセス間ロックは足さない(Non-Goals)。
- prompt に載せる行が増える(行数 2N 超で起動)。note に長さ上限はない(`harness/memory.ts` は本文長を検証しない)ので、行総数がモデルの入力上限を超える可能性がある → その場合はモデル呼び出しの失敗として既存の失敗経路に入り、`notes.md` は変わらない。入力上限機構は足さない(通常の使用で到達しない)。
- モデルが決まった形以外を答える頻度が想定より高いと、整理が失敗ばかりになる → 失敗時もファイルは変わらず再試行は条件を満たすときだけなので、壊れるものはない。知らせて観測できる。
- 名前付き化前の行(タイムスタンプのみ)は統合の対象になるが、削除は当たらない → 「置き換わった古い行」の削除は名前付きの行どうしに限り、運用で名前が揃ったあとに効く。仕様どおり。

## Migration Plan

コードのデプロイだけで効く。既存 `notes.md` の名前の無い行はそのまま残り、新しい `note()` の行から名前が付く。
ロールバックはコードを整理導入前の版に戻すことで、効果は**以後の自動整理が止まるだけ**である。すでに置換済みの `notes.md` は自動では戻らない(データ損失ではない: 置換で消えた行は archive に残っている)。手動復元が必要な場合の手順: (1) 現在の `notes.md` を退避する、(2) 復元元の archive(整理前の全文)を基礎にする、(3) 現ファイルにだけ存在し(archive に行テキストが無い)行頭時刻が archive の名前の時刻より後ろの行=整理後に追記された行だけを復元ファイルの末尾に付け足す。整理前 archive に既に含まれる行は基礎側にあるため重複しない。
