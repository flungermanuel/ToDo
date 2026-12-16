<div align="center">

<img src="build/icon.png" alt="FlungDo-Logo" width="96" />

# FlungDo

**Todos, Deadlines, Prüfungen und die Woche an einem Ort.**
Eine ruhige Desktop-App für Windows mit lokaler KI-Eingabe, ohne Konto, Server oder Cloud.

[![CI](https://github.com/flungermanuel/ToDo/actions/workflows/ci.yml/badge.svg)](https://github.com/flungermanuel/ToDo/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-3.1.0-blue)
![Plattform](https://img.shields.io/badge/plattform-Windows-0078D6)
![Tests](https://img.shields.io/badge/tests-248-brightgreen)

[Funktionen](#funktionen) · [Highlights](#technische-highlights) · [Architektur](#architektur) ·
[Schnellstart](#schnellstart) · [Dokumentation](#dokumentation)

<img src="docs/screenshot.png" alt="FlungDo: Tagesansicht mit Kategorien, Deadlines, Prüfungen und Kalender" width="860" />

</div>

## Worum es geht

Todos, Abgaben und Prüfungstermine landen im Studium schnell an drei verschiedenen Orten.
FlungDo bringt sie auf einen Bildschirm: links der Tag oder die Woche, rechts Deadlines,
Prüfungen und ein Kalender. Neue Einträge tippt man einfach als Satz:

> *Freitag Abgabe Statistik, Mama anrufen, Prüfung Analysis am 12. Februar*

Daraus werden drei Vorschläge (Deadline, Todo, Prüfung), die man prüft und mit einem Klick
übernimmt. Die KI läuft dabei lokal, kein Text verlässt den Rechner.

FlungDo ist ein persönliches Lernprojekt. Der Schwerpunkt liegt auf sauberer Architektur,
nachvollziehbarem Code und darauf, dass nie Daten verloren gehen.

## Funktionen

| | |
|---|---|
| ✅ **Todos** | Priorität in 5 Stufen, Unteraufgaben, Datum, farbige Kategorien |
| ⏰ **Deadlines** | nach Fälligkeit sortiert, Überfälliges markiert, optional mit einem Todo verknüpft |
| 🎓 **Prüfungen** | mit Countdown, die nächste hervorgehoben |
| 📅 **Tag & Woche** | Tagesansicht mit Fortschrittsbalken, Wochenansicht Mo–So (ISO-Kalenderwoche), Kalender-Widget |
| ✨ **KI-Eingabe** | Freitext → Vorschau-Karten → Übernehmen, auch per `Strg+Leerzeichen` aus jedem Programm |
| ↩️ **Rückgängig** | Löschen und KI-Übernahme lassen sich mit einem Klick zurücknehmen |
| 💾 **Export / Import** | als JSON-Datei, mit Nachfrage und automatischer Sicherung |
| 🌗 **Hell / Dunkel** | folgt der Systemeinstellung, eigene schlanke Titelleiste |

<details>
<summary><b>Screenshot der KI-Eingabe</b></summary>
<br/>
<img src="docs/screenshot-ki-eingabe.png" alt="Vorschau-Karten der KI-Eingabe" width="860" />
</details>

## Technische Highlights

**1. Logik ohne Seiteneffekte.**
Die ganze Fachlogik (`src/core`) besteht aus reinen Funktionen: `(Daten, Eingabe) → neue Daten`.
Sie kennt weder React noch Dateien noch Electron, eine ESLint-Regel erzwingt das. Dadurch
ließ sich in v2.0 die Speicherung von JSON auf SQLite umstellen, ohne eine Zeile Logik zu ändern.

**2. Datenbank-Umstellung ohne Datenverlust.**
Beim Update auf 2.0 wandern alle Daten in eine SQLite-Datenbank: sichern, in eine temporäre
Datenbank schreiben, zurücklesen, vergleichen, erst dann umschalten. Scheitert ein Schritt,
läuft die App mit den alten Daten weiter. → [Ablauf](docs/processes.md#6-übernahme-der-daten-aus-flungdo-1x)

**3. KI, der man nicht blind vertraut.**
Ein kleines lokales Modell (Ollama, `gemma3:4b`) liefert nur Rohtext. Prüfen, Datum rechnen
(„übernächsten Freitag“) und Anlegen macht deterministischer, getesteter Code. Nichts wird ohne
Bestätigung gespeichert. Die Modellwahl ist mit 40 Testsätzen gemessen.
→ [Evaluation](docs/evaluation.md)

**4. Gemessen statt geraten.**
Mit 10.000 Todos war die App langsam. Die Messung zeigte: Engpass war das Rendern, nicht die
Datenbank. Drei gezielte Änderungen brachten −65 % Startzeit und −91 % beim Umschalten.
→ [Performance](docs/performance.md)

**5. Ein Vertrag für jede Speicherung.**
JSON- und SQLite-Speicherung bestehen dieselbe Testsuite. 248 Tests laufen in rund 3 Sekunden,
ohne Electron, ohne Ollama, ohne Netzwerk, bei jedem Push auf GitHub Actions.
→ [Tests und CI](docs/testing.md)

## Architektur

Drei Schichten, Abhängigkeiten nur nach unten. Die UI läuft in einem abgeschotteten
Renderer-Prozess und erreicht Dateien und Datenbank nur über eine schmale IPC-Brücke.

```mermaid
flowchart TB
    subgraph renderer["Renderer-Prozess · Chromium, kein Node"]
        ui["<b>UI</b> · src/renderer<br/>React, Tailwind, Zustand"]
        core["<b>Logik</b> · src/core<br/>reine Funktionen"]
        ui --> core
    end
    bridge["<b>Preload</b> · window.api<br/>contextBridge, IPC"]
    subgraph main["Main-Prozess · Node.js"]
        storage["<b>Speicherung</b> · src/main/storage<br/>Interface Storage"]
        ai["<b>KI-Dienst</b> · src/main/ai<br/>AiProvider"]
    end
    db[("SQLite<br/>flungdo.db")]
    ollama["Ollama<br/>lokal, optional"]

    ui --> bridge
    bridge --> storage
    bridge --> ai
    storage --> db
    ai --> ollama
```

Mehr dazu: [Architektur](docs/architecture.md) · [Datenmodell](docs/data-model.md) ·
[Prozesse](docs/processes.md) · [Entscheidungen](docs/decisions.md)

## Tech-Stack

| Bereich | Technik |
|---|---|
| Desktop | Electron 45, electron-vite, electron-builder (NSIS-Installer) |
| Oberfläche | React 19, TypeScript (strict), Tailwind CSS 4, Radix UI, Lucide Icons, Motion |
| Speicherung | SQLite über das eingebaute `node:sqlite`, reines SQL ohne ORM |
| KI | Ollama lokal, Standardmodell `gemma3:4b`, JSON-Schema für die Antwort |
| Qualität | Vitest, ESLint, Prettier, GitHub Actions (CI und Release) |

## Schnellstart

### Benutzen

1. Installer von der [Releases-Seite](https://github.com/flungermanuel/ToDo/releases)
   herunterladen und ausführen (keine Admin-Rechte nötig).
2. Optional für die KI-Eingabe: [Ollama](https://ollama.com/download) installieren und
   `ollama pull gemma3:4b` ausführen (rund 3,4 GB). Ohne Ollama funktioniert alles andere.

Der Installer ist nicht signiert. Windows SmartScreen warnt deshalb beim ersten Start,
weiter geht es über „Weitere Informationen → Trotzdem ausführen“.

### Entwickeln

Voraussetzung: Node.js 24.

```bash
npm install
npm run dev          # App mit Hot Reload
npm test             # 248 Tests
npm run typecheck    # TypeScript
npm run lint         # ESLint inkl. Architekturregel
npm run dist         # Windows-Installer nach dist/
```

| Umgebungsvariable | Wirkung |
|---|---|
| `FLUNGDO_DATA_DIR=<ordner>` | anderer Datenordner, die echten Daten bleiben unberührt |
| `FLUNGDO_AI=fake` | feste KI-Antworten statt Ollama (Entwicklung ohne Modell) |
| `FLUNGDO_AI_MODEL=<name>` | anderes Ollama-Modell |
| `FLUNGDO_STORAGE=json` | JSON statt SQLite (nur für Vergleichsmessungen) |

## Projektstruktur

```
src/
├── core/        Logik: reine Funktionen (Todos, Deadlines, Kalender, KI-Prüfung, Datum)
├── main/        Main-Prozess: Start, IPC, Speicherung (SQLite/JSON), KI-Anbindung
├── preload/     die einzige Brücke zwischen UI und Main
├── renderer/    React-UI: Komponenten und Zustand
└── shared/      Typen, die alle Schichten teilen
docs/            Architektur, Prozesse, Datenmodell, Entscheidungen, Messungen
eval/            40 Testsätze für die KI-Evaluation
scripts/         Testdaten, Messungen, App-Icon
```

## Versionen

```mermaid
timeline
    title FlungDo von Oktober bis Dezember 2026
    v1.0 : Todos, Deadlines, Unteraufgaben, Priorität
    v1.1 : Kategorien, Seitenleiste
    v1.2 : Tag- und Wochenansicht, Kalender
    v1.3 : Prüfungen, Rückgängig, Installer
    v2.0 : SQLite, Export/Import, Performance, CI
    v3.0 : KI-Eingabe über Ollama, globaler Hotkey
    v3.1 : Kategorie-Filter in der Tagesansicht
```

## Was ich dabei gelernt habe

- **Architektur zahlt sich spät aus.** Die Trennung in reine Logik und austauschbare
  Speicherung kostete am Anfang Zeit. In v2.0 und v3.0 sparte sie ein Vielfaches davon.
- **Erst messen, dann optimieren.** Nach der Umstellung auf SQLite lag der Verdacht bei der
  Datenbank. Der Engpass war aber das Rendern langer Listen.
- **Datensicherheit ist ein Ablauf, kein Feature.** Sichern, schreiben, gegenprüfen, erst dann
  umschalten. Und jeden Fehlerfall als Test.
- **Ein Sprachmodell ist eine unzuverlässige Quelle.** Es darf Vorschläge machen, aber
  rechnen, prüfen und speichern muss der Code.

## Bekannte Einschränkungen

- Gebaut und getestet nur für Windows (der Code selbst ist plattformunabhängig)
- Kein Sync zwischen Geräten. Zum Umziehen: Export und Import
- Kein Downgrade von 2.x auf 1.x, weil die Daten dann in der Datenbank liegen
- KI-Eingabe nur auf Deutsch, ohne Uhrzeiten, auf der CPU rund 14 s pro Eingabe
- `node:sqlite` gilt in Node 24 noch als experimentell ([warum trotzdem](docs/decisions.md#4-nodesqlite-statt-better-sqlite3))

## Dokumentation

| | |
|---|---|
| [Architektur](docs/architecture.md) | Aufbau, Prozesse, Schichten, Sicherheit |
| [Prozesse](docs/processes.md) | Abläufe als Sequenzdiagramme |
| [Datenmodell](docs/data-model.md) | ER-Diagramm, Schema, Migrationen |
| [Entscheidungen](docs/decisions.md) | 14 Entscheidungen mit Begründung |
| [Tests und CI](docs/testing.md) | Teststrategie und Pipeline |
| [Performance](docs/performance.md) · [Evaluation](docs/evaluation.md) · [Verpacken](docs/packaging.md) | Messungen und Installer |

---

<div align="center">
<sub>Gebaut von Manuel Flunger · Electron · React · TypeScript · SQLite · Ollama</sub>
</div>
