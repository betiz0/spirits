## Deep Verification Report: upgrade-pi-host-1-10-0

- 検証対象: `4e7b62ace1465040eaca828ee8b28d2c1de49a3a` (`origin/main` との merge-base) .. `4e7b62ace1465040eaca828ee8b28d2c1de49a3a` (HEAD)。未コミット変更あり: 追跡済み 30 ファイル、OpenSpec 外の未追跡 2 ファイル。
- モード: 再検証。前回レポート: `openspec/changes/upgrade-pi-host-1-10-0/d-verify1.md`。前回も同じ HEAD の未コミット状態だったため、HEAD 差分を「前回以降の差分」とはみなさず、前回指摘の箇所と follow-up の実変更を再検証した。
- テストコマンド: `env HOME=/tmp/spirits-deep-1100-reverify.BeBQW8MV XDG_CONFIG_HOME=/tmp/spirits-deep-1100-reverify.BeBQW8MV/.config bash scripts/test-clean-env.sh`。全 4 スイート exit 0、skip なし。
- strict 検証: `openspec validate upgrade-pi-host-1-10-0 --strict` 成功。
- 規約正本: `docs/architecture/convention-registry.md` (基点から変更なし。規約検査にも差分なし)。
- verify1 レポート: 指定なし。
- 検証前後の作業ツリー指紋: `faf0772d6a7fb7def2d3317921299012a889e4b3da69ea2a3dccbf5650524875` で一致。過去のスイートログによる補完なし。

### 判定

**PASS WITH WARNINGS**。前回の 8 件のうち 6 件は解消。CRITICAL・SPEC は解消し、未解消はテストの網羅性とタスク記録の WARNING。新しいシナリオにもテストの網羅性に関する WARNING が 1 件ある。

**archive は別途保留**。この変更の手順 10 が求める、承認済みコミットの clean なツリーからの正式測定は未実施。保管済みの一次結果は `compatibilityMet=true`・`failed=0` だが、`runnerProvenance.clean=false` で正式結果の 2 ファイルもない (`docs/spirits-host-upgrade.md:488,715`、`openspec/changes/upgrade-pi-host-1-10-0/tasks.md:137–155`)。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2281 / 0 失敗 (155 ファイル、model 節 9 件を含む)、install 132 / 0、tmux-verify 185 / 0 |
| 規約検査 | 7 / 0 (`architecture-conventions.test.ts`、Bun の内数)。Biome と scripts/package の型検査も成功 |
| 未検証 | なし (必須のテスト・規約検査は全実行) |
| 要件 | 意図どおり 1 / 1 |
| シナリオ | 挙動確認 8 / 8、リポジトリ内のテストが期待結果全体を直接確認 4 / 8。新シナリオの組み合わせは別の読み取り専用プローブで確認 |
| spec 外の変更 | 挙動変化あり 0 / なし 0 (再検証で新規検出なし、前回 W-5 は解消) |
| 継ぎ目 | 基点から 2 件 (Decision あり 2 / なし 0)、対価が未実現 0。前回の公開 interface は削除 |
| 重複 | 前回から新規 0。解決入力の組み立てと host の文型の写しは前回の記録を引き継ぐ |
| タスク | 35 / 35。うち follow-up 3 件はコード・成果物と照合。正式測定はチェックボックス外 |

### 前回指摘の再検証

| ID | 状況 | 根拠 |
|---|---|---|
| C-1 | 解消 | `packages/spirits/src/routing/model-section.ts:64–72,95–103` は公開 `buildSessionProjection()` で assistant が残る entry だけを resolver に渡す。Pi 1.10.0 の `core/session-manager.js:241–282` は `replacement: null` を空にし、内容を置換する場合も provider・model・stopReason を変えない。`core/agent-session.js:505–538` → `core/model-runtime.js:751–770` も同じ投影の assistant から `previous` を解く。fit gate・子解決は未変更。 |
| S-1 | 解消 | `packages/spirits/src/routing/model-section.ts:53–61` は引数型をインライン化し、`RoutingModelSectionOptions` の公開をなくした。D3 と一致。 |
| S-2 | 解消 | `openspec/changes/upgrade-pi-host-1-10-0/specs/dual-model-routing/spec.md:7,13,18` は provider に届くのを構造化 prompt に限定し、normal/strong の比較対象を実際の最初の送信先にした。`design.md:53` は handler が節を書いても、Pi 1.10.0 `core/agent-session.js:1472–1488` が送信時に強制本文へ置換することを区別している。 |
| W-1 | 未解消 (前回の修正指示でも対象外) | strong のルート、圧縮後のルート失敗、ステップが生成した追加節の同居を直接比較するテストはない。下記 W-1。 |
| W-2 | 一部未解消 | `docs/spirits-host-upgrade.md:643,705–707,719,724–726` は初出 1.9.1、`reachesTools` の実際の変更、lock 10 追加・10 削除、4 スイート成功を反映した。task 0.2 の実行記録は時刻を分けたが、同じ行の完了条件に誤った参照値が残る。下記 W-2。 |
| W-3 | 解消 | `docs/spirits-host-upgrade.md:478–484` と `openspec/changes/upgrade-pi-host-1-10-0/tasks.md:145–151` は別ディレクトリへ出力し、正式の要約だけを `managed-pi-compat-result-final.md` として移す。`scripts/managed-pi-compat/runner.ts:387–396` が固定名を書くのは JSON と同じディレクトリなので、一次の要約に触れない。 |
| W-4 | 解消 | `openspec/changes/upgrade-pi-host-1-10-0/evidence/tmux/PROVENANCE.md:37–42` は Git 対象外の補助 `.log` と保管証拠の `.exit` を区別。`git check-ignore -v` と `.exit` 8 本 (全 `0\n`) を照合。 |
| W-5 | 解消 | `docs/spirits-host-upgrade.md:433` の既存の字形は基点と同じで、差分から外れた。`tasks.md:135` に取り消した経緯がある。 |

#### C-1 の追試

Pi 1.10.0 公開 `buildSessionProjection()`、現行の購読と `route()` を使い、同じ compaction の keep 範囲に `old` と `length` で止まった `new` を置いた。投影上の最後の成功応答からホストと同じ条件で `previous` を作って router に渡した結果、編集なしはルート `new` / 節 `New`、`new` の除外後はルート `old` / 節 `Old`、両方の除外後はルート `has no normal model` / 節の上書きなし。3 ケースとも一致した (隔離 HOME、Bun の標準入力、exit 0)。provider 送信や正式測定をやり直したという意味ではない。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | entry から `routing/model-section`、同モジュールから既存の settings・phase・resolver と公開 host 型/API への依存 | 境界 | `packages/spirits/src/index.ts:62`、`packages/spirits/src/routing/model-section.ts:25–30,95–103` | D3 / D4 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-PI-BOUNDARY、ARCH-RESOLVE、ARCH-CYCLE | なし |
| N-2 | model 節専用の `before_agent_start` 購読と単独の登録失敗境界 | 拡張点 | `packages/spirits/src/index.ts:232–242`、`packages/spirits/src/routing/model-section.ts:62` | D2 / D3 | ARCH-PI-BOUNDARY | なし |

テスト用 `packages/spirits/test/pi-runtime/session-manager.ts:10–14` は既存境界に公開 export を 1 つ足しただけで、実装の継ぎ目や依存パッケージは増やしていない。テストは本物の投影を使い、解決ロジックをスタブにしていない。検査の弱体化、未完了の実装タスク、ホストソースの変更は見つからなかった。

### 指摘

#### CRITICAL

なし。

#### WARNING

- **[W-1] 既存 3 シナリオのテストが結果の一部だけを比較する**
  - 場所: `packages/spirits/test/routing-model-section.test.ts:144,213,290`。
  - 根拠: strong は期待する節を検査するが `route()` の結果とは比較しない。compaction は節の無操作だけを検査する。他の節は固定文字列を与えて保存を検査するが、開いたステップが実際に書いた節ではない。テスト弱体化や挙動上の不具合は確認されていない。
  - 修正先: 実装 (テスト)。
  - 推奨: 将来このテストを更新するとき、既存の各ケースで strong の送信先、圧縮後の解決不能、ステップが生成した節の保存を直接比較する (規則 4)。今回の修正指示には入れない。
- **[W-2] 実測記録を直した一方、タスクの完了条件に古い解釈が残った**
  - 場所: `openspec/changes/upgrade-pi-host-1-10-0/tasks.md:11,15`。
  - 根拠: 0.2 は参考値 `22:25:19Z` を単に「公開」として一致を求めるが、後段の記録はそれを型公開時刻と特定し、GitHub リリースは `22:48:19Z` と区別する。1.1 は lock の差分を「計 10 行」とする一方、`git diff --numstat HEAD -- bun.lock` は `10 10`。
  - 修正先: 文書のみ。
  - 推奨: 0.2 の完了条件で二種類の公開時刻を区別し、1.1 は「10 追加・10 削除」に統一する (規則 2)。
- **[W-6] 新しい履歴除外シナリオは compaction と組み合わせた状態をスイートで固定していない**
  - 場所: `openspec/changes/upgrade-pi-host-1-10-0/specs/dual-model-routing/spec.md:39–42`、`packages/spirits/test/routing-model-section.test.ts:234–267`。
  - 根拠: spec は同じ keep 範囲の 2 応答のうち新しい方だけを削除する。テストの `editedBranch()` に compaction entry はなく、アサーションは節に対してのみ行う。実際の投影とルートを使った今回の追試では組み合わせも正しく動いた。
  - 修正先: 実装 (テスト)。
  - 推奨: 将来このケースを更新するとき、既存 fixture に両応答を保持する compaction を置き、同じ投影を渡したルートが残ったモデルを返すことも比較する (規則 4)。今回の修正指示には入れない。

#### SPEC

なし。

#### SUGGESTION

なし。

### 判定に数えない指摘

なし。手順 10 の正式測定待ちは変更固有の archive 条件で、未チェックの実装タスクや今回拒否されたテストではない。

### 未検証の項目

なし。一次互換性測定・対話確認・自己更新の過去の実測は前回の結論を引き継いだ。今回、該当結果の再ビルドや承認済みコミットの正式測定は実施していない。

### 意図からの照合

- **辿れる**: 履歴を Pi が実際に使う投影へ合わせるのは A4–A6、既存の resolver を使うのは A5。構造化 prompt の適用範囲の明文化は D2 の既存の挙動と一致する。手順 10 の出力分離と証拠の記録は A3。
- **次の候補・範囲外**: 新規なし。無関係な既存本文の変更は取り除かれた。fit gate・子経路・host ソース・互換性ランナーの観測項目は増減なし。
- 行数: `依頼の原文` を除く 4 項目 30 行 / 上限 60 行。

### verify1 との突き合わせ

今回は指定なし。前回の deep verify との比較は上表のとおり。前回から変わっていない箇所の結論は引き継いだが、判定は今回の集計で出し直した。

### 次の手順

文書のみの W-2 を直す場合は再検証不要。archive の前に、手順 10 に従い承認済みコミットからの正式測定を行い、一次の証拠を残したまま正式の JSON と要約を保管し、実測の記録に載せる。

### 修正指示

~~~text
/skill:openspec-apply-change upgrade-pi-host-1-10-0
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 文書を直す
- [W-2] `openspec/changes/upgrade-pi-host-1-10-0/tasks.md:11,15`：0.2 の完了条件は npm 型公開時刻と GitHub リリース公開時刻を区別する。1.1 の lock 差分を 10 追加・10 削除に直す (規則 2)。

## 直さないもの
- W-1、W-6

## 完了したら
- `openspec validate upgrade-pi-host-1-10-0 --strict` と隔離 HOME での `bash scripts/test-clean-env.sh` の結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~