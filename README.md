# Floatplane für Samsung Tizen TVs (TizenBrew-Modul)

Kein offizieller Floatplane-Client existiert für Tizen. Dieses Modul baut die
Floatplane-Webseite in TizenBrew (Samsung-Tizen-TVs) mit Fernbedienungstauglichkeit.

## Features
- D-Pad-Navigation mit sichtbarem Fokusrahmen (spatial navigation)
- OK/Enter klickt das fokussierte Element
- Zurück-Taste = Browser-History zurück, sonst App beenden
- Play/Pause, Vorspulen/Zurückspulen (+/-10 s) über Media- und Kanal-Tasten
- Grüne Farbtaste = Mauszeiger an/aus (für Hover-Menüs)
- Login bleibt als Cookie im TV-Browser gespeichert (kein erneutes Login)

## Installation
1. TizenBrew muss installiert sein (Developermode, siehe TizenBrew-Doku).
2. TizenBrew öffnen, Modul hinzufügen: `gh/Herfen/floatplane-tizen@main`
   (alternativ als npm-Paket veröffentlichen und `npm/floatplane-tizen` verwenden).
3. Modul starten → Floatplane-Webseite lädt, Login einmal auf der TV durchführen.

## Modul lokal in TizenBrew nutzen
Der Eintrag in der TizenBrew-Konfiguration ist `<type>/<name>`, z. B. `gh/Herfen/floatplane-tizen`.
TizenBrew lädt die Dateien über jsDelivr (GitHub-Repo oder npm-Paket), daher muss das
Repo öffentlich auf GitHub liegen.

## Struktur
- `package.json` — TizenBrew-Modulmetadaten (`packageType: mods`, `websiteURL`, `main`, `keys`)
- `main.js` — injiziertes User-Script (Navigation, Tastenbelegung)
