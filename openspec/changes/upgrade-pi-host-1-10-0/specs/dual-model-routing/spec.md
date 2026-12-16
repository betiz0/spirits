## ADDED Requirements

### Requirement: 振り分け先を model 節に出す
システムは、`spirits/auto` を選んでいるセッションの run で、system prompt の `model` 節に、その run の最初のリクエストで応答する物理モデルを出さなければならない。(SHALL) 文の形は host が既定で出す文と同じにし、他の節は変えない。
節は run の開始時に 1 度だけ決める。(SHALL) 同じ run の途中で応答モデルが変わっても追従しない。
物理モデルを直接選んでいるセッション、および応答する物理モデルを解決できないリクエストでは、`model` 節を上書きしない。
上書きが provider に届くのは host が構造化 system prompt を組み立てる run だけとする。(SHALL) 拡張が system prompt を別の本文で置き換える run では、節の書き込みは行われても送信されるプロンプトには現れない。

#### Scenario: normal の送信先が出る
- **GIVEN** `spirits/auto` が選択され、normal の対象が `anthropic/claude-sonnet-4-5` (表示名 `Sonnet 4.5`) で、開始していないステップもロール lock も strong を要求していない
- **WHEN** run が始まる
- **THEN** `model` 節は `You are powered by the model Sonnet 4.5 (id: claude-sonnet-4-5, provider: anthropic).` ですぐ、`Auto (id: auto, provider: spirits)` は出ない
- **AND** 同じセッションと同じ入力で、その run の最初のリクエストが実際に送る物理モデルと、名・id・provider が一致する

#### Scenario: strong を要求するステップでは strong の送信先が出る
- **GIVEN** `spirits/auto` が選択され、strong の対象が `anthropic/claude-opus-4-7` (表示名 `Opus 4.7`) である
- **WHEN** `/skill:sprt-opsx-review-change` を送って開いたステップの run が始まる
- **THEN** `model` 節は `You are powered by the model Opus 4.7 (id: claude-opus-4-7, provider: anthropic).` ですぐ、その run の最初のリクエストが実際に送る物理モデルと一致する

#### Scenario: 表示名がモデル ID と同じときは短縮形になる
- **GIVEN** `spirits/auto` が選択され、normal の対象の表示名がモデル ID と同一である
- **WHEN** run が始まる
- **THEN** `model` 節は `id:` を含まず、host の短縮形 `You are powered by the model <name> (provider: <provider>).` である

#### Scenario: 物理モデルを直接選んだセッションでは上書きしない
- **WHEN** 物理モデルを現在のモデルにしているセッションで run が始まる
- **THEN** `model` 節はその選択から host が出した値のままですぐ、spirits は手を入れない

#### Scenario: 送信先を解決できないときは上書きしない
- **GIVEN** `spirits/auto` が選択され、normal の対象が設定にも既定 provider / 既定モデルにも無く、直前に成功した応答のモデルも無い
- **WHEN** run が始まる
- **THEN** `model` 節は host がその選択から出した値のままですぐ、spirits は手を入れない

#### Scenario: 直近の成功応答が最新の compaction で落ちた範囲にだけ在るときは使わない
- **GIVEN** `spirits/auto` が選択され、normal の対象の指定も既定 provider / 既定モデルも無く、唯一の成功応答が最新の compaction の keep 範囲より前にある
- **WHEN** run が始まる
- **THEN** その旧い成功応答は previous として使われないので振り分けは解決不能で終わり、`model` 節にもそのモデル名は出ない

#### Scenario: 会話から恒久的に除外された成功応答を previous に使わない
- **GIVEN** `spirits/auto` が選択され、normal の対象の指定も既定 provider / 既定モデルも無く、最新の compaction の keep 範囲に成功応答が 2 件あり、新しい方だけが履歴編集で会話から恒久的に除外されている
- **WHEN** run が始まる
- **THEN** 除外された応答のモデル名は previous にも `model` 節にも出ず、会話に残るもう一方の成功応答のモデルが previous として使われる

#### Scenario: 他の追加節と同時に現れる
- **GIVEN** `spirits/auto` が選択され、`model` 節以外に spirits が system prompt へ追加する節を持つステップが open
- **WHEN** run が始まる
- **THEN** `model` 節と追加の節の両方が system prompt に現れ、追加の節の内容は変わらない
- **AND** 追加の節に対する `model` 節の前後関係は約束しない (1.8.0 から続くセッションでは差分として後から足される)
