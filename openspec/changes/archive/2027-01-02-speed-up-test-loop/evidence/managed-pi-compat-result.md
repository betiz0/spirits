# Managed Pi compatibility result

- Mode: official
- Label: official
- Runner completed: false (every recorded item was processed; false when any item stayed not-run. It says nothing about whether the observations passed.)
- Compatibility met: true (official mode only, and every required observation is confirmed. A required item that is limited, unavailable, not-run, or failed keeps it false; a fixture run is always false, and so is a run on a substituted host, which is never the fixed official artifact. It does not certify migration or deleting the fork: the base spec keeps the existing agent dir write-back and persistent settings write unproven, and those stay outside the required list. It also says nothing about whether role, /clear, or /model is available: the matrix item is confirmed as soon as any purpose is observed, so read its observed purpose count instead.)
- Results: confirmed=46 limited=0 unavailable=0 not-run=3 failed=0
- Note: `rlm child abort` is confirmed conditionally: the product appends `rlm_usage` after the parent turn ends, so the record is readable in the read taken after the child stops, never at `agent_settled`.
- Note: `role/clear/model matrix` is confirmed when any purpose was observed on the dedicated Pi; the observed purpose count is printed next to it, and `compatibilityMet` does not follow from it. This run observed 11 of 13 purposes.
- Existing agent dir untouched: true
- Runner version: 2acaf2c80afbaaf48dc92a4b293654cf86359287 (diff sha256 a317d6552d835104c0355863f0969378d58222ab445861376d970f1cab87938e, 4 untracked, clean=false)
- Measured bundle commit: 2acaf2c80afbaaf48dc92a4b293654cf86359287

## Required observations not confirmed

- none

## Outside the required list, not confirmed

- [not-run] existing agent dir write-back compatibility: no observation proves a dedicated-Pi write landing in an existing agent dir; the dedicated Pi write path is a separate item
- [not-run] settings write compatibility: the Pi extension API does not expose a persistent settings write; Node file writes are not a substitute
- [not-run] direct execute probe is auxiliary: the direct execute probe needs another extension's tool definition; Pi hands every extension its own API object, so no definition is reachable; tsrepl was observed in the tool inventory

## Items

- [confirmed] role/clear/model matrix is internally consistent: 13 purpose rows, every row derived from a purpose definition (0 ms)
- [confirmed] tsrepl simple cell: local probe cell returned 2 (probe bypasses Pi hooks) (27 ms)
- [confirmed] fake provider reaches tsrepl: local fake provider transport only; not real-provider compatibility (7 ms)
- [confirmed] compatibility matrix validation: every row is derived from a purpose definition (0 ms)
- [confirmed] official artifact and bundle verified: artifact and bundle digests matched the manifest before any launch (f26b19f37144, bundle 740f93c0a855); every spawn re-checks the executable (0 ms)
- [confirmed] managed extension load: session started and tsrepl is registered (0 ms)
- [confirmed] agent dir precedence: agent dir and identity are pinned (0 ms)
- [confirmed] help touches only the isolated home: help only touched the isolated home (265 ms)
- [confirmed] api key and proxy survive: API key and proxy survived the managed environment (0 ms)
- [confirmed] package dir decoy does not change identity: the decoy package dir did not change the version (214 ms)
- [confirmed] bundled SKILL.md is raw markdown: written SKILL.md is raw markdown (0 ms)
- [confirmed] host version: host version matches the artifact (0 ms)
- [confirmed] startup art colours resolve distinctly: 2 theme(s) give the 4 art tokens distinct colours (dark: border=okhsl(231 57% 65%) accent=okhsl(295 50% 67%) dim=okhsl(229 8% 56%) muted=okhsl(229 6% 67%) | light: border=okhsl(231 67% 55%) accent=okhsl(295 60% 46%) dim=okhsl(229 7% 59%) muted=okhsl(229 8% 47%)) (1 ms)
- [confirmed] managed tsrepl simple cell: cell returned 2 through the normal model-to-tool path (60209 ms)
- [confirmed] managed tsrepl Bun.Transpiler cell: cell returned 2 through the normal model-to-tool path (60161 ms)
- [confirmed] managed tsrepl node:vm cell: cell returned 3 through the normal model-to-tool path (60169 ms)
- [confirmed] cell failure is not reported as a load failure: cell failure is separate from extension load (60164 ms)
- [confirmed] tsrepl cell child survives an escaped failure: an escaped spawn failure stayed inside the cell process and the next cell succeeded (crash records in /tmp/spirits-managed-compat-0lEx9q/managed-pi/agent/crashes.json: 0 before, 0 after) (361 ms)
- [confirmed] tsrepl cell cut short by timeout loses its state: the unstoppable cell was cut short with its state lost, and the next cell ran in a new child (228505 then 228517) (3166 ms)
- [confirmed] no orphan cell child when the host is killed: the cell child 228582 was gone 8ms after the host died (350 ms)
- [confirmed] cell child ignores the project .env and preload: the cell read neither the project .env nor its preload (358 ms)
- [confirmed] tsrepl cell child observations: recorded the child's first answer time, RSS, and embedded body size (366 ms)
- [confirmed] data read compatibility: read 3 settings keys and 2 session entries through the dedicated Pi (313 ms)
- [confirmed] auth read compatibility: the dedicated Pi resolved the credential copied into the isolated agent dir (source: stored) (1 ms)
- [confirmed] external extension read compatibility: the extension copied into the agent dir registered /compat-redacted-command (0 ms)
- [confirmed] dedicated Pi write path: session, model, and thinking level were written and read back through the dedicated Pi (643 ms)
- [not-run] existing agent dir write-back compatibility: no observation proves a dedicated-Pi write landing in an existing agent dir; the dedicated Pi write path is a separate item (0 ms)
- [not-run] settings write compatibility: the Pi extension API does not expose a persistent settings write; Node file writes are not a substitute (313 ms)
- [confirmed] model tool call reaches tsrepl: tsrepl ran through the normal model-to-tool path (348 ms)
- [not-run] direct execute probe is auxiliary: the direct execute probe needs another extension's tool definition; Pi hands every extension its own API object, so no definition is reachable; tsrepl was observed in the tool inventory (306 ms)
- [confirmed] no real credentials are read: only the fake bearer token was sent (0 ms)
- [confirmed] system prompt keeps pi defaults and spirits additions: pi's tools and rules survived, 2 declared tool prompt(s) reached the prompt, and the spirits section is present (7093 characters) (1 ms)
- [confirmed] rlm child abort: the aborted child recorded rlm_usage at agent_settled; conditional on reading after the parent turn ends, because the product appends rlm_usage once the aborted tool call unwinds (abort sent=true, abort accepted=true, child seen=true, cell aborted=true, child stopped=true, usage at settle=1, usage after stop=1) (0 ms)
- [confirmed] rlm child creation: child session was created (0 ms)
- [confirmed] rlm child answer: child returned a final answer (0 ms)
- [confirmed] rlm child usage: rlm_usage was recorded by the child (0 ms)
- [confirmed] rlm physical model child: physical-model child completed with a final answer and usage (0 ms)
- [confirmed] rlm child model comes from the answering response: the host recorded compat-fake/fake-model (stop) on the entry, and the child of that session asked the provider for it (1 ms)
- [confirmed] rlm auto parent: the auto parent handed the child fake-model, which answered and recorded rlm_usage (0 ms)
- [confirmed] clear boundary automatic compaction: the compaction after the boundary came from the extension hook with the clear note in 0 summarization request(s), and the following request carried compat-clear-auto-after-1798847368730 without compat-clear-auto-before-1798847368730 (446 ms)
- [confirmed] clear boundary manual compaction: a compaction with cleared conversation in its span was taken over with the clear note in 0 summarization requests, and a clean span kept pi's own summary in 2 request(s) (764 ms)
- [confirmed] clear boundary fork: the fork created 3a9b22.jsonl and its request carried the conversation kept after the boundary without compat-clear-fork-before-1798847369940 (751 ms)
- [confirmed] clear boundary tree move: moving the leaf to before the boundary brought compat-clear-tree-before-1798847370692 back into the request, which is the documented drop-off (752 ms)
- [confirmed] clear boundary resume: the resumed session ession.jsonl kept the boundary and sent no compat-clear-resume-before-1798847371443 (728 ms)
- [confirmed] fit gate ahead compaction summarizes on the previous model: the ahead compaction summarized 2 time(s) on fake-strong, and fake-small answered the transition (652 ms)
- [confirmed] fit gate compacts once per transition turn: one compaction entry and one conversation request for the transition turn (0 ms)
- [confirmed] fit gate refuses a conversation that stays over the small window: both refusals notified with 0 conversation requests and 0 runs; 1 compaction entry across the interval proves the second input had nothing left to compact (639 ms)
- [confirmed] role/clear/model matrix: confirmed here means observed on the dedicated Pi, including 0 purpose(s) observed as unavailable; 11 of 13 purposes observed, rows derive from those observations (0 ms)
- [confirmed] existing agent dir untouched: the seeded existing agent dir kept its content and modification times across every launch (0 ms)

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
