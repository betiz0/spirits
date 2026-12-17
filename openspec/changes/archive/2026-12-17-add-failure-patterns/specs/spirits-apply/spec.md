# Spec Delta

## MODIFIED Requirements

### Requirement: システムプロンプトの節としての本文供給
システムは、`/spirits-apply` の塊の実行中、プロジェクトの前提、失敗の型ブロック、change の本文（intent.md・proposal・design・specs）、それまでの要約、追加の指示を節としてリクエストごとに供給しなければならない。(SHALL) 変わらないもの（前提・失敗の型・intent.md・proposal・design・specs）を先に、tasks.md・要約・追加の指示を後に置く。(SHALL) 失敗の型は他の供給と同じ選定で固定分だけに入れ、見出しと説明は英語とし、読み取り失敗では入らず、同じ run に別の独立節を入れない。節は、同じ change のオーケストレーションが実行中または待機中の run だけに入れ、他の run には入れない。(MUST NOT) 読み取りに失敗した部分は節から除き、run を失敗させない。(MUST) 文書の読み取りは選択済み change ディレクトリとプロジェクトルートの `openspec/` の内側に限る。判定は末端だけでなく経路の中間部分まで見て、外へ出る経路は開かない。(MUST)

#### Scenario: 変わらないものが先で可変なものが後ろ
- **WHEN** 塊の実行中のリクエストのシステムプロンプトを見る
- **THEN** プロジェクトの前提・失敗の型・intent.md・proposal・design・specs の順の固定分が先に、tasks.md の該当グループ・要約・追加の指示が後に並ぶ

#### Scenario: プロジェクトの前提が節に入る
- **GIVEN** `openspec/config.yaml` に `context` がある
- **WHEN** 塊の実行中のリクエストを作る
- **THEN** その塊を選んだ apply instructions の応答にある `context` が節に入る。`context` が無いプロジェクトでは、その見出しも出さない

#### Scenario: 失敗の型が固定分に入る
- **GIVEN** 保管に apply に効く行が 1 件以上ある
- **WHEN** 塊の実行中のリクエストを作る
- **THEN** プロジェクトの前提の後ろ・intent.md の前に、英語の見出しと 3 の注意と、選ばれた型の名前と避け方 (原文) からなる失敗の型ブロックが入る

#### Scenario: 型が無ければブロックを出さない
- **GIVEN** `openspec/failure-patterns.md` が無い、または apply に効く行が 0 件である
- **WHEN** 塊の実行中のリクエストを作る
- **THEN** 失敗の型のブロックは入らず、節はそれ以外の分を今までどおり並べる

#### Scenario: 本文の 1 ファイルが読めなくても進む
- **GIVEN** design.md が読めない
- **WHEN** 塊の実行中のリクエストを作る
- **THEN** design の分を除いた節が供給され、run は進む

#### Scenario: change の外へ出る経路は節に入れない
- **GIVEN** 節に入れる文書への経路の中間部分が change ディレクトリの外へ出る（`..` または symlink）
- **WHEN** 塊の実行中のリクエストを作る
- **THEN** その分は開かずに除き、change の内側にある分だけを節に入れる。run は進む

#### Scenario: 他のステップの run には節を入れない
- **GIVEN** ある change の塊が走るか待機している
- **WHEN** 他のステップの開始コマンドで run を作る
- **THEN** その run のシステムプロンプトに spirits-apply の節は入らず、元のオーケストレーションは終わる
