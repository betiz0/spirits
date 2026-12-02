# Proposal

## Why

`/opsx-propose` は依頼の原文を参照可能な形で残さない。Why と変更内容を依頼より広げても、下流のレビュー(`sprt-opsx-review-change`)は提案以降の成果物どうしを比べるだけなので検出できない。小さな依頼が大きな要件とシナリオになる一因であり、使うモデルが変われば同じ依頼でも範囲が変わる。

意図を proposal より前に固定し、archive まで change と一緒に残せば、レビューと深い検証は「依頼から辿れるか」を同じ基準で照合できる。固定は propose の run の中だけで行い、既存の入力の判定とステップの仕組みは変えない。

## What Changes

- 同梱スキル `sprt-opsx-intent` を追加する。対象 change の `intent.md` に、依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項の 5 項目を書く。書くのはその run で propose が新しく作った change だけで、既存の change と `/skill:sprt-opsx-intent` の手動起動では読むだけにする。計画専用で実装はせず、change も作らない。
- `opsx-propose` ステップの run では、spirits がシステムプロンプトに節を 1 つ足す。change を作成したら proposal を書く前に、その節が指す `sprt-opsx-intent` の手順で `intent.md` を作り、範囲の基準にする。`intent.md` があるときだけ、proposal の変更項目ごとに `intent.md` の該当箇所を示す。`intent.md` が無い既存 change を続けるときは後付けせず、従来の propose の手順で進める。`intent.md` が既にあれば読んで使い、書き換えない。節はステップの run にだけ足し、物理モデルのセッションでステップが終わった後の回答の run には付かない(検証レポートの保存と同じ既知の制約)。
- 節が指す手順は、利用者スキルの優先を守った有効な `SKILL.md` とし、本文にそのファイルの場所を添える。同梱スキルが無効なときは節を足さない。
- **BREAKING**: 既存の `/opsx-propose` と `/skill:openspec-propose` の run は、proposal の前に `intent.md` を作るようになる。引数、既存の収容量の判定、ステップ開始時の確認、ステップのロールは変えない。
- `intent.md` の行数上限は、依頼の原文の節を除く 4 項目の本文 60 行とする。数え方は 1 つに固定し、スキル、レビュー、深い検証で同じ文を使う。
- 依頼の原文は、利用者が依頼として送った本文をモデルが写す。変更名だけの入力では変更名を書き、依頼文が無いことを明記する。厳密な一致は保証せず、添付は有無だけを残し、機密情報の伏せ字は対象外とする。
- 意図の手順はモードにかかわらず利用者に質問しない。コードを読んでも決まらない境目は未決事項に書く。propose 自身が change の作成前に行う確認は変えない。
- `intent.md` の改訂は、利用者がファイルを直接編集してから再レビューする。範囲を広げるときは、利用者が依頼の原文の節に追記する。
- `sprt-opsx-review-change` は、`intent.md` があるときだけ、依頼の原文を唯一の根拠として「原文 → intent の Anchor・やること・完了条件」と「intent → proposal の変更項目」の 2 段を照合し、辿れない項目を要判断にする。`sprt-opsx-verify-deep` は、辿れない挙動変更を WARNING にする。どちらも「やらないこと」を Anchor・やること・完了条件に優先し、既存の重大度を下げず、intent の範囲外の機能や保証を求める指摘は Blocker・CRITICAL にせず次の候補として分ける。既存の判定と意図の照合が同じ項目に当たるときは既存の指摘だけを残し、意図の側にも独立した指摘があるときだけ既存の重大度・判定を保ったまま併記する。
- 入力の書き換え、保存ツール、新しいステップ、待機と自動続行、CLI による対象判定、`src/shared/` への移動は行わない。

## Capabilities

### New Capabilities

- `opsx-intent`: `intent.md` の置き場・5 項目・行数上限・質問範囲・改訂と、propose の run へ足す節、同梱スキルの配布と無効化、既存の propose の起動経路を変えないこと。

### Modified Capabilities

- `sprt-opsx-review-change`: `intent.md` があるときの 2 段の照合、辿れない項目の要判断、範囲外の要求を次の候補にすること。
- `sprt-opsx-verify-deep`: `intent.md` があるときの照合、辿れない挙動変更の WARNING、範囲外の要求を次の候補にすること。

## Impact

- コード: `packages/spirits/src/harness/intent/prompt.ts`(新規。有効な `SKILL.md` の解決と節の組み立て)、`packages/spirits/src/index.ts`(routing の後に登録)、`packages/spirits/src/harness/bundled-skills/definition.ts` と `SKILL.md` 3 件(`sprt-opsx-intent` の追加、review と deep-verify の追記)。
- ドキュメント: `README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md`(同梱スキル一覧)、`docs/spirits-design.md`(同梱スキルの一覧)。
- ホストの公開面への依存(使う exports): `ExtensionAPI` の `on("before_agent_start")`、`BeforeAgentStartEvent["systemPromptOptions"].sections`、`pi.getCommands()`(`SlashCommandInfo.sourceInfo.path`)、`parseFrontmatter`。ホストのソースへの差分は 0 件のまま。
- 固定値・配布物への影響: Pi の版・artifact の sha256・ホスト名・環境変数名は変えない。同梱スキルが 3 件から 4 件になり bundle の埋め込み本文が増えるため、manifest の `extension.artifact.sha256` が変わる。
- テスト: `test/bundled-skills.test.ts`(4 件目、3 スキルの数え方の一致、位置の記載)、`test/harness-intent-prompt.test.ts`(新規。節の条件、本文と場所、読み取り・解析失敗)、`test/extension-degradation.test.ts`(節の登録失敗が他層を落とさない)。
- 外部コマンド: 足さない。`openspec` の実行は propose 自身のものだけ。
- 対象外: `/opsx-verify`、カスタムスキーマ、`/opsx-new` / `/opsx-ff` / `/opsx-continue`、既存 change への `intent.md` の後付け、ストアの change への特別な扱い。
