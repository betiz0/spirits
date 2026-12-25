# Design

## Context

`sprt-opsx-review-change` は読み取り専用の skill で、レビュー結果を terminal text として出す。harness の `harness/review/html.ts` が run の終わりにその最終回答から `review.html` を書く (design 一次根拠: `docs/spirits-design.md` の「レビュー結果 HTML」)。skill は前回の指摘をファイルから読めないため、修正ラウンドごとに同じ指摘を再導出する。

前回結果を `reviewN.md` として連番で残し、skill が引数で受け取って 2 相レビューに絞る。spec は `opsx-review-report` (新規)、`opsx-review-html` (引数許可)、`sprt-opsx-review-change` (前回受け取り・2 相) の 3 つ。

## Goals / Non-Goals

**Goals:**
- 前回のレビュー結果を `reviewN.md` として change dir に残す。
- skill が前回ファイルを受け取り、前回指摘の解消を確認する。
- 前回ファイルの有無で Phase 1 / Phase 2 を切り替える。

**Non-Goals:**
- skill を書き込み可能な側に変えること。
- `review.html` の UI と上書き規則を変えること。
- `@path` を pi のどちらが展開するかに固定すること。
- 既存 change の `review.html` を `reviewN.md` に移行すること。

## Decisions

### D1. `reviewN.md` を書くのは harness

- 選択肢: (a) harness が書く。(b) skill が書く。
- 採択: (a)。
- 理由: skill は読み取り専用 (spec `sprt-opsx-review-change` / 読み取り専用) で、harness は既に `review.html` を書く。skill に書かせると読み取り専用の spec を緩める必要がある。
- 代替 (b) のコスト: `sprt-opsx-review-change` の読み取り専用要件と、skill の出力境界の変更。

### D2. 採番は harness 側の局所実装、ファイル作成は `shared/regular-file.ts` を使う

- 選択肢: (a) harness 側で dir を走査して採番する。(b) counter ファイル。(c) `verify/report-name.ts` の採番を再利用する。(d) skill が決める。
- 採択: (a)。名前のパターン (`^review(\d+)\.md$`) と最大値 + 1 だけを harness 側に局所実装し、`reviewN.md` の作成は `shared/regular-file.ts` の排他的作成 (`createRegularFileExclusive`) を使う。
- 理由: `verify/report-name.ts` の `reportSeriesPattern` / `nextReportNumber` / `createReportFile` と同じ責務を持つが、`ARCH-SPIRITS-LAYER` は `harness` と `verify` を兄弟層として互いの依存を許していない (`docs/architecture/convention-registry.md`)。1 回の採番のために共通層を新設するより、採番だけを局所実装する。counter ファイルは新しい状態ファイルになり、既存ファイルとの整合を別に保つことになる。
- 重複の範囲 (F4): 局所実装は名前のパターンと最大値 + 1 に限定する。排他的作成は既存部品の `createRegularFileExclusive` を使い、`verify/report-name.ts` が `link` で行う一時ファイル経由の作成は行わない。
- 代替 (c) のコスト: `verify` 層への依存追加 (ARCH-SPIRITS-LAYER 違反)、または共通層の新設という新しい継ぎ目。(b) のコスト: counter と実際のファイルの不一致。(d) のコスト: skill に走査と採番を課す。

### D3. `review.html` は従来どおり上書き

- 選択肢: (a) 上書き。(b) 連番。
- 採択: (a)。
- 理由: `review.html` は最新のレビューを開く対話ページで、履歴は `reviewN.md` が担う。`opsx-review-html` の上書き規則を変えない。
- 代替 (b) のコスト: 対話ページが増え、配信の対象が増える。

### D4. 前回ファイルは引数 `@<file>` で受ける

- 選択肢: (a) 引数 `@<file>`。(b) harness が最新を skill に渡す。(c) skill が dir を走査して最新を読む。
- 採択: (a)。
- 理由: 利用者がどのラウンドを確認するかを明示できる。skill は change dir 内の通常ファイルに限定できる。
- 代替 (b) のコスト: harness が skill の引数を変更する接口が必要になる。(c) のコスト: 「最新」の定義 (mtime?) が増える。

### D5. `@<file>` は展開されうるが、出所を確認できた場合だけ前回結果にする

- 選択肢: (a) パスのみを受け入れる。(b) 展開済み本文を無条件に前回結果にする。(c) 展開済み本文も、元のパスと対象 change 内の通常ファイルを確認できた場合だけ受け入れる。
- 採択: (c)。pi が `@<file>` を展開したかは固定しない。展開済み本文を受け取っても、入力から元のパスを特定し、それが対象 change のディレクトリ内の読み取り可能な通常ファイルであることを確認できたときだけ前回結果とする。元のパスが特定できない、対象 change の外にある、不在、通常ファイルでない、読めないときは前回結果なしとする (intent Anchor 6 と delta「前回レビュー結果の受け取り」の契約を満たす)。
- 理由: 出所を確認できない本文を前回結果にすると、change dir 外のファイルや存在しないパスを前回結果として扱えてしまう。展開主体を固定する必要はない。
- 未確認: 対象版ホストが `@<file>` を実際にどう展開するか (本文に元のパスを残すか) は未観測で、3.1 の実機観測で確かめる。観測の結果によって受け入れ条件を満たせない場合は、展開を前提にせずパス渡しを既定にする。
- 代替 (b) のコスト: change dir 外や不在のパスを前回結果として信用してしまう。(a) のコスト: ホストが展開する環境では前回結果を読めない。

### D6. 2 相の切替は前回ファイルの有無

- 選択肢: (a) 前回ファイルの有無。(b) instruction 文。
- 採択: (a)。
- 理由: ファイルの有無は skill が判定でき、利用者の入力ミスで Phase 1 に落ちない。
- 代替 (b) のコスト: instruction 文の解釈が技能の判断に残る。

### D7. 前回の全 R-n を `## Previous Findings` に載せ、未解消・一部解消は `## Findings` にも残す

- 選択肢: (a) 前回 report の `## Findings` を `## Previous Findings` に載せるだけで、未解消のものは今回の `## Findings` に載せない。(b) 前回の全 R-n と確認結果を `## Previous Findings` に載せ、一部解消・未解消のものは同じ R-n を今回の `## Findings` にも載せる。
- 採択: (b)。前回の各 R-n は確認結果 (`解消` / `一部解消` / `未解消`) 付きで `## Previous Findings` に必ず載せる (intent Anchor 5「前回の各 R-n と今回の確認を載せる」)。未解消・一部解消の指摘は同じ R-n を維持し、重大度・Ruling・修正方向・必要な Q をそのまま引き継いで今回の `## Findings` にも載せる (書式は D8)。
- 理由: (a) のままでは、2 回目に未解消だった Blocker が 3 回目の判定から消える (2 回目の `## Findings` が空だと 3 回目は確認対象を持たない)。未解消の Blocker は `/opsx-apply` の停止条件なので、判定に数える側に残さなければならない。また `## Previous Findings` から外すだけでは、前回指摘の一覧と確認結果が読めなくなる。
- 代替 (a) のコスト: 未解消の Blocker が判定から抜け、停止条件が機能しない。前回指摘の一覧も失われる。

### D8. 前回指摘の確認結果の書き方

- 選択肢: (a) 各 R-n の確認結果を `解消` / `一部解消` / `未解消` の 3 値で決め、前回の全 R-n を `## Previous Findings` の表 (`| ID | 1 行の要約 | 確認 |`) に載せる。(b) 表にせず箇条書きにする。
- 採択: (a) (D7 と組み合わせ)。`## Previous Findings` には前回の全 R-n が 1 行ずつ並び、確認列に `解消`・`一部解消`・`未解消` のいずれかが入る。`一部解消` / `未解消` の R-n は、内容を保ったまま `## Findings` にも同じ ID で載る (D7)。
- 理由: 過去の review report は表で書かれており、1 指摘を 1 行で読める。前回の全 R-n とその確認結果を 1 つの表に揃えると、修正ラウンドの到達点を 1 目で追える。
- 代替 (b) のコスト: 1 指摘が複数行になり、表より読めない。

### D9. Phase 2 の変更成果物は、前回 review より新しい計画成果物

- 選択肢: (a) change dir の計画成果物 (`proposal.md` / `design.md` / `tasks.md` / `specs/**`) のうち mtime が前回の `reviewN.md` より新しいものを変更成果物にする。(b) change dir の全ファイルを対象にする。
- 採択: (a) を `ls -l` で比較する。`review.html` や `reviewN.md` は生成物なので比較対象に含めない。時刻の精度 (同じ分・同じ秒) で順序を区別できない、または比較できないときは、全計画成果物を対象にする (b の計画成果物版)。
- 理由: `ls -l` は分単位しか見えないので、同じ分に更新された成果物は区別できない。生成物を含めると、計画成果物が未変更でもフォールバック条件が崩れる。mtime は追加の状態を必要としない。skill が実行できるのは `ls -l` と `git log` で、`git diff` は許可されていない。
- 適用区分: これは Phase 2 (前回ファイルあり) の「変更成果物」の選び方だけで、Phase 1 (前回ファイルなし) の全面審査 (SKILL.md の A1〜F6 と Pre-collection の「every file under the change」) には適用しない。Phase 2 でも scope baseline (`intent.md`) と `## Findings Not Counted` の規則は変えない。
- 代替 (b) のコスト: 修正と無関係な生成物まで Phase 2 が読み、範囲が膨らむ。

## Risks / Trade-offs

- [reviewN.md が change dir に増える] → Mitigation: review の回数は限られ、1 run につき 1 ファイル。既存の `review.html` と `d-verify*.md` と同じ扱い。
- [@<file> が change dir 外を指す] → Mitigation: change dir 内の通常ファイルに限定し、外は前回結果にしない。
- [pi が @<file> を展開する] → Mitigation: 展開済み本文も、入力から元のパスを特定し対象 change 内の読み取り可能な通常ファイルだと確認できた場合だけ受理し、確認できなければ前回結果にしない (D5)。
- [Phase 2 の「変更成果物」の特定が不安定] → Mitigation: 前回指摘の解消確認と `openspec validate` を必須とし、変更成果物は計画成果物に限定する。比較不能時は全計画成果物を対象にする (D9)。
- [2 ラウンド以上前の指摘が再入しても前回 report に無く見逃す] → Mitigation: 未解消・一部解消の指摘は同じ R-n で毎回 `## Previous Findings` と `## Findings` の両方に載る (D7) ので、前回 report を辿らなくても判定から消えない。

## Open Questions

なし (D8・D9 で決めた)。