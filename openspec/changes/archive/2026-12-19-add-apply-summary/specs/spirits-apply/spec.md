# Spec Delta

## MODIFIED Requirements

### Requirement: 塊の終わりの要約

システムは、塊の終わりに要約を作り、進行ログへ全文で追記しなければならない。(SHALL) ハーネスが書く分は「その塊で完了になったタスク」「塊の外で完了になったタスク」「編集・作成したファイル」とし、編集・作成したファイルはその run で成功した `edit` / `write` の結果から取る。(SHALL) モデルの判断分（決めたこと、design から外れた点、後の塊が使う関数・型・ファイル、残った課題、未完了タスクの申告）はその run の最後のメッセージから受け取る。(SHALL) モデル分の分量には項目ごとの上限を設け、その上限は進行ログへの追記では適用せず、次の塊のシステムプロンプトの節へその項目を渡すときだけ適用する。(MUST) 停止の申告の理由の上限はこの限りではない。(MUST) 要約は手がかりとして扱い、タスクの完了判定には使わない。(MUST)

#### Scenario: ハーネス分とモデル分が分かれる

- **WHEN** 塊が終わり要約が追記される
- **THEN** 完了タスクの一覧と編集・作成ファイルはハーネスの算出で、判断の分はモデルの最後のメッセージからの写しである

#### Scenario: 申告は決め打ちの形

- **WHEN** モデルの最後のメッセージが `5.5 BLOCKED ON 6.3` の形式を含む
- **THEN** 要約にはその申告がそのまま残り、`5.5 BLOCKED <理由>` の形も同様に受け取る

#### Scenario: 完了判定はコードと tasks.md

- **GIVEN** 要約に書いていない完了が tasks.md にある
- **WHEN** 次の塊を組み立てる
- **THEN** 判定は tasks.md のチェック状態が正とし、要約は書き写すだけである

#### Scenario: 会話で解決した塊も行として残る

- **GIVEN** 未完了で待機中に、利用者の入力で待機中の塊のタスクが片付いた
- **WHEN** その run が終わる
- **THEN** 次の塊を起動する前に、その塊の完了タスク・編集ファイル・要約の行が追記される。完了と編集が複数の model の応答に分かれていても両方がその行に残る

#### Scenario: 見出しの文は全文残り節では切られる

- **GIVEN** 見出しの文が 320 字を超える塊がある
- **WHEN** その塊が終わって進行ログへ追記され、次の塊の節が作られる
- **THEN** 進行ログのその文は全文で残り、次の塊の節では 320 字に切られる

## ADDED Requirements

### Requirement: 全タスク完了時のまとめ

システムは、全タスクが完了したとき、進行ログと openspec CLI の応答だけから change ディレクトリの `apply-summary.md` を作らなければならない。(SHALL) モデルにまとめを書かせてはならない。(MUST NOT) 進行ログが無い change では、まとめを書かず、今までどおり完了の通知だけにする。(MUST)

#### Scenario: 最後の塊の完了でまとめが書かれる

- **GIVEN** 最後の塊が終わり、全タスクが完了した
- **WHEN** まとめを作る
- **THEN** 進行ログと CLI の応答から `apply-summary.md` が change ディレクトリに書かれる

#### Scenario: 会話で片付いた完了でもまとめが書かれる

- **GIVEN** 未完了で待機中に利用者の入力でタスクが片付いて、全タスクが完了した
- **WHEN** その run が終わる
- **THEN** 同じく `apply-summary.md` が書かれる

#### Scenario: 進行ログが無ければ通知だけ

- **GIVEN** change ディレクトリに進行ログが無い
- **WHEN** 全タスクが完了する
- **THEN** `apply-summary.md` は書かれず、完了の通知だけが出る

### Requirement: まとめの内容

システムは、`apply-summary.md` に change 名と進捗（完了数/全体）、グループごとの完了タスクと 4 つの見出し（Decisions・Deviations from design・Interfaces for later chunks・Remaining issues）の文、変更ファイルの一覧を書かなければならない。(SHALL) 同じグループの行が複数あるときはまとめる。(SHALL) 変更ファイルの一覧は、apply instructions の応答の `root.path` 配下の絶対パスをその `root.path` からの相対パスに、相対パスと `root.path` 外の絶対パスはそのまま残し、変換後の文字列で重複を除いて書く。(SHALL) 塊の外で完了したタスクは、まとめを作る時点の最終状態のグループ対応から所属グループを決めて掲載し、同じタスクの重複は除く。(SHALL)

#### Scenario: グループごとの見出しがまとまる

- **GIVEN** 同じグループの進行ログの行が 2 つあり、それぞれ 4 つの見出しの文を持つ
- **WHEN** まとめを作る
- **THEN** そのグループの見出しは 1 つにまとめられ、両方の文が残る

#### Scenario: 変更ファイルの絶対パスが相対パスになる

- **GIVEN** `root.path` が `/work` で、進行ログの編集ファイルに `/work/a.ts` と `a.ts` が混ざる
- **WHEN** 変更ファイルの一覧を作る
- **THEN** 両方が `a.ts` になり、一覧には `a.ts` が1つだけ残る

#### Scenario: 塊の外で完了したタスクも掲載する

- **GIVEN** グループ1の塊の実行中にグループ2のタスク `2.1` だけが利用者の操作で完了し、グループ2の塊は実行されていない
- **WHEN** まとめを作る
- **THEN** `2.1` はまとめを作る時点の最終状態のグループ対応でグループ2の完了タスクに1回だけ掲載される

#### Scenario: ログに無い最終完了も掲載する

- **GIVEN** 最終 CLI 状態で完了しているが、どの進行ログ行にも `doneOutside` が無いタスクがある
- **WHEN** まとめを作る
- **THEN** そのタスクは最終状態のグループ対応で所属グループの完了タスクに1回だけ掲載される

#### Scenario: 型の不正なログ行を無視する

- **GIVEN** 進行ログに型の不正なフィールドを持つ行と有効な行が混在する
- **WHEN** まとめを作る
- **THEN** 不正な行は無視し、有効な行だけからまとめを作る

### Requirement: 完了時の要点ブロック

システムは、まとめを書いたとき、TUI ではモデルの文脈に入らない要点ブロックを 1 回描かなければならない。(SHALL) ブロックの中身は change 名・進捗・変更ファイル数・グループごとの Deviations from design と Remaining issues・`apply-summary.md` の場所とし、見出しの下が空または `None`・`なし` だけの項目は出さない。(SHALL) 文字数の枠は設けない。(SHALL) TUI 以外のモードではブロックを描かず、`apply-summary.md` は書く。(MUST)

#### Scenario: TUI でブロックが 1 回出る

- **GIVEN** TUI で全タスクが完了した
- **WHEN** まとめが書かれる
- **THEN** 要点ブロックが 1 回だけ描かれる

#### Scenario: 空の項目は出ない

- **GIVEN** あるグループの Remaining issues が `なし` だけである
- **WHEN** ブロックを作る
- **THEN** その項目はブロックに出ない

#### Scenario: まとめた行の空項目は出ない

- **GIVEN** 同じグループの 2 つの行の Remaining issues がそれぞれ `None` と `なし` である
- **WHEN** ブロックを作る
- **THEN** その項目はブロックに出ない

#### Scenario: 1行に複数の no-op マーカーがある

- **GIVEN** 同じグループの1行の Remaining issues が `None` と `なし` の複数行だけである
- **WHEN** ブロックを作る
- **THEN** その項目はブロックに出ない

#### Scenario: TUI 以外ではブロックを出さない

- **GIVEN** RPC・print・json のセッションで全タスクが完了した
- **WHEN** まとめを書く
- **THEN** ブロックは描かれず、`apply-summary.md` だけが書かれる

#### Scenario: ブロックは次のリクエストに渡らない

- **GIVEN** 要点ブロックが描かれた
- **WHEN** 次の run の最初のリクエストがモデルに届く
- **THEN** そのリクエストの会話にブロックの本文は現れない

### Requirement: 完了済み change への再投入

システムは、進行ログがある全タスク完了済みの change に `/spirits-apply` が打たれたとき、進行ログからまとめを作り直して `apply-summary.md` を書き、TUI では要点ブロックを出さなければならない。(SHALL) 進行ログが無い完了済み change では、まとめを書かず、今までどおり完了の通知だけにする。(MUST)

#### Scenario: 完了済み change の再投入

- **GIVEN** 進行ログがある、全タスクが完了済みの change がある
- **WHEN** `/spirits-apply <その change>` を打つ
- **THEN** 進行ログから `apply-summary.md` が作り直され、TUI では要点ブロックが出る

#### Scenario: 最後のログ以降の手動完了も再投入で掲載する

- **GIVEN** 進行ログがあるが、最後のログ以降に利用者が別のタスクをチェックした
- **WHEN** `/spirits-apply` を打つ
- **THEN** 作り直した `apply-summary.md` にそのタスクも最終グループへ1回掲載される

#### Scenario: まとめファイルが無い完了済み change の再投入

- **GIVEN** 進行ログがあるが `apply-summary.md` が無い、全タスクが完了済みの change がある
- **WHEN** `/spirits-apply <その change>` を打つ
- **THEN** `apply-summary.md` が作成され、TUI では要点ブロックが出る

#### Scenario: 進行ログが無い完了済み change の再投入

- **GIVEN** 進行ログが無い、全タスクが完了済みの change がある
- **WHEN** 再投入する
- **THEN** `apply-summary.md` は書かれず、完了の通知だけが出る
