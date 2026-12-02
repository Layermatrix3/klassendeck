# KlassenDeck

[KlassenDeck auf GitHub Pages öffnen](https://layermatrix3.github.io/klassendeck/)

Zwei Bereiche für den Unterricht am iPad.

- **Tafel** – Tafeln mit Folien und Zeichnungen anlegen, präsentieren oder als Live-Stunde teilen. Die Klasse tritt per QR-Code oder Raumcode bei. Über **Aufgabe an iPads senden** antworten alle direkt auf ihren Geräten.
- **Spiele** – Klassenquiz und Flotten-Duelle starten. Die Spieler sehen ihre eigenen Punkte. Im Duell sehen beide auch den Punktestand ihres Gegenübers.

## Punkte

Eine richtige Antwort zählt 100 Punkte. Bei der Flotte gibt es 50 Punkte pro Treffer und 100 zusätzliche Punkte pro versenktem Schiff. Im Klassenquiz erscheinen die neuen Punkte mit der Lösung. Bei Gleichstand teilen die Spieler sich den Platz. Über **Punktestand teilen** zeigt die Lehrkraft die Rangliste mit den Spielnamen des aktuellen Raums.

## Website und lokale Version

Auf der Website muss der Lehrer-Tab während der Runde geöffnet bleiben. PeerJS stellt den Erstkontakt her, die Geräte verbinden sich über WebRTC. Auf iPads kann die Klasse die Tafelansicht per **Vollbild** maximieren. Falls Safari die Browserleiste beibehält, lässt sich die Website über das Teilen-Menü zum Home-Bildschirm hinzufügen.

Tafeln und Zeichnungen bleiben im jeweiligen Browser. Spielräume und Punkte sind vorübergehend. Der Ordner `docs` enthält die statische Website. GitHub Pages veröffentlicht ihn aus `main`.

Für die lokale Variante genügt Node.js 20 oder neuer. Starte `npm start` und öffne auf den Geräten die im Terminal angezeigte WLAN-Adresse. Diese Variante nutzt den lokalen Server für Spielräume. Abweichenden Port mit `PORT` setzen.

Mit `npm test` werden Spielregeln, Punkte, Ranglistenfreigabe und Sichtbarkeit von Live-Inhalten geprüft. Spielfeld, Spielregeln und Teile des Fragenkatalogs stammen aus dem vorhandenen Wörterflotte-Projekt.
