AnkiCreator — Activer le mode 100 % hors-ligne (Mac + iPad)
===========================================================

Tout le design (CSS / thèmes) est déjà inclus en local dans le dossier.
Pour que PDF.js, l'export/édition/fusion .apkg (JSZip + SQLite + Zstd pour
les exports Anki récents .anki21b) et MathJax fonctionnent aussi SANS connexion
Internet (même en mode avion, sur Mac et dans ton appli locale sur iPad) :

1. Sur ton Mac (connecté en Wi-Fi, une seule fois) :
   - Double-clique sur « installer-hors-ligne.command »
     (si macOS bloque l'ouverture : Clic droit -> Ouvrir,
      ou dans le Terminal : sh installer-hors-ligne.command).
   - Le script télécharge automatiquement les 7 fichiers dans le dossier « lib/ »
     (y compris lib/fzstd.min.js pour lire les .apkg Anki récents)
     et prépare la compatibilité directe file:// pour Safari & iPad.

2. Sur ton iPad :
   - Copie simplement tout le dossier « AnkiCreator » (avec son dossier « lib/ »)
     vers ton iPad (AirDrop, iCloud Drive ou Fichiers).
   - Ouvre « index.html » dans ton appli locale : tout fonctionne hors-ligne !

Astuce : Si tu ouvres aussi le site via un serveur local (http://localhost),
le Service Worker inclus (sw.js) met également les fichiers en cache automatiquement.
