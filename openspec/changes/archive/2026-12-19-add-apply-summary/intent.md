# Intent

## Anchor

1. まとめは進行ログ `spirits-apply-log.jsonl` と openspec CLI の応答から機械的に組み立て、LLM には書かせない。
2. 全文は change ディレクトリの `apply-summary.md` に書く。
3. 画面にはモデルの文脈に入らないブロックを 1 回だけ出す。TUI 以外ではブロックを出さず、`apply-summary.md` は書く。
4. まとめを出すのは、最後の塊が終わって全タスクが完了したとき (待機から会話で片付いた場合を含む) と、全タスク完了済みの change に `/spirits-apply` を打ったときの 2 つ。
5. 進行ログは見出しの文を全文残し、次の塊のシステムプロンプトの節に渡すときだけ 320 字で切る。停止の申告の理由の上限は変えない。
6. 進行ログが無い change では、今までどおり完了の通知だけにする。

## In and Out of Scope

In scope:

- `apply-summary.md` の本文: change 名と進捗 (完了数/全体)、グループごとの完了タスクと 4 つの見出し (Decisions・Deviations from design・Interfaces for later chunks・Remaining issues) の文、変更ファイルの一覧。
- 同じグループの行が複数あればまとめる。
- 変更ファイル一覧は重複を除き、apply instructions の応答の `root.path` の下にある絶対パスは相対パスにし、相対パスはそのまま残す。
- ブロックの中身: change 名・進捗・変更ファイル数・グループごとの Deviations from design と Remaining issues・`apply-summary.md` の場所。
- 見出しの下が空、または `None`・`なし` だけの項目はブロックに出さない。ブロックに文字数の枠は設けない。
- 進行ログの見出し文を全文保存し、節でのみ 320 字に切る。

Out of scope:

- まとめを書かせる LLM run。
- `sprt-opsx-apply` のスキル本文、塊の進め方、進行ログの行のキーの変更。
- 既存の進行ログの書き換え (切れた文は切れたまま扱う)。
- 新しいコマンド・設定項目。
- 完了後の verify・archive・sync の自動実行、git 操作。
- ブロックとファイルの見出しなど spirits の固定文言の母語化 (英語のまま)。

## Completion Criteria

- 全タスクが完了すると `apply-summary.md` が書かれ、TUI ではブロックが 1 回出る。
- 完了済みの change に `/spirits-apply` を打つと、同じまとめが作り直されて出る。
- 320 字を超える見出しの文が進行ログに全文残り、次の塊の節では 320 字で切られる。
- まとめの変更ファイル一覧に重複が無く、`root.path` の下の絶対パスは相対パスになっている。
- ブロックの内容は次のリクエストでモデルに渡らない。

## Open Questions

- グループごとの完了タスクに、塊の外で完了したタスク (`doneOutside`) を含めるか。進行ログはそれをグループごとに記録しないため、含める場合の割り当て方がまとめの範囲として決まっていない。

## Original Request

````
/spirits-apply が全タスクを終えたときに、実装のまとめを出したい。 背景: 今は全部終わっても「spirits-apply: every task in this change is complete.」の 1 行しか出ず、何を実装したかは塊ごとの最後のメッセージを遡らないと分からない。材料（完了タスク・編集ファイル・4 つの見出しの文）は進行ログ spirits-apply-log.jsonl に塊ごとに残っている。ただし archive 済みの 4 つの change のログでは、見出しの文 104 項目のうち 39 項目が 320 字の上限で文の途中から切れており、編集ファイルのパスも絶対パスと相対パスが混ざっている。 やりたいこと: 1. まとめは進行ログと openspec CLI の応答から機械的に組み立てる。LLM には書かせない。 2. 全文は change ディレクトリの apply-summary.md に書く。中身は次のとおり。 - change 名と進捗（完了数/全体） - グループごとの完了タスクと、4 つの見出し（Decisions・Deviations from design・Interfaces for later chunks・Remaining issues）の文。同じグループの行が複数あればまとめる - 変更ファイルの一覧。重複を除き、apply instructions の応答の root.path の下にある絶対パスは相対パスにする。相対パスはそのまま残す 3. 画面には、レビューの要点表示と同じく、モデルの文脈に入らないブロックを 1 回出す。中身は change 名・進捗・変更ファイル数・グループごとの Deviations from design と Remaining issues・apply-summary.md の場所だけとする。見出しの下が空、または「None」「なし」だけの項目は出さない。文字数の枠は設けない。TUI 以外のモードではブロックを出さず、apply-summary.md は書く。 4. まとめを出すのは次の 2 つの場合とする。 - 最後の塊が終わり、全タスクが完了したとき（待機から会話で片付いて完了した場合を含む） - 全タスク完了済みの change に /spirits-apply を打ったとき。進行ログから作り直して apply-summary.md を書き、ブロックを出す 進行ログが無い change では、今までどおり完了の通知だけにする。 5. 進行ログには見出しの文を全文残し、次の塊のシステムプロンプトの節に渡すときだけ今の上限（320 字）で切る。本仕様の「上限を超えた分は捨てる」はこの形に改める。停止の申告の理由の上限は変えない。 やらないこと: - まとめを書かせる LLM の run を足すこと - sprt-opsx-apply のスキル本文、塊の進め方、進行ログの行のキーの変更 - 既存の進行ログの書き換え（切れた文は切れたまま扱う） - 新しいコマンド・設定項目 - 完了後の verify・archive・sync の自動実行、git の操作 - ブロックとファイルの見出しなど spirits の固定文言の母語化（英語のままにする） 完了条件: - 全タスクが完了すると apply-summary.md が書かれ、TUI ではブロックが 1 回出る - 完了済みの change に /spirits-apply を打つと、同じまとめが作り直されて出る - 320 字を超える見出しの文が進行ログに全文残り、次の塊の節では 320 字で切られる - まとめの変更ファイル一覧に重複が無く、root.path の下の絶対パスは相対パスになっている - ブロックの内容は次のリクエストでモデルに渡らない
````
