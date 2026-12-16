# Datenmodell

Welche Daten FlungDo speichert, wie sie zusammenhängen und wie alte Stände auf den neuesten
gebracht werden.

**Inhalt**

1. [Die fünf Dinge, die FlungDo kennt](#1-die-fünf-dinge-die-flungdo-kennt)
2. [Beziehungen (ER-Diagramm)](#2-beziehungen-er-diagramm)
3. [TypeScript-Typen](#3-typescript-typen)
4. [Regeln, die aus dem Modell folgen](#4-regeln-die-aus-dem-modell-folgen)
5. [Datenbankschema](#5-datenbankschema)
6. [Versionen und Migrationen](#6-versionen-und-migrationen)
7. [Was außerhalb der Datenbank liegt](#7-was-außerhalb-der-datenbank-liegt)

---

## 1. Die fünf Dinge, die FlungDo kennt

| Begriff | Was es ist | Beispiel |
|---|---|---|
| **Kategorie** | farbige Gruppe für Todos | „Studium“ (blau), „Persönlich“ (orange) |
| **Todo** | etwas, das man abhaken kann, optional mit Tag | „Folien Kapitel 3 lesen“, Mi 16.12. |
| **Unteraufgabe** | Schritt in einem Todo (eine Ebene) | „Kapitel 3.1“ … „3.4“, Anzeige „2/4“ |
| **Deadline** | fester Termin, bis wann etwas fertig sein muss | „Abgabe Statistik“, Fr 18.12. |
| **Prüfung** | Termin mit Countdown, wird nicht abgehakt | „Analysis“, 12.02. |

## 2. Beziehungen (ER-Diagramm)

```mermaid
erDiagram
    CATEGORY ||--o{ TODO : "gruppiert"
    TODO ||--o{ SUBTASK : "hat"
    TODO |o--o| DEADLINE : "optional verknüpft (1:1)"

    CATEGORY {
        TEXT id PK
        TEXT name
        TEXT farbe "red | orange | yellow | green | blue | purple | gray"
        INTEGER position
    }
    TODO {
        TEXT id PK
        TEXT titel
        INTEGER erledigt "0 | 1"
        TEXT erstellt_am "ISO-Zeitstempel"
        INTEGER prioritaet "1 bis 5"
        TEXT category_id FK
        TEXT datum "YYYY-MM-DD oder NULL"
        TEXT deadline_id FK "UNIQUE, ON DELETE SET NULL"
        INTEGER position
    }
    SUBTASK {
        TEXT id PK
        TEXT todo_id FK "ON DELETE CASCADE"
        TEXT titel
        INTEGER erledigt
        INTEGER position
    }
    DEADLINE {
        TEXT id PK
        TEXT titel
        TEXT datum "YYYY-MM-DD"
        INTEGER erledigt
        INTEGER prioritaet
        INTEGER position
    }
    EXAM {
        TEXT id PK
        TEXT titel
        TEXT datum "YYYY-MM-DD"
        INTEGER position
    }
```

Prüfungen hängen an nichts: Sie stehen für sich und erscheinen in Widget, Tagesansicht,
Wochenansicht und Kalender.

## 3. TypeScript-Typen

Die App arbeitet mit einem einzigen Objekt `AppData`, das alles enthält. Definiert in
`src/shared/types.ts`, genutzt von allen drei Schichten.

```ts
type IsoDate  = string                 // "YYYY-MM-DD", bewusst ohne Uhrzeit
type Priority = 1 | 2 | 3 | 4 | 5      // 1 = niedrigste, 5 = höchste, Standard 3

interface Category { id: string; name: string; farbe: CategoryColor }
interface Subtask  { id: string; titel: string; erledigt: boolean }

interface Todo {
  id: string
  titel: string
  erledigt: boolean
  erstelltAm: string          // ISO-Zeitstempel
  prioritaet: Priority
  unteraufgaben: Subtask[]
  categoryId: string
  datum?: IsoDate             // fehlt → Datum der verknüpften Deadline, sonst „ohne Datum“
  deadlineId?: string         // optionale 1:1-Verknüpfung
}

interface Deadline { id: string; titel: string; datum: IsoDate; erledigt: boolean; prioritaet: Priority }
interface Exam     { id: string; titel: string; datum: IsoDate }

interface AppData {
  version: 4
  categories: Category[]
  todos: Todo[]
  deadlines: Deadline[]
  exams: Exam[]
}
```

**Warum Datum als Text ohne Uhrzeit?** Ein Todo gehört zu einem Kalendertag, nicht zu einem
Zeitpunkt. Mit `Date`-Objekten würde aus „Freitag“ bei Sommerzeit-Wechsel oder in einer
anderen Zeitzone schnell „Donnerstag 23:00“. Text im Format `YYYY-MM-DD` lässt sich außerdem
direkt sortieren und vergleichen.

## 4. Regeln, die aus dem Modell folgen

```mermaid
flowchart TB
    start{"Todo hat<br/>eigenes Datum?"}
    own["Effektives Datum =<br/>eigenes Datum"]
    linked{"mit Deadline<br/>verknüpft?"}
    dl["Effektives Datum =<br/>Datum der Deadline"]
    none["„Ohne Datum“"]
    start -- ja --> own
    start -- nein --> linked
    linked -- ja --> dl
    linked -- nein --> none
```

| Regel | Wo umgesetzt |
|---|---|
| Es gibt immer mindestens eine Kategorie, Namen sind nicht leer und eindeutig | `core/categories.ts` |
| Kategorie löschen: Todos verschieben oder mitlöschen (Nachfrage) | `core/categories.ts`, `DeleteCategoryDialog` |
| Todo abhaken → verknüpfte Deadline zeigt ✓ (Status wird abgeleitet, nicht doppelt gespeichert) | `core/links.ts`, `core/deadlines.ts` |
| Deadline ohne Todo wird direkt abgehakt | `core/deadlines.ts` |
| Erledigte Deadlines älter als 7 Tage werden ausgeblendet | `core/deadlines.ts` |
| Prüfungen sind nach ihrem Tag vorbei, ohne Abhaken | `core/exams.ts` |
| Unteraufgaben erledigen das Todo nicht automatisch | `core/todos.ts` |
| Woche = Montag bis Sonntag, Kalenderwoche nach ISO 8601 | `core/dates.ts` |

## 5. Datenbankschema

Das Schema steht als lesbares SQL in `src/main/storage/sqlite/migrations/001_initial.ts`.

| Entscheidung | Grund |
|---|---|
| Alle Tabellen `STRICT` | SQLite prüft dann die Spaltentypen, sonst landet z. B. Text in einer Zahl-Spalte |
| Spalte `position` überall | Die Reihenfolge der Listen gehört zu den Daten und muss exakt zurückkommen |
| `CHECK` auf Farbe, Priorität, Datumsformat, 0/1 | Die Datenbank schützt sich selbst, auch vor Fehlern im eigenen Code |
| `deadline_id UNIQUE` | Eine Deadline gehört zu höchstens einem Todo (1:1) |
| `ON DELETE SET NULL` bei Deadline | Deadline weg → Todo bleibt, nur die Verknüpfung fällt |
| `ON DELETE CASCADE` bei Unteraufgaben | Unteraufgaben gibt es nicht ohne ihr Todo |
| Indizes auf `datum` und Fremdschlüsseln | Tages-, Wochen- und Kalenderansicht fragen nach Datum |
| Prüfungen nie strenger als `migrate()` | Sonst gäbe es Daten, die die App für gültig hält, die sich aber nicht speichern lassen |

## 6. Versionen und Migrationen

Es gibt zwei Versionsnummern, die unabhängig voneinander hochzählen:

```mermaid
flowchart LR
    subgraph format["Datenformat · AppData.version · migrations.ts"]
        direction LR
        v1["v1<br/>FlungDo 1.0<br/>nur Todos"] --> v2["v2<br/>1.1<br/>+ Kategorien"] --> v3["v3<br/>1.2<br/>+ Datum am Todo"] --> v4["v4<br/>1.3<br/>+ Prüfungen"]
    end
    subgraph schema["Datenbankschema · PRAGMA user_version · sqlite/migrations/"]
        direction LR
        s0["0<br/>leere Datei"] --> s1["1<br/>FlungDo 2.0<br/>5 Tabellen"]
    end
    v4 -. "Übernahme beim<br/>ersten Start von 2.0" .-> s1
```

**Datenformat (`migrate()` in `src/main/storage/migrations.ts`)**

`migrate()` nimmt jeden bekannten Stand (Version 1 bis 4) und macht daraus gültige `AppData`
der Version 4. Kaputte Einträge werden einzeln verworfen, statt alles abzulehnen. Dieselbe
Funktion läuft an drei Stellen:

1. beim Laden einer JSON-Datei,
2. beim Import einer Export-Datei,
3. vor **jedem** Speichern als Prüfung dessen, was der Renderer schickt.

| Von → nach | Was passiert |
|---|---|
| 1 → 2 | Startkategorien „Studium“ und „Persönlich“ anlegen, alle Todos nach „Persönlich“ |
| 2 → 3 | nichts zu tun, ältere Todos bleiben „ohne Datum“ |
| 3 → 4 | leere Prüfungsliste |

Vor einer Migration wird die Datei gesichert (`todo-data.backup-v<alt>-<zeit>.json`), die
letzten 5 Sicherungen bleiben.

**Datenbankschema (`src/main/storage/sqlite/migrations/`)**

Nummerierte Migrationen laufen beim Öffnen der Datenbank automatisch, jede in einer eigenen
Transaktion. Die erreichte Nummer steht in `PRAGMA user_version` im Kopf der Datei. Eine
Datenbank mit höherer Nummer (also von einer neueren FlungDo-Version) wird nicht geöffnet,
damit eine alte App sie nicht beschädigt.

## 7. Was außerhalb der Datenbank liegt

| Was | Wo | Warum nicht in der Datenbank |
|---|---|---|
| Gewähltes KI-Modell | `%APPDATA%\FlungDo\ai-settings.json` | Einstellung dieses Rechners, keine Nutzerdaten, gehört nicht in Export/Import |
| Tag/Woche, eingeklappte Kategorien, zuletzt gewählte Kategorie | `localStorage` im Renderer | nur Ansicht |
| Sicherungen (je Datei die letzten 5) | `%APPDATA%\FlungDo\*.backup-*` | eigene Dateien, damit sie eine kaputte Datenbank überleben |
| Export | frei gewählter Ort, `FlungDo-Export-<datum>.json` | gleiches Format wie `AppData`, mit jedem Editor lesbar |

```
%APPDATA%\FlungDo\
├── flungdo.db                         die Datenbank (seit 2.0)
├── ai-settings.json                   { "model": "gemma3:4b" }
├── todo-data.migrated.json            alte 1.x-Datei, nach der Übernahme umbenannt
├── flungdo.backup-import-*.db         Sicherung vor einem Import
└── todo-data.backup-*.json            Sicherungen der JSON-Datei
```
