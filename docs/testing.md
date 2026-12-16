# Tests und CI

Wie FlungDo geprüft wird: was getestet wird, warum gerade so, und was bei jedem Push auf
GitHub automatisch läuft.

**Inhalt**

1. [Überblick](#1-überblick)
2. [Teststrategie](#2-teststrategie)
3. [Die wichtigsten Testarten](#3-die-wichtigsten-testarten)
4. [CI und Release](#4-ci-und-release)
5. [Manuelle Prüfungen](#5-manuelle-prüfungen)
6. [Befehle](#6-befehle)

---

## 1. Überblick

| | |
|---|---|
| Testwerkzeug | Vitest |
| Tests (Stand v3.1.0) | **248** in 25 Dateien, Laufzeit ≈ 3 s |
| Braucht Electron? | nein |
| Braucht Ollama oder Netzwerk? | nein (FakeProvider, gemocktes `fetch`) |
| Weitere Prüfungen | TypeScript (`strict`), ESLint inkl. Architekturregel, Prettier |
| Automatisch | GitHub Actions bei jedem Push und Pull Request |

## 2. Teststrategie

Getestet wird dort, wo Fehler am meisten kosten: in der Logik (falsche Daten) und in der
Speicherung (verlorene Daten). Die UI ist bewusst dünn gehalten und wird von Hand geprüft.

```mermaid
flowchart TB
    subgraph auto["Automatisch · npm test · CI"]
        core["<b>Logik</b> · src/core<br/>120 Tests<br/>reine Funktionen, keine Mocks nötig"]
        storage["<b>Speicherung</b> · src/main/storage<br/>67 Tests<br/>echte Dateien in temp-Ordnern"]
        ai["<b>KI-Anbindung</b> · src/main/ai<br/>42 Tests<br/>FakeProvider, gemocktes fetch"]
        misc["<b>Export/Import</b> 7 · <b>Eval-Auswertung</b> 12"]
    end
    subgraph manual["Manuell"]
        evalrun["<b>Evaluation</b> · npm run eval<br/>40 Sätze gegen echtes Ollama"]
        perf["<b>Performance</b> · bench, measure<br/>1.000 bis 10.000 Todos"]
        ui["<b>UI und Installer</b><br/>Checkliste in packaging.md"]
    end
```

| Bereich | Tests | Was abgesichert wird |
|---|---:|---|
| `src/core` (Todos, Deadlines, Kategorien, Prüfungen, Kalender, Daten, Rückgängig) | 77 | Regeln der App, ISO-Wochen, Überfälliges, Verknüpfung Todo ↔ Deadline |
| `src/core/capture` (Prüfung, Datum, Karten) | 43 | `resolveDate` allein 21 Tests: Monats-/Jahreswechsel, Schaltjahr, Sommerzeit, „übernächster“ |
| `src/main/storage` (SQLite, JSON, Übernahme, Sicherung) | 67 | Vertragstests, Migration aller alten Formate, atomares Schreiben, Übernahme aus 1.x |
| `src/main/ai` (Provider, parseInput, Einstellungen) | 42 | Timeouts, Abbruch, kaputte Antworten, Wiederholung, Nutzertext nur als Daten |
| `src/main/dataTransfer.ts` | 7 | Export/Import, ungültige Dateien, Sicherung vor Import |
| `eval/score.ts` | 12 | die Bewertungslogik der Evaluation selbst |

## 3. Die wichtigsten Testarten

### Reine Funktionen ohne Mocks

Weil `src/core` nur aus reinen Funktionen besteht, sieht fast jeder Test gleich aus:
Daten rein, Ergebnis prüfen. IDs und Uhrzeit kommen über einen festen `CoreContext`, damit
jeder Lauf dasselbe Ergebnis liefert.

```ts
// src/core/__tests__/deadlines.test.ts
it('Todo abhaken markiert die Deadline als erledigt', () => {
  const { data, todoId, deadlineId } = setup()
  const done = toggleTodo(linkTodo(data, todoId, deadlineId), todoId)
  expect(isDeadlineDone(done, done.deadlines[0]!)).toBe(true)
})
```

### Vertragstests für die Speicherung

Eine Testsuite, mehrere Implementierungen. `storageContract.ts` beschreibt, was **jede**
Speicherung können muss: speichern, schließen, neu öffnen, laden, und alles muss identisch
zurückkommen, auch Sonderzeichen, leere Listen, 10.000 Todos und die Reihenfolge.

```mermaid
flowchart LR
    contract["storageContract.ts<br/>runStorageContract(name, create)"]
    json["JsonStorage.contract.test.ts"]
    sqlite["SqliteStorage.contract.test.ts"]
    future["… jede künftige Speicherung"]
    contract --> json
    contract --> sqlite
    contract -.-> future
```

So konnte SQLite in v2.0 eingeführt werden mit der Gewissheit, dass es sich nach außen genau
wie die alte JSON-Speicherung verhält.

### Migrationstests mit echten alten Dateien

In `src/main/storage/__tests__/fixtures/` liegen Datenstände aller Versionen (`v1.json` bis
`v4.json`). Die Tests laden jede davon und prüfen, dass nichts verloren geht. Die Übernahme
in die Datenbank (`adoptJson.test.ts`) wird auch im Fehlerfall getestet: Wenn der Vergleich
scheitert, muss die JSON-Datei unverändert aktiv bleiben.

### KI ohne KI testen

Die KI-Anbindung wird ohne Modell getestet:

- `FakeProvider` liefert feste Antworten, auch absichtlich kaputte.
- `OllamaProvider` bekommt ein gemocktes `fetch`: Timeout, Verbindungsfehler, HTTP 500,
  ungültiges JSON, Abbruch durch den Nutzer.
- Tests stellen sicher, dass der Nutzertext dem Modell nur als Daten übergeben wird (nicht
  als Anweisung) und dass außer dem Modellnamen nichts gespeichert wird.

Ob ein echtes Modell gut genug ist, misst die [Evaluation](evaluation.md), getrennt von den
Tests.

### Architekturregel als Lint-Fehler

Dass `src/core` rein bleibt, ist kein Versprechen, sondern eine ESLint-Regel
(`no-restricted-imports` in `eslint.config.mjs`). Ein `import fs from 'node:fs'` in
`src/core` lässt die CI scheitern.

## 4. CI und Release

```mermaid
flowchart LR
    push(["git push main<br/>oder Pull Request"])
    tag(["git tag v3.1.0<br/>git push --tags"])

    subgraph ci["CI · ci.yml · ubuntu-latest"]
        direction TB
        c1["npm ci"] --> c2["typecheck"] --> c3["lint"] --> c4["test"] --> c5["build"]
    end

    subgraph rel["Release · release.yml · windows-latest"]
        direction TB
        r1["npm ci"] --> r2["typecheck"] --> r3["test"] --> r4["npm run dist<br/>electron-builder"] --> r5["gh release create<br/>FlungDo-Setup-x.y.z.exe"]
    end

    push --> ci
    tag --> rel
    r5 --> gh[("GitHub Releases")]
```

| Workflow | Auslöser | Läuft auf | Ergebnis |
|---|---|---|---|
| **CI** (`.github/workflows/ci.yml`) | jeder Push auf `main`, jeder Pull Request | Linux (schneller Start) | grüner oder roter Haken |
| **Release** (`.github/workflows/release.yml`) | Tag `v*` | Windows | Installer als GitHub Release |

Die CI läuft auf Linux, weil der Code plattformunabhängig ist und Linux-Runner schneller
starten. Das Electron-Programm selbst wird dort gar nicht heruntergeladen
(`ELECTRON_SKIP_BINARY_DOWNLOAD`). Nur der Installer wird unter Windows gebaut.

## 5. Manuelle Prüfungen

| Was | Wie | Ergebnis in |
|---|---|---|
| Modellqualität | `npm run eval -- --provider ollama --model gemma3:4b` | [evaluation.md](evaluation.md) |
| Speichergeschwindigkeit | `npm run bench` | [performance.md](performance.md) |
| Echte App mit vielen Daten | `node scripts/seed.mjs` + `node scripts/measure.mjs` | [performance.md](performance.md) |
| Installer, Update von 1.x, Deinstallation | Checkliste | [packaging.md](packaging.md) |

## 6. Befehle

```bash
npm test             # alle Tests einmal
npm run test:watch   # Tests bei jeder Änderung
npm run typecheck    # TypeScript für Main und Renderer
npm run lint         # ESLint (inkl. Architekturregel)
npm run bench        # Speicherung messen
```
