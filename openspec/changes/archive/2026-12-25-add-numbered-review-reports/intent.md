## Anchor

1. 前回 review の結果を `reviewN.md` とし、1 から連番で change dir に残す。
2. 書く主体は harness のままで、skill は読み取り専用を保つ。
3. skill は前回の `reviewN.md` を引数 `@path` で受け取って読む。
4. 引数に前回ファイルがあれば Phase 2 (前回指摘の解消確認と変更成果物)、なければ Phase 1 (A1-F6 全体) にする。
5. report には `## Previous Findings` 節を置き、前回の各 R-n と今回の確認を載せる。
6. 前回ファイルは change dir 内の通常ファイルに限定する。
7. 入力は `<change> @<file> <instruction>` を許し、`--store` が付いた入力では従来どおり書かない。
8. reviewN.md の要求は新規 capability `opsx-review-report` に置く。

## In and Out of Scope

- `reviewN.md` を harness が 1 から連番で書き、上書きしない。
- `review.html` は従来どおり毎回上書きする。
- skill が前回ファイルを読み、`## Previous Findings` を report に載せる。
- 前回ファイルの有無で 2 相を切り替える。
- `@file` と instruction を受け付ける引数解析。
- 前回ファイルを change dir 内に限定する。
- 新規 capability `opsx-review-report`。

Out of scope:
- skill を書き込み可能な側に変えること。
- `review.html` の UI と上書き規則を変えること。
- `@path` を pi のどちらが展開するかに固定すること (どちらでもよい)。
- 既存 change に残った `review.html` を `reviewN.md` に移行すること。
- review 以外の step の報告を連番にすること。

## Completion Criteria

- 1 回目の review で `review1.md` ができ、2 回目で `review2.md` ができるテスト。
- 前回ファイルを `@path` で渡した review の report に `## Previous Findings` が出るテスト。
- `@file` なしの review が Phase 1 (全体) になるテスト。
- `--store` 付きの入力で `reviewN.md` が増えないテスト。
- `bun test` の該当ケースが通り、`bun run check` が exit 0。

## Open Questions

- `@path` のファイルが無い、読めない、change dir 外にあるときに report へ何を書くか。
- Phase 2 で「変更成果物」を mtimes / git diff / 全部のどれで決めるか。
- instruction 文 (`指摘解消の確認`) を範囲の基準として使うか、表示だけにするか。
- `## Previous Findings` を表にするか箇条書きにするか、status 値を何にするか。

## Original Request

````
skill:sprt-opsx-review-change が指摘をファイルに残さないため、前回指摘の解消確認が取れない。
直す方法を検討したい

(ブレインストーミングの結果)
- 出力は reviewN.md (review1.md から連番)。skill に前回ファイルを @path で渡す。
- reviewN.md を書くのは harness のまま。
- review.html は従来どおり。
- `## Previous Findings` は report に残す。
- @path は pi が展開しても skill が読んでもよい。
- 前回ファイルは change dir 内に限定。
- @file と instruction は許し、--store は従来どおり書かない。
- spec は新規 opsx-review-report。
````