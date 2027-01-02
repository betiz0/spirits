# spirits

[English](README.md) | [日本語](README.ja.md) | **简体中文** | [Deutsch (Schweiz)](README.de-CH.md)

spirits 是运行在官方 [Pi](https://github.com/earendil-works/pi) 固定 artifact 之上的扩展包与轻量启动器，用 TypeScript / Bun 重新实现 Prime Intellect 的 [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) 的执行模型。它不包含 Pi 的源码：`~/.spirits/managed-pi` 存放固定的一套，其 Pi 是官方 npm 包的依赖树（`pi-node-modules.tar.gz`），由套件自带的 Bun（`bun.tgz`）以 `--no-env-file` 和空的 `--config` 启动。安装后的 POSIX sh 启动器包含自包含的 JS payload，先校验这一套，再在同一 Bun 上加载 spirits 扩展运行 payload。

spirits 不通过逐个工具调用的循环来驱动模型，而是把持久化的 TypeScript REPL（`tsrepl`）作为模型的主要接口：模型编写 TypeScript 单元格（cell），在单元格之间保持状态，调用宿主函数，并可以递归地启动子代理。代理还可以跨会话维护自己的记忆、技能和 code-mode 提示词（Continual Harness）。

> **状态：** M1–M4 已实现：持久化 REPL、Shell 启动器分发、同步 `rlm`、Continual Harness。M5（Phase 2 增强）已完成基于 dogfooding 的 Go/No-Go 判定：两项均为 No-Go（标准见 docs/decisions/m5-gate.md）。发布标签为 `spirits-v*`；目前仅支持 Linux x86_64。

## 功能

- **持久化 TypeScript REPL** — 主要工具是 `tsrepl`。单元格经 `Bun.Transpiler` 转换后在 `node:vm` 上下文中执行；对 `globalThis` 的赋值跨单元格持久。`return` / `out()` 设置返回值，`print()` 的输出会被捕获，错误会附带出错行和修正提示；`use()` 可导入 `node:` / `bun:` 内置模块和相对于 cwd 的模块；`tool()` 通过宿主工具执行管线调用其他工具。
- **递归子代理** — `await rlm("prompt")` 在进程内运行子代理并以字符串返回其最终回答。深度上限（默认 2）、同一 REPL 默认串行化、`parallel: true` 最多同时运行 4 个只读子代理（第 5 个等待空位）、子代理工具调用上限 100 次（第 101 次中止）、中断向子代理传播，每次调用记录一条 `rlm_usage`（用于 token 与成本统计）。
- **Continual Harness** — `note()` 以 `- <ISO 8601> [<name>] <text>` 格式追加跨会话记忆到 `memory/notes.md`（名字是会话工作目录的最后一个元素），`goal()` 管理当前分支的目标，codemode 工具管理技能（`spirits_skill_*`），并可覆盖 code-mode 提示词（`spirits_prompt_set`）。TUI 会话启动时若 `memory/notes.md` 超过摘录行数的两倍，会在后台自动整理：原文保存到 `memory/archive/`，结果用一行报告。
- **会话 TODO 与非破坏性清空** — `manage_todos` 管理与当前会话分支绑定的 TODO，并在编辑器和页脚之间显示面板；`/spirits-clear` 在保留模型、思考等级和扩展状态的同时开始新的对话分支。
- **变更名补全** — 在输入框中，`%` 打开 pi 对未归档 OpenSpec change 名的补全列表（每个补全请求重新读取会话目录的 `openspec list --json`，按键之间不保留任何状态），随输入收窄，选中时只替换那个 `%` 词 — Tab 和 Enter 是插入而不是提交整行。离开自然打开的 `%` 词会关闭列表；确认只在列表出现的处所写入。Tab 打开的列表是例外：pi 会强制再次请求它，越过该词后可能转交给文件列表、下一次 Enter 直接提交。`%` 只在词边界计数，`100%` 和 `变更%` 仍是普通文本；未闭合的 `@"…"` 附件内的 `%` 保持为文件路径；`@` / `/` 补全不受影响；以 `%` 开头的文件名通过 `@` 访问。`openspec` 缺失或目录没有 OpenSpec 根时不提供任何内容。
- **分块 apply** — `/spirits-apply [change] [附加指令]` 把 OpenSpec change 按每次一个 `## N.` 任务组推进，块与块之间用和 `/spirits-clear` 相同的会话边界切断对话；change 名来自上面的 `%` 补全，不认识的名字什么都不开始，每个块都按 `opsx-apply` 步骤的角色运行。它需要同内置技能，因此 `SPIRITS_BUNDLED_SKILLS=0` 下不可用。
- **双模型分流** — `/model spirits/auto` 只需选择一个模型，每个请求会被分流到 normal 或 strong。只有 OpenSpec 的评审与深度验证两个技能使用 strong(设置中的 `models.strong`)，其余仍用默认模型。
- **Shell 启动器** — 安装后的 `spirits` 是 POSIX sh 入口，内含自包含 JS payload，不含 Pi 源码。它校验固定的主机套件，用经过校验和验证的迁移 Bootstrap 准备缺失或旧格式的套件，然后由套件的 Bun 运行 payload；用户无需提供 Bun、Node 或 npm。

## 安装

仅支持 Linux x86_64（glibc）。安装器在写入前会校验 SHA256。

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

启动器安装到 `~/.spirits/bin/spirits`。如有需要，将其加入 PATH：

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

可用 `VERSION=0.1.0 sh ...` 指定版本；用 `spirits --version` 查看版本（显示 spirits 版本及已验证 managed 套件报告的 Bun 版本）；卸载使用 `... | sh -s -- --uninstall`（安装器只打印 `rm` 命令，不会自动删除文件）。

新形式的 shell 启动器发布时，安装器会在原子放置启动器之前，将 `spirits-bootstrap-linux-x64` 及其 `.sha256` 下载并校验到临时目录，再通过 `prepare` 从同一 tag 安装 managed 套件。helper 不会保留，也不需要 PATH 中的 Bun、npm 或 registry。显式用 `VERSION` 指定已支持 managed 安装的真实旧编译版本（例如 0.8.14）时，保留该版本经过校验的可执行文件的 `managed-pi install` 路径，不要求 helper；新形式的 helper 获取或校验失败不会回退到旧形式。

已安装的启动器用 `spirits update` 更新：

```sh
spirits update           # 换成最新 stable，并安装该版本的 managed 套件
spirits update self      # 同一含义的显式写法
spirits update --force   # 已是最新时也重新下载
```

`spirits update` 校验 SHA256，用原子 rename 替换 `~/.spirits/bin/spirits`，随后安装更新目标发布的 managed 套件。已安装版本等于或高于最新 stable（例如预发布版）时打印 `spirits <version> is already up to date`，不动二进制，但仍会安装套件。`PI_OFFLINE=1`（也接受 `true` / `yes`）会在不访问网络的情况下拒绝更新。更新请求在 10 秒没有收到数据即失败；用 `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS`（正整数秒）覆盖。

`spirits update` 只接受上面这些形式。`--all`、`--extensions`、`--models`、`-h`、未知选项，以及 `self` / `pi` 之外的位置参数都会被拒绝并返回非零退出码，因为静默透传会让无法处理的标志看起来像更新成功。**从 0.7.x 迁移的用法是 `spirits update`**：`spirits update --all` 不再是自更新形式。

主机与 spirits 扩展包跟随 spirits 发布，所以 `spirits update` 也是更新它们的方式。下面两件事在它之外：

```sh
spirits managed-pi update                                # 不换二进制，只更新固定的主机套件
B=~/.spirits/managed-pi/current
$B/bun --no-env-file --config=$B/bunfig.toml run \
  $B/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js update --extensions
```

第二条命令直接运行主机：用套件自带的 Bun 和 npm 入口点，不带扩展参数。这是必须的：`spirits -- update ...` 是带扩展包的启动，所以主机把那些词当成给模型的提示，而不是命令。主机的其他命令（`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`）直接写在 `spirits` 后面就能运行：主机只在自身第一个参数是命令时才 dispatch，所以启动器遇到这些词时不带扩展包启动主机，原样传入这个词及其后的全部参数（包括后面的 `--`），并原样返回主机的退出码。普通 `spirits install <source>` 的全局注册位置是 agent 目录：除非用 `--agent-dir` 或 `SPIRITS_CODING_AGENT_DIR` 指定，否则默认是 `~/.spirits/agent`。两种启动都带 `--no-env-file` 和套件里的空 `bunfig.toml`，所以项目的 `.env` 和 `bunfig.toml` 不会到达主机进程。

重新运行 `install.sh` 依旧有效：解析最新版时若已安装版本匹配则跳过下载，打印 `spirits <version> is already up to date`。用 `VERSION=x.y.z` 可强制重新下载并安装。0.1.0 二进制早于自更新功能，从 0.1.0 升级需要先跑一次 `install.sh`；之后就可以用 `spirits update`。

主题由主机 artifact 提供。启动器不再放置 `~/.spirits/bin/theme/`；旧版本留下的目录不会被使用，可以删除。

安装器会解析最新的 `spirits-v*` 发布。若尚无发布，请从源码构建（参见“开发”）。

## 快速开始

```sh
spirits
```

让模型处理任务，它会通过 `tsrepl` 单元格工作：

```ts
// 跨单元格的状态放在 globalThis
globalThis.rows = await (await use("./load.ts")).load();

// 委派：子代理运行自己的 REPL 会话
return await rlm("汇总这些行并以 JSON 返回。");
```

详细说明与限制见 [`packages/spirits/README.md`](packages/spirits/README.md)。

## 执行面分流与护栏

模型从四个执行面中选一个：文件用 `read` / `edit` / `write`；一次跑完、输出直接读取的命令用 `bash`；对输出做代码处理与一次性代码用 `tsrepl` 单元格；不提供 `python` 执行面。选择标准写在系统提示的规则里，被拦截后的去处写在护栏的阻止理由中。

- 避免实现通过 python 进行。这里禁止的是作为执行方式的 python，不禁止使用 python 编写的库。以执行者身份调用 `python` / `python3` / `pip` / `uv` / `pytest`，即使是运行/测试目标项目本身也禁止 (`P3`)；不检查其他运行时调用的处理内部。构建和测试都会执行 python 的项目，spirits 不推荐。
- 护栏把 `bash` 调用按 `tool_call` 分类，命中时只返回 block 和一句改写去处；不注入提示、不丢弃消息、不撤回后续工具。用 `SPIRITS_ACTION_GUARD=warn`(仅记录)或 `off` 切换。
- 这一分流基于实测：统计最近 7 天 22 个会话日志的 5,393 次 bash 调用，按与添加护栏时相同的条件重新分类，纳入漏检、过检与模型修正行为的测量结果。新增：禁止 python 执行 (`P3`)、允许 `sed -n '<行范围>p'` 显示行范围、对 shell 的 `-c` 与 `eval` 的内容重新分类、跳过命令名与 `nohup` 之类的包装。修正：护栏理由用一句话说清去处 (read / edit / write / bash / tsrepl)。

判定条件与分类表在 [`packages/spirits/README.md`](packages/spirits/README.md) 的护栏一节。

## 内置技能

spirits 内置了一组安装后即可使用的技能。启动时会写入 `<agentDir>/bundled-skills/<spirits 版本>/`，并交给 pi 的技能搜索；不会写入 `<agentDir>/skills/`。

- 内置技能如下：
  - `sprt-architecture-guards` 度量一个 TypeScript 仓库并生成架构规约正本，以及在该仓库的测试运行器中执行的检查。
  - `sprt-opsx-intent` 在 propose 运行中创建新 change 之后、proposal 之前写入 `intent.md`；手动启动时只读取。propose 运行结束时，`intent.md` 的全文会作为 Markdown 条目在 TUI 转录中显示一次（仅 TUI，每个 propose 一次）。propose 正常结束后会在 `intent.md` 同目录写入 `intent.html`，你在浏览器中编辑的全文由 `/spirits-intent-apply` 不经过 LLM 直接写回 `intent.md`。TUI 中可打开写入通知显示的 `http://<ip>:4738/<change>/intent.html`。可用 `SPIRITS_INTENT_HTML_ADDRESS` 和 `SPIRITS_INTENT_HTML_PORT` 设置监听地址和端口，默认值分别为 `0.0.0.0` 和 `4738`。在容器中，显示的 IP 是容器地址；向主机发布端口由 podman 配置。
  - `sprt-opsx-apply` 实现 change 的一个 `## N.` 任务组并报告结果；`/spirits-apply` 按每组一次启动它，块之间用与 `/spirits-clear` 相同的会话边界切断，change 自己的文档和先前块的摘要作为系统提示节传入，不需要重读。
  - `sprt-opsx-verify-deep` 独立于默认 verify 地对 OpenSpec change 做深度验证 (verify2)。再验证报告中还带有 `### 失敗の型` 一节：只列本次确认成立的上一轮 CRITICAL（名称、阶段、一句避免方法、上次报告 ID，以 ` | ` 分隔；没有则写 `なし`），普通模式报告没有这一节；这样的报告成功保存后会据此更新项目的失败模式库（见 OpenSpec）。
  - `sprt-opsx-review-change` 在 `/opsx-apply` 开始前评审 OpenSpec change，并就可否开始实现返回 YES/NO。评审正常结束后，spirits 会在该 change 的目录写入 `review.html`(仅交互终端，且仅当技能调用的第一个参数点名了 change)：页面顶部显示当前的 `intent.md` 全文并链接到 `intent.html`，把每个需要用户判断的问题以单选按钮呈现(附“自己的方案”自由输入)，列出机械性的 R-n 条目，并按所选答案生成一条以 `/skill:openspec-update-change <change>` 开头、可复制的修订指令。下次评审会覆盖同名文件。若 intent 页面的监听已在运行，该页面经 `/<change>/review.html` 提供，此时写入通知才带 URL；否则只报路径。
- 内置技能需要显式启动，例如 `/skill:sprt-architecture-guards`。大多数内置技能带有 `disable-model-invocation: true`，模型不会自动选择；`sprt-opsx-review-change` 是例外，模型可以自动选择。
- 如果 `<agentDir>/skills/<名称>/` 中存在同名用户技能，则始终优先使用用户版本。pi 采用用户版本并显示冲突警告，内置副本会被跳过。
- 使用 `SPIRITS_BUNDLED_SKILLS=0` 可禁用全部内置技能(未设置或其他值表示启用)。禁用时既不写入也不提供技能路径。
- 更新 spirits 后，要获取新的内置内容需要重新启动 spirits。内置内容嵌在运行中的二进制文件里，因此 `/reload` 只会重新写入当前运行版本的目录树。旧版本目录只有在 7 天以上未被使用时，才会在写入时被删除。
- `bundled-skills/` 由 spirits 管理。请勿编辑其中的文件；自己的技能请放在 `<agentDir>/skills/`。

## OpenSpec

spirits 不随带 OpenSpec。它读取机器上已有的东西，并在用户同意后把独立 CLI 放在自己旁边。

- **安装**：`spirits openspec install` 下载固定的独立压缩包、校验 SHA256 并放置 `~/.spirits/bin/openspec`。安装器只在末尾问这一次，且仅当有控制终端并且已放置的启动器带有该子命令。`spirits openspec <其他>` 打印用法行且不运行任何东西。
- **检测**：每个 spirits 进程运行一次 `openspec --version`。CLI 缺失、运行失败、版本读不出、低于 2.1.0，都算未安装。
- **供给**：OpenSpec 已安装时，步骤启动子（`/opsx-propose`、`/opsx-apply` 等）作为提示模板写入 `<agentDir>/bundled-prompts/<套件>/`。只出现本会话加载过对应 `openspec-*` 技能的步骤。项目的 `.pi/prompts` 不写任何东西，已被现有提示占用的名字会被跳过。
- **项目初始化**：没有 `openspec/` 根的目录里，首次交互启动会问一次是否运行 `openspec init --scope global --tools pi`。已有 `openspec/` 根的目录不动：`init` 和 `update` 在那里协调生成文件，所以什么都不运行、不问。若这样的项目没有供给 `/opsx-*` 启动子，请自己放置步骤技能 — 每个步骤一份 `SKILL.md`，放在 `<agentDir>/skills/<名>/` 或其他代理产品共读的 `~/.agents/skills/` — 然后运行 `/reload`；你自己的设置与生成文件保持原地（写到 `~/.agents/skills` 会被机器上其他产品读到）。拒绝和未应答的对话框按目录记录，问题不再回来。凡无法确认现有文件不变的地方 — 项目里生成的 `opsx-*` 提示或命令文件、共享或代理专属技能目录里 OpenSpec 形状的技能、读不到的目录 — spirits 不运行它而是给出上述步骤。init 之后运行 `/reload` 接管写入内容。
- **关闭**：`SPIRITS_OPENSPEC=0` 停止检测、提示供给和设置问题。其他值保持启用。
- **遥测**：spirits 自己运行的三条 `openspec` 命令（版本检测、根列表、被同意的 `init`）以 `OPENSPEC_TELEMETRY=0` 运行。由其他层启动的命令，如经宿主 `exec` 的变更名补全，不在此规则内。既不改变 spirits 自身的环境，也不改 OpenSpec 的用户设置。
- **参数变化 (breaking)**：开头的 `openspec` 现在是启动器自己的子命令。要把那个词交给主机，用分隔符：`spirits -- openspec ...`。
- **失败模式**：项目可持有 `openspec/failure-patterns.md`，每个模式一行、五个以 ` | ` 分隔的字段——名称、阶段 (propose / review / apply)、一句避免方法、产生它的 change 名、最后出现日期；读不懂的行被跳过而不影响其余行。再验证报告成功保存后，spirits 在 run 完成边界从报告的 `### 失敗の型` 实际节更新它：新名称获得一行，同名行只移动 change 集合与日期，其余行原样不动。技能与模型都不写这个文件，更新失败只是一行提示，绝不损失已存的报告或判定。运行 `opsx-propose`、`sprt-opsx-review-change`、`opsx-apply` 步骤时，系统提示带有按该阶段的选择（最近日期十条，其中至多五条按次数）连同名称、避免方法与三条注意；`/spirits-apply` 的块则把同一选择以英文标题 `Failure patterns` 放进固定部分。深验证只收到全部行的名称清单，用于沿用已有模式名。没有该文件时所有提示保持原样，也没有任何设置项。

## 验证报告

`/opsx-verify` 和 `/skill:sprt-opsx-verify-deep` 把最终报告留在磁盘上作为归档决定的证据。报告**先保存**：模型只经 `spirits_verify_report_save` 交出正文（在该会话开启的整个**验证**期间可见，而不只在步骤打开期间），目的地与文件名由 spirits 决定，屏幕显示的就是已保存的正文本身 — 不要求模型重新输出。以有答案但未保存结束的深验证由 spirits 自己在 **`agent_end`** 保存；宣布目的地的则是结束 run 的边界（`agent_before_settle`，用户停止的 run 为 `agent_settled(aborted)`）。该层在 [`docs/architecture/convention-registry.md`](docs/architecture/convention-registry.md) 注册为 `spirits:verify`。判定规则、严重度与可归档条件不变。

- 目的地是**被该验证钉住**的 change。显式名称只按精确匹配。省略时：单个活动 change 无需确认自动选中并显示一次（`spirits: verifying "<name>" (auto-selected: …)`；print/json 走 stderr）；多个活动 change 时什么都不选，在正文开始前显示候选，直到精确回答才钉住。目标绝不从对话推断。未钉住的保存先拒绝、模型不能指向别的 change。步骤打开期间系统提示包含命名目的地的节；这是给模型的指示不是硬停。
- 文件名按验证类型顺序编号 — `verify1.md`、… 与 `d-verify1.md`、…（现有最大号 + 1，不填洞）。已有报告不被覆盖，保存的文件要么完整要么不存在。**同时选到同一号码的两个保存都保住文件**：名字用排他 `link` 占取，输者*越过所有输掉的号*重新编号（单个目录 8 个并发写实测）；超过重试上限带理由拒绝且不动已有文件。
- 显示按模式分：保存成功的 run 在结束时以不进入模型上下文的独立块显示报告——深度验证（`d-verify<N>.md`）折叠时显示从正文机械提取的要点、展开操作 (Ctrl+O) 显示已保存文件全文（创建时已展开则一开始即全文）；默认验证（`verify<N>.md`）始终显示全文；正文缺少判定节或指摘节时任何系列都显示全文。正常结束的评审 run 还在最终回答之后显示一次要点块（总评、判断问题与全部选项、每条指出一行；即使未写 `review.html` 也显示，但仅限于回答同时含有总评与指摘节）。RPC / JSON 在 `tool_execution_end` 携带正文与目的地路径。print 只保存、stdout 无显示承诺。失败的保存显示原因与未保存正文、绝不报已保存（print/json 同样文本另走 stderr）；失败的正文在该验证内对该模型自己的保存关闭（关闭步骤不解除），但不丢弃 — run 结束时由 spirits 归档为深验证的报告（默认 `/opsx-verify` 仍留给模型自己保存）。写失败只花费同一正文的一次重试。
- 磁盘上没有报告的结束不算完成：深验证自己写，正文是被拒的正文或只有最终答案（无日期/判定行/备注），目的地与编号跟随钉住和深系列。怎么结束按 host 自己的判定（由最后一条助手消息 `stopReason` 构成的 `outcome` 传给 `agent_before_settle`；`agent_settled` 只有 `aborted` 布尔）：用户停止只走到 `agent_settled(aborted)`，通知为被中断；重试耗尽的 run 确实 settle，其通知说**未完成**且文件只含达到的答案。默认 `/opsx-verify` 不强制保存（未保存的只被要求保存一次；尝试失败即消耗义务）。容纳不了报告的 change（只读树、磁盘满）也不丢报告：进入 `~/.spirits/agent/verify-reports/<change>/`，每个 change 一个目录、编号从 1 起；两处都写不进时说明不在盘上及原因，不假装成功。
- **未完成的深 run 把自己标记为等待继续**，覆盖 Ctrl-C 重试耗尽的路径；同一窗口内接下来结束的 run（不开始新流程的“继续”）的答案被归档为下一个号并摘标记。**标记写入会话、能过 `/reload`**：reason=`reload` 的 `session_start` 由回到对话的 runtime 取回，先恢复保存工具和钉住目标，再在对继续输入的一侧说仍在等待；无法承接时宣告丢失而非沉默。接受的代价：标记还在时无关的问题也会被保存成报告。窗口随开始另一流程的输入、会话开始或分支移动而消失；模型自己保存的报告绝不二次写入。
- **界限是进程不是边界**：在 `agent_end` 写入使得刚答完就死的进程也保得住报告（实测）。写进行中落下的杀进程什么都不剩（仍是要么完整要么没有）；写与边界之间死掉则文件在无通知；`agent_end` 之前没有可归档的答案。
- 验证的开闭跟随**起始输入**而不是步骤：以 `/opsx-verify …` 或 `/skill:sprt-opsx-verify-deep …` 开始，随开始另一个流程的输入、会话开始或分支移动结束。没有打开的验证时工具不可用（先拒绝：`no verification is open in this session; …`）。步骤结束夺走*目的地*的活动性而不是保存：在步骤结束前钉住的目的地保留，稍后的 run 里保存仍进入该系列下一个号。从未钉住的验证结束时说明一次报告不在盘上、带名重开 (`/opsx-verify <change>`、`/skill:sprt-opsx-verify-deep <change>`) 才有。
- print/json 用同一工具和规则，未保存通知走 stderr。执行只用 host 扩展 API，不依赖 OpenSpec 生成的提示文件；没有该工具的宿主回退到纯输出。

## 模型分流

OpenSpec 工作流中只有两个步骤需要更强的模型：评审变更的 `sprt-opsx-review-change` 和深度验证的 `sprt-opsx-verify-deep`。与其手动切换模型再忘记切回，不如选择一个模型，由 spirits 按请求分流。

- 用 `/model spirits/auto` 选择分流模型。默认模型设置、`--model` 和 `/model` 的行为都不变；直接选择物理模型的会话不会被分流。
- 选择 `spirits/auto` 时，host 在系统提示里的 model 节原本写的是虚拟选择(`Auto`)而不是实际应答的模型。spirits 只覆盖这一个节，按 host 原有的句式写成该 run 起步路由到的物理模型；它在 run 开始时确定一次，不跟随 run 中途的角色变化。直接选择物理模型的会话、以及解析不出应答模型的 run，保留 host 自己的节。
- strong 的目标写在 role 设置文件里。默认写入目标是 **project** 文件 `<cwd>/.spirits/settings.json`（会话的工作目录；不向 git root 或上级查找）；在命令前加 `global`，或在列表的 `save to` 行选 user，则写 **user** 文件 `~/.spirits/agent/settings.json`：

  ```json
  { "models": { "strong": "anthropic/claude-opus-4-7" } }
  ```

  只写模型 ID(`"claude-opus-4-7"`)时，用当时的默认 provider 解析。但 `models.strong` 请写成 `provider/id`：在 Pi 里保存默认模型（`/model` 列表里按 Ctrl+S）可能把默认 provider 改成 `spirits`，那样省掉 provider 的 strong 就解析不出来了。`models` 是 spirits 的键，pi 保存其他设置时会保留它。
- **project 文件只在被批准之后参与解析。** 内容在终端上关闭 `/spirits-role` 列表时、或用 `/model`（或循环键）选 `spirits/auto` 时被批准 — 那两个你索要该文件所供给解析的时刻。批准以工作目录 + 内容 sha256 的对保存在 `~/.spirits/agent/role-approvals.json`，持续到内容改变：只改格式的编辑（重排键）也撤销它，改回原内容不恢复。在此之前 project 的 `models.*` 不参与解析，每一行和 `status` 都这么说。未批准的 project 设置也不从 `.pi/settings.json` 读：**`.pi` 的 `models.*` 从不被读取**，无论 project 是否受信任；不迁移也不删除。
- role 设置逐键解析：先看已批准 project 文件的值，其次 user 文件，再其次 Pi 默认（或未设）。`/spirits-role status` 点名每个生效值的来源（project / user / Pi default / 最近一次成功响应）、写入目标与批准状态。Pi 自己的键（`defaultProvider` / `defaultModel`、compaction）留在 Pi 放置的地方。
- propose、apply、verify、archive 走 normal，路由到默认 provider 与默认模型。默认无法解析时改用最近一次成功响应的模型，并提示一次。运行 `sprt-opsx-review-change` 或 `sprt-opsx-verify-deep` 期间的请求走 strong，run settle 后回到**当前锁定的角色**(Escape 中断或出错也会回到)。
- 用 `/spirits-role <normal|strong>` 锁定角色：锁定在后续输入中持续生效，锁定另一个角色时切换。`/reload` 和重新打开都会读回会话自己的 role 记录，所以本会话锁定的角色会跨过它们保留；`models.role` 只是没有记录锁定的会话的默认，先读已批准 project 文件的值，再读 user 文件。选择物理模型期间不分流，徽章显示 `[off]`（`/spirits-role status` 会点名导致 off 的模型）；锁定从切回 `spirits/auto` 之后的请求开始生效。要选中那个模型用的是 host 自己的操作：model selector（`/model`；会话被限定在自己的模型列表里时，得先把选择范围切到全部模型），或者 `/scoped-models`。`/spirits-role status` 会说出你这个会话能执行的那一个；分流用模型在这个会话从未注册、没有可执行的步骤时，它给出的是这个理由。
- 设置列表（`/spirits-role` 不带参数）以 `role lock` 开头，接着是两个角色的 model 和 thinking，然后是各个步骤，以 `save to` 行结束。设置前面没有操作行也没有空分隔：每一行都是一项设置，Enter 打开它的候选。普通的编辑在确认的那一刻写进 **`save to` 行所指的写入目标** — 默认是 project 的 `.spirits/settings.json`，在那里选了 user 之后是 user 的全局文件 — 此外什么都不写；不写会话记录。`save to` 行本身不写任何设置、不动锁、不结束步骤，重开列表重新从 project 开始。`role lock` 行在会话侧是例外：它改变会话的锁、把 `spirits_role` 记进会话，并把 `models.role` 写进写入目标。关闭列表即批准当时 project 文件的内容（含编辑，失败的编辑除外，没有额外询问），所以下一次解析读你刚看过的东西。列表只在确实有写入到达设置文件时于关闭重载一次：只看过的列表和文件没接受的编辑不花重载。该重载让写入在 Pi 自己的键上生效；`models.*` 每次解析都从文件读，所以两个文件的手动编辑不靠它也到达徽章与分流。宿主拒绝这次重载时，通知说明设置已落地而重载未完成。文件拒绝某项编辑时列表保持打开并把原因留在那一行；解析后路径（追 symlink）离开工作目录的 project 写入也带理由被拒绝。设置行显示其生效值的来源与 project 的批准状态。
- 默认值属于 Pi，不属于 spirits。要保存**默认模型**，运行不带参数的 `/model`，选中候选项，然后按 Ctrl+S（`app.models.save`）；列表下方的提示会写成 `set as default`。
- **默认 thinking 级别**单独保存：在 `/thinking` 的选择界面按 Ctrl+S（`app.thinking.save`）。保存模型不会改 thinking 的默认值，保存 thinking 级别也不会改模型。
- 在把 `spirits/auto` 存为默认之前，设好一个新会话能解析的 `models.normal` — 例如 `/spirits-role normal model <provider/id>`，它立即写入 project 文件（未批准就先批准 project，或用 `global` 写 user 文件）。想让新会话不经分流就能应答，就把物理模型留在 `defaultProvider` / `defaultModel`。
- 交互终端之外没有可按的界面：持久化靠直接编辑 `settings.json`，会话启动时用的模型靠 `--model`。`--model` 只改变选择、不写文件，而 `defaultProvider` / `defaultModel` 只在启动时读取。要核对请看那个文件，或者在会读取该设置的会话里看 `/spirits-role status`。
- 没有 `models.strong` 时静默保持 normal。已配置但不可用的目标(ID 不存在、provider 没有凭据)会回退到 normal，并在同一个 run 内只提示一次。
- 徽章显示**下一个请求**将运行的角色，不是最近一次请求的记录。重画的时机是它背后的状态可能改变的那一刻：会话开始、你发送输入、在分支之间移动、锁定角色、一个 run 落幕时，以及主机的模型或 thinking 级别选择改变时。状态有 `[normal]` 和 `[strong]`，能解析到级别时紧随其后（`[strong high]`），选择物理模型期间是 `[off]`，分流生效但没有任何模型可解析时是 `[!]`。
- 角色旁边，在另一个 status key 上，页脚用不带 provider 的模型 ID 写出将会应答的物理模型，超过 24 字符时截成前 23 字符加 `…`（`abcdefghijklmnopqrstuvw…`）。分流无效或没有可应答的模型时这里什么都不写，因为主机自己的统计行已经写出了会话所在的模型。
- 跨 run 延续的步骤，在你重新打开当时正处于该步骤的会话时（`--resume`、fork，或者从分支末尾开始）会回来，徽章也由它绘制，所以重开后的第一个输入就按该步骤定下的角色运行。`models.*` 在每次解析都从文件读，所以任一个 role 设置文件的手动编辑都在下一次绘制到达徽章与分流；Pi 自己的键（`defaultProvider` / `defaultModel`）的手动编辑仍需 `/reload`，因为 Pi 只在加载时读它们一次。
- 用 `/spirits-role <normal|strong>` 锁定角色，用 `/spirits-role status` 看全貌：显示分流状态、锁、写入目标与 project 批准状态、进行中的步骤、最近一次请求，以及各自的 normal / strong 解析结果。
- **BREAKING**（自 project 级 role 设置引入）：`/spirits-role` 与列表的默认写入目标从 user 全局设置改为 project 的 `.spirits/settings.json`，且不再读取 `.pi/settings.json` 的 `models.*`。旧的用户设置继续作为 user 层生效；不迁移也不删除。project 文件在被批准（关闭列表，或选 `spirits/auto`）之前不参与解析。回滚到更旧的 release 时 project 文件完全不被读取：在回滚之前、新版还在运行时用 `/spirits-role global ...` 重新保存 — 旧版用不了 `global`，那时的恢复是手动把键复制进 `~/.spirits/agent/settings.json`。

## 已知限制

- 在 `await` 之后开始的同步循环无法中断：timeout 不会触发，整个进程会失去响应（需要重启）。
- 仅支持 Linux x86_64。
- role 徽章画在扩展的 status 行上，因此与主机的模型显示不在同一行，也不共享其显示位置与是否清除。role 命令是 `/spirits-role ...`；主机的 `/model` 没有 role 参数。
- 在选择物理模型的会话里启动一个期待角色的步骤时会先询问：询问会说清这个角色现在不会被使用，并给出重新启用分流的做法，等待 10 秒。倒计时结束或者选择继续，输入就会发送；选择停止或者按 Escape，输入不发送，步骤回到该输入之前的状态。询问只出现在交互式终端，由扩展发出的输入不会触发，所以脚本驱动的会话不会被拦下。
- 主机的模型列表把分流用模型显示为 `spirits  auto`（`--list-models` 里它的 context window 是 0，因为按请求解析）。
- 主机的命令里只有它自己的 `update` 无法通过 `spirits` 运行：`spirits update <其他参数>` 会被拒绝，并给出不带扩展参数的、用套件自带 Bun 和 npm 入口点的直接执行命令。`spirits -- update ...` 是带扩展包的启动，而主机只在自身第一个参数是命令时才 dispatch。其他命令（`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`）按你输入的样子运行，这类启动不带扩展包，普通 `spirits install <source>` 的全局注册位置默认是 `~/.spirits/agent`（除非另外指定 agent 目录）。
- 没有自动更新。升级用 `spirits update` 或重新运行安装器。
- 首次启动需要网络：把固定的 Pi npm 依赖树（`pi-node-modules.tar.gz`）、自带的 Bun（`bun.tgz`）与 spirits 扩展包下载到 `~/.spirits/managed-pi`。套件除了展开的树还保留两个 tarball，因此比展开后的树更大；各版本的大小记录在 `docs/spirits-host-upgrade.md`。之后在本地校验已安装的套件，损坏时用 `spirits managed-pi repair` 重建。`PI_OFFLINE=1` 作用于 `spirits update`，不作用于 managed 套件。
- `rlm` 同步等待子代理完成。未指定或 `parallel: false` 时串行；`parallel: true` 在同一个 REPL 中最多同时运行 4 个只读子代理（第 5 个起等待空位），子代理工具调用上限为 100 次（第 101 次中止）。延迟回收结果的异步 fan-out 已在 M5 门禁判定为 No-Go（见 docs/decisions/m5-gate.md）。
- 单次 `rlm` 的子运行时长默认为 10 分钟；在 agent 目录的 `settings.json` 中写 `rlm.timeoutMinutes`（正整数，单位为分钟）可更改上限，未设置或无效值保持默认。
- 配置、会话与认证位于 `~/.spirits/agent/`（若设置了 `SPIRITS_CODING_AGENT_DIR` 则以该变量为准）。外部扩展放在 `~/.spirits/agent/extensions/`。
- **BREAKING**：不再读取旧的 `PI_CODING_AGENT_DIR`。默认路径 `~/.spirits/agent/` 不变，现有数据可继续使用。
- **BREAKING**：安装后的启动器和主机不再读取启动目录中的 `.env`、`.env.local`、`.env.<NODE_ENV>` 或项目的 `bunfig.toml` preload。请在 shell 中用 `export` 设置 API 密钥等环境变量，或在启动命令前指定。
- install 遥测与 Pi 名义的 provider 请求头默认关闭。无法通过 `settings.json` 开启；请使用 `PI_TELEMETRY=1` 显式启用。

## 安全

模型生成的代码以与 spirits 进程相同的操作系统用户权限运行。vm 上下文和 `node:vm` 不是安全边界。对于不受信任的仓库或自动化场景，请遵循 Pi 的容器化指南，在隔离环境中运行。`use()` 的远程导入默认被拒绝。

## 开发

源码运行需要 Bun >= 1.4.0（建议 1.5.0 或更高）；安装后的启动器使用已验证套件的 Bun。Node.js 只用于 lockfile 门禁和少量脚本。

```sh
git clone https://github.com/betiz0/spirits.git
cd spirits
bun install --frozen-lockfile   # 一个 workspace，一个 bun.lock
bun run check                   # biome + scripts 的 tsc + packages/spirits 的 tsc，不改写文件
bun run check:fast              # 快速本地类型检查（Bun >= 1.5.0）；check 仍是正本
bun run fix                     # 会改写文件的版本
bun run test:fast               # 快速循环（不含集成测试）
bun run test:all                # 全部测试（集成测试在单独进程中并行）
```

运行开发构建：

```sh
# 在仓库根目录
bun packages/spirits/bin/spirits.ts
```

源码运行不会获取任何东西，因此需要先有 managed 套件：

```sh
bun packages/spirits/bin/spirits.ts managed-pi install
# 或者指向本地构建的两个产物
SPIRITS_MANAGED_PI_MANIFEST_URL=http://host/manifest.json bun packages/spirits/bin/spirits.ts -- --version
```

主机类型取自被钉住的 `@earendil-works/pi-coding-agent` 与 `@earendil-works/pi-tui` devDependencies，所以 `tsc` 是针对主机自带的声明检查扩展。构建启动器不需要 Pi 源码：先运行 `bun scripts/build-managed-pi-inputs.ts --version <version> --out dist`，再运行 `bun scripts/build-binaries.ts --version <version> --inputs dist`。普通启动器是 shell 加 JS，只有迁移 Bootstrap 会被编译。`build-managed-pi-inputs.ts` 还接受 `--cache-dir <dir>`（或 `--cache-dir=<dir>`），从你控制的本地目录复用已验证的 Pi npm 树和 Bun tarball；它必须与 `--out` 分离，其元数据不会写入发行物。

设置 `SPIRITS_DEV=1` 可将每个单元格的 description、耗时和结果类型输出到 stderr。

## 文档

- 总体设计：[`docs/spirits-design.md`](docs/spirits-design.md)
- 启动路径与 managed 套件：[`docs/spirits-default-launch.md`](docs/spirits-default-launch.md)、[`docs/spirits-managed-pi.md`](docs/spirits-managed-pi.md)
- 主机版本升级与回滚：[`docs/spirits-host-upgrade.md`](docs/spirits-host-upgrade.md)
- 各阶段设计:[`docs/spirits-m1-repl.md`](docs/spirits-m1-repl.md)、[`docs/spirits-m2-distribution.md`](docs/spirits-m2-distribution.md)、[`docs/spirits-m3-rlm.md`](docs/spirits-m3-rlm.md)、[`docs/spirits-m4-harness.md`](docs/spirits-m4-harness.md)、[`docs/spirits-m5-phase2.md`](docs/spirits-m5-phase2.md)
- 包详情：[`packages/spirits/README.md`](packages/spirits/README.md)
- 主机 Pi：[pi.dev](https://pi.dev)、[earendil-works/pi](https://github.com/earendil-works/pi)

## 许可证

MIT。上游 Pi 的版权声明保留在 [`LICENSE`](LICENSE) 中；该文件也记录了 spirits 是运行在 Pi 之上的独立作品，而非其源码的衍生作品。Prime Agent 仅作为架构参考，未复制其代码。

## 致谢

- [Pi](https://github.com/earendil-works/pi)，作者 Mario Zechner 及贡献者 — 上游代理运行框架。
- [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent)，由 Prime Intellect 开发 — RLM 式执行模型的参考架构。
