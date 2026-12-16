# Dokumentation

Wo was steht. Wer nur einen Überblick will, liest das [README](../README.md) und die
[Architektur](architecture.md).

## Verstehen, wie die App gebaut ist

| Dokument | Inhalt | Diagramme |
|---|---|---|
| [Architektur](architecture.md) | Systemkontext, Electron-Prozesse, drei Schichten, Module, Speicherung, KI, Sicherheit, Ordnerstruktur | Kontext, Prozesse, Schichten, Module, Klassen, KI-Pipeline |
| [Datenmodell](data-model.md) | Begriffe, Typen, Regeln, Datenbankschema, Migrationen, Dateien im Datenordner | ER-Diagramm, effektives Datum, Versionen |
| [Prozesse](processes.md) | Start, Speichern, Löschen mit Rückgängig, KI-Eingabe, Export/Import, Übernahme aus 1.x, Beenden | Sequenz-, Ablauf- und Zustandsdiagramme |

## Verstehen, warum sie so gebaut ist

| Dokument | Inhalt |
|---|---|
| [Entscheidungen](decisions.md) | 14 Entscheidungen mit Kontext, Wahl und Folgen (Electron, SQLite, kein ORM, lokale KI …) |
| [Performance](performance.md) | Messungen mit 1.000 bis 10.000 Todos, Optimierungen, vorher/nachher |
| [Evaluation](evaluation.md) | Welches lokale Modell deutsche Eingaben am besten versteht |

## Prüfen und ausliefern

| Dokument | Inhalt |
|---|---|
| [Tests und CI](testing.md) | Teststrategie, Vertragstests, CI- und Release-Pipeline |
| [Verpacken](packaging.md) | Installer, Update-Tests, Checkliste, Stolpersteine |

## Projektverlauf

| Dokument | Inhalt |
|---|---|
| [Aufträge](history/README.md) | Die Pläne, mit denen v2.0 und v3.0 umgesetzt wurden |

## Lesereihenfolge für Einsteiger

```mermaid
flowchart LR
    a["README<br/><i>Was ist das?</i>"] --> b["Architektur<br/><i>Wie hängt es zusammen?</i>"]
    b --> c["Prozesse<br/><i>Was passiert wann?</i>"]
    c --> d["Datenmodell<br/><i>Welche Daten?</i>"]
    d --> e["Entscheidungen<br/><i>Warum so?</i>"]
```

Alle Diagramme sind [Mermaid](https://mermaid.js.org) und werden von GitHub direkt als Grafik
angezeigt. Sie stehen als Text in den Markdown-Dateien und lassen sich wie Code ändern.
