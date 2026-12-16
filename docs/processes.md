# Prozesse

Was passiert Schritt für Schritt, wenn FlungDo startet, wenn man ein Todo abhakt oder die
KI-Eingabe benutzt? Jeder Ablauf hat ein Diagramm und darunter die Stellen im Code.
Den Aufbau dahinter erklärt [Architektur](architecture.md).

**Inhalt**

1. [App-Start](#1-app-start)
2. [Etwas ändern und speichern](#2-etwas-ändern-und-speichern)
3. [Löschen mit Rückgängig](#3-löschen-mit-rückgängig)
4. [KI-Eingabe](#4-ki-eingabe)
5. [Export und Import](#5-export-und-import)
6. [Übernahme der Daten aus FlungDo 1.x](#6-übernahme-der-daten-aus-flungdo-1x)
7. [Beenden](#7-beenden)

---

## 1. App-Start

```mermaid
sequenceDiagram
    autonumber
    participant OS as Windows
    participant Main as Main-Prozess
    participant Store as createStorage
    participant AI as createAiService
    participant Win as Fenster (Renderer)

    OS->>Main: FlungDo.exe starten
    Main->>Main: requestSingleInstanceLock()
    alt läuft schon
        Main-->>OS: beenden, altes Fenster nach vorne holen
    end
    Main->>Store: Speicherung wählen
    Store-->>Main: SqliteStorage (oder JsonStorage / UnavailableStorage)
    Main->>Main: IPC-Handler registrieren
    Main->>AI: Einstellungen lesen, Provider bauen
    Main->>Win: Fenster erzeugen (unsichtbar)
    Main->>Main: Strg+Leerzeichen registrieren
    Win->>Main: data:load
    Main-->>Win: AppData
    Win->>Main: app:notices
    Main-->>Win: Hinweise (z. B. „Übernahme fehlgeschlagen“)
    Win->>Win: rendern, ready-to-show → Fenster zeigen
```

Das Fenster wird erst gezeigt, wenn der Inhalt gerendert ist (`ready-to-show`), damit nichts
weiß aufblitzt. Solange die Daten nicht geladen sind, speichert der Renderer nichts. Sonst
könnte ein leerer Stand die echten Daten überschreiben.

### Welche Speicherung genommen wird

```mermaid
flowchart TB
    start(["createStorage(dataDir)"])
    hasDb{"flungdo.db<br/>vorhanden?"}
    hasJson{"todo-data.json<br/>vorhanden?"}
    adopt["Übernahme aus 1.x<br/>(siehe Abschnitt 6)"]
    adoptOk{"geklappt?"}
    open["SQLite öffnen,<br/>Schema-Migrationen ausführen"]
    openOk{"geöffnet?"}
    sqlite(["✅ SqliteStorage"])
    json(["⚠️ JsonStorage<br/>+ Hinweis, nächster Start versucht es erneut"])
    unavailable(["⛔ UnavailableStorage<br/>kein Laden, kein Speichern + Hinweis"])

    start --> hasDb
    hasDb -- ja --> open
    hasDb -- nein --> hasJson
    hasJson -- nein --> open
    hasJson -- ja --> adopt --> adoptOk
    adoptOk -- ja --> open
    adoptOk -- nein --> json
    open --> openOk
    openOk -- ja --> sqlite
    openOk -- "nein (defekt oder<br/>neuere Version)" --> unavailable
```

Code: `src/main/index.ts`, `src/main/storage/createStorage.ts`

## 2. Etwas ändern und speichern

Beispiel: Ein Todo wird abgehakt.

```mermaid
sequenceDiagram
    autonumber
    actor U as Nutzer
    participant C as TodoItem
    participant A as actions.ts
    participant Core as core.toggleTodo
    participant S as appStore
    participant P as preload
    participant M as ipc.ts
    participant DB as SqliteStorage

    U->>C: Klick auf Häkchen
    C->>A: todoActions.toggle(id)
    A->>S: updateData(d => core.toggleTodo(d, id))
    S->>Core: alter Stand
    Core-->>S: neuer Stand (neues Objekt)
    S-->>C: React rendert sofort neu
    Note over S: 200 ms warten.<br/>Weitere Änderungen setzen<br/>den Timer zurück
    S->>P: window.api.data.save(stand)
    P->>M: IPC data:save
    M->>M: migrate(stand) prüft alles
    M->>DB: save(geprüfter Stand)
    DB->>DB: Vergleich mit letztem Stand (diff)
    DB->>DB: BEGIN · nur geänderte Zeilen · COMMIT
    DB-->>S: fertig
```

| Schritt | Warum so |
|---|---|
| UI ändert sich sofort, gespeichert wird später | Die App fühlt sich schnell an, auch wenn das Schreiben mal dauert |
| 200 ms Bündeln | Fünf schnelle Klicks ergeben einen Schreibvorgang statt fünf |
| `migrate()` vor dem Speichern | Main vertraut dem Renderer nicht blind |
| Nur geänderte Zeilen | Bei 10.000 Todos ≈ 25 ms statt über 200 ms ([Performance](performance.md)) |
| Eine Transaktion | Ganz oder gar nicht, nie ein halber Stand |

**Wenn das Speichern scheitert,** bleibt ein roter Hinweis mit „Erneut versuchen“ stehen, bis
es wieder klappt. Die Änderung bleibt in der UI erhalten.

Code: `src/renderer/state/actions.ts`, `src/renderer/state/appStore.ts`, `src/main/ipc.ts`,
`src/main/storage/sqlite/SqliteStorage.ts`, `src/main/storage/sqlite/diff.ts`

## 3. Löschen mit Rückgängig

FlungDo fragt beim Löschen nicht nach. Stattdessen gibt es 5 Sekunden lang „Rückgängig“.

```mermaid
sequenceDiagram
    autonumber
    actor U as Nutzer
    participant A as actions.ts
    participant Core as core
    participant T as Toast

    U->>A: Todo löschen
    A->>Core: snapshotTodo(stand, id)
    Core-->>A: {todo, index}
    A->>Core: deleteTodo(stand, id)
    A->>T: „‚Folien lesen‘ gelöscht“ + Rückgängig (5 s)
    opt innerhalb von 5 s
        U->>T: Rückgängig
        T->>Core: restoreTodo(aktueller Stand, snapshot)
        Core-->>T: Todo wieder an alter Stelle
    end
```

**Wichtig:** Rückgängig holt nicht den alten Gesamtstand zurück, sondern setzt genau das
gelöschte Element wieder ein. Änderungen, die man in den 5 Sekunden gemacht hat, bleiben so
erhalten. Was inzwischen nicht mehr passt, wird angepasst: Ist die Kategorie weg, kommt das
Todo in die erste Kategorie. Hat die Deadline inzwischen ein anderes Todo, fällt die
Verknüpfung weg.

Code: `src/core/restore.ts`, `src/renderer/state/toastStore.ts`

## 4. KI-Eingabe

Von „Freitag Abgabe Statistik, Mama anrufen“ zu zwei Einträgen.

```mermaid
sequenceDiagram
    autonumber
    actor U as Nutzer
    participant CS as captureStore
    participant RC as registerCapture
    participant PI as parseInput
    participant O as OllamaProvider
    participant Ol as Ollama (lokal)
    participant Core as core/capture

    U->>CS: Text eingeben, Enter (oder Strg+Leerzeichen)
    CS->>RC: capture.analyze(text, {heute, kategorien})
    RC->>RC: Eingabe prüfen, laufende Analyse abbrechen
    RC->>PI: parseInput(provider, text, kontext)
    PI->>O: extract(anfrage)
    O->>Ol: POST /api/chat (JSON-Schema, Temperatur 0)
    Ol-->>O: {"eintraege":[…]}
    O-->>PI: rohes JSON (unvertraut)
    alt falsche Form
        PI->>O: genau ein zweiter Versuch
    end
    PI->>Core: validateCaptureOutput(roh)
    Core-->>PI: gültige Einträge, Kaputtes einzeln verworfen
    PI->>Core: resolveDate("Freitag", heute)
    Core-->>PI: 2026-12-18
    PI-->>CS: {status: ok, entries}
    CS->>Core: cardsFromEntries(entries)
    CS-->>U: Vorschau-Karten
    U->>CS: Karten anpassen, „Übernehmen“
    CS->>Core: applyCards(stand, karten)
    Core-->>CS: neuer Stand + IDs der angelegten Einträge
    CS-->>U: „2 Einträge angelegt“ + Rückgängig
```

### Zustände der Eingabe

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> analyzing: Enter
    analyzing --> idle: Abbrechen (Text bleibt)
    analyzing --> preview: Ergebnis
    analyzing --> preview: Fehler → Karte mit Rohtext als Titel
    preview --> analyzing: Text geändert, erneut analysieren
    preview --> idle: Verwerfen (Text bleibt)
    preview --> idle: Übernehmen → Einträge angelegt
    idle --> [*]
```

### Was bei Fehlern passiert

| Fall | Ergebnis für den Nutzer |
|---|---|
| Ollama läuft nicht | Karte mit dem Text als Todo-Titel, Hinweis „Ollama nicht erreichbar“ |
| Timeout (60 s) | dasselbe, Hinweis auf Zeitüberschreitung |
| Antwort in falscher Form | ein zweiter Versuch, danach Karte mit Rohtext |
| Einzelner Eintrag kaputt | nur dieser fällt weg, die anderen werden angezeigt |
| Datum nicht verstanden | Karte zeigt „Datum fehlt“, statt zu raten |
| Text über 1.000 Zeichen | Hinweis „Der Text ist zu lang“ |
| Neue Analyse während einer laufenden | die alte wird abgebrochen, ihre Antwort ignoriert |

In keinem Fall geht der eingegebene Text verloren, und nichts wird ohne Klick auf
„Übernehmen“ gespeichert.

Code: `src/renderer/state/captureStore.ts`, `src/main/ai/registerCapture.ts`,
`src/main/ai/parseInput.ts`, `src/main/ai/OllamaProvider.ts`, `src/core/capture/`

## 5. Export und Import

```mermaid
sequenceDiagram
    autonumber
    actor U as Nutzer
    participant R as Renderer
    participant M as Main
    participant DB as Storage

    rect rgba(120,160,255,0.08)
    Note over U,DB: Export
    U->>R: Einstellungen → Exportieren
    R->>R: flushPendingSave() (letzte Änderung mitnehmen)
    R->>M: data:export
    M->>U: Speichern-Dialog
    M->>DB: flush() + load()
    M->>M: writeFileAtomic(datei, JSON)
    M-->>R: {saved, fileName}
    end

    rect rgba(255,170,90,0.08)
    Note over U,DB: Import, Schritt 1: prüfen
    U->>R: Importieren
    R->>M: data:import-pick
    M->>U: Öffnen-Dialog
    M->>M: lesen → JSON.parse → migrate()
    M->>M: geprüfte Daten in Main zwischenspeichern
    M-->>R: Vorschau: „12 Todos, 3 Deadlines …“
    end

    rect rgba(255,90,90,0.08)
    Note over U,DB: Import, Schritt 2: bestätigen
    U->>R: Bestätigen
    R->>R: flushPendingSave()
    R->>M: data:import-confirm
    M->>DB: backup("import")
    M->>DB: save(importierte Daten)
    M-->>R: neue Daten
    R->>R: replaceData(), Hinweis „vorheriger Stand gesichert“
    end
```

- Der Renderer bekommt **nie einen Dateipfad**, nur den Dateinamen zur Anzeige.
- Die geprüften Import-Daten bleiben **in Main**. Der Renderer kann sie zwischen Vorschau und
  Bestätigung nicht verändern.
- Das Export-Format ist `AppData` mit Versionsnummer, also dasselbe wie die alte JSON-Datei.
  Ein Export aus einer älteren Version lässt sich deshalb immer importieren.

Code: `src/main/ipc.ts`, `src/main/dataTransfer.ts`, `src/renderer/state/dataTransfer.ts`

## 6. Übernahme der Daten aus FlungDo 1.x

Der riskanteste Moment im Leben der App: Beim ersten Start von 2.0 wandern alle Daten aus
`todo-data.json` in die neue Datenbank. Jeder Schritt läuft erst, wenn der vorige geklappt hat.

```mermaid
flowchart TB
    s1["1 · JSON sichern<br/>todo-data.backup-vor-sqlite-*.json"]
    s2["2 · JSON lesen und mit migrate()<br/>auf Version 4 bringen"]
    s3["3 · in TEMPORÄRE Datenbank schreiben<br/>flungdo.db.tmp"]
    s4["4 · neu öffnen, alles zurücklesen"]
    s5{"5 · Anzahl und Inhalt<br/>identisch?"}
    s6["6 · flungdo.db.tmp → flungdo.db"]
    s7["7 · todo-data.json →<br/>todo-data.migrated.json"]
    ok(["✅ App läuft mit SQLite"])
    fail(["⚠️ tmp löschen, JSON bleibt aktiv,<br/>Hinweis in der App"])

    s1 --> s2 --> s3 --> s4 --> s5
    s5 -- ja --> s6 --> s7 --> ok
    s5 -- nein --> fail
    s1 -. Fehler .-> fail
    s2 -. Fehler .-> fail
    s3 -. Fehler .-> fail
```

Weil erst ganz am Ende umbenannt wird, gibt es **nie eine halb befüllte `flungdo.db`**. Die
JSON-Datei wird nur umbenannt, nie gelöscht.

Code: `src/main/storage/adoptJson.ts`, Tests in `src/main/storage/__tests__/adoptJson.test.ts`

## 7. Beenden

```mermaid
sequenceDiagram
    participant R as Renderer
    participant M as Main
    participant DB as Storage

    R->>R: beforeunload → wartende Änderung sofort speichern
    R->>M: data:save
    M->>M: will-quit: Hotkey freigeben
    M->>DB: close() (laufende Schreibvorgänge abwarten)
    DB-->>M: geschlossen
    M->>M: app.quit()
```

Code: `src/main/index.ts` (`will-quit`), `src/renderer/state/appStore.ts` (`beforeunload`)
