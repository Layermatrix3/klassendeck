# KlassenDeck

iPad-tauglicher Unterrichtsprototyp mit Stundenplanung, digitaler Tafel, Klassenquiz und drei Flottenvarianten. KlassenDeck öffnet direkt die Stundenplanung im lokalen Modus. Über das KlassenDeck-Logo gelangst du zu „Ich unterrichte“ und „Ich spiele mit“. Die mitgelieferten Klassen enthalten erfundene Anzeigenamen.

## Website

[KlassenDeck auf GitHub Pages öffnen](https://layermatrix3.github.io/klassendeck/)

Öffne die Website auf dem Lehrergerät und starte eine Live-Stunde. Die iPads verwenden den QR-Code oder geben auf derselben Website den Raumcode ein. Der Raum bleibt im geöffneten Tab der Lehrkraft aktiv. Die Geräte verbinden sich über WebRTC, und PeerJS stellt den Erstkontakt her. Planungsdaten bleiben im jeweiligen Browser. Für ein WLAN, das direkte Verbindungen zwischen Geräten sperrt, steht die lokale Serverversion zur Verfügung, sofern alle Geräte diesen Server erreichen.

Der Ordner `docs` enthält die statische Website. GitHub Pages veröffentlicht ihn aus `main`.

## Lokal starten

Voraussetzung ist Node.js 20 oder neuer. Der App-Ordner benötigt keine zusätzlichen npm-Pakete.

```sh
npm start
```

Öffne die Adresse aus dem Terminal. Für mehrere Geräte bleiben der Rechner mit dem Server und alle Geräte im selben WLAN. Öffne auf dem iPad die ausgegebene WLAN-Adresse. Der Unterrichtsrechner muss während der Runde erreichbar bleiben. Bei untereinander gesperrten WLAN-Geräten muss das Netz zuerst Verbindungen zu Port 4173 erlauben. Der Port lässt sich mit `PORT` ändern. Wenn der Rechner mehrere Netzadressen anzeigt, verwende die Adresse des gemeinsamen WLANs.

1. Wähle **Deutsch** und **Klasse 6a**. Öffne die Beispielstunde **das oder dass?** oder lege eine eigene Stunde an.
2. Nutze **Tafel öffnen** für die Bearbeitung. **Präsentation starten** öffnet die aktuelle Folie in einem eigenen Tab. Für AirPlay wählst du die Bildschirmspiegelung im iPad-Kontrollzentrum. Zeige beim Spiegeln den Präsentationstab.
3. Gehe auf **Lernspiel starten** und **Beitritt öffnen**. Zeige den QR-Code oder teile den Raumcode. Der Raumcode lässt sich auf der KlassenDeck-Startseite **Ich spiele mit** eingeben.
4. Warte, bis die verbundenen Geräte angezeigt werden. Starte die Runde, sammle Antworten und schließe die Frage. Mit **Lösung und Verteilung zeigen** gibst du beides für die Klasse frei.
5. Beende die Runde. Unter **Auswertung** werden Aufgaben nach dem Anteil richtiger Antworten sortiert. **Auf die Tafel** öffnet eine Aufgabe zum Besprechen.

Für die Flotte wählst du die Variante des Fachs und ein Thema. Verbinde eine gerade Anzahl von Geräten. KlassenDeck bildet Zufallspaare, sofern du die Paare im Warteraum nicht selbst zuweist. Die Schiffe werden automatisch platziert. Das kurze Mitmach-Tutorial ist über **Hilfe** verfügbar.

## Eine Live-Stunde mit mehreren iPads

1. Wähle eine Stunde und tippe auf **Live-Stunde eröffnen**. Die iPads müssen die angezeigte WLAN-Adresse erreichen können.
2. Zeige den QR-Code oder gib der Klasse den Raumcode. Auf jedem iPad tritt eine Person mit Kürzel oder Anzeigename bei und tippt auf **Unterricht im Vollbild öffnen**.
3. Tippe auf **Unterricht starten**. Alle verbundenen Geräte wechseln automatisch vom Warteraum zur ersten Folie. Mit **Nächste**, **Vorherige** oder **Geteilte Folie** steuerst du die Tafel.
4. Über **Tafel bearbeiten** kannst du schreiben, zeichnen oder einen Timer starten. Tippe auf **Folie an Klasse senden**, um die aktualisierte Ansicht auf den iPads zu zeigen.
5. Wähle **Aufgabe an iPads senden**, sammle die Antworten und schließe die Frage. Du entscheidest, ob du die Lösung und die anonyme Verteilung einblendest oder zur Tafel zurückkehrst.
6. Mit **iPads einladen** können weitere Geräte auch während der Stunde beitreten. **Stunde beenden** schließt die Ansicht für alle und öffnet die Auswertung.

Die App nutzt die gesamte verfügbare Fläche. Das Ausblenden der Browserleiste braucht eine Aktion am jeweiligen iPad. Falls Safari kein Browser-Vollbild anbietet, öffne das Teilen-Menü, wähle **Zum Home-Bildschirm** und starte KlassenDeck über das Symbol. Für die Projektion vorne im Raum kannst du den Einladungs- oder Tafel-Tab öffnen.

## Speicherung und Server

| Ort | Inhalt |
| --- | --- |
| Browser des Lehrergeräts | Klassen und Kürzel, Wochenplan, Stunden, Themen, Aufgaben, Folienbilder, Zeichnungen und die letzte Ansicht. Die Daten sind an Browserprofil und Adresse gebunden. |
| Browser der Spielenden | Anzeigename, der Schlüssel zum Wiedereinstieg in den Raum und der Tutorialstatus. |
| Geöffneter Lehrer-Tab (Website) oder lokaler Spielserver | Laufende Räume, kurzlebige Raum- und Teilnehmerdaten, die ausgewählten Aufgaben, die aktuell freigegebene Folie und aggregierte Ergebnisse im Arbeitsspeicher. Das Schließen des Lehrer-Tabs auf der Website oder ein Neustart des lokalen Servers beendet offene Räume. Räume verfallen spätestens nach acht Stunden. |

Der Präsentationstab zeigt freigegebene Inhalte und anonyme Antwortzahlen. In der Auswertung gibt es keine Einzelergebnisse. Die Planung gehört zum lokalen Browserprofil und ist dort frei zugänglich. Für Lehrerkonten, Gerätesynchronisierung, dauerhaft gespeicherte Spielberichte und Einzelergebnisse braucht es einen dauerhaften Server mit authentifizierten Konten, geschützter Speicherung und geprüften Zugriffsrechten. Die Website benötigt für Live-Räume einen erreichbaren PeerJS-Signalisierungsdienst und funktionsfähige WebRTC-Verbindungen. Die lokale Serverversion funktioniert ohne diesen Dienst.

## Überprüfung

- Live-Stunde in drei getrennten Browsersitzungen geprüft. Zwei Teilnehmer traten über den dekodierten QR-Link und den manuell eingegebenen Raumcode bei. Beide erhielten Folienwechsel und Zeichnungen, beantworteten dieselbe Mitmach-Aufgabe und sahen die Lösung erst nach Freigabe. Wiederbeitritt und Ende der Stunde wurden ebenfalls geprüft.

- In getrennten Chromium- und WebKit-Browserprofilen über die WLAN-Adresse geprüft: Raumbeitritt, Antworten, Wiederbeitritt nach Neuladen, Freigabe der anonymen Lösung und Rückkehr zur Tafel. Den QR-Code aus der Beitrittsansicht dekodiert und die daraus gelesene Adresse für den Beitritt verwendet.
- In drei getrennten Sitzungen geprüft: Zahlenflotte mit Bruchaufgabe, Freischalten eines Schusses, Zugwechsel bei Wasser und falscher Antwort. `npm test` prüft zusätzlich Treffer und Zeitablauf, den klassischen Modus, gleichwertige und gekürzte Brüche sowie die Verteilung richtiger Antwortpositionen.
- Im Browser geprüft: Fachwechsel, Stundenanlage, Folienbearbeitung, Zeichnen und Projektion, Klassenarchiv, Wochenplan, eigene Aufgaben, lokale Speicherung und Tutorial. Die Layouts wurden mit iPad-ähnlichen Quer- und Hochformatgrößen, schmaler Split View und reduzierter Höhe geprüft.
- Die getrennten Browserprofile liefen auf demselben Rechner. Der Test mit zwei physischen Geräten, iPad-Bildschirmtastatur, Apple Pencil und AirPlay steht aus.

Spielfeld, Spielregeln, Teile des Fragenkatalogs, Fragenmischer und QR-Generator stammen aus dem vorhandenen Wörterflotte-Projekt. Die drei Fachvarianten verwenden denselben Spielkern.
