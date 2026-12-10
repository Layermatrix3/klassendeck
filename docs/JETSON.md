# KlassenDeck auf dem Jetson Orin Nano

GitHub dient als Quellcode-Speicher. Wenn der Jetson den Node.js-Server betreibt,
muss der Mac im Betrieb nicht eingeschaltet sein. Der Jetson muss dafür eingeschaltet
und über das Netzwerk erreichbar sein.

## 1. Voraussetzungen

- Linux auf dem Jetson, Git und Node.js **24 oder neuer** (ARM64).
- Mit `node --version` und `node -e "require('node:sqlite')"` prüfen, dass die
  benötigte Node-Version und SQLite-Unterstützung verfügbar sind.
- Keine externen npm-Abhängigkeiten; die Datenbank ist SQLite.
- Die macOS-Verwaltungsapp bleibt auf dem Mac.

## 2. Code holen und lokal starten

```bash
git clone --branch jetson-deployment https://github.com/Layermatrix3/klassendeck.git KlassenDeck
cd KlassenDeck
npm test
npm run setup
npm start
```

Die Einrichtung legt ein neues Administratorkonto an. Falls später die bestehende
Datenbank vom Mac übertragen werden soll, zuerst beide Server anhalten, die SQLite-
Datenbank konsistent sichern und ausschließlich über eine private Verbindung
(z. B. SSH) übertragen. Vorhandene Konten bleiben bei Updates erhalten.
Niemals eine Datenbank oder ein Passwort auf GitHub hochladen.

## 3. Sicherer erster Test vom Mac

Der Server bindet standardmäßig nur an 127.0.0.1. Für einen privaten Test vom Mac
einen SSH-Tunnel zum Jetson aufbauen (Benutzer und IP entsprechend ersetzen):

```bash
ssh -N -L 3000:127.0.0.1:3000 BENUTZER@JETSON_IP
```

Den lokalen Mac-Server vorher beenden. Im Browser dann http://localhost:3000 öffnen.
Die native Mac-Verwaltungsapp kann ebenfalls über diesen Tunnel zugreifen.

## 4. Später: Unterrichtsbetrieb

Für den Zugriff anderer Geräte einen HTTPS-Reverse-Proxy mit einem erreichbaren
Hostnamen einrichten, `KLASSENDECK_ORIGIN` auf die exakte HTTPS-Adresse setzen
und den Node-Server nur intern erreichbar lassen. Der Proxy muss den korrekten
Host-Header weiterreichen. Nicht den Entwicklungsport ungeschützt ins Internet
freigeben. Vor dem Schuleinsatz Datenschutz, Backups, Zugriffsrechte und
Löschkonzept klären.

Für den Dauerbetrieb einen systemd-Dienst mit einem unprivilegierten Benutzer,
`WorkingDirectory` im Projektordner und `ExecStart` auf Node.js mit
`server/index.mjs` einrichten. Die persistente SQLite-Datenbank getrennt sichern.
Die richtige Node.js-Binärdatei und der Benutzerpfad hängen von der tatsächlichen
Jetson-Installation ab.

## 5. Änderungen am Quellcode holen

```bash
git pull --ff-only
npm test
```

Danach den Server bzw. seinen systemd-Dienst neu starten.
