## Deep Verification Report: add-intent-before-propose

- 検証対象: `5596df1c6b94dea3005daceee97a47998f9fed67`（基点 `origin/main` と HEAD は同一。未コミット変更あり、未追跡の実装・テストを含む）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh`（`bun run check`、`cd packages/spirits && bun test`、installer、tmux-verify）。tmux はシステムの `XDG_RUNTIME_DIR` を維持して単独で再実行。
- strict 検証: `openspec validate add-intent-before-propose --strict`（成功、警告なし）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: 指定なし。前回の深い検証レポートも指定なし。
- モード: 通常

### 判定
**FAIL / BLOCKED — archive 不可。** テストは通ったが、Pi が有効と認識した利用者スキルを落とす経路と、レビュー・深い検証の指示の不足がある。仕様にも相反するシナリオがある。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1,678 成功 / 0 失敗（131 ファイル）。installer 97 / 0、tmux-verify 正しい実行環境で 125 / 0。`bun run check` 成功 |
| 規約検査 | 正本の 9 規約に違反 0。依存の循環・重複の基数とも 0。正本・検査・テストの弱体化なし |
| 要件 | 意図どおり 8 / 12 |
| シナリオ | 44 / 44 を照合、期待と一致 39 / 44（モデル向け指示の静的確認を含む）。条件と期待結果を通しで自動検査するケースは 5 / 44。タスク記録の実機観測と今回の追加確認はこの 5 件に含めない |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 7 件（Decision あり 7 / なし 0）、対価が未実現 0 件 |
| 重複 | 要対処の名前・コマンド表記 2 組。行数の数え方の複製は D5 どおりで一致を検査済み |
| タスク | チェック済み 24 / 24。2.1・2.4 は自動検査の範囲が記述と不一致（S-3） |

初回の tmux-verify は、検証側が `XDG_RUNTIME_DIR` まで隔離したため 117 / 8。失敗は `reap-signal-ignoring` の終了・2 プロセス・scope の 4 項目、`reap-on-interrupt` のプロセス回収、`timeout-no-extension`・`timeout-extended`・`extend-after-deadline` の終了コード 3 項目。基点と同一のスクリプトで再現し、同条件では `systemctl --user` が接続に失敗した。`HOME` の隔離を維持して `XDG_RUNTIME_DIR` だけ元に戻すと 125 / 0。この変更の失敗とは扱わない。

Pi 1.6.0 の実際のイベント実行器とプロンプト描画を、モデルを呼ばずに追加確認した。両方の propose 起動名で節を描画し、他のステップ・物理モデル相当でステップが閉じた後・スキル読取失敗では描画しなかった。強制プロンプトは入力した文字列のままだった。既存の収容量判定・確認は変更されず、入力を処理してから新しい購読に進む。archive は OpenSpec CLI が change ディレクトリごと移動する経路を確認したが、実際の archive は実行していない。タスク 4.1〜4.5 は記録を確認し、対話モデルでの再実行はしていない。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | entry から `harness/intent` への登録と位相の読み取り | 境界 | `packages/spirits/src/index.ts:174` | D2 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN | なし |
| N-2 | `before_agent_start` の独立購読と `spirits_intent` 節 | 拡張点 | `packages/spirits/src/harness/intent/prompt.ts:65` | D2・D4 | ARCH-PI-BOUNDARY | なし |
| N-3 | Pi のコマンド一覧から有効スキルの場所を取り、本文を読み直す | 境界 | `packages/spirits/src/harness/intent/prompt.ts:84` | D3 | ARCH-PI-BOUNDARY | C-1 |
| N-4 | 同梱スキル無効化の設定を意図の登録でも参照 | 境界 | `packages/spirits/src/harness/intent/prompt.ts:18` | D3 | ARCH-SPIRITS-LAYER | なし |
| N-5 | 意図の節から既存のステップ定義を参照 | 境界 | `packages/spirits/src/harness/intent/prompt.ts:19` | D2、タスク 6.5 | ARCH-SPIRITS-LAYER | W-2 |
| N-6 | 意図の節から同梱定義のスキル名を参照 | 境界 | `packages/spirits/src/harness/intent/prompt.ts:20` | D3、タスク 6.5 | ARCH-CYCLE、ARCH-RESOLVE | W-2 |
| N-7 | propose・review・deep-verify が `intent.md` を介して照合 | 境界 | `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:14` | D1・D5・D6・D8・D9 | なし | C-2〜C-4、S-1〜S-2 |

同梱スキルの追加は既存の資産登録の利用。新しい製品層・外部パッケージ・ホストへのパッチはない。

### 指摘

#### CRITICAL
- **[C-1] Pi が選んだ利用者スキルが、`name` を省略すると無視される。**
  - 場所: `packages/spirits/src/harness/intent/prompt.ts:98`、`openspec/changes/add-intent-before-propose/tasks.md:54`
  - 根拠: Pi 1.6.0 は有効な `description` を持つ `sprt-opsx-intent/SKILL.md` で `name` が省略されると、親ディレクトリ名を採用し、`getCommands()` に `skill:sprt-opsx-intent` を載せる。実装は再解析後に `name === INTENT_SKILL_NAME` を要求するため、Pi が選んだ本文を載せない。「利用者スキルの手順を使う」の反例であり、タスク 6.2 の条件も見直す必要がある。
  - 修正先: 実装・タスク。推奨: Pi が読み込む `name` 省略のケースを受け入れ、明示的な名前違いと壊れた frontmatter は引き続き除外する。実際のローダーを使う回帰テストを足す。
- **[C-2] 原文が参照できない場合の指示がない。**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:39`、`openspec/changes/add-intent-before-propose/specs/opsx-intent/spec.md:46`
  - 根拠: 変更名だけだった場合の指示はあるが、継続する propose で会話圧縮などにより依頼本文を参照できなくなった場合に、その事実を原文の節に書く指示がない。原文の保存はモデルに委ねる設計なので、この分岐を担う別の実装はない。
  - 修正先: 実装。推奨: 原文を参照できないときは推定で埋めず、原文の節に参照不能と明記する。
- **[C-3] 「やらないこと」が完了条件にも優先することが両スキルに伝わらない。**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:58`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:39`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:49`
  - 根拠: 両 delta と D9 は完了条件にも優先させる。ところが照合対象には完了条件を含め、優先の規則には Anchor とやることしか書いていない。例えば「再試行は追加しない」と完了条件「失敗時に再試行」が並ぶと、後者だけを根拠に再試行を範囲内と扱えてしまう。
  - 修正先: 実装。推奨: 3 スキルで優先対象に完了条件を明記し、完了条件だけが禁止事項に反する例で両レビューの結果を確認する。
- **[C-4] 既存判定と意図の指摘が重なった場合の併記が指示されていない。**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:60`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:41`
  - 根拠: 「重大度を下げない」だけでは、意図にも spec にもない再試行の追加に対して `CRITICAL` だけを出しても指示に反しない。delta と D9 は、既存の指摘を残し、意図側の指摘も別に報告するよう求めている。
  - 修正先: 実装。推奨: 両方に指摘があるときだけ、既存の重大度・判定を維持したまま意図側にも別記する、と両スキルと出力例に書く。

#### WARNING
- **[W-1] スキルの文字列テストは照合結果を検査しない。**
  - 場所: `packages/spirits/test/bundled-skills.test.ts:321`、`packages/spirits/test/harness-intent-prompt.test.ts:107`
  - 根拠: 同じ数え方の文やキーワードの存在は検査するが、60 / 61 行、範囲外判定、既存指摘との併記の結果は検査しない。同名の拡張コマンドと skill には同じパスを渡すため、前者のパスを使う変異も区別できない。
  - 修正先: テスト。推奨: タスク 4 の観測に境界例と照合例を追加し、衝突テストは異なる本文・パスを使う。
- **[W-2] 共有した名前を別の箇所で再記述している。**
  - 場所: `packages/spirits/src/harness/intent/prompt.ts:32`、`packages/spirits/src/harness/intent/prompt.ts:36`、`packages/spirits/src/constants.ts:539`
  - 根拠: ステップ名自体は表から読むが、探索キーの `/opsx-propose` は表と別のリテラル。スキル名は解決に共有定数を使う一方、モデルへの指示は固定文字列。起動名だけ変更すると別名から開くステップで節が消え、スキル名だけ変更すると節内の指示が古い名前を指す。
  - 修正先: 実装。推奨: ステップ定義を安定した名前で参照し、指示文も `INTENT_SKILL_NAME` から組み立てる。

#### SPEC
- **[S-1] 意図に沿う項目についても「意図の指摘」を要求している。**
  - 場所: `openspec/changes/add-intent-before-propose/specs/sprt-opsx-verify-deep/spec.md:14`、同 `:26`、`openspec/changes/add-intent-before-propose/specs/sprt-opsx-review-change/spec.md:34`
  - 根拠: 例えば依頼と intent には再試行があり、spec だけに無い場合、深い検証の「差分が意図の範囲に収まる」は意図の指摘なし、「既存の重大度を下げない」は同じ項目への意図の指摘も必須とする。review の Blocker との併記シナリオにも同じ問題がある。
  - 修正先: spec。推奨: 意図に沿う場合は既存指摘だけを残し、意図の側にも独立の指摘がある場合だけ併記する、とシナリオを分ける。
- **[S-2] `intent.md` がない既存 change を再開すると、参照指示と書き込み禁止が両立しない。**
  - 場所: `openspec/changes/add-intent-before-propose/specs/opsx-intent/spec.md:12`、同 `:88`、`packages/spirits/src/harness/intent/prompt.ts:37`
  - 根拠: 例えば 4.3 のように意図ファイルなしで change が残り、次に `spirits/auto` で再開すると、後付けは禁止なのに proposal の全項目で存在しないファイルの参照を求められる。
  - 修正先: spec・実装。推奨: ファイルが存在するときだけ参照を求める。無い既存 change は後付けせず、従来の propose 手順を続けることを明記する。
- **[S-3] 強制プロンプトと解析失敗について、完了タスクと設計が違う検査を約束している。**
  - 場所: `openspec/changes/add-intent-before-propose/tasks.md:13`、同 `:16`、`openspec/changes/add-intent-before-propose/design.md:151`、`packages/spirits/test/harness-intent-prompt.test.ts:75`、`packages/spirits/test/extension-degradation.test.ts:323`
  - 根拠: 2.1・2.4 は描画結果と他層を含む読み取り・解析失敗の確認を掲げる。実際のテストは強制プロンプトのオプション保持、単体での解析失敗、他層を含む読取失敗を検査する。D2 末尾の未採用事項は強制時の送信内容・解析失敗時の統合検査を採らないとしている。
  - 修正先: タスク・design。推奨: 実際に選ぶ検査範囲を揃え、描画・解析失敗の統合検査を必須にするならそのテストを追加する。

#### SUGGESTION
なし。

### verify1 との突き合わせ
パス指定がないため省略した。先行レポートは読んでいない。対象 change に `intent.md` はないため、この変更自身の意図照合も省略した。

### 次の手順
- S-1〜S-3 の扱いを決め、C-1〜C-4 を apply で修正する。その後、このレポートを指定して再検証する。archive はまだ行わない。