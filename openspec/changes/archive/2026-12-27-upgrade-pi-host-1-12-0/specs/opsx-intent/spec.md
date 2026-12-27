# Spec Delta

## ADDED Requirements

### Requirement: 観測パスの @ とホーム表記の扱い

固定ホストの file tools がパス先頭の `@` を外さなくなったのに合わせ、意図表示の対象を観測するとき、システムは `read` / `write` / `edit` の `input.path` に先頭の `@` が付いていても取り除かず、パスの一部として扱わなければならない。(MUST)
先頭が `~/` のときだけ、`~` の部分をホームディレクトリへ展開して対象を解決しなければならない。(MUST)
`~` が先頭の構成要素でないときは、そのままパスの一部として扱わなければならない。(MUST)

#### Scenario: 先頭の @ は取り除かない
- **GIVEN** 固定ホストの file tools が `@openspec/changes/add-one/intent.md` を `@` 付きのパスとして扱う
- **WHEN** `opsx-propose` の run が `@openspec/changes/add-one/intent.md` を `read` で触る
- **THEN** 観測されるパスは `@` を外した `openspec/changes/add-one/intent.md` ではなく、`@` を含むままのパスから解決される

#### Scenario: ホームの短縮形だけを展開する
- **WHEN** `~/openspec/changes/add-one/intent.md`、`a@b/intent.md` または `~rin/intent.md` が観測される
- **THEN** `~/openspec/changes/add-one/intent.md` はホームディレクトリを先頭にしたパスへ展開されて対象が解決され、`a@b/intent.md` と `~rin/intent.md` は変わらない
