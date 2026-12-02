## Deep Verification Report: add-intent-before-propose

- 検証対象: `5596df1c6b94dea3005daceee97a47998f9fed67`（`origin/main` との基点と HEAD は同一。未コミット・未追跡の実装とテストを含む）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh`（check、Bun、installer、tmux-verify）
- strict 検証: `openspec validate add-intent-before-propose --strict`（exit 0、警告なし）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: 指定なし
- モード: 再検証（前回: `openspec/changes/add-intent-before-propose/d-verify1.md`）。前回も未コミットのため、差分全体を再検証した。

### 判定
**FAIL / BLOCKED — archive 不可。** 全テストは通過したが、Pi が選んだ利用者スキルの本文が空だと、意図の節が丸ごと消える。レビューと深い検証の仕様にも、同時に成立すると異なる結果を要求するシナリオが残る。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1,679 成功 / 0 失敗（131 ファイル）、installer 97 / 0、tmux-verify 125 / 0。`bun run check` 成功 |
| 規約検査 | 実リポジトリの 4 検査成功、9 規約の違反 0。循環・重複の基数 0。検査やテストの弱体化なし |
| 要件 | コード・スキル指示と整合 9 / 12、反例 1、判定条件の不整合 2 |
| シナリオ | 全 47 件を照合。条件・指示が整合 41、反例 1、条件の修正が必要 5。製品の自動テストで主結果を直接アサート 8 / 47 |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（要件との不一致は C-1） |
| 継ぎ目 | 追加 7 件（Decision あり 7 / なし 0）、対価が未実現 0 件 |
| 重複 | ローダーの再判定とレビュー例の再掲の 2 件（C-1、W-2）。行数の数え方の複製は D5 どおりで一致を検査済み |
| タスク | チェック済み 31 / 31。7.1 の「Pi のローダに合わせる」には反例あり |

Pi 1.6.0 の実際のスキル探索・入力イベント・プロンプト描画を、モデルに接続せず確認した。両方の propose 起動名で節が入り、別ステップ、ステップが閉じた後、同梱無効時には入らなかった。強制プロンプトは一字も変わらなかった。対話モデルによるファイル作成と照合は `tasks.md:31` 以降の実機記録を確認し、今回の再実行には含めていない。archive は CLI がディレクトリごと移動する経路を読んだだけで、実行していない。

### 前回の指摘の再検証
| 前回 ID | 結果 |
|---|---|
| C-1 | **解消**。`name` 省略・本文ありのスキルを実際の Pi が選び、その本文とパスが描画された。空本文は別の反例（今回 C-1） |
| C-2 | **解消**。原文を参照できない場合は推定せず、原文の節にその事実を書く指示がある |
| C-3 | **解消**。3 スキルとも「やらないこと」を完了条件にも優先する |
| C-4 | **解消**。両スキルに、独立した意図の指摘だけを既存の重大度を保って併記する規則と例がある |
| W-1 | **一部未解消**。拡張コマンドとの衝突テストは異なるパスと本文を使う。モデルの照合結果は未検査（今回 W-1） |
| W-2 | **解消**。ステップ名は `STEP_NAME_OPSX_PROPOSE`、解決と指示文のスキル名は `INTENT_SKILL_NAME` を共有する |
| S-1 | **一部未解消**。禁止事項に反しない項目は既存指摘だけになったが、禁止事項と重なる場合にシナリオの条件が重複する（今回 S-1） |
| S-2 | **解消**。`intent.md` があるときだけ参照を要求し、無い既存 change には後付けしない |
| S-3 | **解消**。タスク 2.1・2.4 と design は、強制プロンプトのオプション保持、解析失敗の単体テスト、読み取り失敗の統合テストで一致する |

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | entry から意図の登録に実行中のステップを渡す | 境界 | `packages/spirits/src/index.ts:174` | D2 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN | なし |
| N-2 | `before_agent_start` の独立購読とプロンプト節 | 拡張点 | `packages/spirits/src/harness/intent/prompt.ts:62` | D2・D4 | ARCH-PI-BOUNDARY | なし |
| N-3 | Pi が選んだ `SKILL.md` の場所を取得し、本文を再読する | 境界 | `packages/spirits/src/harness/intent/prompt.ts:86` | D3 | ARCH-PI-BOUNDARY | C-1 |
| N-4 | 既存の同梱スキル無効設定を節の登録にも使う | 境界 | `packages/spirits/src/harness/intent/prompt.ts:58` | D3 | ARCH-SPIRITS-LAYER | なし |
| N-5 | ステップ名をルーティングと節で共有する | 境界 | `packages/spirits/src/constants.ts:538` | D2・タスク 7.7 | ARCH-SPIRITS-LAYER | なし |
| N-6 | 同梱定義と節でスキル名を共有する | 境界 | `packages/spirits/src/harness/intent/prompt.ts:22` | D3・タスク 6.5、7.7 | ARCH-CYCLE、ARCH-RESOLVE | なし |
| N-7 | propose・review・deep-verify が `intent.md` を介して照合する | 境界 | `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:14` | D1・D5〜D9 | なし | S-1、S-2、W-1、W-2 |

新しい製品層・外部依存・ホストへのパッチはない。

### 指摘

#### CRITICAL
- **[C-1] Pi が選んだスキルの本文が空だと、節の固定指示まで失われる。**
  - 場所: `packages/spirits/src/harness/intent/prompt.ts:111`、`openspec/changes/add-intent-before-propose/specs/opsx-intent/spec.md:102`
  - 根拠: 有効な `description` を持ち、frontmatter の後に本文がない利用者版を Pi 1.6.0 は読み込み、同梱版より優先した。実測では `getCommands()` が利用者版の `sourceInfo.path` を返し、ステップも `opsx-propose` だったが、`body.trim() === ""` で `spirits_intent` が消えた。読み取り・解析の失敗ではなく、D4 が本文とは別に置いた固定指示も届かない。
  - 修正先・推奨: 実装。Pi が選んだ有効な空本文なら、固定指示とそのファイルの場所は描画する。実際の Pi ローダーで空本文と本文ありの利用者版を選ばせ、両方を回帰テストする。

#### WARNING
- **[W-1] 行数境界と、既存の指摘が重なる場合のレポートを検査していない。**
  - 場所: `packages/spirits/test/bundled-skills.test.ts:321`、`openspec/changes/add-intent-before-propose/design.md:150`
  - 根拠: 自動テストは数え方の文と語の存在を確認するが、60/61 行の結果や既存の重大度と意図の指摘が同時に出る結果は確認しない。実機記録もこれらの境界例を含まない。
  - 修正先・推奨: 検証。モデルを使う実機確認に、4 項目が 60 行と 61 行の例、および禁止事項に反する spec 外変更を CRITICAL のまま意図側にも別記する例を加える。
- **[W-2] 深い検証の出力ひな型に、意図の指摘を分けて書く場所がない。**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:43`、同 `:234`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:299`
  - 根拠: 深い検証の本文は併記の規則と例を持つが、レポートひな型に意図の照合・次の候補の置き場がない。レビューの方には本文とひな型で同じ例が重複する。
  - 修正先・推奨: スキル。両スキルで出力例をひな型に 1 つだけ置く。深い検証では既存の CRITICAL と、意図側だけの WARNING・次の候補を分けて書く例にする。

#### SPEC
- **[S-1] 「辿れるが、やらないことに反する」とき、指摘する条件としない条件が重なる。**
  - 場所: `openspec/changes/add-intent-before-propose/specs/sprt-opsx-review-change/spec.md:18`、同 `:34`、`openspec/changes/add-intent-before-propose/specs/sprt-opsx-verify-deep/spec.md:14`、同 `:26`
  - 根拠: 例えば完了条件が再試行を含み、「やらないこと」が高負荷時の再試行を禁じている。高負荷時に再試行する変更は完了条件から辿れる一方、禁止事項に反する。優先規則とスキル本文は範囲外を指示するが、上記シナリオの WHEN は「意図の指摘なし」も要求する。既存指摘があれば「併記しない」と「併記する」が同時に成立する。
  - 修正先・推奨: delta spec。指摘しない側の WHEN に「『やらないこと』に反しない」を加え、禁止側のシナリオでは既存指摘がある場合の併記も確認する。
- **[S-2] 要判断と既存 Blocker が同時にあると、実装開始が「判断待ち」と `NO` の両方になる。**
  - 場所: `openspec/changes/add-intent-before-propose/specs/sprt-opsx-review-change/spec.md:26`、`openspec/specs/sprt-opsx-review-change/spec.md:60`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:57`、同 `:339`
  - 根拠: 例えば原文から辿れない proposal の項目と、独立した delta 欠落の Blocker が同時にある。delta の THEN とスキル本文は実装開始を無条件に「判断待ち」とするが、本仕様と出力ひな型は `NO` を要求する。逆に本仕様の YES シナリオは、Blocker がない未回答の要判断を除外していない。
  - 修正先・推奨: delta spec とスキル。総評は「Blocker または validate エラーなら `NO`、それ以外で未回答の要判断があれば判断待ち、残りは `YES`」に揃える。要判断の項目自体は `NO` のときも残し、本仕様の YES シナリオも delta で整合させる。

#### SUGGESTION
なし。

### verify1 との突き合わせ
パス指定がないため省略した。対象 change に `intent.md` はないため、この変更自身の意図照合も省略した。

### 次の手順
- C-1 を apply で修正し、S-1・S-2 の条件を確定したうえで、このレポートを指定して再検証する。それまでは archive しない。