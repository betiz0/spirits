# Intent

## Anchor

- A-1: propose の run で `intent.md` が存在するなら、run の終わりに TUI へ全文を出す (目的)
- A-2: trigger は `agent_before_settle` で `step.name === opsx-propose` のとき (確定した仕様)
- A-3: 対象は opsx-propose のあいだの read / write / edit の tool_call で `input.path` が `*/intent.md` のもの、最後に観測したパス。補助として入力の第一引数が change 名なら `openspec status --change <name> --json` の changeRoot から引く (確定した仕様)
- A-4: 表示は `pi.appendEntry` + `pi.registerEntryRenderer` によるトランスクリプト entry、`intent.md` の全体を Markdown で描画 (確定した仕様)
- A-5: その propose で最初の 1 回だけ。次の propose 開始でリセット (確定した仕様)
- A-6: `intent.md` が無い・観測できないときは何もしない (best-effort)。bash / tsrepl 経由の読みは対象外。LLM の文脈に入れず、RPC / print の出力は変えない (確定した仕様) . 独立した名前指定の補助は可.
- A-7: propose の入力を書き換えない。新しいステップも保存ツールも足さない。観測と描画は harness/intent に閉じる (制約)
- A-8: 成果物は opsx-intent 仕様への追加、design.md の検出 seam と表示形式の判断、tasks.md とテスト (期待する成果物)

## やること・やらないこと

やること:

- opsx-propose ステップの run の終わり (`agent_before_settle`) に、観測または補助解決で得た `intent.md` の全文を Markdown で描画するトランスクリプト entry を TUI へ追加する (A-1, A-2, A-4)
- 対象の解決は、トップレベルの read / write / edit tool_call の `input.path` が `*/intent.md` のものから最後の観測値を使い、観測が無ければ入力の第一引数を change 名として `openspec status --change <name> --json` の changeRoot から解決する (A-3)
- 表示は 1 つの propose で最初の 1 回だけ行い、次の propose 開始で状態をリセットする (A-5)
- `intent.md` が無い・観測できない・読めないときは、何も出さずに run を終わらせる (A-6)
- opsx-intent 仕様に表示の発火条件・対象解決・1 回だけ・best-effort の制約を追加する (A-8)
- design.md に検出 seam と表示形式の判断を記録する (A-8)
- tasks.md とテスト (entry の内容、重複抑止、対象解決、非 propose ステップで出ないこと) を示す (A-8)

やらないこと:

- propose の入力を書き換えない (A-7)
- 新しいステップも保存ツールも足さない。既存の「既存の propose の起動経路」の MUST NOT を維持する (A-7)
- bash / tsrepl 経由で読まれた `intent.md` は表示しない (A-6)
- entry を LLM の文脈に入れず、RPC / print の出力を変えない (A-6)
- 非 propose ステップの run では表示しない (A-2)
- 既存の意図の節と `sprt-opsx-intent` スキルの書き手順は変えない。`intent.md` の後付けも既存ファイルの書き換えもしない
- ストア経由の change の特別な扱いはしない (既存 opsx-intent の対象外と同じ)

## 完了条件

- TUI のセッションで propose run が終わると、`intent.md` の全文 (Markdown 描画) を含むトランスクリプト entry がちょうど 1 回現れる
- 同じ propose の後の run の終わりでは 2 つ目の entry が出ず、別の `/opsx-propose` を始めると新たな entry が現れる
- 非 propose ステップの run の終わりでは entry が出ない
- RPC / print のセッションでは新しい出力も event も現れない
- `intent.md` が無い・読めない run は、entry が出ず正常に終わる
- `openspec validate show-intent-after-propose --strict` が通り、実装後は `bun run check` と `cd packages/spirits && bun test` が通る

## 未決事項

- 現時点で見つからない。依頼が固定していない境目 (補助の解決タイミング、「最初の 1 回」の数え方、entry 型定数の置き場、ストア) は依頼と既存コードから判断でき、判断は design.md に記録する

## 依頼の原文

````
intent.md を propose 後に画面へ表示する変更を計画してください。
目的:
- propose の run で intent.md が存在するなら、run の終わりに TUI へ全文を出す
- 画面確認のために利用者がファイルを開かなくて済むようにする

確定した仕様:
- trigger: agent_before_settle で step.name === opsx-propose のとき
- 対象の解決:
  - opsx-propose のあいだの read / write / edit の tool_call で input.path が */intent.md のものを記録し、最後に観測したパスを使う
  - 補助として、入力の第一引数が change 名なら openspec status --change <name> --json の changeRoot から intent.md を引く
- 表示: pi.appendEntry + pi.registerEntryRenderer によるトランスクリプト entry。intent.md の全体を Markdown で描画する
- 頻度: その propose で最初の 1 回だけ。次の propose 開始でリセット
- intent.md が無い、または観測できないときは何もしない（best-effort）
- 対象外: bash / tsrepl 経由で読まれた intent.md（表示しない）
- LLM の文脈には入れない。RPC / print の出力は変えない

制約:
- propose の入力を書き換えない
- 新しいステップも保存ツールも足さない（現在の opsx-intent 仕様の MUST NOT を維持）
- 観測と描画は harness/intent に閉じる

期待する成果物:
- opsx-intent 仕様への追加（表示の発火条件・対象解決・1 回だけ・best-effort の制約）
- design.md に検出 seam と表示形式の判断を記録
- tasks.md とテスト(entry の内容、重複抑止、対象解決、非 propose ステップで出ないこと)
````
