# Spec Delta

## ADDED Requirements

### Requirement: npm 版 Pi の公式測定
システムは、公式モードで、npm 版 Pi を managed 一式の Bun で起動して測定しなければならない。(SHALL)
公式モードは、検証済みの同梱 Bun を必須とし、ランナー自身の Bun へ fallback してはならない。(MUST)
測定は、npm の依存ツリーの SHA256、Pi のエントリーポイントの SHA256、一式の Bun の版、拡張 bundle の SHA256 を結果の来歴に記録しなければならない。(MUST)
一式の Bun 以外の実行で測定した結果を、一式の Bun での測定として記録してはならない。(MUST)

#### Scenario: npm 版ホストの起動
- **WHEN** 公式モードで測定する
- **THEN** npm 版 Pi が managed 一式の Bun で起動し、結果に npm の依存ツリーとエントリーポイントの SHA256 と Bun の版が記録される

#### Scenario: 一式の Bun 以外の記録
- **WHEN** managed 一式の Bun 以外の実行で測定した
- **THEN** その結果は managed 一式の Bun での測定として記録されない

#### Scenario: 同梱 Bun と Pi の照合
- **WHEN** 公式モードで、起動直前に同梱 Bun の版と Pi のエントリーポイントを manifest と照合する
- **THEN** 一致した場合にだけ Pi を起動する

#### Scenario: 照合失敗時の非実行
- **WHEN** 同梱 Bun の版または Pi のエントリーポイントが manifest と一致しない
- **THEN** Pi は起動せず、公式の結果も生成しない

### Requirement: 公式 artifact の digest の照合
システムは、公式モードで、公式 artifact の digest を、測定入力とは独立して確認した対象リリースまたは承認済みビルドの値と照合しなければならない。(SHALL)
manifest と tarball の両方を非公式の組に差し替えても拒否する既存の検査の強度を維持しなければならない。(MUST)

#### Scenario: 確認済みの値との照合
- **WHEN** 公式モードで測定する
- **THEN** manifest の `pi.artifact.sha256` が対象リリースまたは承認済みビルドの確認済みの値と一致する

#### Scenario: 非公式の組の拒否
- **WHEN** manifest と tarball の両方を非公式の組に差し替える
- **THEN** manifest の `pi.artifact.sha256` が確認済みの値と一致しないため、測定は拒否される
