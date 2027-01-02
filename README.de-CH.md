# spirits

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh.md) | **Deutsch (Schweiz)**

spirits ist eine Erweiterungsbündelung plus ein schlanker Launcher für das offizielle [Pi](https://github.com/earendil-works/pi)-Artefakt, der das Ausführungsmodell von Prime Intellects [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) in TypeScript/Bun neu umsetzt. spirits enthält keinen Pi-Quellcode: `~/.spirits/managed-pi` hält ein angepinntes Set, dessen Pi der Abhängigkeitsbaum des offiziellen npm-Pakets (`pi-node-modules.tar.gz`) ist, gestartet von der mitgelieferten Bun des Sets (`bun.tgz`) mit `--no-env-file` und einer leeren `--config`. Der installierte POSIX-sh-Launcher enthält eine selbständige JS-Payload, prüft dieses Set und führt die Payload mit geladener spirits-Erweiterung auf derselben Bun aus.

Statt das Modell über eine Schleife einzelner Tool-Aufrufe zu steuern, erhält es bei spirits eine persistente TypeScript-REPL (`tsrepl`) als Hauptschnittstelle: Das Modell schreibt TypeScript-Zellen, behält den Zustand über Zellen hinweg, ruft Host-Funktionen auf und kann Kind-Agenten rekursiv starten. Agenten können zudem ihr eigenes Gedächtnis, ihre Skills und ihren Code-Mode-Prompt über Sitzungen hinweg pflegen (ein "Continual Harness").

> **Status:** Die Meilensteine M1–M4 sind umgesetzt: persistente REPL, Shell-Launcher-Verteilung, synchrones `rlm` und Continual Harness. M5 (Phase-2-Erweiterungen) ist abgeschlossen: Das dogfooding-basierte Go/No-Go-Gate hat beide Kandidaten abgelehnt (siehe docs/decisions/m5-gate.md). Releases werden mit `spirits-v*` getaggt; unterstützt wird nur Linux x86_64.

## Funktionen

- **Persistente TypeScript-REPL** — `tsrepl` ist das Hauptwerkzeug. Zellen werden mit `Bun.Transpiler` umgewandelt und in einem `node:vm`-Kontext ausgeführt; Zuweisungen an `globalThis` bleiben über Zellen hinweg erhalten. `return` / `out()` setzen den Wert, die Ausgabe von `print()` wird erfasst, Fehler werden mit der betroffenen Zeile und einem konkreten Hinweis formatiert, `use()` importiert `node:`- / `bun:`-Builtins sowie cwd-relative Module, und `tool()` ruft andere Werkzeuge über die Host-Pipeline auf.
- **Rekursive Kind-Agenten** — `await rlm("prompt")` startet einen Kind-Agenten im selben Prozess und gibt dessen finale Antwort als String zurück. Die Tiefe ist begrenzt (Standard 2), Aufrufe einer REPL werden standardmäßig serialisiert, `parallel: true` führt bis zu 4 lesende Kind-Agenten gleichzeitig aus (das 5. wartet auf einen freien Platz), Kind-Werkzeugaufrufe sind auf 100 begrenzt (der 101. bricht ab), Abbrüche werden an das Kind weitergegeben, und jeder Aufruf schreibt einen `rlm_usage`-Eintrag für Token- und Kostenabrechnung.
- **Continual Harness** — `note()` schreibt sitzungsübergreifendes Gedächtnis im Format `- <ISO 8601> [<name>] <text>` in `memory/notes.md` (Name: letztes Element des Arbeitsverzeichnisses der Sitzung), `goal()` verfolgt das Ziel des aktuellen Branches, Codemode-Werkzeuge verwalten Skills (`spirits_skill_*`), und der Agent kann seinen Code-Mode-Prompt selbst überschreiben (`spirits_prompt_set`). Findet ein TUI-Sitzungsstart `memory/notes.md` über dem Doppelten der Auszugszeilen, verdichtet er es im Hintergrund: Das Original liegt unter `memory/archive/`, das Ergebnis ist eine Zeile.
- **Session-TODO und nicht destruktives Leeren** — `manage_todos` führt eine an den aktuellen Session-Branch gebundene TODO-Liste, die als Panel zwischen Editor und Footer erscheint; `/spirits-clear` startet einen frischen Konversationszweig, während Modell, Thinking-Level und Extension-State erhalten bleiben.
- **Change-Namen-Vervollständigung** — im Eingabefeld öffnet `%` die pi-Vervollständigungsliste der nicht archivierten OpenSpec-Change-Namen (`openspec list --json` im Sitzungsverzeichnis, bei jeder Anfrage neu gelesen – zwischen Tastenanschlägen wird nichts gehalten), verengt beim Tippen und ersetzt bei Auswahl nur das `%`-Wort — Tab und Enter fügen ein, sie senden die Zeile nicht. Ein natürlich geöffnetes `%`-Wort zu verlassen schließt die Liste; eine Bestätigung schreibt nur dort wo die Liste angeboten wurde. Mit Tab geöffnete Listen sind ausgenommen: pi fordert sie erzwungen wieder an, über das Wort hinaus kann die Liste an die Dateiliste übergehen und das nächste Enter sendet. Ein `%` zählt nur an einer Wortgrenze, also bleiben `100%` und `変更%` Text; ein `%` in einer nicht abgeschlossenen `@"…"`-Attachment bleibt Pfad; `@` / `/`-Vervollständigung bleibt unberührt; Dateinamen die mit `%` beginnen erreicht man über `@`. Wenn `openspec` fehlt oder das Verzeichnis keinen OpenSpec-Root hat wird nichts angeboten.
- **Brochen-Apply** — `/spirits-apply [change] [anweisungen]` arbeitet eine OpenSpec-Änderung Gruppe für Gruppe (`## N.`) und trennt die Konversation zwischen den Blöcken mit derselben Grenze wie `/spirits-clear`; der Change-Name kommt aus der obigen `%`-Vervollständigung, ein unbekannter Name beginnt nichts, und jeder Block läuft in der Rolle des `opsx-apply`-Schritts. Es braucht den mitgelieferten Skill, darum schaltet `SPIRITS_BUNDLED_SKILLS=0` es ab.
- **Zwei Modell-Routen** — `/model spirits/auto` bleibt eine einzige Auswahl und jede Anfrage wird als normal oder strong geroutet. Die beiden OpenSpec-Prüf-Skills erhalten das starke Modell (`models.strong` in den Einstellungen), alles andere das Standardmodell.
- **Shell-Launcher** — das installierte `spirits` ist ein POSIX-sh-Einstieg mit eingebetteter, selbständiger JS-Payload und ohne Pi-Quellcode. Er prüft das angepinnte Host-Set, bereitet ein fehlendes oder altes Set mit dem prüfsummenverifizierten Migrations-Bootstrap vor und führt die Payload mit der Bun des Sets aus; weder Bun noch Node noch npm müssen vom Benutzer bereitgestellt werden.

## Installation

Nur Linux x86_64 (glibc). Der Installer prüft die SHA256-Summe, bevor er etwas ablegt.

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

Der Launcher landet unter `~/.spirits/bin/spirits`. Bei Bedarf in den PATH aufnehmen:

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

Mit `VERSION=0.1.0 sh ...` lässt sich eine Version festlegen; `spirits --version` zeigt die spirits-Version und die von dem verifizierten Managed-Set gemeldete Bun-Version; deinstalliert wird mit `... | sh -s -- --uninstall` (der Installer gibt nur die `rm`-Befehle aus, er löscht nichts automatisch).

Bei einem neuen Shell-Launcher laden und prüfen der Installer `spirits-bootstrap-linux-x64` und dessen `.sha256` vor dem atomaren Ablegen in ein temporäres Verzeichnis. Danach installiert `prepare` das Managed-Set desselben Tags. Der Helper bleibt nicht erhalten; PATH-Bun, npm und eine Registry werden nicht benötigt. Bei einem ausdrücklich mit `VERSION` gewählten echten alten kompilierten Release mit Managed-Installation (zum Beispiel 0.8.14) bleibt der verifizierte `managed-pi install`-Weg dieses Releases erhalten und der Helper ist nicht erforderlich. Ein Fehler beim Abruf oder Prüfen des Helpers bei der neuen Form führt nicht zum Wechsel zur alten Form.

Ein installierter Launcher wird mit `spirits update` aktualisiert:

```sh
spirits update           # ersetzt durch das neueste Stable-Release und installiert dessen Managed-Set
spirits update self      # dieselbe Bedeutung, explizit geschrieben
spirits update --force   # auch bei bereits aktueller Version neu herunterladen
```

`spirits update` prüft die SHA256-Summe, ersetzt `~/.spirits/bin/spirits` per atomarem Rename und installiert danach das Managed-Set des Releases, auf das aktualisiert wurde. Stimmt die installierte Version mit dem neuesten Stable überein (oder ist neuer, etwa ein Pre-Release), erscheint `spirits <version> is already up to date`; die Binärdatei bleibt unverändert, das Set wird trotzdem installiert. `PI_OFFLINE=1` (auch `true` / `yes`) lehnt ohne Netzwerkzugriff ab. Update-Anfragen scheitern nach 10 Sekunden ohne empfangene Daten; `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` (positive Ganzzahl-Sekunden) überschreibt das.

`spirits update` akzeptiert nur diese Formen. `--all`, `--extensions`, `--models`, `-h`, unbekannte Optionen und jedes Positionale außer `self` / `pi` werden mit einer Meldung und nicht-null Exit-Code abgelehnt, denn still durchzureichen würde ein nicht behandeltes Flag wie einen gelungenen Update aussehen lassen. **Wer von 0.7.x kommt, benutzt `spirits update`**: `spirits update --all` ist keine Selbstupdate-Form mehr.

Host und spirits-Erweiterungsbündel folgen dem spirits-Release, `spirits update` aktualisiert also auch sie. Zwei Dinge laufen außerhalb:

```sh
spirits managed-pi update                                # das angepinnte Host-Set ohne die Binärdatei
B=~/.spirits/managed-pi/current
$B/bun --no-env-file --config=$B/bunfig.toml run \
  $B/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js update --extensions
```

Der zweite Befehl startet den Host direkt: mit der mitgelieferten Bun des Sets, dem npm-Einstiegspunkt, ohne Erweiterungsargument. Das muss er: `spirits -- update ...` ist ein Start mit Erweiterungsbündel, darum sind diese Wörter eine Eingabe ans Modell, kein Host-Befehl. Die übrigen Host-Befehle (`install`, `remove`, `uninstall`, `list`, `config`, `auth`, `mcp`) laufen direkt hinter `spirits`: Der Host dispatcht einen Befehl nur aus seinem ersten Argument, deshalb startet der Launcher für diese Wörter den Host ohne das Erweiterungsbündel, übergibt das Wort und alles Dahinter – auch ein späteres `--` – unverändert und gibt die Exit-Code des Hosts unverändert zurück. Ein gewöhnliches `spirits install <source>` registriert global im Agent-Verzeichnis: ohne `--agent-dir` und ohne `SPIRITS_CODING_AGENT_DIR` ist diese Vorgabe `~/.spirits/agent`. Beide Starts übergeben `--no-env-file` und die leere `bunfig.toml` des Sets, darum erreichen die `.env` und `bunfig.toml` des Projekts den Host-Prozess nie.

`install.sh` erneut ausführen funktioniert weiterhin: Bei der neusten Version wird der Download übersprungen, wenn die installierte Version übereinstimmt, und `spirits <version> is already up to date` ausgegeben. Mit `VERSION=x.y.z` erzwungen man erneuten Download und Ablage. Die 0.1.0-Binärdatei stammt vor dem Selbstupdate; von 0.1.0 braucht man einmal `install.sh`, danach funktioniert `spirits update`.

Themes liefert das Host-Artefakt. Der Launcher legt `~/.spirits/bin/theme/` nicht mehr an; ein Verzeichnis einer älteren Version wird nicht benutzt und kann entfernt werden.

Der Installer löst das neueste `spirits-v*`-Release auf. Ist noch kein Release vorhanden, aus dem Quellcode bauen (siehe "Entwicklung").

## Schnellstart

```sh
spirits
```

Ein Auftrag an das Modell wird über `tsrepl`-Zellen abgearbeitet:

```ts
// Zustand über Zellen hinweg liegt in globalThis
globalThis.rows = await (await use("./load.ts")).load();

// Delegieren: das Kind läuft in einer eigenen REPL-Sitzung
return await rlm("Fasse die Zeilen zusammen und gib JSON zurück.");
```

Details, Grenzen und Einschränkungen stehen in [`packages/spirits/README.md`](packages/spirits/README.md).

## Ausführungsflächen und Guard

Das Modell wählt eine von vier Ausführungsflächen: Dateien gehören zu `read` / `edit` / `write`, ein einmal laufender Befehl dessen Ausgabe direkt gelesen wird zu `bash`, Ausgaben die mit Code verarbeitet werden und Wegwerf-Code in `tsrepl`-Zellen, und python steht als Ausführungsfläche nicht zur Verfügung. Die Auswahlkriterien stehen in den Regeln des System-Prompts; wohin eine Blockade führt steht im Blockadegrund des Guards.

- Implementierungen über python werden vermieden. Verboten ist hier python als Ausführungsart, nicht die Benutzung einer in Python geschriebenen Bibliothek. Aufrufe von `python` / `python3` / `pip` / `uv` / `pytest` als Ausführer sind auch dann gesperrt wenn das Zielprojekt selbst damit läuft oder getestet wird (`P3`); der Inhalt von Verarbeitung die von anderen Runtimes aufgerufen wird wird nicht geprüft. Für Projekte deren Build und Tests python-Aufrufe sind ist spirits nicht empfohlen.
- Der Guard klassifiziert `bash`-Aufrufe über `tool_call` und liefert bei Treffer nur block plus einen Satz zum Umschreib-Ziel; ohne Prompt-Injektion, ohne verworfene Nachrichten, ohne zurückgenommene Folge-Tools. Umstellbar per `SPIRITS_ACTION_GUARD=warn` (nur protokollieren) oder `off`.
- Diese Aufteilung beruht auf Messung: 5'393 bash-Aufrufe aus 22 Sitzungs-Logs der letzten 7 Tage, unter denselben Bedingungen wie beim Hinzufügen des Guards neu klassifiziert; eingeflossen ist das Ergebnis aus Übersehenen, Übererkannten und Korrekturverhalten. Neu dazu: python-Ausführung verboten (`P3`), Zeilenbereichsanzeige via `sed -n '<bereich>p'` erlaubt, Inhalt von shell `-c` und `eval` neu klassifiziert, Überspringen von Befehlsnamen und Wrappern wie `nohup`. Behoben: Blockadegründe nennen das Ziel (read / edit / write / bash / tsrepl) in einem Satz.

Bedingungen und Klassifikationstabelle stehen im Guard-Abschnitt von [`packages/spirits/README.md`](packages/spirits/README.md).

## Mitgelieferte Skills

spirits enthält Skills, die direkt nach der Installation verfügbar sind. Sie werden beim Start nach `<agentDir>/bundled-skills/<spirits-Version>/` geschrieben und an die Skill-Suche von pi übergeben; sie landen nie in `<agentDir>/skills/`.

- Die mitgelieferten Skills sind:
  - `sprt-architecture-guards` misst ein TypeScript-Repository und erzeugt die Konventions-Quelle der Architektur plus Prüfungen die im Test Runner des Repositories laufen.
  - `sprt-opsx-intent` schreibt im propose-Lauf, nachdem eine neue Änderung angelegt wurde und vor dem Proposal, die `intent.md`; beim manuellen Start liest es nur. Am Ende des propose-Laufs wird der vollständige Inhalt der `intent.md` einmal als Markdown-Eintrag in das TUI-Transkript geschrieben (nur TUI, einmal pro propose). Nach einem erfolgreich beendeten propose-Lauf wird neben der `intent.md` die Datei `intent.html` geschrieben; den im Browser bearbeiteten vollständigen Text schreibt `/spirits-intent-apply` ohne Modell dazwischen in die `intent.md` zurück. Im TUI kann die im Schreibhinweis angezeigte URL `http://<ip>:4738/<change>/intent.html` geöffnet werden. Adresse und Port lassen sich mit `SPIRITS_INTENT_HTML_ADDRESS` und `SPIRITS_INTENT_HTML_PORT` festlegen (Standard: `0.0.0.0` und `4738`). In einem Container ist die angezeigte IP die Container-Adresse; die Portfreigabe zum Host wird in podman konfiguriert.
  - `sprt-opsx-apply` implementiert eine `## N.`-Task-Gruppe einer Änderung und berichtet das Ergebnis; `/spirits-apply` startet sie einmal pro Gruppe mit derselben Gesprächsgrenze zwischen den Blöcken wie `/spirits-clear`, und die Dokumente der Änderung wie die Zusammenfassungen früherer Blöcke kommen als System-Prompt-Abschnitt statt erneut gelesen zu werden.
  - `sprt-opsx-verify-deep` verifiziert eine OpenSpec-Änderung tief und unabhängig von der Standardverifikation (verify2). Im Re-Verifikationsmodus trägt ihr Bericht den Abschnitt `### 失敗の型`: nur die früheren CRITICAL-Punkte, deren Kritik diesmal bestätigt wurde, je einer pro Zeile als Name, Stufen, ein Vermeidungs-Satz und die ID des vorherigen Berichts (` | `-getrennt), sonst `なし`, in normalen Berichten fehlt er; sein erfolgreicher Save aktualisiert das Musterlager des Projekts (siehe OpenSpec).
  - `sprt-opsx-review-change` prüft eine OpenSpec-Änderung vor `/opsx-apply` und gibt ein YES/NO-Urteil über den Start der Implementierung. Nach einem sauber beendeten Review-Lauf schreibt spirits `review.html` in das Verzeichnis dieser Änderung (nur im interaktiven Terminal, und nur wenn der Skill-Aufruf die Änderung als erstes Argument genannt hat): Die Seite zeigt die aktuelle `intent.md` mit Link auf `intent.html`, stellt jede Entscheidungsfrage als Auswahl mit einem Feld für einen eigenen Vorschlag dar, listet die mechanischen Befunde (R-n) und baut aus den Antworten eine kopierbare Korrekturanweisung, die mit `/skill:openspec-update-change <change>` beginnt. Die nächste Review überschreibt dieselbe Datei. Läuft der Listener der intent-Seite bereits, wird `review.html` unter `/<change>/review.html` ausgeliefert und der Schreibhinweis enthält die URL; sonst nur den Pfad.
- Mitgelieferte Skills werden explizit gestartet, zum Beispiel mit `/skill:sprt-architecture-guards`. Die meisten tragen `disable-model-invocation: true`, daher wählt das Modell sie nicht automatisch aus; `sprt-opsx-review-change` ist eine Ausnahme und kann vom Modell ausgewählt werden.
- Existiert in `<agentDir>/skills/<Name>/` ein gleichnamiger Benutzer-Skill, gewinnt immer die Benutzerversion. pi übernimmt die Benutzerversion und zeigt eine Kollisionswarnung an; die mitgelieferte Kopie wird übersprungen.
- Mit `SPIRITS_BUNDLED_SKILLS=0` werden alle mitgelieferten Skills deaktiviert (nicht gesetzt oder jeder andere Wert lässt sie aktiv). Deaktiviert wird weder geschrieben noch ein Skill-Pfad geliefert.
- Nach einem Update spirits neu starten, um die neuen Inhalte zu erhalten: Die Inhalte sind in die laufende Binärdatei eingebettet, daher schreibt `/reload` nur den Baum der bereits laufenden Version neu. Ein Verzeichnis einer alten Version wird beim Schreiben erst entfernt, wenn es 7 Tage lang nicht benutzt wurde.
- `bundled-skills/` wird von spirits verwaltet. Die Dateien dort nicht bearbeiten; eigene Skills gehören nach `<agentDir>/skills/`.

## OpenSpec

spirits liefert OpenSpec nicht mit. Es liest was bereits auf dem Rechner ist und stellt nach Einwilligung das eigenständige CLI neben sich.

- **Installieren**: `spirits openspec install` lädt die angepinnte Standalone-Archive, prüft SHA256 und legt `~/.spirits/bin/openspec` ab. Der Installer fragt danach genau einmal am Ende, und nur wenn ein Steuerterminal vorhanden ist und die abgelegte Binärdatei den Unterbefehl trägt. `spirits openspec <sonstiges>` zeigt die Aufrufzeile und läuft nichts.
- **Erkennung**: `openspec --version` läuft einmal pro spirits-Prozess. Fehlende CLI, fehlgeschlagener Lauf, unlesbare Version und alles unter 2.1.0 gelten als nicht installiert.
- **Bereitstellung**: mit installiertem OpenSpec werden die Schrittstarter (`/opsx-propose`, `/opsx-apply`, …) als Prompt-Vorlagen unter `<agentDir>/bundled-prompts/<Set>/` geschrieben. Es erscheinen nur die Schritte deren `openspec-*`-Skill in dieser Sitzung geladen wurde. In `.pi/prompts` des Projekts wird nichts geschrieben, und ein Name den eine bestehende Vorlage schon hält wird übersprungen.
- **Projekt-Einrichtung**: in einem Verzeichnis ohne `openspec/`-Wurzel fragt der erste interaktive Start einmal ob `openspec init --scope global --tools pi` laufen soll. Eine vorhandene Wurzel bleibt unberührt: `init` und `update` werden weder ausgeführt noch erfragt. Fehlen in einem solchen Projekt die `/opsx-*`-Starter lege die Schritt-Skills selbst ab — je ein `SKILL.md` pro Schritt in `<agentDir>/skills/<Name>/` oder im geteilten von anderen Agent-Produkten gelesenen `~/.agents/skills/` — und führe `/reload` aus; eigene Einstellungen und generierte Dateien bleiben wo sie sind (das Schreiben nach `~/.agents/skills` lesen auch andere Produkte auf dem Rechner). Eine Ablehnung und eine ohne Antwort gelassene Frage werden pro Verzeichnis gemerkt und nicht mehr gefragt. Wo bestehende Dateien nicht als unveränderlich bestätigt werden können — eine generierte `opsx-*`-Vorlage oder Befehlsdatei im Projekt, OpenSpec-artige Skills in einem geteilten oder erweiterungsspezifischen Skill-Verzeichnis, ein nicht lesbares Verzeichnis — führt spirits es nicht aus und zeigt stattdessen diese Schritte. Nach einem init `/reload` ausführen.
- **Abschalten**: `SPIRITS_OPENSPEC=0` stoppt Erkennung, Prompt-Bereitstellung und Einrichtungsfrage. Jeder andere Wert lässt sie aktiv.
- **Telemetrie**: die drei `openspec`-Befehle die spirits selbst ausführt — Versions-Erkennung, Wurzel-Auflistung, ein erlaubtes `init` — laufen mit `OPENSPEC_TELEMETRY=0`. Befehle einer anderen Ebene wie die Namensvervollständigung über das `exec` des Hosts stehen außerhalb dieser Regel. Die Umgebung von spirits und die Benutzer-Einstellungen von OpenSpec werden nicht verändert.
- **Argument-Änderung (breaking)**: ein führendes `openspec` ist jetzt der eigene Unterbefehl des Launchers. Um das Wort an den Host zu geben Trennzeichen benutzen: `spirits -- openspec ...`.
- **Fehlermuster**: ein Projekt kann `openspec/failure-patterns.md` führen, ein Muster pro Zeile in fünf ` | `-Feldern – Name, Stufen (propose / review / apply), ein Vermeidungs-Satz, die Changes die es hervorbrachten und das letzte Datum; unpassende Zeilen werden übersprungen ohne ihre Nachbarn zu stören. Wird ein Re-Verifikationsbericht erfolgreich gespeichert aktualisiert spirits zur Abschlussgrenze des Laufs das Lager aus dessen echtem Abschnitt `### 失敗の型`: ein neuer Name bekommt eine Zeile, eine gleichnamige Zeile ändert nur ihre Change-Menge und ihr Datum, jede andere Zeile bleibt wie sie war. Weder Skill noch Modell schreibt die Datei, und ein fehlgeschlagener Update kostet einen Hinweis – nie den gespeicherten Bericht oder das Urteil. Während die Schritte `opsx-propose`, `sprt-opsx-review-change` und `opsx-apply` laufen trägt ihr System-Prompt die Auswahl derselben Stufe (die zehn letzten Datums, daraus höchstens fünf nach Häufigkeit) als Namen, Vermeidungen und drei Mahnungen; ein `/spirits-apply`-Block trägt dieselbe Auswahl stattdessen als englisches `Failure patterns` in seinem festen Teil. Die Tiefenverifikation erhält nur die Namensliste aller Zeilen um vorhandene Muster-Namen wiederzuverwenden. Ohne die Datei bleiben alle Prompts wie zuvor; eine Einstellung gibt es nicht.

## Verifikationsberichte

`/opsx-verify` und `/skill:sprt-opsx-verify-deep` lassen ihre Schlussberichte als Belege für die Archivierungsentscheidung auf der Platte. Der Bericht wird **zuerst gespeichert**: das Modell gibt nur den Text durch `spirits_verify_report_save` durch (sichtbar während der ganzen **Verifikation** die diese Sitzung geöffnet hat, nicht nur solange ihr Schritt offen ist); Ziel und Dateiname entscheidet spirits, und der gezeigte Bericht ist der gespeicherte Text selbst – vom Modell wird kein zweites Ausgeben verlangt. Eine Tiefenverifikation die mit Antwort ohne Save endet speichert spirits selbst **bei `agent_end`** (der letzte Punkt an dem die Antwort existiert und der Prozess nachweislich läuft); die Grenze die den Lauf beendet (`agent_before_settle`, bei von Hand gestoppten `agent_settled(aborted)`) sagt das Ziel an. Die Schicht ist als `spirits:verify` in [`docs/architecture/convention-registry.md`](docs/architecture/convention-registry.md) registriert; Urteilsregeln, Schweregrade und was archivieren dürfen bleibt unverändert.

- Ziel ist die Änderung welche die **Verifikation gepinnt hat**. Ein expliziter Name gilt nur exakt. Ist der Name weggelassen wird bei genau einer aktiven Änderung automatisch gewählt mit einem Hinweis (in print/json auf stderr); bei mehreren wird nichts gewählt und die Kandidaten werden vor dem Run-Text gezeigt, bis eine exakte Antwort pinnt. Das Ziel wird nie aus der Konversation gefolgert; ein Save ohne Pin wird vor jedem Schreiben verweigert und das Modell kann kein anderes Ziel treffen. Solange der Schritt offen trägt der System-Prompt einen Abschnitt mit dem Ziel (oder den Kandidaten bzw. dem Grund plus »den Text nicht beginnen bis das Ziel fest ist«) – eine Weisung ans Modell keine harte Bremse; was hält sind Pin, Save-Verweigerung und Anzeige.
- Dateinamen sind fortlaufend je Verifikationstyp – `verify1.md`, … und `d-verify1.md`, … (höchste vorhandene Nummer plus eins; Lücken bleiben). Bestehende Berichte werden nie überschrieben; eine gespeicherte Datei ist ganz oder gar nicht. Zwei gleichzeitige Saves derselben Nummer behalten beide ihre Datei: der Name wird per exklusivem `link` genommen und der Verlierer nummeriert *hinter jede verlorene Nummer* weiter (gemessen mit acht Schreibenden in einem Verzeichnis). Über dem Wiederholungs-Limit wird mit Grund abgelehnt; Bestehendes bleibt unberührt.
- Die Anzeige ist modusgeteilt: ein erfolgreich gespeicherter Lauf zeigt seinen Bericht am Laufende als eigener, nicht im Modellkontext stehender Block – die Tiefenverifikation (`d-verify<N>.md`) zeigt zusammengefaltet eine mechanisch aus dem Text gewonnene Kurzfassung und beim Expandieren (Strg+O) den ganzen gespeicherten Text (ein beim Anlegen bereits expandierter Block beginnt mit dem Volltext), die Standard-`verify<N>.md` zeigt immer den Volltext, und ohne lesbaren Urteils- oder Fundstellen-Abschnitt bleibt jeder Bericht-Block ein Volltext; ein sauber beendeter Review-Lauf (`sprt-opsx-review-change`) erhält zusätzlich einmalig einen Kurzfassungs-Block hinter der finalen Antwort (Übersicht, Entscheidungsfragen mit Optionen, je Fundstelle eine Zeile – auch ohne `review.html`, aber nur wenn die Antwort Übersichts- und Fundstellen-Abschnitt hat); RPC und JSON tragen Text und Zielpfad im `tool_execution_end`-Event; `print` speichert nur ohne Anzeigeversprechen. Ein fehlgeschlagener Save zeigt Grund und ungespeicherten Text und meldet nie »gespeichert« (in print/json geht derselbe Text zusätzlich auf stderr); der Text bleibt dem Modell für diese Verifikation verwehrt (Schritt schließen hebt das nicht auf) und wird am Laufende von spirits abgelegt (Tiefenverifikation; die Standard-`/opsx-verify` bleibt Sache des Modells). Ein Schreibfehler kostet nur eine Wiederholung desselben Texts.
- Ein Lauf ohne Bericht auf der Platte gilt nicht als fertig. Die Tiefenverifikation schreibt selbst: Text ist der verworfene oder nur die Schlussantwort (kein Datum keine Urteilszeile kein Zusatz), Ziel und Nummer folgen dem Pin und der tiefen Serie. Wie der Lauf endete steht beim Host: das aus `stopReason` gebildete `outcome` geht an `agent_before_settle` (`agent_settled` trägt nur `aborted`); ein Nutzer-Stopp erreicht die settle-Grenze nie und meldet »unterbrochen«, ein Lauf mit erschöpften Wiederholungen settled wohl mit `aborted: false` und meldet **nicht vollständig**. Eine Änderung die den Bericht nicht hält (read-only, volle Platte) kostet ihn nicht: er geht nach `~/.spirits/agent/verify-reports/<change>/`, je Änderung ein Verzeichnis mit Nummer ab 1; passt beides nicht sagt der Hinweis dass der Bericht nicht auf der Platte ist und warum – nichts wird vorgetäuscht. Die Standard-`/opsx-verify` fragt unsaved höchstens einmal; ein versuchter fehlgeschlagener Save verbraucht diese Pflicht.
- Eine nicht fertig gestellte Tiefenverifikation **markiert sich als wartend auf die Fortsetzung**, und die Markierung deckt den Ctrl-C-Pfad mit erschöpften Wiederholungen ab; der nächste endende Lauf desselben Fensters – das schlichte »Continua« das keinen Workflow beginnt – bekommt seine Antwort als nächste Nummer abgelegt obwohl der Schritt längst geschlossen ist und die Markierung fällt. Die Markierung steht in der Sitzung und übersteht `/reload`: ein `session_start` mit reason `reload` nimmt sie zurück, stellt Save-Werkzeug und Pin wieder her und sagt »wartet noch« auf der Eingabe die sie fortsetzt; eine nicht ausführbare Markierung wird als verloren angesagt statt verschwiegen. Der Preis ist genommen: eine sachfremde Frage während die Markierung steht wird ebenfalls Bericht. Das Fenster endet mit einer Eingabe die einen anderen Workflow beginnt einem Sitzungsstart oder einem Branch-Wechsel; ein Save des Modells wird nie zweimal geschrieben.
- **Die Grenze ist der Prozess nicht die Boundary**: Schreiben bei `agent_end` lässt den Bericht auch einem Prozess der kurz nach der Antwort stirbt erhalten (gemessen: ein Tiefenlauf der direkt nach `agent_end` mit SIGINT, SIGTERM, SIGHUP oder SIGKILL getötet wird lässt die Datei ganz auf der Platte). Nicht versprochen: ein Tod mitten im Schreibvorgang lässt nichts (ganz oder gar nicht nie halb), einer zwischen Schreiben und Boundary lässt die Datei ohne Hinweis.
- Was die Verifikation öffnet und schließt ist ihre **Starteingabe** nicht ihr Schritt: `/opsx-verify …` oder `/skill:sprt-opsx-verify-deep …` öffnen; eine Eingabe die einen anderen Workflow beginnt (`/opsx-apply …`, ein anderes Skill) ein Sitzungsstart oder ein Branch-Wechsel schließen. Ohne offene Verifikation ist das Werkzeug ausser Reichweite des Modells: ein Aufruf ohne offene Verifikation wird vor jedem Schreiben verweigert (`no verification is open in this session; …`). Schritt-Ende kostet das *Ziel* seine Beweglichkeit nicht den Save: eine Verifikation die ihr Change vor dem Ende ihres Schritts gepinnt hat behält das Ziel und ein Save eines späteren Laufs landet als nächste Nummer ihrer Serie.
- Derselbe Save gilt in print/json – gleiches Werkzeug gleiche Regeln – wo der unsaved-Hinweis auf stderr statt einer zusätzlichen Anfrage geht womit stdout und der JSON-Ereignis-Strom ihre Form behalten. Die Durchsetzung nutzt nur die Host-Erweiterungs-API nicht die OpenSpec-generierten Prompt-Dateien; ohne das Werkzeug (ein Skill auf einem anderen pi) fallen die Skills auf einfache Ausgabe zurück.

## Modell-Routing

Im OpenSpec-Workflow verlangen nur zwei Schritte ein stärkeres Modell: die Vorprüfung der Änderung `sprt-opsx-review-change` und die Tiefenverifikation `sprt-opsx-verify-deep`. Statt das Modell von Hand zu wechseln und das Zurücksetzen zu vergessen, wählt man ein Modell und lässt spirits jede Anfrage routen.

- Das Routing-Modell mit `/model spirits/auto` auswählen. Sonst ändert sich nichts: Standardmodell-Einstellungen, `--model` und das Verhalten von `/model` bleiben, wie sie sind; eine Sitzung mit direkt gewähltem physikalischem Modell wird nie geroutet.
- Unter `spirits/auto` würde der model-Abschnitt des System-Prompts die virtuelle Auswahl (`Auto`) nennen und nicht das Modell, das antwortet. spirits überschreibt genau diesen einen Abschnitt mit dem physischen Modell, auf dem der Run startet, in der Satzform des Hosts; entschieden wird das einmal zu Beginn des Laufs und folgt keinem Rollenwechsel mitten im Lauf. Eine Sitzung mit direkt gewähltem physikalischem Modell und ein Lauf ohne auflösbares Ziel behalten den Abschnitt des Hosts.
- Das strong-Ziel steht in der Rollen-Einstellungsdatei. Standard-Schreibziel ist die **Projekt**-Datei `<cwd>/.spirits/settings.json` (das Arbeitsverzeichnis der Sitzung; weder Git-Root noch Eltern werden abgesucht); ein Kommando mit `global` angeführt oder die Benutzervariante in der `save to`-Zeile der Liste gewählt schreibt in die **Benutzer**-Datei `~/.spirits/agent/settings.json`:

  ```json
  { "models": { "strong": "anthropic/claude-opus-4-7" } }
  ```

  Nur die Modell-ID (`"claude-opus-4-7"`) wird über den jeweils aktuellen Standard-Provider aufgelöst. Schreibe `models.strong` trotzdem als `provider/id`: wenn du in Pi das Standardmodell speicherst (`/model`, dann Strg+S), kann das den Standard-Provider auf `spirits` umstellen, und ein strong ohne Provider löst sich dann nicht mehr auf. `models` ist ein spirits-Schlüssel; pi behält ihn, wenn es andere Einstellungen speichert.
- Die Projektdatei nimmt **erst nach einer Zustimmung** an der Auflösung teil. Der Inhalt wird bestätigt wenn man die `/spirits-role`-Liste auf einem Terminal schliesst oder wenn man `spirits/auto` mit `/model` (oder dem cycle-Key) wählt – die zwei Momente in denen man die Auflösung aus dieser Datei verlangte. Die Zustimmung ist das Paar aus Arbeitsverzeichnis und sha256 des Inhalts in `~/.spirits/agent/role-approvals.json` und dauert bis der Inhalt sich ändert: eine reine Formatänderung (vertauselte Schlüssel) widerruft sie, und zur bestätigten Datei zurückzukehren stellt sie nicht wieder her. Bis dahin nehmen die `models.*` des Projekts an keiner Auflösung teil und jede Zeile und `status` sagt das. Eine nicht bestätigte Projektdatei wird auch nicht aus `.pi/settings.json` gelesen: **`.pi` seine `models.*` werden nie gelesen**, vertraut oder nicht, und nichts wandert um oder wird gelöscht.
- Rollen-Einstellungen werden je Schlüssel aufgelöst: erst der Wert der bestätigten Projektdatei, sonst der Benutzerdatei, sonst Pi's Standard (oder ungesetzt). `/spirits-role status` nennt woher jeder wirksame Wert kommt (project / user / Pi default / die letzte erfolgreiche Antwort), das Schreibziel und den Zustimmungsstand. Pi's eigene Schlüssel (`defaultProvider` / `defaultModel`, compaction) bleiben wo Pi sie hält.
- propose, apply, verify und archive laufen als **normal** auf Standard-Provider und Standardmodell. Lässt sich das Standardmodell nicht auflösen, übernimmt das Modell der letzten erfolgreichen Antwort mit einem Hinweis. Anfragen während `sprt-opsx-review-change` oder `sprt-opsx-verify-deep` laufen als **strong**, und die Rolle zurück nach der **gesperrten Rolle**, sobald der Run settled – auch nach Escape-Abbruch oder Fehler.
- Rolle mit `/spirits-role <normal|strong>` sperren: die Sperre bleibt bei späteren Eingaben bestehen und wechselt, wenn man die andere Rolle sperrt. `/reload` und ein erneutes Öffnen lesen die Role-Aufzeichnung der Sitzung selbst zurück – eine in der Sitzung gesetzte Sperre übersteht beides; `models.role` ist nur der Standard einer Sitzung ohne eigene Role-Aufzeichnung – gelesen zuerst aus der bestätigten Projektdatei dann der Benutzerdatei. Solange ein physikalisches Modell gewählt ist, greift kein Routing und das Badge liest `[off]` (`/spirits-role status` nennt das Modell, das das abschaltet); die Sperre wirkt ab den Anfragen, die nach der Rückkehr auf `spirits/auto` gestellt werden. Dafür benutzt man pi's eigene Bedienung: den Modellselektor (`/model`; ist die Sitzung auf eine eigene Modellliste beschränkt, zuerst den Auswahlbereich auf alle Modelle umschalten) oder `/scoped-models`. `/spirits-role status` nennt diejenige Bedienung, welche diese Sitzung ausführen kann – oder den Grund, warum es keine gibt, wenn das Routing-Modell hier nie registriert wurde.
- Die Einstellungsliste (`/spirits-role` ohne Argument) öffnet mit `role lock`, danach die Modell- und thinking-Zeilen der beiden Rollen, dann die Schritte, und schliesst mit der `save to`-Zeile. Vor den Einstellungen steht keine Aktionszeile und keine Leerzeile: jede Zeile ist eine Einstellung und Enter öffnet dazu die Auswahl. Jede gewöhnliche Änderung schreibt in dem Moment in dem du sie bestätigst in **das Schreibziel das die `save to`-Zeile nennt** – standardmässig die Projektdatei `.spirits/settings.json`, die globale Benutzerdatei sobald du sie dort wählst – und sonst nirgends hin; keine Sitzungs-Aufzeichnung. Die `save to`-Zeile selbst schreibt keine Einstellung, bewegt keine Sperre und beendet keinen Schritt, und beim Wiederöffnen beginnt die Liste wieder beim Projekt. Die `role lock`-Zeile ist die Ausnahme auf der Sitzungsseite: sie ändert den Sitzungs-Lock, zeichnet ihn als `spirits_role` in der Sitzung auf und schreibt `models.role` ins Schreibziel. Die Liste zu schliessen stimmt dem Inhalt der Projektdatei in diesem Moment zu – edits eingeschlossen fehlgeschlagene ausgeschlossen ohne weitere Frage – damit die nächste Auflösung liest was du gerade angeschaut hast. Die Liste lädt genau einmal neu wenn sie schliesst und nur wenn eine Änderung tatsächlich in der Einstellungsdatei landete: eine Liste die du nur angeschaut hast und eine Änderung die die Datei nie angenommen hat kosten kein Neuladen. Dieses Neuladen macht die Änderungen auf Pi's eigene Schlüssel wirksam; `models.*` wird bei jeder Auflösung aus den Dateien gelesen darum erreichen Hand-Änderungen beider Dateien Badge und Routing auch ohne es. Verweigert der Host dieses Neuladen sagt die Meldung dass die Einstellungen landeten und das Neuladen nicht fertig wurde. Verweigert die Datei eine Änderung bleibt die Liste offen und der Grund steht auf der Zeile, und ein Projekt-Schreiben dessen aufgelöster Pfad (symlinks folgend) das Arbeitsverzeichnis verlässt wird mit Grund verweigert. Die Einstellungszeilen nennen woher ihre wirksamen Werte kommen und den Zustimmungsstand des Projekts.
- Die Standardwerte sind eine Bedienung von Pi, nicht von spirits. Zum Speichern des **Standardmodells** rufst du `/model` ohne Argument auf, wählst einen Kandidaten und drückst Strg+S (`app.models.save`); in der Auswahl heißt die Zeile dann `set as default`.
- Die **Standard-thinking-Stufe** getrennt gespeichert, auf dem Auswahlbildschirm von `/thinking` mit Strg+S (`app.thinking.save`). Ein gespeichertes Modell ändert den thinking-Standard nicht, und ein gespeicherter thinking-Standard ändert kein Modell.
- Bevor du `spirits/auto` als Standard speicherst setze ein `models.normal` das eine neue Sitzung auflösen kann – zum Beispiel `/spirits-role normal model <provider/id>` was sofort in die Projektdatei schreibt (die Projektdatei erst nach Zustimmung; schreibe mit `global` in die Benutzerdatei). Wer eine neue Sitzung ohne Routing antworten lassen will lasse ein physisches Modell in `defaultProvider` / `defaultModel`.
- Außerhalb eines Terminals gibt es kein Bildschirm, das man drücken könnte: dauerhaft wird über die `settings.json` selbst, und das Modell beim Start kommt über `--model`. `--model` ändert nur die Wahl und schreibt nichts, und `defaultProvider` / `defaultModel` werden nur beim Start gelesen. Nachzusehen ist das in der Datei oder mit `/spirits-role status` in einer Sitzung, die die Einstellungen liest.
- Ohne `models.strong` bleibt alles still als normal. Ein konfiguriertes, aber unbenutzbares strong-Ziel (unbekannte ID, Provider ohne Zugangsdaten) fällt auf normal zurück und meldet das genau einmal pro Run.
- Das Badge nennt die Rolle, auf der die **nächste** Anfrage liefe, nicht die Rolle der letzten. Es wird neu gezeichnet, wann immer sich der Zustand dahinter geändert haben kann: beim Sitzungsstart, beim Senden einer Eingabe, beim Wechsel zwischen Zweigen, beim Sperren einer Rolle, wenn ein Run abgeklungen ist, und wenn der Host sein Modell oder sein Thinking-Level umstellt. Die Zustände sind `[normal]` und `[strong]` mit dem aufgelösten Thinking-Level dahinter (`[strong high]`), `[off]` solange ein physikalisches Modell gewählt ist, und `[!]` wenn das Routing gilt und gar kein Modell aufgelöst wird.
- Neben der Rolle, auf einem eigenen Status-Key, nennt die Fußzeile das physische Modell, das antworten würde – ohne Provider-Präfix und auf 24 Zeichen gekürzt (`abcdefghijklmnopqrstuvw…`). Dort steht nichts, solange das Routing abgeschaltet ist oder kein Modell antwortet, denn die Statistikzeile des Hosts nennt das Sitzungsmodell bereits.
- Ein Schritt, der über seinen Run hinaus weiterläuft, kommt zurück, wenn man die Sitzung wieder öffnet, in der er weiterlief (`--resume`, ein Fork oder ein Start am Ende des Zweigs), und das Badge wird aus ihm gezeichnet: die erste Eingabe nach dem Wiederöffnen läuft auf der Rolle, die der Schritt gesetzt hatte. `models.*` wird bei jeder Auflösung aus den Dateien gelesen darum erreichen Hand-Änderungen der Rollen-Einstellungsdateien Badge und Routing bei der nächsten Zeichnung; Hand-Änderungen von Pi's eigenen Schlüsseln (`defaultProvider` / `defaultModel`) brauchen weiterhin `/reload` denn Pi liest sie einmal beim Laden.


- Sperre mit `/spirits-role <normal|strong>` und den ganzen Stand mit `/spirits-role status`: Routing-Zustand, Sperre, Schreibziel und Zustimmungsstand des Projekts, der laufende Schritt, die letzte Anfrage und die aufgelösten normal- / strong-Ziele je woher sie kamen.
- **BREAKING** (seit den Rollen-Einstellungen im Projekt-Scope): das Standard-Schreibziel von `/spirits-role` und der Liste ist die Projektdatei `.spirits/settings.json` statt der globalen Benutzerdatei, und `models.*` aus `.pi/settings.json` werden nicht mehr gelesen. Bestehende Benutzer-Einstellungen gelten weiter als Benutzer-Schicht; nichts wandert um oder wird gelöscht. Eine Projektdatei nimmt erst nach Zustimmung (Liste schliessen, `spirits/auto` wählen) an der Auflösung teil. Eine Rückkehr auf eine ältere Ausgabe liesse die Projektdatei ganz ungelesen: vor dem Zurückrollen mit `/spirits-role global ...` neu speichern solange die neue Ausgabe läuft – die ältere kann `global` nicht und Erholung wäre dort ein manuelles Kopieren der Schlüssel nach `~/.spirits/agent/settings.json`.

## Bekannte Einschränkungen

- Eine synchrone Schleife, die nach einem `await` startet, lässt sich nicht unterbrechen: Der Timeout greift nicht, und der ganze Prozess reagiert nicht mehr (Neustart nötig).
- Nur Linux x86_64.
- Das Role-Badge zeichnet auf der Statuszeile der Erweiterung und liegt damit auf einer eigenen Zeile unter der Modellanzeige des Hosts; Position und Löschen teilt es mit dem Host nicht. Role-Befehle sind `/spirits-role ...`; der `/model`-Befehl des Hosts kennt kein Role-Argument.
- Startet man in einer Sitzung mit physikalischem Modell einen Schritt, der eine Rolle erwartet, fragt die Erweiterung vorher: die Anfrage sagt, dass die Rolle jetzt nicht benutzt wird und wie man das Routing wieder einschaltet, und wartet 10 Sekunden. Lässt man sie ablaufen oder wählt »weiterfahren«, wird die Eingabe gesendet; wählt man »abbrechen« oder drückt Escape, wird nichts gesendet und der Schritt steht wieder dort, wo die Eingabe ihn vorgefunden hat. Die Frage gibt es nur im interaktiven Terminal, und von einer anderen Erweiterung gesendete Eingaben fragt sie nie – ein skriptgesteuertes Sitzung läuft nicht davon los.
- Die Modell-Liste des Hosts zeigt das Routing-Modell als `spirits  auto` (`--list-models` mit context window 0 weil es je Anfrage aufgelöst wird).
- Nur das eigene `update` des Hosts ist über `spirits` nicht erreichbar: `spirits update <weitere argumente>` wird abgelehnt und nennt den Direktstartbefehl auf der mitgelieferten Bun des Sets und dem npm-Einstiegspunkt ohne Erweiterungsargument. `spirits -- update ...` trägt das Erweiterungsbündel, und der Host dispatcht einen Befehl nur aus seinem ersten Argument. Die übrigen Befehle (`install`, `remove`, `uninstall`, `list`, `config`, `auth`, `mcp`) laufen wie getippt; dieser Start trägt kein Erweiterungsargument, und die globale Registrierung eines gewöhnlichen `spirits install <source>` liegt ohne eigene Angabe in `~/.spirits/agent`.
- Keine automatischen Updates. Aktualisieren mit `spirits update` oder erneutem Installer-Lauf.
- Der erste Start braucht Netzwerk: Er lädt den Abhängigkeitsbaum des angepinnten Pi npm-Pakets (`pi-node-modules.tar.gz`), die mitgelieferte Bun (`bun.tgz`) und das Erweiterungsbündel nach `~/.spirits/managed-pi`. Das Set behält beide Tarballs neben dem entpackten Baum, ist also größer als der entpackte Baum allein; die Größen stehen pro Release in `docs/spirits-host-upgrade.md`. Spätere Starts prüfen das Set lokal; `spirits managed-pi repair` baut es neu. `PI_OFFLINE=1` gilt für `spirits update`, nicht für das Managed-Set.
- `rlm` wartet synchron auf das Kind. Ohne Angabe oder mit `parallel: false` werden Aufrufe serialisiert; `parallel: true` führt bis zu 4 lesende Kind-Agenten in derselben REPL gleichzeitig aus (ab dem 5. wird gewartet), und Kind-Werkzeugaufrufe sind auf 100 begrenzt (der 101. bricht ab). Fan-out mit späterer Ergebnisabholung wurde im M5-Gate als No-Go entschieden (docs/decisions/m5-gate.md) und bleibt außerhalb des Rahmens.
- Jeder `rlm`-Aufruf begrenzt einen Kindlauf standardmäßig auf 10 Minuten; `rlm.timeoutMinutes` (positive ganze Zahl, Minuten) in der `settings.json` des Agent-Verzeichnisses ändert die Grenze – ein fehlender oder ungültiger Wert lässt den Standard.
- Konfiguration, Sitzungen und Authentifizierung liegen in `~/.spirits/agent/` (oder in `SPIRITS_CODING_AGENT_DIR`). Externe Erweiterungen gehören nach `~/.spirits/agent/extensions/`.
- **BREAKING**: Die alte Variable `PI_CODING_AGENT_DIR` wird nicht mehr gelesen. Der Standardpfad `~/.spirits/agent/` bleibt gleich, bestehende Daten funktionieren weiter.
- **BREAKING**: Der installierte Launcher und der Host lesen `.env`, `.env.local`, `.env.<NODE_ENV>` und den `bunfig.toml`-Preload des Projekts im Startverzeichnis nicht mehr. API-Schlüssel und andere Variablen im Shell mit `export` setzen oder vor dem Startbefehl angeben.
- Install-Telemetrie und Pi-attribuierte Provider-Header sind standardmässig aus. Sie lassen sich nicht über `settings.json` aktivieren; dafür `PI_TELEMETRY=1` setzen.

## Sicherheit

Vom Modell erzeugter Code läuft mit denselben Betriebssystem-Rechten wie der spirits-Prozess. Der vm-Kontext und `node:vm` sind keine Sicherheitsgrenze. Für nicht vertrauenswürdige Repositories oder Automatisierung sollte spirits in einer isolierten Umgebung betrieben werden, gemäss der Containerization-Empfehlung von Pi. Remote-Importe über `use()` sind standardmässig abgelehnt.

## Entwicklung

Quellcode-Läufe benötigen Bun >= 1.4.0 (1.5.0 oder neuer empfohlen); der installierte Launcher benutzt die verifizierte Bun des Sets. Node.js dient nur dem Lockfile-Gate und einigen Skripten.

```sh
git clone https://github.com/betiz0/spirits.git
cd spirits
bun install --frozen-lockfile   # ein Workspace, eine bun.lock
bun run check                   # biome + tsc für scripts + tsc für packages/spirits, ohne Umschreiben
bun run check:fast              # schnelle lokale Typprüfung (Bun >= 1.5.0); check bleibt maßgeblich
bun run fix                     # die schreibende Variante
bun run test:fast               # schneller Durchlauf ohne Integrationstest
bun run test:all                # alle Tests; Integrationstest in eigenem Prozess
```

Entwicklungsbuild starten:

```sh
# aus dem Repository-Wurzelverzeichnis
bun packages/spirits/bin/spirits.ts
```

Ein Lauf aus dem Quellcode holt nichts selbst, darum braucht er zuerst das Managed-Set:

```sh
bun packages/spirits/bin/spirits.ts managed-pi install
# oder auf einen lokal gebauten Manifest zeigen
SPIRITS_MANAGED_PI_MANIFEST_URL=http://host/manifest.json bun packages/spirits/bin/spirits.ts -- --version
```

Die Host-Typen kommen aus den angepinnten devDependencies `@earendil-works/pi-coding-agent` und `@earendil-works/pi-tui`; `tsc` prüft die Erweiterung gegen dieselben Deklarationen, die der Host mitliefert. Der Launcher-Bau braucht keinen Pi-Quellcode: zuerst `bun scripts/build-managed-pi-inputs.ts --version <version> --out dist`, dann `bun scripts/build-binaries.ts --version <version> --inputs dist`. Der normale Einstieg ist Shell plus JS; nur der Migrations-Bootstrap wird kompiliert. `build-managed-pi-inputs.ts` akzeptiert außerdem `--cache-dir <dir>` (oder `--cache-dir=<dir>`), um einen verifizierten Pi-npm-Baum und ein Bun-Tarball aus einem lokal kontrollierten Verzeichnis wiederzuverwenden; es muss von `--out` getrennt liegen, und seine Metadaten landen nie in der Distribution.

Mit `SPIRITS_DEV=1` werden Beschreibung, Dauer und Ergebnisart jeder Zelle auf stderr protokolliert.

## Dokumentation

- Gesamtdesign: [`docs/spirits-design.md`](docs/spirits-design.md)
- Startpfade und Managed-Set: [`docs/spirits-default-launch.md`](docs/spirits-default-launch.md), [`docs/spirits-managed-pi.md`](docs/spirits-managed-pi.md)
- Host-Version aktualisieren und zurückrollen: [`docs/spirits-host-upgrade.md`](docs/spirits-host-upgrade.md)
- Phasendesigns: [`docs/spirits-m1-repl.md`](docs/spirits-m1-repl.md), [`docs/spirits-m2-distribution.md`](docs/spirits-m2-distribution.md), [`docs/spirits-m3-rlm.md`](docs/spirits-m3-rlm.md), [`docs/spirits-m4-harness.md`](docs/spirits-m4-harness.md), [`docs/spirits-m5-phase2.md`](docs/spirits-m5-phase2.md)
- Paketdetails: [`packages/spirits/README.md`](packages/spirits/README.md)
- Der Host Pi: [pi.dev](https://pi.dev), [earendil-works/pi](https://github.com/earendil-works/pi)

## Lizenz

MIT. Der Copyright-Hinweis des Upstream-Projekts Pi bleibt in [`LICENSE`](LICENSE) erhalten; die Datei hält auch fest, dass spirits ein eigenständiges Werk ist, das auf Pi läuft, und keine Ableitung seines Quellcodes. Prime Agent dient nur als Architekturreferenz; es wurde kein Code daraus übernommen.

## Danksagung

- [Pi](https://github.com/earendil-works/pi) von Mario Zechner und Mitwirkenden — Upstream-Agent-Harness.
- [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) von Prime Intellect — Referenzarchitektur für das RLM-artige Ausführungsmodell.
