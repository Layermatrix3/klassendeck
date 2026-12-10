# KlassenDeck – Projektstruktur

KlassenDeck ist modular aufgebaut. Die Hauptanwendung und alle künftigen Lernspiele werden im selben Projekt entwickelt. Jedes Modul bleibt trotzdem eigenständig.

```text
KlassenDeck/
├── apps/
│   ├── hub/                # Home-Screen, Navigation, Einstellungen und PWA
│   ├── kommasprung/         # Kommaregeln-Lernspiel
│   ├── admin-macos/       # Private native Admin-Konsole für macOS
│   ├── lehrer-anmeldung/  # Login, Einladungen und Lehrerverwaltung
│   ├── woerterflotte/     # Fremdwörter-Lernspiel
│   ├── kommasprung/       # Kommasetzung-Lernspiel
│   ├── stilflotte/        # Sprachliche Mittel
│   └── matheflotte/       # Mathematik-Lernspiel
├── shared/
│   ├── ui/                # Wiederverwendbare Oberflächenbausteine
│   ├── styles/            # Gemeinsame Farben, Typografie und Abstände
│   └── assets/            # Gemeinsame Grafiken, Symbole und Logos
├── server/
│   ├── auth/              # Anmeldung, Konten, Rollen und Einladungen
│   ├── rooms/             # Geplante gemeinsame Klassenräume und Gruppen
│   ├── modules/           # Geplante serverseitige Spiellogik je Lernmodul
│   └── index.mjs          # Zentraler Server-Einstieg
├── docs/                 # Projekt- und Entwicklungsdokumentation
├── package.json          # Start- und Testbefehle
└── README.md             # Projektübersicht und Einrichtung
```

## Regeln für neue Funktionen

- Neue Lernmodule erhalten einen eigenen Ordner unter `apps/` mit einem eindeutigen Namen in Kleinbuchstaben, bei Bedarf mit Bindestrichen.
- Modulbezogene Oberfläche, Grafiken und clientseitige Spiellogik bleiben in ihrem Modul. Erst wenn mehrere Module etwas benötigen, wird es nach `shared/` ausgelagert.
- Gemeinsame Gestaltung wird zentral in `shared/styles/` gepflegt. Wiederverwendbare Oberflächenbausteine gehören nach `shared/ui/`.
- Anmeldung und Rollenprüfung gehören nach `server/auth/`. Neue Module sollen die bestehende Authentifizierung verwenden, statt eigene Kontensysteme anzulegen.
- Gemeinsame Klassenräume, Gruppen und Raumcodes sollen später in `server/rooms/` gebündelt werden. Spielspezifische serverseitige Logik kann unter `server/modules/<modulname>/` ergänzt werden.
- Personenbezogene Daten, Zugangsdaten und lokale Datenbanken werden nicht in öffentlich zugänglichen App-Ordnern abgelegt oder ins Git-Repository aufgenommen.
- Leere vorbereitete Verzeichnisse enthalten bei Bedarf eine `.gitkeep`-Datei, damit sie in Git erhalten bleiben.
- Die vorbereiteten Ordner sind keine bereits implementierten Funktionen. Bestehende Dateien und Startbefehle sollen bei einer Erweiterung nicht ohne Grund verschoben oder geändert werden.

## Weitere Module

Vor dem Implementieren eines neuen Moduls prüfen, ob eine passende gemeinsame Funktion bereits vorhanden ist. Bei einer neuen zentralen Funktion die Struktur hier entsprechend ergänzen.

Die zentrale öffentliche Modulregistrierung befindet sich in `shared/ui/modules.js`; neue öffentliche Spielressourcen müssen zusätzlich in der Allowlist in `server/web.mjs` ergänzt werden. Der Hub verwendet die vorhandenen Auth-APIs. Für künftige geschützte Lehrkraft-Funktionen ist `requireActiveTeacher` serverseitig einzusetzen. Der Root-Service-Worker ist netzwerkbasiert und cached keine privaten Inhalte.
