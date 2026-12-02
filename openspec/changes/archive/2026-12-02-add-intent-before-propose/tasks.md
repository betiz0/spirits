# Tasks

## 1. 同梱スキル `sprt-opsx-intent`

- [x] 1.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md` を追加する。frontmatter は `name` / `description` / `disable-model-invocation: true` とし、本文に次を書く。5 項目の順と書き方、計画専用で実装コードを編集しない規則、その run で propose が新しく作った change にだけ書き既存の change と手動起動では読むだけにする規則、質問はせずコードで決まらない境目は未決事項に書く規則、原文は利用者が送った本文を写し変更名だけならその旨を明記する規則、伏せ字は対象外とする規則、本文のファイルの場所を相対参照の基準にする規則、添付は有無だけを書く規則、行数上限の数え方の 1 文。`rg -n "disable-model-invocation|依頼の原文|Anchor|やること|完了条件|未決事項" packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md` で各語が本文に現れることを確認する。
- [x] 1.2 `packages/spirits/src/harness/bundled-skills/definition.ts` に `sprt-opsx-intent` を登録する。`bun test test/bundled-skills.test.ts` で、`createBundledSkills()` が 4 件を返し、モデル向けのスキル一覧に `sprt-opsx-intent` が現れず、`validateBundledSkills(createBundledSkills())` が例外を投げないことを確認する。
- [x] 1.3 同梱の `sprt-opsx-review-change/SKILL.md` に、選択済み `changeRoot` の `intent.md` を読む手順、依頼の原文を唯一の根拠にした 2 段の照合(intent の Anchor・やること・完了条件 → 原文、intent → proposal の変更項目)、辿れない項目の要判断(今回から外す / 利用者が依頼の原文の節に追記してから再レビュー)、「やらないこと」の優先、既存の重大度を下げない規則、範囲外の要求を Blocker にせず次の候補にする規則、行数超過の指摘、数え方の 1 文を加える。`rg -n "intent.md|要判断|やらないこと|次の候補" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で各語が本文に現れることを確認する。
- [x] 1.4 同梱の `sprt-opsx-verify-deep/SKILL.md` に、`changeRoot` の `intent.md` を読む手順、辿れない挙動変更の WARNING と次の候補、「やらないこと」の優先、範囲外の要求を CRITICAL にせず次の候補にする規則、既存の重大度を下げない規則、行数超過の指摘、数え方の 1 文を加える。`rg -n "intent.md|WARNING|やらないこと|次の候補" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で各語が本文に現れることを確認する。
- [x] 1.5 `packages/spirits/test/bundled-skills.test.ts` に、3 つの `SKILL.md` が行数上限の同じ 1 文を含むこと、`sprt-opsx-intent` の本文が 80 行以下であること、review と deep-verify が「次の候補」と範囲外の規則を含むことを足す。`bun test test/bundled-skills.test.ts` が通る。

## 2. 節の組み立てと登録

- [x] 2.1 `packages/spirits/src/harness/intent/prompt.ts` に、`pi.getCommands()` から `skill:sprt-opsx-intent` の `sourceInfo.path` を取る解決、`parseFrontmatter` で frontmatter を除いた本文とファイルの場所の取り出し、3 点の指示・場所・本文を並べた節の組み立て、`opsx-propose` ステップのときだけ節を足す `registerIntentPrompt(pi, { phase })` を実装する。読み取りと解析はハンドラの中で捕まえ、失敗したら節を足さずに続ける。新しい `packages/spirits/test/harness-intent-prompt.test.ts` で、path の取得、コマンドが無い・`source` が `skill` でない・読み取り失敗・解析失敗のとき節が無く run が失敗しないこと、節が 3 点・本文・場所を含み frontmatter を含まないこと、他の節と `forceSystemPrompt` のオプションが変更されずに保たれることを確認し、解析失敗は単体で節が付かず run が失敗しないことを確認し、`bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 2.2 同じテストで、`phase.step()?.name` が `opsx-propose` のときだけ節が付き、他のステップ名とステップ無しでは付かないことを確認する。物理モデル相当(ステップはあるがロール解決が無い)でも節が付き、ステップが閉じた後の run では付かないことを同じテストに置く。
- [x] 2.3 同じテストで、`SPIRITS_BUNDLED_SKILLS=0` では同名の利用者スキルが一覧にあっても節が付かないこと、同梱が有効で同名の利用者スキルがあるときはその `sourceInfo.path` の本文と場所を使うことを確認する。
- [x] 2.4 `packages/spirits/src/index.ts` で、routing の後に `optional("intent before propose", () => registerIntentPrompt(pi, { phase: routing.phase }), () => {})` を登録する。`packages/spirits/test/extension-degradation.test.ts` に、`before_agent_start` の購読が失敗しても他の層が生き、意図の層だけが 1 回通知されるケースと、登録後の読み取り失敗が他層を落とさないケースを足し、`bun test test/extension-degradation.test.ts` が通ることを確認する。

## 3. 文書

- [x] 3.1 `README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md` の同梱スキル一覧に `sprt-opsx-intent` を加える。`rg -n "sprt-opsx-intent" README*.md` が 4 ファイルを返すことを確認する。
- [x] 3.2 `docs/spirits-design.md` の同梱スキルの一覧に `sprt-opsx-intent` と、propose の run に意図の節を足すことを加える。`rg -n "sprt-opsx-intent|意図" docs/spirits-design.md` で該当箇所が現れることを確認する。

## 4. 実機確認(観測結果を記録する)

- [x] 4.1 `.pi/skills/interactive-testing.md` の隔離手順に従い、`scripts/test-clean-env.sh --` 経由で `SPIRITS_CODING_AGENT_DIR` を落とした `HOME=/tmp/spirits-intent-check` と `scripts/tmux-verify.sh run --session intent-template -- <binary>` を使う。今回の bundle が使われていることを確認する。`tmux resize-window -x 200 -y 60` の後に spirits/auto の対話端末で `/opsx-propose <依頼>` を送り、`intent.md` が proposal より先にでき、proposal の変更項目が `intent.md` を参照していることを観測して追記する。`scripts/tmux-verify.sh check` で残存プロセスが無いことを確認する。
- [x] 4.2 同じ隔離環境で `/skill:openspec-propose <依頼>` を送り、4.1 と同じ観測を行って結果を追記する。
- [x] 4.3 物理モデルを選んだ対話端末で `/opsx-propose <依頼>` を送り、質問への回答の run に節が付くか、`intent.md` と proposal がどうなるかを観測して追記する。成功を前提にせず、既知の制約どおり節が付かない場合もその結果を記録する。
- [x] 4.4 `SPIRITS_BUNDLED_SKILLS=0` の対話端末で `/opsx-propose <依頼>` を送り、`intent.md` が作られず propose が変更前と同じ手順で進むことを観測して追記する。
- [x] 4.5 4.1 でできた `intent.md` を利用者が直接編集し、依頼の原文の節に 1 項追記してから `/skill:sprt-opsx-review-change <change>` を実行し、追記した項目が照合に使われることを観測して追記する。

### 実機確認の観測結果 (2026-12-01)

- 4.1: `HOME=/tmp/spirits-intent-check`、`SPIRITS_CODING_AGENT_DIR` を落とした隔離環境で、現在のソースからビルドした `0.0.0-intent` の binary とローカル manifest を使った。スキル一覧に `sprt-opsx-intent` が現れた。`/opsx-propose グローバル設定に表示言語のキー spiritsDisplayLanguage を追加し、保存と読み出しだけを行う` を送り、`add-spirits-display-language-setting` に `intent.md` が proposal より先にできた。最初の run は 180 秒の stage-1 timeout で止まったが、同じ change を timeout 900 秒で再開し、proposal 以降の全成果物が完成した。proposal の変更項目は `intent.md` の Anchor・やること・完了条件・やらないことを項目ごとに参照している (例: `（intent.md Anchor 2 / やること 1）`)。`scripts/tmux-verify.sh check` は clean。
- 4.2: 同じ隔離環境で `/skill:openspec-propose グローバル設定に表示言語のキー spiritsDisplayLanguageSkill を追加し、保存と読み出しだけを行う` を送り、`add-spirits-display-language-skill-setting` に `intent.md` が proposal より先にでき、proposal の各変更項目が `intent.md` を参照した。4 項目の本文は 11 行で上限内、`openspec validate --strict` は 4/4 で成功。
- 4.3: 物理モデル `openai-codex/gpt-6.2-sol` を選び、`/opsx-propose` を送った。最初の run には `spirits_intent` の節が入り、モデルは change を作成したが、その run は質問で終わった。回答の run はステップが解決されず閉じたため節が付かず (`system` 記録の `sections` は `spirits_intent: null`)、proposal は `intent.md` なしで書かれた。既知の制約どおり、物理モデルではステップが終わった後の回答の run に節が付かないことを確認した。
- 4.4: `SPIRITS_BUNDLED_SKILLS=0` の隔離環境で `/opsx-propose ... spiritsDisplayLanguageOff ...` を送った。`add-spirits-display-language-off-setting` は proposal・specs・design・tasks を通常どおり作り、`intent.md` は作らなかった。`openspec validate --strict` は 4/4 で成功し、無効時の手順は変更前と同じだった。
- 4.5: 4.1 でできた `intent.md` の依頼の原文に `あわせて、保存するキー名を spiritsDisplayLanguageExtra にすることも確認する` を追記し、`/skill:sprt-opsx-review-change add-spirits-display-language-setting` を実行した。レポートの Q-1 は原文 2 行目 (`spiritsDisplayLanguageExtra`) と Anchor 以降の `spiritsDisplayLanguage` の食い違いを比較し、追記した項目が照合に使われたことを示した。検証レポート保存の層は隔離環境で無効の警告が出たが、レビュー本体は完走した。

## 5. ゲート

- [x] 5.1 `openspec validate add-intent-before-propose --strict` を実行し、exit 0 と出力をこのタスクに記録する。WARNING・ERROR・INFO が残る場合は、内容と件数を記録する。
- [x] 5.2 `cd packages/spirits && bun test` の全件が通り、`bash scripts/test-clean-env.sh` が all suites passed で終わることを確認する。
- [x] 5.3 リポジトリルートで `bun run check` を実行し、biome / `tsc -p tsconfig.scripts.json` / パッケージ型検査の報告が 0 であることを確認する。

### ゲート結果 (2026-12-01)

- 5.1: `openspec validate add-intent-before-propose --strict` は exit 0、出力は `変更 'add-intent-before-propose' は有効です`。WARNING・ERROR・INFO はなかった。
- 5.2: `cd packages/spirits && bun test` は 1675 pass / 0 fail (131 ファイル、7183 expect、109 秒)。`bash scripts/test-clean-env.sh` は check / test / install / tmux-verify の全 suite が通り、`ok - all suites passed with no spirits or pi variables in the environment` で exit 0 (tmux-verify 125 passed / 0 failed)。
- 5.3: リポジトリルートの `bun run check` は exit 0。biome は 29 ファイルを検査して報告なし、`tsc -p tsconfig.scripts.json --noEmit` と `packages/spirits` の `tsc --noEmit` も報告なし。

## 6. 深い検証の指摘への対応

- [x] 6.1 C-1: `packages/spirits/src/harness/intent/prompt.ts` で、有効なスキルは `pi.getCommands()` の一覧から名前と `source === "skill"` の両方が一致する項目を選ぶようにする。`test/harness-intent-prompt.test.ts` に、同名の拡張コマンド(`source` が `skill` でない項目)がスキルより先に並ぶ順序で、その項目を選ばずスキルの本文と場所を使う回帰テストを足す。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 6.2 C-2: 同じファイルで、読み直した `SKILL.md` の frontmatter の `name` が `sprt-opsx-intent` でない場合(閉じ区切りが無く `name` を取れない場合を含む)は節を足さないようにする。`test/harness-intent-prompt.test.ts` に、名前違いと閉じ区切りなしの 2 つの回帰テストを足し、節が足されず run が失敗しないことを確認する。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 6.3 C-3: 同梱の `sprt-opsx-verify-deep/SKILL.md` で、行数超過の指摘には合計の実測行数と上限 60 行を書くと明記する。同梱の `sprt-opsx-review-change/SKILL.md` も同じ書き方に揃える。`rg -n "実測|上限 60 行" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` で両方に現れることを確認する。
- [x] 6.4 W-3: `README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md` の `sprt-opsx-intent` の説明を「propose の run の中で、新しい change を作った後、proposal の前に `intent.md` を書く。手動起動では読むだけ」に直す。`rg -l "sprt-opsx-intent" README*.md` が 4 ファイルを返し、各ファイルの説明がこの意味になっていることを読んで確認する。
- [x] 6.5 W-4・S-3: `packages/spirits/src/harness/intent/prompt.ts` の `IntentPromptOptions` を export しない。`"opsx-propose"` は `STEP_DEFINITIONS` の定義から、`"sprt-opsx-intent"` は同梱定義(`bundled-skills/definition.ts`)の名前から参照し、別に持たない。層の規則で参照できない場合は、名前が一致することを `test/harness-intent-prompt.test.ts` で検査する。`bun run check` と `cd packages/spirits && bun test test/harness-intent-prompt.test.ts test/architecture-conventions.test.ts` が通る。

## 7. 2 回目の深い検証への対応

- [x] 7.1 C-1: `packages/spirits/src/harness/intent/prompt.ts` の読み直した `SKILL.md` の判定を Pi のローダに合わせる。frontmatter の `description` が空でないことを必須とし、名前は frontmatter の `name`、無ければ `SKILL.md` の親ディレクトリ名とし、それが `INTENT_SKILL_NAME` のときだけ節を足す。`test/harness-intent-prompt.test.ts` に、親ディレクトリ名が `sprt-opsx-intent` で `name` を省略した利用者スキル、名前違い、閉じ区切りの無い frontmatter の 3 つの回帰テストを置き、`name` を省略した利用者スキルでは節が付き、名前違いと閉じ区切りの無い frontmatter では付かないことを確かめる。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 7.2 C-2: 同梱の `sprt-opsx-intent/SKILL.md` の依頼の原文の節に、原文を参照できないとき(会話の圧縮などを含む)は推定で埋めず、参照できないことをその節に書く規則を加える。`rg -n "参照できない" packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md` で該当行が現れることを確認する。
- [x] 7.3 C-3: 同梱の `sprt-opsx-intent`、`sprt-opsx-review-change`、`sprt-opsx-verify-deep` の `SKILL.md` で、「やらないこと」が Anchor・やること・完了条件のすべてに優先すると書く。`rg -n "やらないこと" packages/spirits/src/harness/bundled-skills/*/SKILL.md` で 3 ファイルの記述を読み、完了条件が優先の対象に含まれることを確認する。
- [x] 7.4 C-4・S-1: 同梱の `sprt-opsx-review-change/SKILL.md` と `sprt-opsx-verify-deep/SKILL.md` に、既存の指摘と意図の照合が同じ項目に当たるときは既存の指摘だけを残し、その項目が意図から辿れない、または「やらないこと」に反するときだけ既存の重大度・判定を保ったまま意図の指摘を別に併記する規則を書く。両スキルの「意図からの照合」の出力例に、意図に沿う項目は既存の指摘だけを残し、独立した指摘がある項目だけ併記することを示す例を 1 つ置く。`rg -n "併記" packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` で両方に現れることを確認する。
- [x] 7.5 S-2: `packages/spirits/src/harness/intent/prompt.ts` の節の指示文を、`intent.md` があるときだけ proposal の変更項目ごとに該当箇所を示す形にし、`intent.md` の無い既存 change では後付けを求めず従来の propose の手順で進むことを含める。`test/harness-intent-prompt.test.ts` で、節の指示文がその条件付きの形になっていることを確かめる。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 7.6 W-1: `test/harness-intent-prompt.test.ts` の同名の拡張コマンドとスキルの衝突テストで、拡張コマンドとスキルに異なるパスと本文を使い、スキル側の `sourceInfo.path` の本文と場所が使われることを確かめる。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 7.7 W-2: `packages/spirits/src/constants.ts` で `STEP_DEFINITIONS` の `opsx-propose` のステップ名を名前付き定数にし、`STEP_DEFINITIONS` と `packages/spirits/src/harness/intent/prompt.ts` がその定数を共有する。`prompt.ts` は `step.starters.includes("/opsx-propose")` の探索をやめ、その定数でステップを参照する。節の指示文に出てくるスキル名は同梱定義の `INTENT_SKILL_NAME` から組み立て、リテラルを別に持たない。`rg -n '"opsx-propose"|"/opsx-propose"|sprt-opsx-intent' packages/spirits/src/constants.ts packages/spirits/src/harness/intent/prompt.ts` で、定数の定義以外にスキル名とステップ名のリテラルが残っていないことを確認し、`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。

## 8. 3 回目の深い検証への対応

- [x] 8.1 C-1: `packages/spirits/src/harness/intent/prompt.ts` で、Pi が選んだ `SKILL.md` の本文が空でも、固定の指示とファイルの場所は節に入れ、本文の部分だけを省く。`test/harness-intent-prompt.test.ts` に、本文が空の利用者スキルと本文のある利用者スキルの 2 つを置き、どちらも指示と場所が入り、空の側だけ本文が入らないことを確かめる。`cd packages/spirits && bun test test/harness-intent-prompt.test.ts` が通る。
- [x] 8.2 S-1: review と deep-verify の delta で、意図の指摘を出さないシナリオの WHEN に「『やらないこと』に反しない」を加える。「やらないこと」に反する側のシナリオの THEN に、既存の指摘があるときも既存の重大度・判定を保ったまま意図の指摘を併記することを加える。`openspec validate add-intent-before-propose --strict` が通る。
- [x] 8.3 S-2: review の実装開始の判定を「Blocker または validate のエラーがあれば NO。それ以外で未回答の要判断があれば判断待ち。残りは YES。NO のときも要判断の項目はレポートに残す」に揃える。review の delta spec に MODIFIED `YES/NO 判定` を足して本仕様の YES シナリオと整合させ、`sprt-opsx-review-change/SKILL.md` の本文と出力ひな型を同じ規則にする。`openspec validate add-intent-before-propose --strict` が通る。
- [x] 8.4 W-2: review と deep-verify の `SKILL.md` で、意図の照合の出力例を出力ひな型に 1 つだけ残し、本文側の例を消す。deep-verify のひな型の例は、意図に沿う spec 外変更は既存の CRITICAL だけを残し、意図から辿れない挙動変更は次の候補の WARNING として別に書く形にする。`rg -n "例: 意図に沿う|例: spec 外" packages/spirits/src/harness/bundled-skills/sprt-opsx-{review-change,verify-deep}/SKILL.md` が出力ひな型の 2 件（各 1 件）だけを返し、本文の「意図からの照合」節には例が残っていないことを確認する。

### ゲート結果 (2026-12-02)

- 8.1: `cd packages/spirits && bun test test/harness-intent-prompt.test.ts` は 13 pass / 0 fail (59 expect)。空本文の利用者スキルでも `spirits_intent` が入り、指示と場所を含み、本文を含まないことを確認した。
- 8.2・8.3: `openspec validate add-intent-before-propose --strict` は exit 0、出力は `変更 'add-intent-before-propose' は有効です`。WARNING・ERROR・INFO はなかった。
- 8.4: `rg -n "例: 意図に沿う|例: spec 外" ...` は出力ひな型の 2 件（review と deep-verify に各 1 件）だけを返した。本文の「意図からの照合」節には例を残していない。
- リポジトリルートの `bun run check` は exit 0。biome は 29 ファイルを検査して報告なし、`tsc -p tsconfig.scripts.json --noEmit` と `packages/spirits` の `tsc --noEmit` も報告なし。
- `cd packages/spirits && bun test` は 1680 pass / 0 fail (131 ファイル、7207 expect、108 秒)。

## Workflow follow-up

- 実装前にスキル `sprt-opsx-review-change` でこの変更をレビューし、要判断の指摘に答えてから `/opsx-apply` を開始する。
- アーカイブ前に `openspec validate add-intent-before-propose --strict` の結果を記録する。
- 実機確認の結果を 4.1〜4.5 に残したまま archive する。
