# Lichtprobe einrichten

Einmalig etwa vier Schritte, am besten am Computer. Du brauchst ein GitHub-Konto (kostenlos) und dein Google-Konto.

## 1. App ins Netz stellen

1. Auf github.com anmelden und ein neues Repository anlegen, Name `lichtprobe`, Sichtbarkeit "Public". Das Repository enthält nur den Programmcode, keine Fotos.
2. "Add file", dann "Upload files" wählen. Alle Dateien aus dem entpackten Ordner hineinziehen (die Dateien selbst, nicht den Ordner) und mit "Commit changes" bestätigen.
3. "Settings", dann "Pages" öffnen. Unter "Branch" `main` und `/ (root)` auswählen und speichern.
4. Nach wenigen Minuten ist die App unter `https://DEINNAME.github.io/lichtprobe/` erreichbar.

## 2. Zugang zu Google Drive anlegen

1. https://console.cloud.google.com/auth/overview/personal öffnen und mit dem Google-Konto anmelden, in dessen Drive die Fotos liegen sollen. Dieser "Personal mode" ist für Apps gedacht, die nur du selbst nutzt.
2. Ein neues Projekt anlegen, zum Beispiel "Lichtprobe".
3. Als Client-Typ "Web application" (Webanwendung) wählen. Falls angeboten: "Use this client for an AI-powered agent" ausgeschaltet lassen.
4. Unter "Authorized JavaScript origins" (Autorisierte JavaScript-Quellen) `https://DEINNAME.github.io` eintragen, ohne Pfad und ohne Schrägstrich am Ende.
5. Client erstellen und die Client-ID kopieren. Sie endet auf `.apps.googleusercontent.com`. Das Client Secret wird nicht benötigt und gehört nirgends hinein.
6. https://console.cloud.google.com/apis/library/drive.googleapis.com öffnen, oben dasselbe Projekt auswählen und auf "Aktivieren" klicken.

Falls der Personal mode nicht angeboten wird oder mehrere Google-Konten die App nutzen sollen: Unter https://console.cloud.google.com/auth/clients den üblichen Weg gehen, Zielgruppe "Extern" wählen, die App veröffentlichen und dort einen Client vom Typ Webanwendung mit derselben JavaScript-Quelle anlegen.

## 3. Client-ID eintragen

In GitHub die Datei `config.js` öffnen, auf den Stift klicken und die Client-ID zwischen die Anführungszeichen setzen:

    window.LP = { config: { clientId: "1234-abc.apps.googleusercontent.com" } };

Mit "Commit changes" speichern. Damit gilt sie auf allen Geräten.

## 4. Auf dem iPhone verwenden

1. Die Adresse der App in Safari öffnen und "Mit Google Drive verbinden" antippen. Bei der Google-Abfrage dem Zugriff auf die Drive-Dateien der App zustimmen.
2. Für ein Symbol auf dem Home-Bildschirm: Teilen, "Zum Home-Bildschirm". Falls die Option "Als Web-App öffnen" erscheint, ausschalten. Sonst kann das Google-Anmeldefenster hängen bleiben, und die App hätte einen eigenen, von Safari getrennten Speicher.

Auf anderen Geräten dieselbe Adresse öffnen und mit demselben Google-Konto anmelden.

# Bedienung

* **Presets:** Jede Kachel zeigt dein Foto mit dem jeweiligen Look. "Stärke" schwächt ihn ab oder verstärkt ihn. Mit dem Herz daneben wird das Preset zum Favoriten.
* **Eigene Presets importieren:** Unter "Presets" .xmp- oder .dng-Dateien wählen. Gehören Farbprofile (.xmp) dazu, diese ebenfalls importieren. ZIP-Pakete vorher entpacken.
* **Anpassen:** Licht, Farbe, Farbmischer und Effekte. Antippen der Zahl setzt einen Regler zurück. Der Farbmischer ändert nur die gewählte Farbe.
* **Zuschnitt:** Seitenverhältnis, Begradigen und Perspektive ("Senkrecht" und "Waagerecht" gegen stürzende Linien).
* **Als Preset sichern:** Foto öffnen, Menü mit den drei Punkten. Das Preset steht danach unter "Meine Presets".
* **Bearbeitung übertragen:** Im selben Menü "Bearbeitung kopieren". Dann in der Übersicht Fotos auswählen und "Einfügen".
* **Bewerten:** Herz und Sterne stehen unter dem Foto, am Mac gehen auch die Tasten 0 bis 5. In der Übersicht lässt sich danach filtern.
* **Mehrere Fotos:** "Auswählen" oder ein Foto gedrückt halten.
* **Vergleichen:** "Vorher" gedrückt halten. Doppeltippen oder zwei Finger vergrößern das Bild.
* **Entwurf:** Eine nicht gesicherte Bearbeitung bleibt auf diesem Gerät erhalten. Erst "Sichern" schreibt sie nach Google Drive.

# Was in Google Drive liegt

Ordner `Lichtprobe` mit:

* `Originale`: unveränderte Fotos
* `Bearbeitet`: fertige Bilder in voller Qualität
* `Presets`: importierte Presets
* `Systemdaten`: Vorschaubilder und Bearbeitungseinstellungen

Die App sieht nur Dateien, die sie selbst angelegt hat. Fotos, die du direkt in den Drive-Ordner legst, erscheinen deshalb nicht in der App. Fotos werden nur zwischen deinem Gerät und deinem Google-Konto übertragen.

# Grenzen

* **Presets:** Umgesetzt sind Grundeinstellungen, Gradationskurven, Farbmischer, Schwarzweiß, Color Grading, Kalibrierung, Vignette, Körnung, Schärfe, Klarheit, Struktur, Dunst und Farbprofile mit Farbtabelle. Das Ergebnis ähnelt Lightroom, ist aber nicht identisch. Masken und der absolute Weißabgleich für RAW werden nicht übernommen. Die App nennt beim Import, was fehlt.
* **Anmeldung:** Googles Zugang gilt etwa eine Stunde. Danach genügt ein Tippen auf "Bei Google anmelden". Fotos und Entwürfe gehen dabei nicht verloren.
* **Farbraum:** Fotos im Farbraum Display P3 (Standard beim iPhone) werden darin bearbeitet und gesichert, sofern der Browser das kann. Sonst wird sRGB verwendet. HDR-Informationen und Live-Photo-Videos werden nicht übernommen.
* **Große Fotos:** Begrenzt das Gerät die Bildgröße, verkleinert die App den Export. Die tatsächliche Größe steht nach dem Speichern in der Meldung.
* **Gleichzeitige Bearbeitung:** Wird dasselbe Foto auf zwei Geräten bearbeitet, gilt die zuletzt hochgeladene Fassung.

# Fehlersuche

* **origin_mismatch:** Die JavaScript-Quelle in Schritt 2.4 stimmt nicht genau. Änderungen dort brauchen laut Google fünf Minuten bis einige Stunden.
* **"Google Drive API ist noch nicht aktiviert":** Schritt 2.6 nachholen.
* **Anmeldefenster öffnet sich nicht:** Pop-ups für die Seite erlauben.
