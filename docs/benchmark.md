# VoxFuse Sprachbenchmark

Die drei Profile verwenden Moonshine Tiny Streaming DE, DE mit Fachwörtern und EN. Jedes Profil lässt sich mit allen vier Referenzen prüfen. Gemischte Sätze und Sprachwechsel zeigen, wie sich das fest gewählte Modell bei Sprachwechseln verhält. Das Profil wechselt die Sprache nicht während der Aufnahme.

## Start

Node 24, npm, curl und GNU tar. Lokal mit `npm ci`, `npm run check` und `npm run dev` starten. Die Seite läuft unter http://localhost:8080. Auf Mobilgeräten die öffentliche HTTPS-Preview des PR verwenden. Die Build-ID steht in `/build.json`.

`npm run build` lädt das per SHA-256 fixierte Release-Artefakt von Moonshine v0.1.6. Sein WASM enthält den benötigten Modellkatalog. Das gleichnamige npm-Paket enthält einen älteren WASM-Build ohne DE im Katalog und mit 51.441.771 Byte für EN. Der Build übernimmt keine STT-Gewichte. Der Build verwendet die statischen Emscripten-Bindings für eine Content Security Policy ohne JavaScript-eval.

Die native Workers-Builds-Anbindung führt `npm ci && npm run check && npm run build` und für die Branch-Preview `npm run preview` aus. Die CLI ist als `cf@1.0.0-rc.9` im Lockfile fixiert. Der bestehende Custom Domain `voxfuse.schult.dev` ist dem Worker `voxfuse` zugeordnet. Branch-Previews haben eigene URLs.

## Messablauf

1. Profil wählen und Runtime prüfen. Der Worker lädt rund 0,16 MB JavaScript-Loader und 13.345.086 Byte WASM unkomprimiert, dazu die SDK- und App-Module. Diese Größe steht getrennt vom Modellbudget.
2. Modell laden bestätigen. Der versionierte Katalog gibt 32.317.004 Byte für DE und 45.398.523 Byte für EN an. Das Limit sind 50.000.000 Byte pro Modell. Der Worker prüft die Dateigrößen beim Lesen. Bereits gecachte Dateien zählen zum Budget und werden separat vom Netzwerk ausgewiesen. Die Anzeige zählt dekodierte Response-Bodies ohne HTTP-Overhead. CI prüft die tatsächlichen Bodies, CORS und die tatsächlich übertragenen kodierten Response-Bodies mit `node scripts/check-models.mjs`.
3. Referenz wählen, Aufnahme starten und den Text laut lesen. Beim Stoppen werden das letzte PCM-Teilpaket und die letzte Transkriptzeile verarbeitet. Anschließend das Ergebnis übernehmen. Wiederholung auf allen Profilen und mit warmem Cache.
4. WER ist Wort-Editierdistanz geteilt durch die Referenzwortzahl. Die Normalisierung vereinheitlicht Unicode, Groß-/Kleinschreibung, Satzzeichen und typografische Apostrophe. Die Zeit bis zum ersten Text startet mit dem Klick. Die Modellladezeit beginnt nach der separaten Runtime-Prüfung und umfasst Download bzw. Cache sowie die Modellinitialisierung. Beim manuellen Vorlesen variieren Stimmlage, Pausen und Einsatzzeit. Für vergleichbare Engine-Messungen wären identische PCM-Eingaben erforderlich.

## Speicher, Privacy und Abnahme

Ein dedizierter Worker hält genau ein Modell. Pro Aufnahme wird ein Stream angelegt und beim Stoppen freigegeben. Bei Profilwechsel, Fehler und Verlassen der Seite endet der Worker. Der AudioWorklet überträgt Mono-PCM in 50-ms-Paketen. Bei ungefähr drei Sekunden Rückstau bricht die Messung mit Fehler ab. Die Modellgröße ist eine Transfergröße. Mehrere temporäre Kopien und der WASM-Heap können deutlich mehr RAM belegen.

Audio und Transkripte bleiben im Browser. Der einzige externe Abruf im PoC ist nach Freigabe der Modellabruf bei Moonshine ohne Zugangsdaten oder Referrer. Cache Storage enthält ausschließlich versionierte Modelldateien. Ergebnisse liegen bis zum Export oder Neuladen im Arbeitsspeicher. JSON-Export und Kopieren können Text und Referenzen aus der Seite herausgeben. Die Runtime-Lizenzen stehen unter [licenses](../public/licenses/README.txt). Die STT-Modelle und der SDK-Code sind MIT-lizenziert. Die eingebetteten pyannote-PLDA-Daten sind CC BY 4.0.

Die Geräteabnahme umfasst iPhone/iPad Safari und Desktop, kalten und warmen Cache, Berechtigungsfehler, mehrfaches Start/Stop, Sprachwechsel, Speicher unter Last und 30 Minuten im Vordergrund. Zielwerte sind erste Ausgabe unter einer Sekunde und stabiler Langzeitbetrieb. Ein erfolgreicher CI-Lauf belegt diese Gerätewerte nicht.
