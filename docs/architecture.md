# Architektur

Dieses Dokument erklärt, wie FlungDo aufgebaut ist: welche Teile es gibt, wer mit wem spricht
und welche Regeln dabei gelten. Abläufe Schritt für Schritt stehen in
[Prozesse](processes.md), das Datenmodell in [Datenmodell](data-model.md).

**Inhalt**

1. [Auf einen Blick](#1-auf-einen-blick)
2. [Systemkontext](#2-systemkontext)
3. [Electron-Prozesse](#3-electron-prozesse)
4. [Drei Schichten](#4-drei-schichten)
5. [Module im Detail](#5-module-im-detail)
6. [Speicherung](#6-speicherung)
7. [KI-Eingabe](#7-ki-eingabe)
8. [Sicherheit](#8-sicherheit)
9. [Ordnerstruktur](#9-ordnerstruktur)

---

## 1. Auf einen Blick

| Frage | Antwort |
|---|---|
| Was ist es? | Desktop-App für Windows (Electron), komplett lokal |
| Wie ist der Code geteilt? | Drei Schichten: **UI** → **Logik** → **Speicherung** |
| Wo liegen die Daten? | SQLite-Datei `%APPDATA%\FlungDo\flungdo.db` |
| Wie sprechen UI und Daten miteinander? | Nur über IPC, freigegeben durch ein Preload-Skript |
| Was macht die KI? | Wandelt Freitext in Vorschläge um, lokal über Ollama. Prüfen und Datum rechnen macht der Code |
| Was ist das wichtigste Prinzip? | Die Logik besteht aus reinen Funktionen: `(Daten, Eingabe) → neue Daten` |

## 2. Systemkontext

FlungDo hat keinen Server und kein Konto. Es gibt nur drei Dinge außerhalb der App: den
Nutzer, das Dateisystem und optional ein lokal laufendes Ollama.

```mermaid
flowchart LR
    user(["👤 Nutzer"])
    app["<b>FlungDo</b><br/>Electron-App"]
    fs[("Dateisystem<br/>%APPDATA%\FlungDo")]
    ollama["Ollama<br/>127.0.0.1:11434<br/><i>optional</i>"]
    export[/"Export-Datei<br/>*.json"/]

    user -- "klickt, tippt,<br/>Strg+Leerzeichen" --> app
    app -- "flungdo.db, Sicherungen,<br/>ai-settings.json" --> fs
    app -- "Freitext → JSON<br/>(nur bei KI-Eingabe)" --> ollama
    app <-- "Export / Import" --> export
```

Nichts verlässt den Rechner. Ohne Ollama funktioniert alles außer der KI-Eingabe.

## 3. Electron-Prozesse

Eine Electron-App besteht aus mehreren Prozessen mit unterschiedlichen Rechten. FlungDo
nutzt das bewusst als Sicherheitsgrenze:

```mermaid
flowchart TB
    subgraph renderer["Renderer-Prozess · Chromium · <b>kein Node, Sandbox</b>"]
        ui["React-UI<br/>src/renderer"]
        core1["Logik<br/>src/core"]
        ui --> core1
    end

    subgraph preload["Preload · src/preload"]
        bridge["contextBridge<br/>window.api"]
    end

    subgraph main["Main-Prozess · Node.js · <b>volle Rechte</b>"]
        ipc["IPC-Handler<br/>ipc.ts, registerCapture.ts"]
        storage["Speicherung<br/>src/main/storage"]
        ai["KI-Dienst<br/>src/main/ai"]
        hotkey["Globaler Hotkey<br/>hotkey.ts"]
        core2["Logik<br/>src/core<br/>(Prüfen, Datum)"]
        ipc --> storage
        ipc --> ai
        ai --> core2
    end

    ui -- "window.api.*" --> bridge
    bridge -- "ipcRenderer.invoke" --> ipc
    hotkey -- "app:quick-capture" --> bridge
```

| Prozess | Darf | Darf nicht |
|---|---|---|
| **Renderer** | React rendern, `window.api` aufrufen, `src/core` nutzen | Dateien lesen, Node nutzen, Netzwerk zu Ollama |
| **Preload** | Genau die Funktionen aus `src/shared/ipc.ts` freigeben | Eigene Logik haben |
| **Main** | Dateien, SQLite, Dialoge, Ollama, Hotkey | UI darstellen |

Die IPC-Kanäle sind an einer Stelle definiert (`src/shared/ipc.ts`). Main, Preload und
Renderer importieren dieselbe Datei, so können Namen und Typen nicht auseinanderlaufen.

| Bereich | Kanäle | Zweck |
|---|---|---|
| Daten | `data:load`, `data:save` | Stand laden und speichern |
| Export/Import | `data:export`, `data:import-pick`, `data:import-confirm` | Dateidialoge laufen in Main |
| KI | `capture:analyze`, `capture:cancel`, `ai:status`, `ai:set-model` | Freitext analysieren, Modell wählen |
| App | `app:notices`, `app:quick-capture` | Hinweise aus Main, Hotkey gedrückt |
| Fenster | `window:minimize`, `window:toggle-maximize`, `window:close` | eigene Titelleiste |

## 4. Drei Schichten

Quer zu den Prozessen ist der Code in drei Schichten geteilt. **Abhängigkeiten zeigen nur
nach unten.**

```mermaid
flowchart TB
    ui["<b>UI</b> · src/renderer<br/>React-Komponenten, Zustand, Ansicht"]
    core["<b>Logik</b> · src/core<br/>reine Funktionen, keine Seiteneffekte"]
    store["<b>Speicherung</b> · src/main/storage<br/>Interface Storage: load / save / flush / backup / close"]
    shared["<b>Gemeinsame Typen</b> · src/shared<br/>AppData, IPC-Vertrag, Capture-Typen"]

    ui -->|"ruft Funktionen auf"| core
    ui -.->|"window.api (IPC)"| store
    core --> shared
    store --> shared
    ui --> shared
```

| Schicht | Aufgabe | Kennt nicht |
|---|---|---|
| **UI** | Anzeigen, Klicks in Aktionen übersetzen, Speichern anstoßen | Dateien, SQL, Node, Ollama-URL |
| **Logik** | Todos anlegen/ändern/sortieren, Deadlines, Kalender, Überfälliges, Datum aus Text | React, Electron, Node, Dateien |
| **Speicherung** | Datenstand dauerhaft und sicher ablegen | Regeln der App („Name muss eindeutig sein“) |

### Warum diese Trennung?

- **Testbar ohne Electron:** `src/core` läuft in Vitest ohne Fenster und ohne Datei.
- **Austauschbar:** In v2.0 wurde JSON durch SQLite ersetzt, ohne eine Zeile in `src/core`
  zu ändern. In v3.0 kam die KI-Eingabe dazu, ohne die Speicherung anzufassen.
- **Erzwungen, nicht nur vereinbart:** ESLint verbietet in `src/core` Importe von `react`,
  `electron`, `node:*`, `fs`, `path` und aus `src/main` (`eslint.config.mjs`).

### Eine reine Funktion als Beispiel

```ts
// src/core/todos.ts (vereinfacht)
export function toggleTodo(data: AppData, id: string): AppData {
  return {
    ...data,
    todos: data.todos.map((t) => (t.id === id ? { ...t, erledigt: !t.erledigt } : t))
  }
}
```

Keine Datei, kein Zufall, keine Uhrzeit. IDs und „jetzt“ kommen über einen `CoreContext`
von außen, damit Tests immer dasselbe Ergebnis liefern.

## 5. Module im Detail

```mermaid
flowchart LR
    subgraph R["src/renderer"]
        comps["components/<br/>todos, deadlines, exams,<br/>calendar, capture, sidebar, ui"]
        actions["state/actions.ts"]
        appStore["state/appStore.ts"]
        captureStore["state/captureStore.ts"]
        viewStore["state/viewStore.ts<br/>toastStore.ts"]
        comps --> actions
        comps --> captureStore
        comps --> viewStore
        actions --> appStore
        captureStore --> appStore
    end

    subgraph C["src/core"]
        todos["todos · deadlines · exams<br/>categories · links"]
        cal["dates · calendar"]
        restore["restore<br/>(Rückgängig)"]
        capture["capture/<br/>schema · validate ·<br/>resolveDate · cards"]
    end

    actions --> todos
    actions --> restore
    comps --> cal
    captureStore --> capture
    appStore -.->|"window.api.data"| M
    captureStore -.->|"window.api.capture"| M

    subgraph M["src/main"]
        mainIdx["index.ts<br/>Start, Fenster"]
        ipcTs["ipc.ts"]
        storageMod["storage/"]
        aiMod["ai/"]
    end
```

**UI-Zustand (`src/renderer/state`)**

| Datei | Hält | Besonderheit |
|---|---|---|
| `appStore.ts` | den ganzen Datenstand (`AppData`) | speichert gebündelt 200 ms nach der letzten Änderung |
| `actions.ts` | nichts, nur Funktionen | jede Aktion ruft genau eine Funktion aus `core` auf |
| `captureStore.ts` | Text, Phase, Vorschau-Karten der KI-Eingabe | ignoriert Antworten überholter Analysen |
| `viewStore.ts` | Tag/Woche und angezeigter Tag | nur Ansicht, Modus in localStorage |
| `toastStore.ts` | Hinweise unten im Fenster | auch „Rückgängig“ und Speicherfehler |

Der Zustand nutzt `useSyncExternalStore` aus React, keine Zustands-Library: Ein Store ist
eine Variable plus eine Liste von Listenern.

## 6. Speicherung

```mermaid
classDiagram
    direction LR
    class Storage {
        <<interface>>
        +load() Promise~AppData~
        +save(data) Promise~void~
        +flush() Promise~void~
        +backup(tag) Promise~string~
        +close() Promise~void~
    }
    class SqliteStorage {
        -db
        -saved : SavedState
        schreibt nur geänderte Zeilen
    }
    class JsonStorage {
        -queue
        atomisches Schreiben
    }
    class UnavailableStorage {
        lehnt alles ab
    }
    Storage <|.. SqliteStorage : Standard
    Storage <|.. JsonStorage : Übernahme aus 1.x
    Storage <|.. UnavailableStorage : Datenbank defekt

    class createStorage {
        <<function>>
        wählt beim Start
    }
    createStorage ..> Storage
```

- **`SqliteStorage`** ist der Normalfall. Nach außen nimmt es den ganzen Datenstand entgegen,
  intern vergleicht es mit dem zuletzt gespeicherten Stand (`diff.ts`) und schreibt nur
  geänderte Zeilen, alles in einer Transaktion. Die SQL-Abfragen stehen in kleinen
  Repository-Dateien (`sqlite/repositories/*.ts`), ohne ORM.
- **`JsonStorage`** liest und schreibt `todo-data.json`. Es wird nur noch genutzt, wenn die
  Übernahme aus 1.x scheitert, und für Vergleichsmessungen.
- **`UnavailableStorage`** springt ein, wenn die Datenbank sich nicht öffnen lässt. Lieber
  gar nicht speichern als eine kaputte Datei mit leeren Daten überschreiben.
- **Ein Vertrag für alle:** `__tests__/storageContract.ts` ist eine Testsuite, die jede
  Implementierung bestehen muss.

Wie `createStorage` entscheidet, zeigt [Prozesse → App-Start](processes.md#1-app-start).

## 7. KI-Eingabe

Die KI-Eingabe folgt denselben Schichten. Das Modell ist dabei nur ein austauschbarer
Baustein, der Text in Rohdaten verwandelt. Alles danach macht deterministischer Code.

```mermaid
flowchart LR
    text["Freitext<br/><i>„Freitag Abgabe Statistik,<br/>Mama anrufen“</i>"]
    provider["AiProvider<br/>OllamaProvider · FakeProvider"]
    validate["validateCaptureOutput<br/><b>core</b>"]
    resolve["resolveDate<br/><b>core</b>"]
    cards["cardsFromEntries<br/><b>core</b>"]
    preview["Vorschau-Karten<br/>ändern · entfernen"]
    apply["applyCards<br/><b>core</b>"]
    data[("AppData")]

    text --> provider -->|"unvertrautes JSON"| validate
    validate -->|"geprüfte Einträge"| resolve
    resolve --> cards --> preview -->|"Übernehmen"| apply --> data
```

| Baustein | Ort | Aufgabe |
|---|---|---|
| `AiProvider` | `src/main/ai/Provider.ts` | Schnittstelle: `extract(request) → unknown` |
| `OllamaProvider` | `src/main/ai/OllamaProvider.ts` | ruft `/api/chat` mit JSON-Schema, Temperatur 0, Timeout 60 s |
| `FakeProvider` | `src/main/ai/FakeProvider.ts` | feste Antworten für Tests und Entwicklung |
| `parseInput` | `src/main/ai/parseInput.ts` | Ablauf mit einem Wiederholungsversuch, Fehler als Ergebnis |
| `validateCaptureOutput` | `src/core/capture/validate.ts` | prüft jeden Eintrag einzeln, verwirft Kaputtes |
| `resolveDate` | `src/core/capture/resolveDate.ts` | „übernächsten Freitag“ → `2026-12-25` |
| `cards`, `applyCards`, `removeCreated` | `src/core/capture/cards.ts` | Karten bauen, anlegen, rückgängig machen |
| Prompt | `src/main/ai/prompt.de.md` | als Datei, damit er lesbar und versioniert ist |

Regeln, die überall gelten:

- **Modellausgabe ist unvertraut.** Sie wird nur gegen das Schema geprüft, nie ausgeführt.
- **Das Modell rechnet kein Datum.** Es schreibt nur ab, was im Text steht.
- **Nichts wird ohne Bestätigung gespeichert**, und „Übernehmen“ lässt sich rückgängig machen.
- **Fehler sind Ergebnisse** (`AnalyzeResult`), keine Ausnahmen. Der Text geht nie verloren.
- **Nichts wird geloggt.** Eingaben und Antworten landen weder in Dateien noch in der Konsole.

## 8. Sicherheit

| Maßnahme | Wo | Warum |
|---|---|---|
| `contextIsolation`, `sandbox`, kein `nodeIntegration` | `src/main/index.ts` | Der Renderer kann nicht auf Node oder Dateien zugreifen |
| Nur `window.api` | `src/preload/index.ts` | kleine, getypte Angriffsfläche |
| Navigation und `window.open` gesperrt | `src/main/index.ts` | Fremde Seiten bekämen sonst Zugriff auf `window.api` |
| Daten aus dem Renderer werden geprüft | `ipc.ts` → `migrate()` | Die Datenbank soll nie Ungültiges enthalten |
| Dateipfade bleiben in Main | `ipc.ts` | Der Renderer sieht nur Dateinamen zur Anzeige |
| KI-Anfragen begrenzt | `registerCapture.ts` | max. 1.000 Zeichen, 100 Kategorien, eine Analyse gleichzeitig |
| Nur eine Instanz | `requestSingleInstanceLock` | Zwei Fenster würden sich gegenseitig überschreiben |

## 9. Ordnerstruktur

```
src/
├── core/                 Logik: reine Funktionen, mit Tests in __tests__/
│   ├── todos.ts          anlegen, ändern, sortieren, gruppieren
│   ├── deadlines.ts      Deadlines und Verknüpfung mit Todos
│   ├── exams.ts          Prüfungen und Countdown
│   ├── categories.ts     Kategorien (eindeutige Namen, mindestens eine)
│   ├── dates.ts          ISO-Datum, Wochen nach ISO 8601
│   ├── calendar.ts       Kalender-Raster (Woche/Monat)
│   ├── restore.ts        Rückgängig nach dem Löschen
│   └── capture/          KI-Eingabe: Schema, Prüfung, Datum, Karten
├── main/                 Main-Prozess (Node)
│   ├── index.ts          Start, Fenster, Single Instance
│   ├── ipc.ts            IPC-Handler für Daten, Export, Import, Fenster
│   ├── hotkey.ts         globaler Hotkey Strg+Leerzeichen
│   ├── dataTransfer.ts   Export/Import ohne Electron (testbar)
│   ├── storage/          Storage-Interface, SQLite, JSON, Migrationen, Sicherungen
│   └── ai/               Provider, parseInput, Einstellungen, Prompt
├── preload/index.ts      die einzige Brücke: window.api
├── renderer/             React-UI
│   ├── components/       Widgets und UI-Bausteine
│   ├── state/            Stores und Aktionen
│   └── styles/           Tailwind und CSS-Variablen (Hell/Dunkel)
└── shared/               Typen, die alle kennen: AppData, IPC-Vertrag
```
