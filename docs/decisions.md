# Entscheidungen

Die wichtigsten technischen Entscheidungen in FlungDo, jeweils kurz im selben Aufbau:
**Kontext** (welches Problem), **Entscheidung** (was gewählt wurde), **Folgen** (was man dafür
bekommt und was es kostet). Solche Notizen heißen auch *Architecture Decision Records* (ADR).

## Übersicht

| # | Entscheidung | Version | Bereich |
|---|---|---|---|
| [1](#1-electron-als-desktop-hülle) | Electron als Desktop-Hülle | 1.0 | Plattform |
| [2](#2-drei-getrennte-schichten) | Drei getrennte Schichten | 1.0 | Architektur |
| [3](#3-sqlite-statt-json-datei) | SQLite statt JSON-Datei | 2.0 | Speicherung |
| [4](#4-nodesqlite-statt-better-sqlite3) | `node:sqlite` statt `better-sqlite3` | 2.0 | Speicherung |
| [5](#5-reines-sql-statt-orm) | Reines SQL statt ORM | 2.0 | Speicherung |
| [6](#6-ganzer-datenstand-statt-einzelner-befehle) | Ganzer Datenstand statt einzelner Befehle | 2.0 | Speicherung |
| [7](#7-datenbank-nie-strenger-als-migrate) | Datenbank nie strenger als `migrate()` | 2.0 | Speicherung |
| [8](#8-übernahme-über-eine-temporäre-datenbank) | Übernahme über eine temporäre Datenbank | 2.0 | Datensicherheit |
| [9](#9-lange-listen-kürzen-statt-virtualisieren) | Lange Listen kürzen statt virtualisieren | 2.0 | Performance |
| [10](#10-ki-lokal-über-ollama) | KI lokal über Ollama | 3.0 | KI |
| [11](#11-der-code-rechnet-das-datum-nicht-das-modell) | Der Code rechnet das Datum, nicht das Modell | 3.0 | KI |
| [12](#12-vorschau-mit-bestätigung) | Vorschau mit Bestätigung | 3.0 | KI |
| [13](#13-ki-einstellungen-in-eigener-datei) | KI-Einstellungen in eigener Datei | 3.0 | KI |
| [14](#14-antwortschema-von-hand-prüfen) | Antwortschema von Hand prüfen | 3.0 | KI |

---

## 1. Electron als Desktop-Hülle

**Kontext:** FlungDo soll eine richtige Windows-App sein: eigenes Fenster, eigene Titelleiste,
Daten lokal, Installer. Ich wollte dabei React und Tailwind lernen.

**Entscheidung:** Electron, gebaut mit electron-vite, Installer mit electron-builder.

**Folgen:**
- ➕ Web-Technik für die Oberfläche, Node für Dateien und SQLite ist gleich dabei
- ➖ Rund 120 MB Installer und höherer Speicherverbrauch. Für eine persönliche App vertretbar
- Verworfen: Tauri wäre schlanker, hätte aber Rust für den nativen Teil bedeutet

## 2. Drei getrennte Schichten

**Kontext:** Logik, Oberfläche und Speicherung sollen sich unabhängig voneinander ändern und
testen lassen.

**Entscheidung:** UI (`src/renderer`) → Logik (`src/core`) → Speicherung (`src/main/storage`).
Die Logik besteht aus reinen Funktionen ohne UI, Dateien oder Zufall; IDs und Uhrzeit kommen
über einen Kontext von außen. Eine ESLint-Regel erzwingt das.

**Folgen:**
- ➕ Die Logik ist ohne Electron vollständig testbar
- ➕ In v2.0 wurde JSON durch SQLite ersetzt, ohne `src/core` anzufassen. In v3.0 kam die
  KI-Eingabe dazu, ohne die Speicherung anzufassen
- ➖ Etwas mehr Code für die Übergaben zwischen den Schichten

## 3. SQLite statt JSON-Datei

**Kontext:** Bis 1.3 lag alles in einer JSON-Datei. Sie wurde bei jeder Änderung komplett neu
geschrieben, und Beziehungen (Todo → Kategorie, Todo → Deadline) prüfte nur der eigene Code.

**Entscheidung:** SQLite-Datenbank `flungdo.db` ab v2.0.

**Folgen:**
- ➕ Transaktionen (alles oder nichts), Fremdschlüssel und Prüfungen direkt in der Datenbank
- ➕ Skaliert besser bei vielen Einträgen
- ➖ Ehrlich gemessen ist JSON bei unserer Datenmenge beim Laden sogar etwas schneller
  ([Performance](performance.md)). Der Gewinn liegt in Datensicherheit und Struktur, nicht in
  der Geschwindigkeit
- ➖ Kein Downgrade: Eine wieder installierte 1.x findet die Datenbank nicht

## 4. `node:sqlite` statt `better-sqlite3`

**Kontext:** Für SQLite in Node gibt es die ausgereifte Library `better-sqlite3` und das
eingebaute Modul `node:sqlite`.

**Entscheidung:** `node:sqlite`, eingebaut in Node 24 und damit in Electron 45.

**Folgen:**
- ➕ Keine zusätzliche Abhängigkeit, kein nativer Build pro Electron-Version, keine
  Sonderregeln im Installer (`asarUnpack`). Genau das wäre beim Verpacken und in der CI die
  größte Fehlerquelle gewesen
- ➖ Gilt in Node noch als experimentell
- ➖ Schlichtere API: Transaktionen sind eine eigene Hilfsfunktion mit zehn Zeilen

## 5. Reines SQL statt ORM

**Kontext:** Fünf Tabellen, die sich selten ändern.

**Entscheidung:** Kleine Repository-Dateien mit lesbarem SQL
(`src/main/storage/sqlite/repositories/*.ts`), kein ORM.

**Folgen:**
- ➕ Man sieht direkt, welche Abfrage läuft, und kann sie in jedem SQLite-Werkzeug ausprobieren
- ➕ Keine weitere Library, keine eigene Abfragesprache, keine Magie
- ➖ Zuordnung zwischen Zeilen und Objekten von Hand

## 6. Ganzer Datenstand statt einzelner Befehle

**Kontext:** Die Speicherung hätte feine Methoden wie `addTodo` oder `toggleTodo` bekommen
können (Variante B). Die Logik arbeitet aber mit reinen Funktionen über den ganzen
Datenstand; Variante B hätte `src/core` und die UI umgebaut. Die Messung zeigte dann ein echtes
Problem: Alles neu zu schreiben dauerte bei 10.000 Todos über 200 ms pro Speichern.

**Entscheidung:** Das Interface bleibt `load()` / `save(AppData)` (Variante A). `SqliteStorage`
vergleicht intern mit dem zuletzt gespeicherten Stand und schreibt nur geänderte Zeilen.

**Folgen:**
- ➕ Einfaches Interface, Speichern dauert rund 25 ms
- ➕ Logik und UI mussten nicht umgebaut werden
- ➖ `SqliteStorage` muss sich den letzten Stand merken (`diff.ts`)

## 7. Datenbank nie strenger als `migrate()`

**Kontext:** Regeln gibt es an zwei Stellen: in `migrate()` beim Laden und in der Datenbank
(CHECK, Fremdschlüssel, UNIQUE).

**Entscheidung:** Jede Bedingung in der Datenbank entspricht einer Regel, die `migrate()`
ohnehin durchsetzt, aber keiner strengeren.

**Folgen:**
- ➕ Es gibt keine Daten, die die App für gültig hält, die sich aber nicht speichern lassen
- ➖ Manche Regeln stehen nur in der Logik. Kategorienamen sind in der Datenbank zum Beispiel
  nicht `UNIQUE`: Die Logik prüft das beim Anlegen, alte Datenstände könnten es aber verletzen

## 8. Übernahme über eine temporäre Datenbank

**Kontext:** Die Übernahme der JSON-Daten beim ersten Start von 2.0 ist der riskanteste Moment
der App. Ein Abbruch darf nie zu Datenverlust führen.

**Entscheidung:** Erst in `flungdo.db.tmp` schreiben, zurücklesen, mit dem Original vergleichen
(Inhalt und Anzahl), dann umbenennen. Die JSON-Datei wird nur umbenannt, nie gelöscht.
Ablauf: [Prozesse → Übernahme](processes.md#6-übernahme-der-daten-aus-flungdo-1x).

**Folgen:**
- ➕ Es gibt nie eine halb befüllte `flungdo.db`
- ➕ Geht etwas schief, bleibt die JSON-Datei aktiv, die App zeigt einen Hinweis und versucht
  es beim nächsten Start erneut
- ➖ Der erste Start dauert etwas länger

## 9. Lange Listen kürzen statt virtualisieren

**Kontext:** Bei 10.000 Todos blockierten rund 950 überfällige Todos die UI beim Umschalten
mehrere Sekunden.

**Entscheidung:** Lange Gruppen zeigen zuerst 50 Einträge, der Rest kommt per Klick. Das
Deadline-Widget zeigt ein Fenster um heute.

**Folgen:**
- ➕ Einfach zu verstehen, keine zusätzliche Library
- ➕ Verträgt sich mit den Animationen beim Abhaken
- ➖ Bei sehr vielen Einträgen ein Klick mehr
- Verworfen: Virtualisierung (nur sichtbare Zeilen rendern) hätte eine Library gebraucht und
  sich mit den Animationen gerieben

## 10. KI lokal über Ollama

**Kontext:** Todos, Prüfungen und Deadlines sind persönliche Daten. FlungDo versprach bisher
„kein Konto, kein Server, keine Cloud“.

**Entscheidung:** Die KI-Eingabe läuft über Ollama auf dem eigenen Rechner, hinter einer
kleinen Schnittstelle (`AiProvider`).

**Folgen:**
- ➕ Kein Text verlässt den Rechner, kein API-Schlüssel, keine laufenden Kosten, offline nutzbar
- ➕ Ein Cloud-Anbieter ließe sich später als weiterer Provider ergänzen
- ➖ Kleine Modelle auf der CPU: einige Sekunden Wartezeit, weniger genau als große
  Cloud-Modelle. Deshalb die Entscheidungen 11 und 12

## 11. Der Code rechnet das Datum, nicht das Modell

**Kontext:** Kleine Sprachmodelle rechnen unzuverlässig. „Übernächsten Freitag“ ist für sie
Raten, und ein falsches Datum fällt nicht auf, weil es plausibel aussieht.

**Entscheidung:** Das Modell schreibt nur ab, was im Text steht (`datumText`). `resolveDate` in
`src/core/capture` rechnet daraus den Kalendertag.

**Folgen:**
- ➕ Rein, deterministisch und mit 21 Tests abgesichert (Monats- und Jahreswechsel,
  Schaltjahr, Sommerzeit, Wochenstart)
- ➕ Versteht der Code einen Ausdruck nicht, steht „Datum fehlt“ auf der Karte, statt eines
  falschen Datums
- ➖ Nur Ausdrücke, die `resolveDate` kennt, werden zu einem Datum

## 12. Vorschau mit Bestätigung

**Kontext:** Ein Modell kann sich irren, und ein falsch angelegter Eintrag fällt oft erst auf,
wenn die Deadline vorbei ist.

**Entscheidung:** Die KI-Eingabe legt nie selbst etwas an. Sie zeigt Karten, die man ändern,
entfernen und bestätigen kann. Danach lässt sich alles mit einem Klick rückgängig machen.

**Folgen:**
- ➕ Der Nutzer behält die Kontrolle, Fehler des Modells sind harmlos
- ➕ Rückgängig löscht genau die angelegten Einträge und lässt spätere Änderungen stehen
- ➕ Bei Fehlern öffnet sich eine Karte mit dem Rohtext, nichts geht verloren
- ➖ Ein Klick mehr als bei einer „magischen“ Eingabe

## 13. KI-Einstellungen in eigener Datei

**Kontext:** Das gewählte Modell muss irgendwo gespeichert werden.

**Entscheidung:** In `ai-settings.json` neben der Datenbank, nicht in einer Tabelle.

**Folgen:**
- ➕ Eine Einstellung dieses Rechners landet nicht in Export, Import und Sicherungen
- ➕ Funktioniert auch, wenn die Datenbank nicht verfügbar ist
- ➕ Storage-Vertrag und Schema bleiben unverändert
- Gespeichert wird nur der Modellname, nie ein Eingabetext oder eine Modellantwort

## 14. Antwortschema von Hand prüfen

**Kontext:** Die Antwort des Modells muss gegen ein Schema mit fünf Feldern geprüft werden.

**Entscheidung:** Eine eigene Prüfung (`validateCaptureOutput`, rund 60 Zeilen) statt einer
Library wie Zod. Das JSON-Schema für Ollama steht als Konstante daneben.

**Folgen:**
- ➕ Keine zusätzliche Abhängigkeit, leicht zu lesen
- ➕ Kaputte Einträge werden einzeln verworfen, statt die ganze Antwort abzulehnen
- ➖ Prüfung und JSON-Schema müssen von Hand zusammenpassen. Zod hätte beides aus einer
  Quelle erzeugt
