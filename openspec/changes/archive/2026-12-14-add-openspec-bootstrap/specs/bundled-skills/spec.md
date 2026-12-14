# Spec Delta

## ADDED Requirements

### Requirement: 同梱プロンプトの書き出しと供給

システムは、供給する prompt template をエージェントディレクトリ配下の `bundled-prompts/<集合の識別子>/<名前>.md` へ書き出さなければならない。(SHALL)
集合の識別子は、その集合が書くファイルのパスと、そのパスに書く最終的なバイト列 (説明を含む) をパスの辞書順に並べて作った 1 つの digest である。(SHALL)
システムは、そのセッションで決めたとおりのファイルを 1 本ずつ pi の prompt 探索へ供給し、ディレクトリそのものを供給してはならない。(MUST NOT)
書き出した集合と違う集合を使うセッションが、同じ置き場を読み込んではならない。(MUST NOT)
同梱プロンプトを `<agentDir>/prompts/` 配下へ書き出してはならない。(MUST NOT)
供給する prompt template が無い場合は、ディレクトリを作成してはならず、prompt 探索へ何も供給しない。(MUST NOT)

#### Scenario: 同梱プロンプトの書き出し先

- **WHEN** OpenSpec が導入され、`openspec-propose` が読み込まれていて他の出所が `opsx-propose` を持たない環境で spirits を起動する
- **THEN** `<agentDir>/bundled-prompts/<識別子>/opsx-propose.md` が存在し、`<agentDir>/prompts/opsx-propose.md` は作成されない

#### Scenario: 集合が変われば置き場も変わる

- **WHEN** `openspec-propose` と `openspec-explore` しかないプロジェクトのあとに、それらに加えて `openspec-new-change` を持つプロジェクトで spirits を起動する
- **THEN** 2 番目のセッションが供給するのは自分の集合のファイルだけで、最初のセッションの置き場のパスは含まれない

#### Scenario: 説明だけ違っても置き場が変わる

- **WHEN** 同じ名前で同じ本文だが説明だけが異なる集合を書くプロジェクトで spirits を起動する
- **THEN** その集合は他の集合と同じ置き場を使わず、各セッションは自分の置き場のファイルだけを供給する

#### Scenario: 供給するものがないときは作らない

- **WHEN** OpenSpec が導入されていない環境で spirits を起動する
- **THEN** `<agentDir>/bundled-prompts/` は作成されない

### Requirement: 同梱プロンプトの置き場の掃除

システムは、同梱プロンプトの書き出しのたびに、そのセッションが使うディレクトリの更新時刻を書き出し時刻にしなければならない。(SHALL)
システムは、書き出し時に `<agentDir>/bundled-prompts/` 直下の、そのセッションが使わないディレクトリのうち、更新時刻から 7 日以上経過したものを削除しなければならない。(SHALL)
書き出しに失敗した場合、システムはセッションの開始を妨げてはならない。(MUST)

#### Scenario: 使わない置き場は掃除し、使う置き場は残す

- **WHEN** 別プロジェクトが書いた 7 日以上前のディレクトリと 7 日未満のディレクトリが残った状態で spirits を起動する
- **THEN** 7 日以上過ぎたものは削除され、7 日未満のものとそのセッションが使うディレクトリは残る

#### Scenario: 書き出しに失敗しても起動する

- **WHEN** `<agentDir>/bundled-prompts` の位置に同名のファイルが存在する状態で OpenSpec が導入された環境の spirits を起動する
- **THEN** セッションは開始し、spirits は prompt template を供給しない
