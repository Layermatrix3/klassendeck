# KlassenDeck

KlassenDeck ist ein modularer gemeinsamer Ort für Lehrkräfte und Schüler.
Version 0.2 erweitert die bestehende Lehreranmeldung und private Verwaltung um einen personalisierten, responsiven KlassenDeck-Hub, einstellbares Erscheinungsbild und eine installierbare Web-App. WörterFlotte und KommaSprung sind weiterhin öffentlich verfügbar.

## Voraussetzungen

- Node.js ab Version 24 (mit integrierter SQLite-Unterstützung)
- Ein Terminal und ein aktueller Browser
- Keine zusätzlichen npm-Pakete und kein separater Datenbankserver erforderlich

## Lokal starten

Öffne im Terminal den Projektordner:

```bash
cd ~/Documents/KlassenDeck
npm run setup
npm start
```

Der erste Befehl zur Einrichtung fragt einmalig nach deinem Namen, Benutzernamen und Passwort (mindestens 12 Zeichen). Das Passwort wird bei der Eingabe nicht angezeigt. Eine Wiederholung der Einrichtung wird abgelehnt, sobald ein Administratorkonto vorhanden ist.

Öffne anschließend **http://localhost:3000**. Nach erfolgreicher Anmeldung siehst du die Startseite. Lass das Terminal mit dem Server geöffnet; mit Ctrl+C kannst du ihn beenden. Bei späteren Starts genügt `npm start`.

## Lehrkräfte einladen

1. Melde dich mit deinem Administratorkonto an.
2. Öffne **Einladungen verwalten**.
3. Gib den Namen der Lehrkraft und das Ablaufdatum ein. Standardmäßig ist eine Einladung sieben Tage gültig; maximal sind 90 Tage möglich.
4. Klicke **Einladung erstellen** und anschließend **Link kopieren**. Gib den Link selbst weiter.
5. Die Lehrkraft öffnet ihn, trägt ihren Namen und einen eindeutigen Benutzernamen ein und legt ihr Passwort fest. Anschließend kann sie sich normal anmelden.

Der Link ist ein einmalig verwendbares Geheimnis und wird nur direkt nach seiner Erstellung angezeigt. Falls er verlorengeht, ziehe die alte Einladung zurück und erstelle eine neue. In der Verwaltung werden die vier Zustände **Offen**, **Eingelöst**, **Abgelaufen** und **Zurückgezogen** angezeigt. Nur offene Einladungen können zurückgezogen werden.

**Lokaler Entwicklungsstand:** Links mit `localhost` funktionieren nur auf dem Rechner, auf dem der Server läuft. Teste zunächst auf diesem Mac (z. B. in einem zweiten privaten Browserfenster). Für den echten Unterricht muss KlassenDeck auf einem erreichbaren HTTPS-Server mit persistentem Speicher betrieben werden. Veröffentliche den lokalen Entwicklungsserver nicht ungeschützt im Internet.

## Projektstruktur

```
KlassenDeck/
├── apps/
│   ├── hub/                    # Home-Screen, Navigation, Einstellungen, PWA
│   ├── lehrer-anmeldung/
│   │   ├── index.html           # Anmelde-, Einladungs- und Verwaltungsansichten
│   │   ├── app.js               # Bedienung der Oberfläche und API-Aufrufe
│   │   └── styles.css           # Responsives Design
│   ├── woerterflotte/           # WörterFlotte (Browser-Lernspiel)
│   ├── kommasprung/             # KommaSprung (Browser-Lernspiel)
│   ├── stilflotte/              # Platzhalter für StilFlotte
│   └── matheflotte/             # Platzhalter für MatheFlotte
├── shared/                     # Modulregistrierung, gemeinsame UI, Design-Tokens und App-Icons
├── docs/                       # Projektstruktur und Entwicklungsregeln
├── server/
│   ├── auth/
│   │   ├── admin.mjs            # Einmaliges Administratorkonto
│   │   ├── setup-admin.mjs      # Interaktive Einrichtung im Terminal
│   │   ├── db.mjs               # SQLite-Schema und Transaktionen
│   │   ├── security.mjs         # Passworthashes und sichere Zufallstoken
│   │   ├── routes.mjs           # Serverseitige Anmeldung, Sitzungen, Einladungen
│   │   └── auth.test.mjs        # Automatisierte Backend-Tests
│   ├── rooms/                  # Platzhalter für gemeinsame Klassenräume
│   ├── modules/                # Platzhalter für serverseitige Spiellogik
│   ├── data/                   # Wird automatisch angelegt; nicht versionieren
│   └── index.mjs               # Lokaler HTTP-Server und Bereitstellung der App
├── .gitignore
├── package.json
└── README.md
```

Weitere Regeln für die modulare Entwicklung findest du in `docs/PROJEKTSTRUKTUR.md`.

## Technische Grundlagen

- Konten und Einladungen bleiben in `server/data/klassendeck.sqlite` nach einem Neustart erhalten. Sitzungen werden ebenfalls dort gespeichert und laufen nach 24 Stunden ab. Beim Abmelden wird die Sitzung serverseitig gelöscht.
- Passwörter werden mit scrypt und individuellen zufälligen Salts gehasht. Einladungs- und Sitzungstoken werden zufällig erzeugt und nur als SHA-256-Hashes in der Datenbank gespeichert.
- Die Verwaltungs-API prüft jede Anfrage auf die Administratorrolle. Eine SQLite-Schreibtransaktion verhindert die gleichzeitige Einlösung derselben Einladung.
- Sitzungscookies verwenden HttpOnly und SameSite=Strict; bei einer HTTPS-Origin zusätzlich Secure. Schreibende API-Aufrufe prüfen die Origin. Anmeldeversuche sind begrenzt.
- Die Standardeinstellungen erlauben nur lokale Verbindungen.

Konfiguration über Umgebungsvariablen:

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| PORT | 3000 | Serverport |
| HOST | 127.0.0.1 | Bind-Adresse |
| KLASSENDECK_ORIGIN | http://localhost:3000 | Erlaubte Origin und Basis für Einladungslinks |
| KLASSENDECK_DB | server/data/klassendeck.sqlite | Persistenter SQLite-Dateipfad |

Bei einem späteren Deployment HTTPS über einen korrekt konfigurierten Reverse Proxy verwenden, `KLASSENDECK_ORIGIN` auf die öffentliche HTTPS-Adresse setzen, den Server nur für den Proxy erreichbar machen und die Datenbank regelmäßig gesichert aufbewahren. Vor produktivem Schuleinsatz sind Datenschutz, Löschkonzept, Backup/Restore, Passwortzurücksetzung und Sicherheit zu prüfen. Dieses Modul ist ein lokaler Entwicklungsbaustein.

## Tests

```bash
npm test
npm run test:http
```

`npm test` prüft die tatsächlichen Backend-Routen ohne offenen Netzwerkport: Admin-Einrichtung, Anmeldung, Einladungen, alle vier Zustände, Rechte, gleichzeitige Einlösung, Abmeldung und erneutes Öffnen der Datenbank. Die separate temporäre Testdatenbank enthält keine echten Konten.

`npm run test:http` führt dieselben Tests über einen echten lokalen HTTP-Server einschließlich Prozessneustart aus. Dafür muss die Ausführungsumgebung lokale Netzwerkports erlauben.

Die Oberfläche ist responsiv gestaltet; die praktische Bedienung auf einem echten iPad (einschließlich Bildschirmtastatur und Zwischenablage) sollte vor dem Unterrichtseinsatz getestet werden.

## Private macOS-Verwaltungsapp

Die native App ist eine zusätzliche, nicht an Lehrkräfte verteilte Verwaltungskonsole.
Sie verwendet die bestehende Datenbank und API; Lehrkräfte nutzen unverändert den Browser.

App erstellen und öffnen (macOS 14+, Swift Command Line Tools):

```bash
./apps/admin-macos/build.sh
open "apps/admin-macos/dist/KlassenDeck Verwaltung.app"
```

- **Serveradresse:** standardmäßig http://localhost:3000; für späteres Hosting die HTTPS-Adresse eintragen.
- **Ersteinrichtung:** lokal aus der App möglich; vorhandene Administratorkonten werden nicht verändert.
- **Übersicht:** Lehrerkonten, Einladungszahlen, gültige Lehrersitzungen (keine Live-Anwesenheitsanzeige).
- **Lehrkräfte:** Liste mit Name, Benutzername und Erstellungsdatum.
- **Einladungen:** neue Links erstellen, kopieren und offene Einladungen zurückziehen.
- **Server:** Verbindungszustand, Serverzeit und Laufzeit; lokalen Server starten und den von der App gestarteten Server stoppen.

Wenn ein älterer lokaler Server bereits läuft, beende ihn im Terminal mit Ctrl+C und starte ihn erneut; erst dann steht der neue Admin-Endpunkt zur Verfügung.
Die App benötigt keine Veröffentlichung oder Apple-Entwicklermitgliedschaft. Sie ist lokal ad-hoc signiert. Nur der Server muss beim späteren Hosting ständig erreichbar sein.

### Lehrerkonten verwalten

In der privaten Mac-App unter **Lehrkräfte → Verwalten** lässt sich der Status eines Kontos ändern:

- **Aktiv**: Normale Nutzung, auch nach einer Entsperrung.
- **Eingeschränkt**: Kontostatus und Abmelden sind weiterhin möglich. Der Zugriff auf Lehrkraft-Funktionen wird über die serverseitige Berechtigungsprüfung `requireActiveTeacher` verweigert. Künftige Module müssen diese Prüfung für jede geschützte Route verwenden.
- **Gesperrt**: Anmeldung verweigert; alle bestehenden Sitzungen werden unverzüglich serverseitig widerrufen.
- Optionaler Hinweis an die gesperrte bzw. eingeschränkte Lehrkraft (max. 500 Zeichen). Bei Aktivierung wird er gelöscht.
- **Alle Sitzungen beenden** meldet die Lehrkraft auf allen Geräten ab, ohne ihren Kontostatus zu ändern.

Die Datenbankmigration ergänzt Statusfelder und erhält bestehende Konten und Einladungen. Nach dem Update den Server neu starten und die neu gebaute Mac-App öffnen.

## Lernspiele

Nach einem Serverneustart sind beide Module über die Anmeldung/Übersicht und direkt erreichbar:

- http://localhost:3000/woerterflotte/ – Einzelspieler gegen den Computer, Online-Lobby mit Raumcode, Fremdwörter, verschiedene Fächer, Lernbereich, lokaler Frageneditor.
- http://localhost:3000/kommasprung/ – Kommaregeln mit Lauf- und Sprungmechanik, Solospiel, abwechselndes Spielen, Online-Raum und eigene Sätze.

Das neue KlassenDeck-Design verwendet Systemschriften, abgerundete Karten, klare Farben und Touch-Bedienung. WörterFlotte unterstützt Hell, Dunkel und Systemdarstellung. KommaSprung übernimmt das KlassenDeck-Erscheinungsbild für HUD und Menüs; sein kontrastierendes Spielfeld bleibt unverändert. WörterFlotte übernimmt die KlassenDeck-Einstellung als Standard, sofern keine eigene Spieleinstellung gespeichert wurde.

Die bestehenden Spiele sind eigenständig und auch für Schüler ohne Lehrerkonto zugänglich. Der bisherige lokale Frageneditor in WörterFlotte speichert nur in diesem Browser; er bietet keinen Zugriff auf die zentrale Lehrkraft-Verwaltung. Die Online-Modi verwenden weiterhin PeerJS/WebRTC (Internet nötig, Datenkanäle zwischen den Geräten). Gemeinsame serverseitig verwaltete Klassenräume sind noch nicht integriert. Für den Unterricht müssen die Geräte den KlassenDeck-Server erreichen können; die lokale Standardkonfiguration erlaubt nur den Mac.

`npm test` prüft zusätzlich die Spielmechanik von WörterFlotte und die statischen Spielrouten ohne Netzwerkport.

## GitHub und Jetson Orin Nano

Die Anleitung für die spätere ARM64-Installation und den privaten ersten
Netzwerktest steht in [docs/JETSON.md](docs/JETSON.md).


## Entwicklungsphase 2: KlassenDeck-Hub

Nach der Anmeldung führt die Startseite zum personalisierten Hub. Die Übersicht und Lernspiele sind verfügbar; Meine Klassen, Unterrichtsräume und Ergebnisse sind ausdrücklich als „Demnächst verfügbar“ gekennzeichnet. Einstellungen zeigen den tatsächlichen Kontonamen, Benutzernamen, Rolle und Status. Das Profilmenü ermöglicht Einstellungen und Abmeldung. Admins können weiterhin die Einladungsverwaltung öffnen; die private Swift-Verwaltungsapp und ihre API wurden nicht verändert.

Die Oberfläche nutzt `shared/styles/tokens.css`, `shared/ui/components.js` und die gemeinsame Symbolbibliothek in `shared/assets/`. Unter `shared/ui/modules.js` werden die Karten zentral registriert. Neue Spiele erhalten einen eigenen Ordner unter `apps/`, einen Eintrag in dieser Registrierung und explizit freigegebene öffentliche Dateien in `server/web.mjs`. Einträge ohne `href` erscheinen als „Demnächst verfügbar“. Die bereits öffentlichen Spiele bleiben auch ohne Konto spielbar, einschließlich ihres Links zurück zum Hub.

### Als Web-App installieren

- **Safari auf iPad/iPhone:** Teilen → Zum Home-Bildschirm.
- **Safari auf dem Mac:** Ablage → Zum Dock hinzufügen (unterstützte macOS-Versionen).
- **Chrome/Edge auf Desktop und Android:** Browsermenü bzw. Installationssymbol → App installieren (wenn vom Browser angeboten).

Manifest, App-Icons und Standalone-Darstellung sind eingerichtet. Installation und Service Worker benötigen HTTPS oder eine sichere lokale Entwicklungs-Origin wie localhost. Die Hub-Web-App ist bewusst online-only; der Service Worker speichert keine Antworten in Cache Storage. Das separat registrierte WörterFlotte-Spiel cached ausschließlich seine öffentlichen statischen Ressourcen. Authentifizierung, Sitzungscookies und personenbezogene Antworten bleiben serverseitig kontrolliert und tragen `Cache-Control: no-store`. Nur die lokale Erscheinungsbild-Auswahl wird unter `klassendeck.appearance` gespeichert.

### Prüfung

`npm test` umfasst zusätzlich Hub-Renderlogik (mit einem kleinen DOM-Testharness), Modulregistrierung, Zielrouten der Spiele, PWA-Manifest/Icons, Erscheinungsbild und die No-Cache-Strategie des Service Workers. Der Harness ersetzt keinen visuellen Browsertest. Für eine Abnahme auf echten Geräten: nach Serverneustart Anmeldung, Profil, Abmeldung, Einladungsverwaltung, öffentliche Spiele samt Rückweg sowie Hell/Dunkel/System in Desktop-, iPad- und Hoch-/Querformat prüfen. Für Konto-Einschränkungen und Sperrungen ausschließlich Testkonten verwenden.
