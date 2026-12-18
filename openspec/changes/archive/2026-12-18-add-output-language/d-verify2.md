## Deep Verification Report: add-output-language

- 検証対象: 8fdf63e1c3803f2e1785029bf7c6bbf92a807d15..8fdf63e1c3803f2e1785029bf7c6bbf92a807d15（未コミット変更: あり。main 基点、追跡差分39ファイルと未追跡の変更成果物）
- テストコマンド: `HOME=/tmp/tmp.iJ2KPyf0FA bash scripts/test-clean-env.sh`（check、test、install、tmux-verify）
- strict 検証: `openspec validate add-output-language --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし。git show と全文一致）
- verify1 レポート: なし
- モード: 再検証（前回レポート: `openspec/changes/add-output-language/d-verify1.md`）

### 判定
PASS

前回 C-1 は解消。CLI 指示の取得成否にかかわらず、静的観点の範囲は A1〜F6 になった。archive に進める。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 成功 2405 / 失敗 0（160ファイル、10882 assertions）、install 132 / 0、tmux-verify 185 / 0。全体 exit 0、ログ補完なし |
| 規約検査 | SHALL 9 ID 成功 / 失敗 0。Biome・両 tsc も成功 |
| 未検証 | なし |
| 要件 | 意図どおり 46 / 全 46 |
| シナリオ | 挙動を確認 180 / 全 180、テストが実質的 63 / 全 180（残り117件はモデルへの指示。前回集計の不一致1件を解消） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 0 件（Decision あり 0 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件 |
| タスク | 完了 21 / 全 21 |

前回も未コミットのため、同じ HEAD から前回の作業ツリーとの差分は分離できない。前回の指摘箇所と関連する収集・審査・出力手順を再検証し、その他の B-2〜B-7 の結論は前回から継承した。strict、全スイート、規約検査は今回実行した。`git diff HEAD --check` も成功。規約・許可表・依存定義の変更、skip/only の追加はない。

### 継ぎ目一覧
なし。D9 は既存の CLI 読み取り手順内の指示であり、修正は適用範囲の訂正のみ。D4・D5 も既存の設定とプロンプト節を使用する。全テストに ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の検査を含む。

### 指摘

#### CRITICAL
なし。

#### WARNING
なし。

#### SPEC
なし。

#### SUGGESTION
なし。

### 前回指摘の再検証
- **[C-1] 解消**。`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:103-108` は全成果物について、取得時は A1〜F6 を追加適用し、競合時に `instruction` と `rules` を優先する。未取得時も A1〜F6 のみで審査し、取得できなかったことを収集ログに残す。`:378,387-388` も全観点の確認と総評への未取得記録を求める。したがって前回例の design 指示が取得できない場合にも `:256` の F2（継ぎ目ごとの判断記録）は残る。`openspec/changes/add-output-language/specs/sprt-opsx-review-change/spec.md:261-279`、`design.md:151-159` の D9、`tasks.md:19` の 3.3 と一致する。
- 実機で `openspec instructions <artifact-id> --change add-output-language --json` を実行し、proposal・specs・design・tasks すべて exit 0。順に instruction は3017・6765・1709・2803文字、rules は4・4・4・2件。取得失敗時はモデル向けの明文をシナリオと照合したもので、実機で取得失敗を観測したものではない。
- 前回の独立した WARNING・SPEC はなし。旧 W-1 は前回 C-1 に集約済み。

### 判定に数えない指摘
なし。

### 未検証の項目
なし。

### 意図からの照合
- 辿れる: 今回の訂正は `intent.md` の Anchor 10（実行中の CLI から審査基準を取得）と Anchor 2（観点を省かない）に対応。設定とプロンプトは Anchor 4〜5、翻訳・読み取り・見本は2〜3・6〜7、README と検査は完了条件に対応するという前回の結論を継承。
- 次の候補・範囲外: なし。
- 行数: 10 + 17 + 7 + 2 = 36 行。上限60行以内。

### verify1 との突き合わせ
軽量検証レポートの指定がないため省略。指定された `d-verify1.md` は前回の深い検証として使用した。

### 失敗の型
静的観点の適用範囲の欠落 | review, apply | 審査手順の適用範囲を規定するときは外部指示を取得できる場合とできない場合の両方で観点一覧の末尾まで対象に含むことを照合する。 | C-1

### 次の手順
archive に進める。

### 修正指示
直す項目・利用者の判断が要る項目ともになし。