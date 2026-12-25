# Floatplane für Samsung Tizen TVs (TizenBrew-Modul)

Kein offizieller Floatplane-Client existiert für Tizen. Dieses Modul baut die
Floatplane-Webseite in TizenBrew (Samsung-Tizen-TVs) mit Fernbedienungstauglichkeit.

## Features
- Leanback-Navigation: Fokusring innen (wird von Floatplane-CSS nicht abgeschnitten),
  Vignette, Titel-Banner, Karten skalieren beim Fokus
- OK/Enter klickt das fokussierte Element bzw. startet die Wiedergabe
- Zurück-Taste = Browser-History zurück, im Vollbild beendet sie das Vollbild
- Player-Leiste (Play/Pause, -10 s, +10 s, Vollbild, Qualität, Zurück), öffnet per OK
  und automatisch, sobald ein Video läuft
- Vollbild per CSS, Qualität versucht einmal pro Video die höchste Stufe
- Login bleibt als Cookie im TV-Browser gespeichert (kein erneutes Login)

## Installation
1. TizenBrew muss installiert sein (Developermode, siehe TizenBrew-Doku).
2. TizenBrew öffnen, **Add GitHub module** wählen und nur `Herfen/floatplanetize`
   eintippen. **Wichtig: `gh/` nicht mit eintippen**, das setzt TizenBrew selbst davor.
3. Wer eine feste Version will (die alten Versionen bleiben manchmal im Cache hängen):
   `Herfen/floatplanetize@v2.0.1`
4. Modul starten → Floatplane-Webseite lädt, Login einmal auf der TV durchführen.

## Modul lokal in TizenBrew nutzen
Der Eintrag in der TizenBrew-Konfiguration ist `<type>/<name>`, z. B. `gh/Herfen/floatplanetize`.
TizenBrew lädt die Dateien über jsDelivr (GitHub-Repo oder npm-Paket), daher muss das
Repo öffentlich auf GitHub liegen.

## Struktur
- `package.json` — TizenBrew-Modulmetadaten (`packageType: mods`, `websiteURL`, `main`, `keys`)
- `main.js` — injiziertes User-Script (Navigation, Tastenbelegung, Player-Leiste)
- `logo.svg` — Logo: Fantasie-Wasserflugzeug, das einen Planeten erschafft

## Disclaimer
I'm not a programmer. I'm a kindergarten teacher. This tiny little project was
developed mainly by the AI tool of Proton AG called Lumo.
