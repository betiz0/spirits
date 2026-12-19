# spirits M4 設計書: Continual Harness

- フェーズ: M4 / 版 v1.1 / 2026-10-09
- 前提文書: spirits 設計書 v0.4(§4.4)、M1・M3 設計書
- v1.1 で `openspec/changes/add-continual-harness` の確定内容を反映した(変更点は §8)

## 1. 目的

エージェントが自分の振る舞い(プロンプト・スキル・メモリ)を更新できる自己改善機構を add し、Prime Agent の Continual Harness 相当を成立させる。

## 2. 依存関係ルール

**許可:**

- M1 HostFnRegistry(`goal`/`note` の登録)、codemode の `tool()` 経路
- M3 rlm(): memory 注入を子セッションへ波及させるかの判断は本フェーズのスコープ
- Pi のスキル機構・プロンプトテンプレート・`appendEntry`・`before_agent_start` 等のイベント

**禁止:**

- M5 のパーサ/非同期 fan-out の存在を前提にしない
- rlm()(M3)の公開 API 変更を伴う設計にしない(memory 注入の採否は子セッション生成オプションではなく、注入層の追加で実現する)

## 3. スコープ

やる:

- `src/harness/memory.ts`: セッション横断メモリ(追記・起動時注入)
- `src/harness/skills.ts`: スキル CRUD(codemode 公開ツール)
- `src/harness/prompt.ts` / `src/harness/tools.ts`: code-mode プロンプトと codemode ツール
- `goal()` / `note(text)` ホスト関数の Registry 登録
- 子セッションへの memory 注入ポリシー決定と実装

やらない:

- スキルの自動品質評価・A/B 検証(将来検討)
- rlm 非同期化(M5)
- 子セッションへのメモリ注入オプション(将来ニーズが出た場合に別 change)

## 4. 設計

### memory.ts

- 保存先: `~/.spirits/agent/memory/` 配下の Markdown 群 + セッション JSONL への `spirits_memory` カスタムエントリ(`appendEntry`)
- `note(text)`: `memory/notes.md` へ `- <ISO 8601> [<name>] <text>` の 1 行を追記し、セッションエントリにも記録する。名前はセッションの作業ディレクトリの最後の要素で、空または `]` を含むときは名前を付けない(`- <ISO 8601> <text>`)。`text` 内の改行(`\r\n` / `\r` / `\n`)は半角スペース 1 つへ正規化する。追記先が改行で終わらない場合は行区切りを補い、新しい行として追記する。文字列でない、または空白のみの入力はファイルもエントリも書かずにエラー
- 起動時注入: エージェント開始ごと(プロンプトごと)に `before_agent_start` で `systemPromptOptions.sections` に `spirits_memory` を追加する(forceSystemPrompt は使わない)。`memory/` 直下の `*.md` について、整理候補、`notes.md`(末尾の抜粋)、ほかのファイル(ファイル名昇順、先頭の抜粋)の順に要約を組む。全文注入はしない(トークン膨張防止。残りはエージェントが read で見に行く)。`agentDir` は配線時に `path.resolve` で絶対化する(`PI_CODING_AGENT_DIR` が相対パスでも、見出しのパス・`note` の戻り値・`spirits_memory` エントリの `file` は絶対パスになる)
- 抜粋は 1 ファイル N 行(既定 20)。`notes.md` は追記型なので末尾から取る
- セクション本文の全体を文字数上限(既定 4000)以内に収める。超える場合は、見出し、整理候補、`notes.md`、ほかのファイルの順に優先して残す。`notes.md` は新しい行を残して古い行から省き、見出しの行数表示を実際に含めた行数へ更新する。ほかのファイルは後ろ側を切り詰め、最後に切り詰めた旨を付ける。後ろ側を切り詰めた場合、見出しの行数表示は切り詰める前の抜粋の行数のままになる(見出し自体が途中で切れる場合もある)。上限が切り詰めた旨の長さ以下なら旨を付けず、本文の先頭から上限の長さだけを返す(切り口はサロゲートペアを割らない)。各ファイルの見出しには絶対パス・抜粋位置・総行数と、全文がそのファイルにある旨を含める
- メモリの肥大化対策: 行数上限(既定 200)を超えたファイルを「整理候補」として名前と行数つきで示す。自動削除・変更は `notes.md` についてだけ行い(次節)、ほかのファイルは変えない
- 上限は環境変数 `SPIRITS_MEMORY_PREVIEW_LINES` / `SPIRITS_MEMORY_CHAR_LIMIT` / `SPIRITS_MEMORY_LINE_LIMIT` で変更できる。正の整数でない値は既定値へ戻る

### notes-compaction.ts(`notes.md` の自動整理)

- 起動: TUI モードの `session_start` で、reason が `startup` / `new` のときだけ検討する。ハンドラは mode・reason・セッションのモデル・実行中フラグの 4 つだけを同期で調べて戻る。ホストはイベントハンドラを `await` するので、ファイルの読み取り・原文保存・モデル呼び出し・書き換えはすべて裏の Promise で走らせ、セッション開始は整理を待たない
- 開始条件(両方を満たすとき): (a) `notes.md` の行数が抜粋の行数 N(既定 20)の 2 倍を超える、(b) 前回の整理時刻より後の行頭タイムスタンプの行が N 行以上(整理したことが無ければ全行)。時刻を読めない行は新しい行に数えない。1 プロセスで 2 本目を同時に走らせない
- 原文保存: 開始時に全文を `memory/archive/notes-<UTC 基本形式+ミリ秒>.md` へ保存する(`O_EXCL` の一時ファイルから rename。既存名は拒否するので、書き込み失敗の中間状態が archive 名で残らない)。名前に埋めた時刻が前回の整理の時刻で、その後の結果が成功でも失敗でも設定されたままなので、次の整理は条件を再び満たすまで走らない。archive は `memory/` 直下に無いので `spirits_memory` の要約に入らない
- モデル: セッションが選んだモデルと思考レベルで子セッションを起動する。`spirits/auto` は `rlm` の子と同じ解決結果を使い、その解決関数は entry 層(`index.ts`)から options へ注入する(harness 層は routing を import しない)。モデルが設定されていない、または物理モデルを決められないときはモデルを呼ばない
- 子セッション: `createAgentSession` / `SessionManager.inMemory` / `DefaultResourceLoader`(`noExtensions` / `noSkills` / `noPromptTemplates`)を直接呼ぶ。ツールは無し(`noTools: "all"`)。独自の抽象 interface は設けない
- 指示と答え: 番号を付けた行一覧と英語の指示を渡し、操作オブジェクトの JSON 配列 1 つだけで答えさせる。配列は最初の `[` から対応する `]` までを読むので、答えの前後に説明文があってもよい。操作は統合(`merge`: 対象番号と統合後の本文)と削除(`delete`: 消す番号と置き換えた番号)の 2 種類だけ。統合後の本文は元の行と同じ言語で書かせる。ファイルは spirits が書き換え、モデルに全文は書かせない
- 適用規則: まず操作ごとの単独妥当性(番号の存在と規則適合、統合と削除は同じ名前の行どうしだけ、名前の無い行は統合だけ、`delete` の置き換え行は対象より厳密に新しい、統合後本文は空白以外の 1 行)を確かめ、妥当な操作だけを回答順に受け付け、受け済み操作と行が重なる妥当な操作は捨てる。この順なので、妥当でない削除が同じ行の有効な統合を巻き込まない。統合行は元の行のうち最も新しい行の位置と時刻に置き、名前の後ろ(名前の無い行では時刻の後ろ)に `(×n)` を付ける。n は元の行の n の合計で、印の無い行は 1 と数える
- 書き換え: 当てる前に読み直し、読み直したファイルの先頭がスナップショットの全行とこの順で一致し、かつ各操作の入力行が残っていれば置換し、そうでなければ何も書かない。置換は同一ディレクトリの一時ファイルへ書いてから `rename`(`notes.md` の実体が通常ファイルでなければ中止)。`note()` の追記・archive の作成・置換はホストの `withFileMutationQueue(notesPath, …)` で直列化するので、最終読み直しの後に要求された追記は置換の後に完了し、置換後の末尾に残る。行の解釈は末尾の `\r` を落して行うので LF でも CRLF でも同じ結果になり、書き出しは LF
- 知らせ: `ctx.ui.notify` の 1 行。成功は info で行数の変化と archive のパス、失敗は warning で理由を伝える。パスと理由など外部由来の文字列は `escapeTerminalControlChars` を通るので、改行や制御文字を含む理由でも 1 行が消えない。`notes.md` の行内容とモデルの答えは載せない
- 失敗の 5 経路(archive の作成・モデルの解決・呼び出し・答えの読み取り・書き換え)はいずれも `notes.md` を変えない

### skills.ts(codemode ツール群)

以下を `exposure: "codemode"` で登録し、REPL から `tool("spirits_skill_save", {...})` 等で呼ぶ:

| ツール | 引数 | 動作 |
|---|---|---|
| `spirits_skill_save` | `{ name, description, body }` | `~/.spirits/agent/skills/<name>/SKILL.md` へ保存。同名は上書き |
| `spirits_skill_list` | `{}` | ディレクトリ名と frontmatter の `description` を返す |
| `spirits_skill_delete` | `{ name }` | 指定名のディレクトリを削除。存在しなければエラー |
| `spirits_prompt_set` | `{ content }` | code-mode プロンプトを上書き。変更前をバックアップへ保存 |

- スキル名は `^[a-z0-9]+(-[a-z0-9]+)*$` かつ 64 文字以下に検証し、不正名はファイルシステムを変更しない
- `description` は JSON 文字列として frontmatter へ書き、改行・`: `・`#`・引用符を含んでも Pi が同じ文字列として読めるようにする。1024 文字以下に検証し、超える場合は保存せずエラーにする
- `spirits_skill_list` は `skills/` 直下で `SKILL.md` を持つディレクトリ(ディレクトリへの symlink を含む)を、名前の規則に合うものだけ返す。`description` はダブルクォート(JSON)・シングルクォート(`''` は `'`)・コメント付きプレーンを Pi と同じ文字列として読み、ブロックスカラー(`>` / `|`)や継続行は空文字列にする(エラーにしない)。Pi が文字列として読まないプレーン(`: ` を含む値、真偽値・null・数値など)も空文字列にする(コメントは空白またはタブの後の `#` から始まる)。削除はディレクトリごと行い、symlink はリンクだけを消す
- 変更履歴は git 管理を推奨案内し、単一世代のバックアップだけを残す

### goal()

- `goal()` は現在のブランチ(`getBranch()`)上の最新の `spirits_goal` カスタムエントリを返す。無ければそのブランチの最初のユーザーメッセージ、どちらも無ければ空文字列
- `goal(text)` は `spirits_goal` カスタムエントリを追記して `text` を返す。`goal(undefined)` は引数付きの設定として検証し、エラーにする(引数なしの `goal()` だけが取得)。最初のユーザーメッセージにテキストが無い(画像のみなど)場合は、後続のメッセージへ進まず空文字列を返す
- 保持はセッションエントリで、別ブランチの設定は返らない。`spirits_goal` は LLM コンテキストへ送られない

### code-mode システムプロンプト

- 既定は `src/harness/prompt.ts` の TS 定数としてバイナリに同梱する(repo の `prompts/spirits/` は作らない)
- `before_agent_start` で `systemPromptOptions.sections` に `spirits` を追加する(forceSystemPrompt は使わず、Pi 既定のプロンプト・ツール一覧・規則を保つ。tsrepl は `promptSnippet` でツール一覧に、`promptGuidelines` で規則の 4 項目を宣言し、`rlm` の子が作る tsrepl は guidelines を空にする(子は bash を持たない)。子の `<tools>` には snippet が載る)
- 上書きは `<agentDir>/prompts/spirits/code-mode.md`。`prompts/` の直下を避けてテンプレート探索と衝突させない
- 骨格:
  1. ツール選択の基準: `tools.ts` の `TSREPL_PROMPT_GUIDELINES` の 4 項目を一字一句そのまま埋め込む(別の書き回しをしない)。bash の項目の許可フィルタは `constants.ts` の `BASH_PIPE_ALLOW_FILTERS` から組み立て、ガードが通すパイプと同じ一覧にする
  2. セルをまたいで残るもの(`globalThis` への代入と `_`)と、セル内に閉じる宣言
  3. `tool()` はエラー扱いの結果でも構造化結果を返すこと、成否は `exit_code` で確認すること
  4. `sh(command, options?)` が `tool("bash", { command, ...options })` と同じ結果を返す短縮形であることと、bash 以外のツールは `tool(name, args)` で呼ぶ決まり
  5. `sh` を使った使用例(`rg` の検索、テスト出力の加工)と `tool("bash", ...)` の例、bash 以外のツールを呼ぶ例。ファイルの内容を `cat` で読む例と python を実行する例は載せず、ファイルは `await use("node:fs/promises")` で読む例にする
  6. Phase 1 のセル評価ルール(return / out、`print`)と import の許可範囲(`await use(...)` の形)
  7. rlm の使いどころと深度上限の存在(数値は書かず、値は tsrepl のツール説明の `rlm` の項を参照させる)
  8. note / スキル保存の基準(「次のセッションでも役立つ事実か」で判断)と、子へ渡す情報は prompt に含めること
- 分担: 変更 `rebalance-action-surface-guidance` で、ツールを選ぶ基準は tsrepl の `promptGuidelines`(Pi 既定の規則に併記される)に 4 項目として置き、コードモードのプロンプトはその配列をそのまま埋め込むだけにした(実測で基準は 3 か所に書かれていた)。遮られたときの行き先は guard の block reason が書く(ガードが 1 回ブロックして修正コマンドを 4 本出した例で、修正の向きを 1 か言えない誘導が 3 本あった)。上書きファイルがある場合、効かなくなるのはコードモード側の使用例だけで、基準はツール宣言に残る
- codemode ツールはモデルへ宣言されないため、名前と引数は `goal` / `note` の `HostFnEntry.description`(tsrepl のツール説明に連結)で案内する(`await tool(name, args)` での呼び出しを必須とする)。`spirits` セクションを上書きしてもこの案内は残る

### 子セッションへの memory 注入ポリシー(本フェーズで決定)

既定: **注入しない**。実装は「harness を rlm の生成経路から参照しない」ことで満たし、`spawn.ts` のリソース構成(`noExtensions` / `noSkills` / `noPromptTemplates`)を変更しない。子へ与える情報は親が prompt に織り込む。理由: 子への無差別注入はトークンと文脈汚染を招く。将来ニーズが出たらオプション化を検討。

## 5. テスト計画

| # | ケース | 期待 |
|---|---|---|
| 1 | `note("x")` 後に別セッション起動 | 要約が `spirits_memory` セクションへ注入される |
| 2 | skill 保存 → 一覧 → 削除 | CRUD が一貫して動く |
| 3 | メモリファイル上限超過 | 起動時注入文に整理候補表示 |
| 4 | `goal()` / `goal(text)` | 初回ユーザ指示と明示設定が返る。別ブランチの設定は返らない |
| 5 | 子セッションから memory 参照 | 注入されていないこと(ポリシー確認) |
| 6 | E2E(手動): エージェントに「この手順をスキル化して」と依頼 | save → 別セッションで skill が使える |
| 7 | `spirits_prompt_set` → 次回起動 | `sections` の `spirits` が上書き内容になり、`.bak` に旧内容が残る |
| 8 | メモリ上限の環境変数 | 不正値は既定値、正の整数は反映 |

単体テストは `agentDir` / `now` / `env` を注入した純モジュールと fake `pi` / fake セッションで行い、実機は interactive smoke(セクション差分、`/reload` 後のスキル認識、`/` コマンドに `code-mode` が現れないこと)で確認する。

## 6. 完了条件

- セッション横断メモリとスキル CRUD が code-mode プロンプトと一体で機能
- E2E テスト(#6)を通過

## 7. リスク

- **自己改変プロンプトの破壊**: `spirits_prompt_set` でエージェントが自分のプロンプトを壊し得る → `code-mode.md.bak` への必須バックアップ + 復元手順を README に必置
- **memory 注入によるトークン膨張**: 注入は要約限定とし、セクション本文の全体に文字数上限(既定 4000)を設定する。整理候補(既定 200 行超)で圧縮を促す
- **description の特殊文字でスキルの YAML が壊れる**: JSON 文字列として書き出し、往復テストと `/reload` 後の実機認識で確認する

## 8. v1.0 からの変更点

| 項目 | v1.0 | v1.1(確定) |
|---|---|---|
| プロンプト適用 | `before_agent_start` の forceSystemPrompt 相当 | `systemPromptOptions.sections` に `spirits` / `spirits_memory` を追加(全置換しない) |
| 既定プロンプトの置き場所 | repo `prompts/spirits/` | `src/harness/prompt.ts` の TS 定数(バイナリ同梱) |
| プロンプト上書き先 | 記述なし | `<agentDir>/prompts/spirits/code-mode.md`(+ `.bak`) |
| `goal()` | 取得のみ | 現在のブランチで解決し、`goal(text)` による明示設定を追加 |
| メモリ注入の抜粋 | 各ファイル先頭 | `notes.md` は末尾、ほかは先頭。既定 20 行 |
| メモリ注入の上限 | 文字数上限 4,000(抜粋の総量) | セクション本文の全体を 4000 以内に収める(優先順位は次行) |
| メモリ注入の順序 | 記述なし | 整理候補、`notes.md`、ほかのファイル(ファイル名昇順) |
| 整理候補 | 行数上限の値は記述なし | 既定 200 行超をファイル名と行数つきで列挙 |
| 上限の設定 | 「既定 4,000」とだけ記述 | 3 つの上限を `SPIRITS_MEMORY_*` 環境変数で変更できる |
| `note` の保存ファイルと形式 | 記述なし | `memory/notes.md` に `- <ISO 8601> [<name>] <text>`(名前は作業ディレクトリの最後の要素)。改行は半角スペースへ置換 |
| メモリ切り詰めの優先順位 | 後ろから一律に切り詰め | 見出し、整理候補、`notes.md`(古い行から省く)、ほかのファイルの順。上限が切り詰めた旨の長さ以下なら旨を付けず先頭から切る |
| `goal()` の引数 | `text?` で取得と設定 | 引数の個数で分け、`goal(undefined)` は拒否。最初のユーザーメッセージにテキストが無ければ後続へ進まず空文字列 |
| スキル一覧の読み取り | 記述なし | 読める記法は Pi と同じ文字列、ブロックスカラーや継続行は空。symlink を含み、名前の規則に合わないディレクトリは除外 |
| `agentDir` の絶対化 | 記述なし | 配線時に `path.resolve` し、相対指定でもパスは絶対で示す |
| `notes.md` の自動整理 | 記述なし(自動削除・変更しない) | TUI の起動(`startup` / `new`)に条件を満たしたときだけ裏で整理し、原文を `memory/archive/notes-<時刻>.md` へ保存する |
| 自動整理が使うモデル | 記述なし | セッションのモデルと思考レベル。`spirits/auto` は `rlm` の子と同じ解決結果を entry 層から注入する |
| ホスト関数とツールの案内 | 記述なし | `goal` / `note` の `HostFnEntry.description` に載せる |
| スキル保存の引数 | name + 本文 | `name` / `description` / `body` |
| 子への非注入 | 本フェーズで判断 | 「注入しない」を確定。rlm の生成経路と子ローダーは変更しない |
