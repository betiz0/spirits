# Tasks

## 1. note の名前付き行

- [x] 1.1 `constants.ts` に整理の固定値(行の `(×n)` 印、archive ディレクトリ名 `archive`、archive ファイル名 prefix `notes-`、UTC 基本形式+ミリ秒の時刻の形)を追加し、`harness/paths.ts` に `memory/archive/` と archive ファイル名の組み立て関数を追加する。`bun run check` が通ることを確認する
- [x] 1.2 行のパーサと組み立て関数を新設モジュールに実装する(design D3: `- <ISO 8601>[ <名前>][ (×n)] <本文>`、行末 `\r` を落として解釈、書き出しは LF)。テストで、名前付き・名前なし・`(×n)` 付きの往復と、LF と CRLF で同じ解釈になることを確認する。旧形式で本文が `[名前] ` で始まる行がその名前の名前付き行として読めることも確認する(design D2、Q-1=3)
- [x] 1.3 `createNoteHostFn` を呼び出し時 `scope.toolContext.cwd` の basename を持つ行に改め、basename が空または `]` を含むときは名前なしの形にする。既存の note テスト(改行正規化、改行で終わらないファイルへの追記、`spirits_memory` エントリ)を通したうえで、名前付きの行が書かれることと名前を付けない分岐が当たることのテストを追加し、`cd packages/spirits && bun test test/harness-memory.test.ts` が通ることを確認する
- [x] 1.4 要約からの除外と整理候補の回帰テストを追加して通す: `memory/archive/` のファイル名も本文マーカーも `buildMemorySummary` 出力に現れず、`notes.md` とほかのファイルの要約が従来と同一であること、201 行の `notes.md` が整理候補表示にこれまでどおり含まれること
- [x] 1.5 `docs/spirits-m4-harness.md` の note 記述と README 4 か所(README.md / README.ja.md / README.zh.md / README.de-CH.md)の memory・note 関連の記述を名前付き行形式に更新し、`rg -l 'ISO 8601' docs/spirits-m4-harness.md README*.md` で更新漏れが無いことと、記載の行形が 1.2/1.3 のテストが書く行形と一致することを確認する

## 2. notes-compaction のファイル層

- [x] 2.1 起動条件の判定を実装する(行数が抜粋行数 N の 2 倍超、前回の整理(archive ファイル名からミリ秒精度で復元、design D4)より行頭時刻が後ろの追記が N 行以上、前回無しは全行、archive 列挙が ENOENT 以外で失敗したら起動しない)。境界のテストを通す: 40 行は起動しない / 41 行は起動する、追記 19 行は起動しない / 20 行は起動する、archive 名 `...43.123Z` と行頭 `...43.100Z` の行は新規に数えない
- [x] 2.2 `shared/regular-file.ts` に原子的書き換え(同一ディレクトリの一時ファイルへ `O_EXCL` 書き → 対象の実体を lstat で通常ファイル確認 → `rename`、design D7)を追加し、テストで一時ファイル作成後の書き込み失敗(作成後に一時ファイルを実ディレクトリへ置き換える等、実際の書き込み経路で失敗させる)と `rename` 失敗(置換直前に親ディレクトリを書き込み不可へ変更)をファイルシステム上の実経路で再現し、それぞれ元ファイルの内容が整理前と一致し false を返すこと、symlink とディレクトリは実体を変えず false であること
- [x] 2.3 `notes.md` の更新直列化を `withFileMutationQueue(notesPath, fn)` で実装し、`note()` の追記、整理の「最終読み直し→原子的置換」、archive の作成を同じキューに入れる(design D7)。テストで、最終読み直しの後に要求された `note()` の追記が置換後に完了して末尾に残ること、最終読み直しの前までに完了した追記が読み直しの末尾の余りとして残ること(design の Scenario 2 本)を確認する
- [x] 2.4 整理開始時の archive 作成を原子的書き換えで作成し(一時ファイルへ全文 → 既存名の拒否 → `rename`、design D5)、テストで、保存された archive の内容が整理開始時点の `notes.md` の全文と一致すること、書き込みまたは `rename` の失敗後に中間状態のファイルが `memory/archive/` に残らず、次回起動で前回整理時刻が復元されないこと(条件 b が全行基準に戻る)、既存名衝突のときはモデルを呼ばず失敗の結果になること(表示は 3.4 で確認)を確認する
- [x] 2.5 操作の検証を実装する(design D7 の順: 操作ごとの単独妥当性=番号の存在・同じ名前限定・名前なし行は統合のみ・`delete` の `replacedBy` は消さない行で対象より厳密に新しい・`merge` の本文は空白以外の 1 行文字列 → 妥当な操作を回答順に受け付け行の重なりは後着を捨てる)。テストを通す: 不正番号は落ち他の行は残る、妥当でない削除が同じ行の有効な統合を巻き込まない、`replacedBy` が古い削除は当たらない、本文が空白のみ・改行を含む統合が当たり有効な操作だけが残る、重なる 2 つの有効統合は先着だけ当たる
- [x] 2.6 統合と削除の適用を実装する(統合行は最も新しい元の行の位置と時刻、名前の後ろ・名前なしは時刻の後ろに `(×n)`、n は既存印込みの合計)。テストで、位置・時刻・印・本文(model 由来)の一致、名前の違う行どうしの操作と名前なし行の削除が当たらないこと、旧形式で本文が `[名前] ` で始まる行がその名前の制約を受けること、LF/CRLF で結果が一致すること、書き込み前読み直しの先頭一致が崩れる場合と操作の入力行が消えている場合は一切書き込まないこと、`notes.md` の実体が symlink のときに置換が実体を変えないことを確認する

## 3. 子セッションと起動の配線

- [x] 3.1 子セッション呼び出しを新設モジュールに実装する(design D1: `createAgentSession` / `SessionManager.inMemory` / `DefaultResourceLoader`(noExtensions/noSkills/noPromptTemplates) を直接呼ぶ。interface は新設しない。ツールなし、英語の指示、JSON 配列を最初の `[` から対応する `]` まで読む、design D6)。faux provider のテストで、成功時に操作配列が読めること、読めない答えと呼び出し失敗が失敗結果になることを確認する
- [x] 3.2 解決関数のコンテキストを縮め entry に配線する(`routing/child.ts` の resolver が実際に読む `modelRegistry` / `sessionManager` / `thinkingLevel` だけを受け取るよう引数型を `ExtensionContext` 由来へ変更し、rlm 側の呼び出しを合わせて通す。`index.ts` が rlm に渡しているのと同じ解決関数を `registerContinualHarness` の options に注入し、整理は解決済みの物理モデルと思考レベルで子を起動する。harness は routing を import しない、design D1)。テストで、既存の rlm テストが引き続き通ること、物理モデルセッションではセッションの設定と一致すること、`spirits/auto` では rlm の子と同じ解決先になること、解決できないときはモデルを呼ばず `notes.md` が変わらないこと(fake host と faux provider。表示は 3.4 で確認)を確認する
- [x] 3.3 `harness/install.ts` に `session_start` の配線を追加する(mode が tui かつ reason が startup / new のときだけ、mode・reason・モデルの有無・in-flight の同期確認だけを即座に戻り、条件判定から archive・モデル・適用まで裏の Promise で走る、design D5)。テストで、print / RPC / reload / resume / fork / モデル無し / 条件不足でモデルが呼ばれず `notes.md` が変わらないこと、startup と new のそれぞれで条件充足時に呼ばれること、ハンドラが裏の整理(archive 書き込み)の完了を待たずに戻ること、整理中に 2 本目が開始されないことを fake host で確認する
- [x] 3.4 結果の知らせを実装する(成功: 行数の変化と archive のパスを 1 行の info、失敗: 1 行の warning で `notes.md` は不変。失敗の 5 経路=archive 作成失敗・解決失敗・呼び出し失敗・読み取り不能・書き換え失敗すべてで知らされ、パスと理由など外部由来の文字列は `escapeTerminalControlChars` を通す、design D8)。テストで、各失敗経路の 1 行とファイル不変、archive のパスに制御文字が含まれる成功行も 1 行であること、改行と制御文字を含む失敗理由でも 1 行であること、読み取り不能な答えの後、次回起動で条件 (b) を満たすまでモデルが呼ばれないこと(archive の時刻が基準になる)を確認する
- [x] 3.5 自動整理の文書を更新する(`docs/spirits-m4-harness.md` の memory 節に起動条件・archive・適用規則・知らせ・物理モデル解決、`docs/spirits-design.md` の continual harness 記述、README 4 か所に notes.md の自動整理)。記載が spec の要件と tasks 2.x/3.x の実装と突き合わせて一致すること、README 4 ファイルの対応箇所が同じ内容であること、design Migration Plan の手動復元手順が archive と追記の保持規則と食い違っていないことを確認する

## 4. 統合検査

- [x] 4.1 `bun run check` をリポジトリルートで実行し、出力の全指摘を解消して 0 で終わることを確認する
- [x] 4.2 `bash scripts/test-clean-env.sh check test` が全 pass で終わることを確認する
- [x] 4.3 `openspec validate add-notes-compaction --strict` が exit 0 であることを確認する
