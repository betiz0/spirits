## 検証レポート: bound-tsrepl-late-notices

使用する変更: bound-tsrepl-late-notices (変更方法: `/opsx-verify <other>`)

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 8/8 タスク完了、要件 5 件 (ADDED 2 + MODIFIED 3) すべて実装または設計どおり |
| 正確性 | 5/5 要件をカバー。シナリオ 13 中 12 がテストでカバー、1 は実装で保証 (テストは tasks.md が意図的に後続変更へ延期) |
| 一貫性 | 準拠 (design D1〜D8 すべて遵守、パターン逸脱なし) |

スキップしたチェック (対象外・未検証) はありません。

### 検証の実績

**完全性**

- タスクの完了: `taskTrackingConfigured: true`、`progress` 8/8、`unavailableTrackingFiles` なし。各タスクの主張を独立に確認:
  - 1.1 `CaptureRecord.count` 追加 (`packages/spirits/src/repl/metrics.ts:43`)、`#observe` の観測時点集約 (`packages/spirits/src/repl/child-entry.ts:272-279`)、捕捉経路のセル自身の記録 `count: 1` (`child-entry.ts:319`)、`format.test.ts` の入力 record 5 件 (4 テスト) を `count: 1` へ揃済み。
  - 1.2 `formatLateNotice` の `x<count>` は `count > 1` のときだけ (`packages/spirits/src/repl/format.ts:90`)。新規テスト「同じグループの後着が複数でも注記は 1 行で件数付き」あり。
  - 1.3 `child-entry.test.ts` の非空完全一致 7 箇所を `count` 付きへ揃え、集約 2 ケース追加 (`child-entry.test.ts:165`「同じ種别的後着が複数でも 1 表記に集約される」、`:193`「種の異なる後着は混ぜて集約しない」、最初の実着順も検証)。todo.md 名指しの 2 ケースも存在。`#runCell` の flush 2 箇所の `splice` (`child-entry.ts:311`、`:327`) はそのまま。
  - 1.4 `tools.test.ts` の非空完全一致 3 箇所を揃え、実ツール＋エントリ経由の集約ケース追加 (`tools.test.ts:322`)。
  - 2.1 `docs/spirits-m1-repl.md:116` が `{kind, phase, attributed, count}` へ更新済み、旧表記の残存なし。
  - 3.1〜3.3 は検証中に再実行: `bun run check` 通過、フルスイート 1730 pass / 0 fail / 7547 expect (132 files、117.9s)、`bash scripts/test-clean-env.sh test` も green (環境変数なしで全スイート通過)、`openspec validate bound-tsrepl-late-notices --strict` 成功。
- 仕様範囲: 仕様差分 (`specs/tsrepl/spec.md`) は読み取り可能。ADDED 2 + MODIFIED 3、REMOVED / RENAMED なし。ADDED / MODIFIED の全要件に実装の証拠あり (後述)。

**正確性** (要件実装マッピング: 5/5)

1. 「後着の注記の集約」(ADDED) → `child-entry.ts:272-279` (`(kind, phase, attributed)` で集約、最初の実着順) + `format.ts:84-91` (1 行表記) + `metrics.ts:43` (`count`)。エントリへの載りは `src/tools.ts:175` が子 report の `captures` を透過記録するため、グループ項目 1 つ + `count` がそのまま載る。
2. 「保留中の注記は子を失うと失われる」(ADDED、仕様のみ) → 設計 D5 どおり実装変更なし。MUST NOT は構造で保証: `#notices` は子プロセス私有 (`child-entry.ts:133`) で `#runCell` 以外に消費経路がなく、`supervisor.ts` は注記・captures を一切参照せず喪失結果を注記なしで組み立て、喪失の記録も残らない。
3. 「セル実行ログの子実行のフィールド」(MODIFIED) → `metrics.ts:33-43` の `{kind, phase, attributed, count}` が要件文と一致。`phase` の判定 (`child-entry.ts:271`) も要件文 (late / running / assembling) と一致。
4. 「後着の失敗の注記」(MODIFIED) → D8 どおり宛先節への「生存中の子が」挿入のみ、振る舞い不変。1 件の失敗の文面はバイト一致 (D4、`format.ts:90` の分岐)。
5. 「セル実行ログに中身を含めない」(MODIFIED) → 実装変更なし、`count` はメタデータのみ。テストが本文非記録を固定 (`swarm-`・`mixed-`・`entry-rejection` 等がエントリ・結果に載らない断言)。

シナリオの対象範囲: 集約 2 シナリオは child-entry (ハーネス) と tools (実エントリ) の両レベルでテストあり。「実行中に観測した未処理の拒否は `running` で記録」・「捕捉と状態喪失の記録」・「子を失わないセルの記録」・「中身を記録しない」・「例外の本文を記録しない」は既存＋更新済みテストでカバー。「後着の失敗の注記」の 5 シナリオは振る舞い不変のため既存テストでカバー。「子を失うと保留中の注記は届かない」の 1 シナリオは実装で保証されるがテスト未追加 — tasks.md の Workflow follow-up が後続変更での追加を明記した意図的な延期であり、アーカイブの障害ではありません。

**一貫性**

- 設計の遵守: D1 (観測時点集約、`child-entry.ts:273` のコメントが参照) ✓、D2 (3 フィールドキー + 最初の実着順、混種テストで順序検証) ✓、D3 (`count` 単一形状、捕捉経路も `count: 1`) ✓、D4 (`x<count>` は count > 1 のみ、単一は現状と一致) ✓、D5 (W-1 は spec のみ) ✓、D6 (既存要件への追記ではなく ADDED 新要件 2 つ + MODIFIED 3) ✓、D7 (docs §10 更新) ✓、D8 (修飾句挿入のみ) ✓。
- コードパターンの一貫性: 新規コードはモジュール慣習 (private `#` フィールド、design/spec を参照する doc 注釈、biome クリーン) に従う。テストは既存のハーネス (`createHarness`、`FakePi`、`cellEntries`) と命名規約どおり。逸脱なし。

### 問題

**重大**: なし。

**警告**: なし。

**提案** (1 件):

1. `packages/spirits/src/repl/metrics.ts:96` の `CellMetrics.captures` の doc 注釈が「Only kind, phase, and attribution」「in arrival order」のままで、追加された `count` とグループ単位の最初の実着順を反映していない (task 1.1 が要求したのは `CaptureRecord.count` の注釈で、これは完了済み。隣接コメントの取り残し)。推奨: 「Only kind, phase, attribution, and count」と最初の実着順 (first-arrival order) を触るように注釈を更新する。

### 最終評価

重大な問題や警告はありません。検討すべき提案が 1 件あります。アーカイブの準備ができました (改善点の指摘あり)。