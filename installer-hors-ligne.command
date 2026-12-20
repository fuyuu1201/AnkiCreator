#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "=================================================="
echo "  AnkiCreator - Installation 100 % Hors-Ligne"
echo "=================================================="
echo ""
mkdir -p lib

download_file() {
    local url="$1"
    local out="$2"
    echo "-> Téléchargement de $out ..."
    curl -fL --progress-bar "$url" -o "$out"
}

download_file "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js" "lib/pdf.min.js"
download_file "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js" "lib/pdf.worker.min.js"
download_file "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js" "lib/jszip.min.js"
download_file "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js" "lib/sql-wasm.js"
download_file "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.wasm" "lib/sql-wasm.wasm"
download_file "https://cdn.jsdelivr.net/npm/fzstd@0.1.1/umd/index.js" "lib/fzstd.min.js"
download_file "https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-svg.js" "lib/tex-mml-svg.js"

echo "-> Préparation de lib/sql-wasm-data.js (compatibilité file:// Mac & iPad)..."
printf 'window.__SQL_WASM_B64__ = "' > lib/sql-wasm-data.js
base64 < lib/sql-wasm.wasm | tr -d '\r\n' >> lib/sql-wasm-data.js
printf '";\n' >> lib/sql-wasm-data.js

echo ""
echo "=================================================="
echo "  Terminé ! AnkiCreator est maintenant 100 % hors-ligne"
echo "  (y compris les .apkg Anki récents .anki21b / Zstd)."
echo "  Tu peux copier tout ce dossier sur ton iPad"
echo "  et ouvrir index.html même en mode avion !"
echo "=================================================="
echo ""
read -n 1 -s -r -p "Appuie sur une touche pour fermer..."
