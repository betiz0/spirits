# Managed Pi compatibility result

- Mode: official
- Label: official
- Runner completed: false (every recorded item was processed; false when any item stayed not-run. It says nothing about whether the observations passed.)
- Compatibility met: true (official mode only, and every required observation is confirmed. A required item that is limited, unavailable, not-run, or failed keeps it false; a fixture run is always false, and so is a run on a substituted host, which is never the fixed official artifact. It does not certify migration or deleting the fork: the base spec keeps the existing agent dir write-back and persistent settings write unproven, and those stay outside the required list. It also says nothing about whether role, /clear, or /model is available: the matrix item is confirmed as soon as any purpose is observed, so read its observed purpose count instead.)
- Results: confirmed=46 limited=0 unavailable=0 not-run=3 failed=0
- Note: `rlm child abort` is confirmed conditionally: the product appends `rlm_usage` after the parent turn ends, so the record is readable in the read taken after the child stops, never at `agent_settled`.
- Note: `role/clear/model matrix` is confirmed when any purpose was observed on the dedicated Pi; the observed purpose count is printed next to it, and `compatibilityMet` does not follow from it. This run observed 11 of 13 purposes.
- Existing agent dir untouched: true
- Runner version: 26a538904332d96b5320ec5d9375f135d1e50b53 (diff sha256 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855, 0 untracked, clean=true)
- Measured bundle commit: 26a538904332d96b5320ec5d9375f135d1e50b53

## Required observations not confirmed

- none

## Outside the required list, not confirmed

- [not-run] existing agent dir write-back compatibility: no observation proves a dedicated-Pi write landing in an existing agent dir; the dedicated Pi write path is a separate item
- [not-run] settings write compatibility: the Pi extension API does not expose a persistent settings write; Node file writes are not a substitute
- [not-run] direct execute probe is auxiliary: the direct execute probe needs another extension's tool definition; Pi hands every extension its own API object, so no definition is reachable; tsrepl was observed in the tool inventory

## Items

- [confirmed] role/clear/model matrix is internally consistent: 13 purpose rows, every row derived from a purpose definition
- [confirmed] tsrepl simple cell: local probe cell returned 2 (probe bypasses Pi hooks)
- [confirmed] fake provider reaches tsrepl: local fake provider transport only; not real-provider compatibility
- [confirmed] compatibility matrix validation: every row is derived from a purpose definition
- [confirmed] official artifact and bundle verified: artifact and bundle digests matched the manifest before any launch (9d3ab63c88f9, bundle 8feaed8ad68e); every spawn re-checks the executable
- [confirmed] managed extension load: session started and tsrepl is registered
- [confirmed] agent dir precedence: agent dir and identity are pinned
- [confirmed] help touches only the isolated home: help only touched the isolated home
- [confirmed] api key and proxy survive: API key and proxy survived the managed environment
- [confirmed] package dir decoy does not change identity: the decoy package dir did not change the version
- [confirmed] bundled SKILL.md is raw markdown: written SKILL.md is raw markdown
- [confirmed] host version: host version matches the artifact
- [confirmed] startup art colours resolve distinctly: 2 theme(s) give the 4 art tokens distinct colours (dark: border=okhsl(231 57% 65%) accent=okhsl(295 50% 67%) dim=okhsl(229 8% 56%) muted=okhsl(229 6% 67%) | light: border=okhsl(231 67% 55%) accent=okhsl(295 60% 46%) dim=okhsl(229 7% 59%) muted=okhsl(229 8% 47%))
- [confirmed] managed tsrepl simple cell: cell returned 2 through the normal model-to-tool path
- [confirmed] managed tsrepl Bun.Transpiler cell: cell returned 2 through the normal model-to-tool path
- [confirmed] managed tsrepl node:vm cell: cell returned 3 through the normal model-to-tool path
- [confirmed] cell failure is not reported as a load failure: cell failure is separate from extension load
- [confirmed] tsrepl cell child survives an escaped failure: an escaped spawn failure stayed inside the cell process and the next cell succeeded (crash records in /tmp/spirits-managed-compat-wiqyuf/managed-pi/agent/crashes.json: 0 before, 0 after)
- [confirmed] tsrepl cell cut short by timeout loses its state: the unstoppable cell was cut short with its state lost, and the next cell ran in a new child (245835 then 245850)
- [confirmed] no orphan cell child when the host is killed: the cell child 245892 was gone 7ms after the host died
- [confirmed] cell child ignores the project .env and preload: the cell read neither the project .env nor its preload
- [confirmed] tsrepl cell child observations: recorded the child's first answer time, RSS, and embedded body size
- [confirmed] data read compatibility: read 3 settings keys and 2 session entries through the dedicated Pi
- [confirmed] auth read compatibility: the dedicated Pi resolved the credential copied into the isolated agent dir (source: stored)
- [confirmed] external extension read compatibility: the extension copied into the agent dir registered /compat-redacted-command
- [confirmed] dedicated Pi write path: session, model, and thinking level were written and read back through the dedicated Pi
- [not-run] existing agent dir write-back compatibility: no observation proves a dedicated-Pi write landing in an existing agent dir; the dedicated Pi write path is a separate item
- [not-run] settings write compatibility: the Pi extension API does not expose a persistent settings write; Node file writes are not a substitute
- [confirmed] model tool call reaches tsrepl: tsrepl ran through the normal model-to-tool path
- [not-run] direct execute probe is auxiliary: the direct execute probe needs another extension's tool definition; Pi hands every extension its own API object, so no definition is reachable; tsrepl was observed in the tool inventory
- [confirmed] no real credentials are read: only the fake bearer token was sent
- [confirmed] system prompt keeps pi defaults and spirits additions: pi's tools and rules survived, 2 declared tool prompt(s) reached the prompt, and the spirits section is present (6721 characters)
- [confirmed] rlm child abort: the aborted child recorded rlm_usage only after the child stopped; conditional on reading after the parent turn ends, because the product appends rlm_usage once the aborted tool call unwinds (abort sent=true, abort accepted=true, child seen=true, cell aborted=true, child stopped=true, usage at settle=0, usage after stop=1)
- [confirmed] rlm child creation: child session was created
- [confirmed] rlm child answer: child returned a final answer
- [confirmed] rlm child usage: rlm_usage was recorded by the child
- [confirmed] rlm physical model child: physical-model child completed with a final answer and usage
- [confirmed] rlm child model comes from the answering response: the host recorded compat-fake/fake-model (stop) on the entry, and the child of that session asked the provider for it
- [confirmed] rlm auto parent: the auto parent handed the child fake-model, which answered and recorded rlm_usage
- [confirmed] clear boundary automatic compaction: the compaction after the boundary came from the extension hook with the clear note in 0 summarization request(s), and the following request carried compat-clear-auto-after-1797407098225 without compat-clear-auto-before-1797407098225
- [confirmed] clear boundary manual compaction: a compaction with cleared conversation in its span was taken over with the clear note in 0 summarization requests, and a clean span kept pi's own summary in 2 request(s)
- [confirmed] clear boundary fork: the fork created e38ba2.jsonl and its request carried the conversation kept after the boundary without compat-clear-fork-before-1797407109003
- [confirmed] clear boundary tree move: moving the leaf to before the boundary brought compat-clear-tree-before-1797407114670 back into the request, which is the documented drop-off
- [confirmed] clear boundary resume: the resumed session ession.jsonl kept the boundary and sent no compat-clear-resume-before-1797407120300
- [confirmed] fit gate ahead compaction summarizes on the previous model: the ahead compaction summarized 2 time(s) on fake-strong, and fake-small answered the transition
- [confirmed] fit gate compacts once per transition turn: one compaction entry and one conversation request for the transition turn
- [confirmed] fit gate refuses a conversation that stays over the small window: both refusals notified with 0 conversation requests and 0 runs; 1 compaction entry across the interval proves the second input had nothing left to compact
- [confirmed] role/clear/model matrix: confirmed here means observed on the dedicated Pi, including 0 purpose(s) observed as unavailable; 11 of 13 purposes observed, rows derive from those observations
- [confirmed] existing agent dir untouched: the seeded existing agent dir kept its content and modification times across every launch

## Required observations

- managed extension load: confirmed
- agent dir precedence: confirmed
- package dir decoy does not change identity: confirmed
- help touches only the isolated home: confirmed
- api key and proxy survive: confirmed
- bundled SKILL.md is raw markdown: confirmed
- host version: confirmed
- official artifact and bundle verified: confirmed
- startup art colours resolve distinctly: confirmed
- system prompt keeps pi defaults and spirits additions: confirmed
- rlm child model comes from the answering response: confirmed
- managed tsrepl simple cell: confirmed
- managed tsrepl Bun.Transpiler cell: confirmed
- managed tsrepl node:vm cell: confirmed
- cell failure is not reported as a load failure: confirmed
- model tool call reaches tsrepl: confirmed
- no real credentials are read: confirmed
- rlm physical model child: confirmed
- rlm child usage: confirmed
- rlm child abort: confirmed
- data read compatibility: confirmed
- dedicated Pi write path: confirmed
- role/clear/model matrix: confirmed
- clear boundary automatic compaction: confirmed
- clear boundary manual compaction: confirmed
- clear boundary fork: confirmed
- clear boundary tree move: confirmed
- clear boundary resume: confirmed
- fit gate ahead compaction summarizes on the previous model: confirmed
- fit gate refuses a conversation that stays over the small window: confirmed
- fit gate compacts once per transition turn: confirmed
- existing agent dir untouched: confirmed
