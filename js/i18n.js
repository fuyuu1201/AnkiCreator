(() => {
    window.AnkiApp = window.AnkiApp || {};

    const LANG_STORAGE_KEY = 'anki_creator_lang';

    const detectBrowserLang = () => {
        try {
            const urlLang = new URLSearchParams(window.location.search).get('lang');
            if (urlLang === 'en' || urlLang === 'fr') return urlLang;
        } catch {}
        try {
            const navLangs = Array.isArray(navigator.languages) && navigator.languages.length
                ? navigator.languages
                : [navigator.language || 'en'];
            return navLangs.some((l) => /^fr\b/i.test(String(l || ''))) ? 'fr' : 'en';
        } catch {}
        return 'en';
    };

    const readSavedLang = () => {
        try {
            const urlLang = new URLSearchParams(window.location.search).get('lang');
            if (urlLang === 'en' || urlLang === 'fr') return urlLang;
        } catch {}
        try {
            const v = localStorage.getItem(LANG_STORAGE_KEY);
            if (v === 'en' || v === 'fr') return v;
        } catch {}
        return detectBrowserLang();
    };

    let currentLang = readSavedLang();

    const DICT = {
        fr: {
            // Header & mode
            modeSwitcherTitle: "Choisir le mode d'envoi",
            statusPillTitle: "Statut AnkiConnect (cliquer pour plus d'infos)",
            statusPillAria: "Statut de connexion AnkiConnect",
            statusConnected: "Connecté",
            statusDisconnected: "Déconnecté",
            statusApkgMode: "Mode .apkg",
            syncDecksTitle: "Rafraîchir les paquets",
            themeToggleTitle: "Changer de thème",
            pathsBtnLabel: "Chemins",
            pathsBtnTitle: "Importer des fichiers .apkg pour modifier leurs chemins ou les fusionner",
            langQuickTitle: "Passer en anglais (EN)",
            langQuickAria: "Changer la langue en anglais",
            helpBtnTitle: "Guide d'utilisation, hors-ligne et raccourcis",

            // Configuration
            configHeading: "Configuration",
            targetDeckLabel: "Paquet cible",
            deckSearchPlaceholder: "Filtrer les paquets...",
            showAllDecksTitle: "Afficher tous les paquets",
            deckCountZero: "0 paquet",
            expandAll: "Tout déplier",
            collapseAll: "Tout replier",
            deckKbdHint: "↑↓ Entrée",
            saveFavTitle: "Enregistrer ce chemin en favori",
            quickFavsTitle: "Favoris rapides",
            favInlinePlaceholder: "Ex : Cours::Maths",
            closeLabel: "Fermer",
            closeEscTitle: "Fermer (Échap)",
            decksInMemoryTitle: "Paquets en mémoire",
            modelPrefix: "Modèle : ",
            defaultModelName: "Basique",
            activeDeckTitle: "Paquet actif : {path}",
            noDecksFound: "Aucun paquet trouvé",
            deckRatioCount: "{filtered} / {total} paquet{s}",
            subdecksTitle: "{count} sous-paquet{s}",
            toggleSubdecksTitle: "Déplier / replier les sous-paquets",
            toggleSubdecksAria: "Déplier ou replier",

            // Math keyboard
            mathKbHeading: "Clavier Math",
            mathTargetPrefix: "Cible : {side}",
            mathEnvStepHint: "1. Ouvre \\( … \\) d'abord",
            mathEnvStepHintTitle: "Cliquer pour comprendre pourquoi",
            mathEnvExplain: "Anki et MathJax n'affichent les symboles qu'à l'intérieur de \\( … \\) (en ligne) ou \\[ … \\] (bloc). Sinon, \\frac reste du texte brut.",
            mathEnvActive: "✓ Dans LaTeX",
            mathEnvActiveTitle: "Curseur dans un bloc LaTeX : les symboles ci-dessous sont prêts (cliquer pour l'aide)",
            mathInlineTitle: "1. Ouvrir des maths en ligne",
            mathBlockTitle: "1. Ouvrir des maths en bloc",
            mathFracTitle: "Fraction",
            mathExpTitle: "Exposant",
            mathSubTitle: "Indice",
            mathComplexTitle: "Complexe souligné",
            mathVecTitle: "Vecteur",
            mathAbsTitle: "Module / Valeur absolue",
            mathSqrtTitle: "Racine carrée",
            mathIntTitle: "Intégrale",
            mathSumTitle: "Somme",
            mathForallTitle: "Pour tout",
            mathExistsTitle: "Il existe",
            mathInTitle: "Appartient à",
            mathSubsetTitle: "Inclus dans",
            mathImpliesTitle: "Implique",
            mathIffTitle: "Équivaut à",
            mathToTitle: "Tend vers",
            mathInftyTitle: "Infini",
            mathDeltaCapTitle: "Delta majuscule (variation, discriminant)",
            mathPhiTitle: "phi",
            mathOmegaTitle: "oméga",
            mathAlphaTitle: "alpha",
            mathBetaTitle: "bêta",
            mathThetaTitle: "thêta",
            mathPiTitle: "pi",
            mathMoreTitle: "Plus de symboles",
            mathNexistsTitle: "Il n'existe pas",
            mathRealsTitle: "Ensemble des réels",
            mathComplexSetTitle: "Ensemble des complexes",
            mathFieldKTitle: "Corps K (R ou C)",
            mathApproxTitle: "Environ égal",
            mathNeqTitle: "Différent",
            mathLeTitle: "Inférieur ou égal",
            mathGeTitle: "Supérieur ou égal",
            mathDerivTitle: "Dérivée temporelle",
            mathLimTitle: "Limite",
            mathGammaTitle: "gamma",
            mathDeltaTitle: "delta",
            mathEpsilonTitle: "epsilon",
            mathLambdaTitle: "lambda",
            mathMuTitle: "mu",
            mathRhoTitle: "rhô",
            mathSigmaTitle: "sigma",
            mathOmegaCapTitle: "Oméga majuscule (ohm, rotation)",

            // Front & Back
            frontLabel: "Recto",
            backLabel: "Verso",
            captureHere: "Capturer ici",
            captureFrontTitle: "Si activé, les captures vont au Recto",
            captureBackTitle: "Si activé, les captures vont au Verso",
            quickEditBtn: "Édition auto",
            quickEditTitle: "Ouvrir automatiquement l'éditeur d'annotation juste après chaque capture",
            frontPlaceholder: "Ex : Définition de...",
            backPlaceholder: "Texte ou remarque au verso (optionnel)...",
            latexPreviewFront: "Aperçu LaTeX (Recto)",
            latexPreviewBack: "Aperçu LaTeX (Verso)",
            backPlaceholderBox: "Sélectionnez une zone sur le PDF pour l'ajouter ici.",
            readyForCapture: "Prêt pour capture",
            rectoShortcutsAria: "Raccourcis Recto",
            customizeShortcutsTitle: "Personnaliser les boutons rapides Recto",
            customizeShortcutsAria: "Personnaliser les raccourcis Recto",
            shortcutsBtnFallback: "Raccourcis",
            insertShortcutTitle: "Insérer « {text} »",
            annotateImgTitle: "Cliquer pour annoter (dessin / texte)",
            annotateBtnTitle: "Annoter la capture (dessin / texte)",
            deleteCaptureTitle: "Supprimer la capture",
            annotatedBadge: "Annoté",
            captureAddedMsg: "Capture ajoutée ({side})",

            // Footer
            editingCardBanner: "Modification d'une carte du lot",
            editingCardNum: "Modification de la carte #{num} du lot",
            quitBtn: "Quitter",
            quitEditTitle: "Quitter la modification sans enregistrer",
            queueCardsReady: "{count} carte{s} prête{s}",
            queueCardsDecks: "{cards} cartes · {decks} paquets",
            newDeckBtn: "+ Paquet",
            newDeckTitle: "Garder ce paquet en mémoire et passer à un nouveau paquet",
            exportBtn: "Exporter",
            undoBtn: "Annuler",
            undoTitle: "Annuler la dernière action (Cmd/Ctrl + Z)",
            undoNothingTitle: "Rien à annuler (Cmd/Ctrl + Z)",
            undoActionTitle: "Annuler : {label} (Cmd/Ctrl + Z)",
            createCardBtn: "Créer la carte",
            saveEditBtn: "Enregistrer la modif",
            addToBatchBtn: "Ajouter au lot (.apkg)",
            addToBatchCountBtn: "Ajouter au lot ({count})",
            footerKbdHtml: '<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Entrée</kbd> Valider · <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd> Annuler',
            dailyCountShort: "{count} ajd",
            dailyCountTitle: "{count} carte{s} créée{s} aujourd'hui (cliquer pour remettre à 0)",
            dailyResetConfirm: "Remettre à 0 le compteur de cartes d'aujourd'hui ?",
            dailyResetDone: "Compteur du jour remis à 0.",

            // PDF toolbar & empty states
            openPdfBtn: "Ouvrir PDF",
            openPdfShort: "PDF",
            openingPdf: "Ouverture...",
            openPdfTitle: "Ouvrir un ou plusieurs fichiers PDF",
            pdfSwitcherTitle: "Choisir parmi les PDF chargés",
            loadedPdfsHeading: "PDF chargés ({count})",
            addPdfShortBtn: "+ Ajouter",
            noFile: "Aucun fichier",
            openPdfsAria: "PDF ouverts",
            pageNavTitle: "Navigation par page (clavier ou flèches)",
            prevPageTitle: "Page précédente (← ou PageUp)",
            prevPageAria: "Page précédente",
            nextPageTitle: "Page suivante (→ ou PageDown)",
            nextPageAria: "Page suivante",
            pageNumAria: "Numéro de page",
            pageNumTitle: "Tapez un numéro de page puis Entrée",
            touchModeTitle: "Mode tactile : Défiler (appui long ou stylet / Apple Pencil pour capturer) / Capturer directement au doigt",
            touchModeScroll: "Défiler",
            touchModeCapture: "Capturer",
            touchModeDrawMsg: "Mode Capture : glissez à 1 doigt pour découper (2 doigts pour défiler).",
            touchModeScrollMsg: "Mode Défilement : maintenez 0,3 s ou utilisez un stylet pour capturer.",
            textModeLabel: "Texte",
            textModeTitle: "Sélectionner du texte sur les vrais PDF (désactive la capture par glisser)",
            textModeOnMsg: "Mode Texte actif : surlignez du texte sur le PDF pour l'envoyer au Recto ou au Verso.",
            textModeOffMsg: "Mode Capture rétabli : glissez sur le PDF pour découper une image.",
            textPopoverAria: "Actions sur le texte sélectionné",
            sendToFrontBtn: "→ Recto",
            sendToBackBtn: "→ Verso",
            copyTextTitle: "Copier le texte sélectionné",
            pdfTextAddedMsg: "Texte ajouté ({side})",
            pdfTextCopiedMsg: "Texte copié dans le presse-papiers.",
            undoInsertPdfText: "Texte PDF ({side})",
            closeTabTitle: "Fermer cet onglet",
            closeTabAria: "Fermer {name}",
            pdfOpenError: "Impossible d'ouvrir « {name} ».",
            pdfReopenError: "Impossible de rouvrir « {name} ».",
            pdfInvalidError: "« {name} » semble corrompu ou n'est pas un fichier PDF valide.",
            pdfPasswordError: "Impossible de déverrouiller « {name} » (mot de passe requis).",
            pdfOnlyFilesErr: "Seuls les fichiers PDF peuvent être ouverts ici (pour ajouter une image à une carte, colle-la avec ⌘/Ctrl + V).",
            pdfPwdTitle: "PDF protégé par mot de passe",
            pdfPwdLabel: "Mot de passe",
            pdfPwdPlaceholder: "Saisis le mot de passe du PDF...",
            pdfPwdToggleTitle: "Afficher / masquer le mot de passe",
            pdfPwdWrongErr: "Mot de passe incorrect. Réessaie.",
            pdfPwdUnlockBtn: "Déverrouiller",
            pdfsOpenedMsg: "{count} PDF ouverts en onglets.",
            pdfOfflineMissingError: "PDF.js indisponible hors-ligne : vérifie que le dossier lib/ est bien présent ou reconnecte-toi à Internet.",
            emptyForestTitle: "Forêt enchantée",
            emptyForestSub: "Chargez un PDF pour explorer vos cours",
            emptySpaceTitle: "Système en attente",
            emptySpaceSub: "Chargez un PDF pour explorer vos cours",
            emptyMinimalTitle: "Aucun PDF ouvert",
            emptyMinimalSub: "Importez un support de cours pour commencer",
            emptyScrapbookTitle: "Carnet prêt à annoter",
            emptyScrapbookSub: "Ouvrez un PDF pour découper vos fiches de cours",
            emptyPastelBar: "✿ STUDIO PASTEL ✿",
            emptyPastelTitle: "Bienvenue ✿",
            emptyPastelSub: "Ouvrez un PDF pour commencer vos fiches",
            emptyPastelBadgeOffline: "♣ 100% HORS-LIGNE",
            emptyPastelBadgePixel: "★ MODE PIXEL",

            // Themes
            themeForestTitle: "AnkiCreator — Forêt",
            themeSpaceTitle: "AnkiCreator — Espace",
            themeMinimalTitle: "AnkiCreator — Minimal",
            themeScrapbookTitle: "AnkiCreator — Scrapbook",
            themePastelTitle: "AnkiCreator — Pastel",
            themeNextForest: "Passer au thème Forêt",
            themeNextSpace: "Passer au thème Espace",
            themeNextMinimal: "Passer au thème Minimal",
            themeNextScrapbook: "Passer au thème Scrapbook",
            themeNextPastel: "Passer au thème Pastel",
            switchToDarkMode: "Passer en mode sombre",
            switchToLightMode: "Passer en mode clair",

            // Mobile nav
            mobileNavAria: "Navigation mobile",
            mobileTabCard: "Carte",

            // Help modal
            helpTitle: "Guide complet — AnkiCreator",
            helpSubtitle: "Création de cartes, Super .apkg, correction de chemins et mode hors-ligne Mac & iPad",
            helpLangLabel: "Langue",
            helpReplayTourBtn: "Tutoriel visuel",
            tourBadge: "Guide .apkg",
            tourSkipBtn: "Passer",
            tourBackBtn: "Retour",
            tourNextBtn: "Suivant →",
            tourFinishBtn: "Commencer",
            tourSlides: [
                {
                    image: "docs/screenshots/scanned-notes-space.png",
                    alt: "Aperçu de la capture directe d'un PDF manuscrit vers le Verso d'une carte Anki",
                    title: "1. Ouvre tes PDF et capture n'importe quelle zone",
                    bullets: [
                        '<strong class="text-theme-text">Ouvre ou glisse tes PDF</strong> (polycopiés, diapos ou notes manuscrites scannées) — aucun OCR requis.',
                        '<strong class="text-theme-text">Trace un rectangle</strong> directement sur la page pour découper une formule, un schéma ou un théorème dans le Recto ou le Verso (ou colle via <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + V</kbd>).',
                        '<strong class="text-theme-text">Vrais PDF & tablettes :</strong> Active <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Texte</kbd> pour surligner et envoyer du texte en 1 clic. Sur tablette, capture au stylet ou en maintenant 0,3 s au doigt.'
                    ]
                },
                {
                    image: "docs/screenshots/annotator-occlusion.png",
                    alt: "Éditeur d'annotation et d'occultation d'image avec cadre rouge à point d'interrogation",
                    title: "2. Occultation d'image en 1 clic & Édition auto",
                    bullets: [
                        '<strong class="text-theme-text">Clique sur une capture</strong> (ou active <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Édition auto</kbd> à côté du Verso) pour ouvrir l\'éditeur.',
                        '<strong class="text-theme-text">Masque ce que tu veux réviser</strong> avec le cadre rouge <strong class="text-theme-text">?</strong>, des flèches, du texte ou du dessin — ton image d\'origine est toujours conservée.',
                        '<strong class="text-theme-text">Recto masqué + Verso révélé</strong> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Entrée</kbd>) crée la carte occultée en un seul clic.'
                    ]
                },
                {
                    image: "docs/screenshots/export-modal.png",
                    alt: "Fenêtre d'export multi-paquets vers 1 seul Super .apkg",
                    title: "3. Range tes paquets et exporte en .apkg",
                    bullets: [
                        '<strong class="text-theme-text">Choisis ton arborescence</strong> dans <strong class="text-theme-text">Configuration</strong> (<span class="font-mono">Cours::Maths::Chapitre 1</span>) puis clique sur <strong class="text-theme-text">Ajouter au lot (.apkg)</strong> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Entrée</kbd>).',
                        '<strong class="text-theme-text">Multi-paquets :</strong> Utilise <kbd class="bg-theme-dark px-1 rounded border border-theme-border">+ Paquet</kbd> pour enchaîner plusieurs chapitres dans la même session.',
                        '<strong class="text-theme-text">1 Super .apkg :</strong> Clique sur <strong class="text-theme-text">Exporter</strong> pour télécharger un seul fichier <span class="font-mono">.apkg</span> — ouvre-le dans Anki (ordinateur, iPhone/iPad ou Android) et tout se classe automatiquement.'
                    ]
                },
                {
                    image: "docs/screenshots/math-keyboard-space.png",
                    alt: "Clavier Math LaTeX guidé avec aperçu MathJax en direct",
                    title: "4. Clavier LaTeX, Chemins, Thèmes & Hors-ligne",
                    bullets: [
                        '<strong class="text-theme-text">Clavier Math LaTeX :</strong> Ouvre <span class="font-mono">\\( … \\)</span> en un clic avec aperçu MathJax instantané, et personnalise tes raccourcis Recto via <kbd class="bg-theme-dark px-1 rounded border border-theme-border">✎</kbd>.',
                        '<strong class="text-theme-text">Chemins (.apkg) :</strong> Réorganise ou fusionne des fichiers <span class="font-mono">.apkg</span> existants depuis le bouton <strong class="text-theme-text">Chemins</strong> en haut.',
                        '<strong class="text-theme-text">5 thèmes & 100 % hors-ligne :</strong> Change de thème dans la barre PDF. Tu utilises Anki Desktop avec AnkiConnect ? Le mode <strong class="text-theme-text">Anki</strong> reste disponible en haut à gauche.'
                    ]
                }
            ],
            helpSec1Title: "1. PDF, Captures & Annotations",
            helpSec1Items: [
                '<strong class="text-white">Multi-PDF en onglets :</strong> Ouvrez ou glissez plusieurs PDF scannés (même de 100 Mo+). Seules les pages affichées sont lues sur disque et les onglets inactifs hibernent automatiquement pour préserver la RAM sur iPad.',
                '<strong class="text-white">Capturer (Souris / Stylet / Apple Pencil) :</strong> Tracez directement un rectangle sur le PDF ou collez une capture via <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + V</kbd>.',
                '<strong class="text-white">Tactile au doigt :</strong> Maintenez <strong>0,3 s</strong> puis glissez pour capturer, ou basculez le bouton <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Défiler / Capturer</kbd>.',
                '<strong class="text-white">Sélection de texte (vrais PDF) :</strong> Activez <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Texte</kbd> dans la barre PDF pour surligner et copier du texte sans conflit avec la capture (et l\'envoyer en 1 clic vers <strong>→ Recto</strong> ou <strong>→ Verso</strong>).',
                '<strong class="text-white">Scroll verrouillé au zoom :</strong> Au doigt, le défilement reste aligné sur l\'axe vertical (pincez à <strong>2 doigts</strong> pour zoomer et vous déplacer librement).',
                '<strong class="text-white">Annoter & Occulter :</strong> Touchez une image ajoutée pour dessiner, ajouter du texte ou poser un cadre occultant (<strong class="text-white">Recto masqué + Verso révélé</strong> en 1 clic — ou activez <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Édition auto</kbd>).'
            ],
            helpSec2Title: "2. Multi-paquets & Super .apkg",
            helpSec2Items: [
                '<strong class="text-white">Arborescence Anki :</strong> Construisez vos sous-dossiers en tapant <kbd class="bg-theme-bg px-1 rounded border border-theme-border">::</kbd> ou <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Entrée</kbd> (ex : <span class="font-mono text-gray-200">Cours::Maths</span>).',
                '<strong class="text-white">Favoris personnels :</strong> Cliquez sur l\'étoile à droite du chemin (ou <kbd class="bg-theme-bg px-1 rounded border border-theme-border">+</kbd>) pour enregistrer vos propres chemins en mémoire locale.',
                '<strong class="text-white">Enchaîner plusieurs paquets :</strong> Cliquez sur <kbd class="bg-theme-bg px-1 rounded border border-theme-border">+ Paquet</kbd> pour conserver les cartes actuelles en mémoire et démarrer un nouveau paquet. Cliquez sur les paquets en mémoire pour basculer entre eux.',
                '<strong class="text-white">Modifier une carte du lot :</strong> Ouvrez <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Exporter</kbd>, dépliez le paquet (ou utilisez la recherche) et cliquez sur l\'icône crayon pour la corriger.',
                '<strong class="text-white">Super .apkg :</strong> Exportez tous vos paquets en <strong>1 seul fichier .apkg</strong> (Anki les range automatiquement au bon endroit) ou en <kbd class="bg-theme-bg px-1 rounded border border-theme-border">.zip</kbd> séparé.'
            ],
            helpSec3Title: "3. Corriger & Fusionner (Chemins)",
            helpSec3Items: [
                '<strong class="text-white">Import multiple :</strong> Cliquez sur <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Chemins</kbd> en haut pour importer un ou plusieurs <kbd class="bg-theme-bg px-1 rounded border border-theme-border">.apkg</kbd> (simples ou Super .apkg).',
                '<strong class="text-white">Correction rapide en lot :</strong> Appliquez un favori en gardant les noms de chapitres, remplacez directement les chemins (avec ou sans recherche) ou ajoutez un dossier parent à tous les paquets.',
                '<strong class="text-white">Fusion Super .apkg :</strong> Si vous importez 2 fichiers ou plus, le bouton <strong class="text-white">Fusionner en 1 Super .apkg</strong> réunit toutes les cartes et images sans conflit.'
            ],
            helpSec4Title: "4. Hors-ligne & Raccourcis",
            helpSec4Items: [
                '<strong class="text-white">100 % hors-ligne inclus :</strong> Toutes les bibliothèques sont déjà intégrées dans <span class="font-mono text-theme-accent">lib/</span>. Ajoutez la web app à l\'écran d\'accueil ou dézippez le dossier complet en local : tout fonctionne sans Internet.',
                '<strong class="text-white">Raccourcis Recto personnalisables :</strong> Cliquez sur l\'icône crayon au bout de la barre Recto pour modifier, réordonner ou créer vos propres boutons d\'insertion rapide.',
                '<strong class="text-white">Valider la carte :</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + Entrée</kbd>',
                '<strong class="text-white">Annuler :</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd>',
                '<strong class="text-white">Zoom PDF :</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + +</kbd> / <kbd class="bg-theme-bg px-1 rounded border border-theme-border">-</kbd> (ou pincement 2 doigts)',
                '<strong class="text-white">Navigation PDF :</strong> Flèches <kbd class="bg-theme-bg px-1 rounded border border-theme-border">←</kbd> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">→</kbd> ou <kbd class="bg-theme-bg px-1 rounded border border-theme-border">PageUp</kbd>/<kbd class="bg-theme-bg px-1 rounded border border-theme-border">PageDown</kbd>. Aucune touche <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Option</kbd> n\'est bloquée.'
            ],
            offlineFullMath: "Mode 100 % hors-ligne actif (PDF, moteur .apkg et MathJax chargés en local).",
            offlineFullNoMath: "Mode hors-ligne actif (PDF et moteur .apkg prêts en local).",
            offlineOnlineHtml: 'Mode en ligne (repli CDN) : assurez-vous que le dossier <code class="font-mono text-theme-accent">lib/</code> est complet (ou ajoutez la web app à l\'écran d\'accueil) pour travailler 100 % sans Internet.',

            // Export modal
            exportTitle: "Exporter les paquets Anki (.apkg)",
            exportMemoryHeading: "Paquets & cartes en mémoire",
            clearAllBtn: "Tout vider",
            exportSearchPlaceholder: "Rechercher une carte ou un paquet...",
            exportFormatHeading: "Format d'export",
            exportSuperTitle: "1 Super .apkg",
            exportSuperSub: "Recommandé (1 import)",
            exportZipTitle: "Séparés (.zip)",
            exportZipSub: "1 fichier par paquet",
            exportFilenameLabel: "Nom du fichier téléchargé",
            exportAdvancedSummary: "Option avancée : forcer un chemin unique",
            exportOverrideLabel: "Regrouper toutes les cartes dans ce chemin",
            downloadApkgBtn: "Télécharger le fichier .apkg",
            downloadSuperApkgBtn: "Télécharger le Super .apkg ({count} paquets)",
            downloadSeparateZipBtn: "Télécharger {count} fichiers séparés (.zip)",
            generatingApkg: "Génération du .apkg...",
            compilingZip: "Compilation ZIP...",
            noCardsInBatch: "Aucune carte dans le lot.",
            noCardsMatchSearch: "Aucune carte ne correspond à la recherche.",
            exportSummary: "{cards} carte{cs} · {decks} paquet{ds} · {imgs} image{is}{size}",
            textOnly: "Texte seul",
            imgCountLabel: "{count} image{s}",
            cardDefaultTitle: "Carte {num}",
            frontImgFallback: "[Image Recto]",
            renamePathBtn: "Chemin",
            renamePathTitle: "Renommer le chemin de ce paquet",
            renamePathPlaceholder: "Ex : Cours::Maths::Chapitre 1",
            downloadSingleDeckTitle: "Télécharger uniquement ce paquet en .apkg",
            editCardInEditorTitle: "Modifier cette carte dans l'éditeur",
            removeCardFromBatchTitle: "Retirer cette carte du lot",
            toggleDeckCardsTitle: "Afficher/masquer les cartes de {path}",
            addCardBeforeExport: "Ajoute au moins une carte avant d'exporter.",
            confirmClearQueue: "Vider définitivement les {count} carte{s} en mémoire ?",
            batchCleared: "Lot vidé.",
            deckRenamedMsg: "Paquet renommé en « {path} » !",
            cardEditedMsg: "Carte modifiée dans le lot !",
            cardLoadedForEditMsg: "Carte chargée dans l'éditeur — modifie puis enregistre.",
            cardAddedToBatchMsg: "Carte ajoutée dans « {deck} » ({count}) !",
            newDeckReadyMsg: "Nouveau paquet prêt — les précédents restent en mémoire.",
            invalidPathMsg: "Indique un chemin valide (ex : Cours::Maths).",
            favSavedMsg: "Favori « {path} » enregistré !",
            favRemovedMsg: "Favori « {path} » retiré.",
            pathAppliedMsg: "Chemin « {path} » appliqué.",
            applyFavTitle: "Appliquer : {path}",
            removeFavTitle: "Retirer « {path} » des favoris",
            addFavTitle: "Ajouter un chemin favori",
            savePathFavTitle: "Enregistrer « {path} » en favori",
            removeEmptyDeckTitle: "Retirer ce paquet vide",
            folderPlaceholder: "Dossier",
            subfolderPlaceholder: "Sous-dossier",
            subfolderNumPlaceholder: "Sous-dossier {num}",
            deleteLevelTitle: "Supprimer ce niveau",
            addLevelBtn: "+ Niveau",
            addSubfolderBtn: "+ Sous-dossier",
            addSubfolderTitle: "Ajouter un sous-dossier (::)",
            iosSheetTitle: "Export prêt",
            iosSheetDesc: "Choisis comment ouvrir ou enregistrer ton paquet.",
            iosShareBtn: "Ouvrir dans Anki / Partager",
            iosShareUnavailable: "Partage indisponible : utilise Télécharger ci-dessous.",
            iosDownloadBtn: "Télécharger dans Fichiers",
            deckReadyMsg: "Paquet « {name} » prêt à enregistrer !",
            deckDownloadedMsg: "Paquet « {name} » téléchargé !",
            fileReadyMsg: "Fichier « {name} » prêt à enregistrer !",
            fileDownloadedMsg: "Fichier « {name} » téléchargé !",
            zipReadyMsg: "{count} paquets prêts en .zip !",
            zipDownloadedMsg: "{count} paquets téléchargés en .zip !",
            exportApkgError: "Erreur export .apkg : {msg}",
            exportZipError: "Erreur export .zip : {msg}",
            apkgEngineOfflineErr: "Moteur .apkg indisponible hors-ligne : vérifie que le dossier lib/ est complet ou reconnecte-toi à Internet.",
            sqlLibMissingErr: "Bibliothèque sql.js non chargée : vérifie que le dossier lib/ est complet ou reconnecte-toi à Internet.",
            jszipLibMissingErr: "Bibliothèque JSZip non chargée : vérifie que le dossier lib/ est complet ou reconnecte-toi à Internet.",
            zstdLibMissingErr: "Décompresseur Zstd (lib/fzstd.min.js) manquant pour lire les .apkg Anki récents (.anki21b). Vérifie que le dossier lib/ est complet ou reconnecte-toi à Internet.",
            apkgDbNotFoundErr: "Base « {name} » introuvable dans l'archive .apkg.",
            apkgInvalidFileErr: "« {name} » n'est pas un fichier .apkg Anki valide.",
            apkgNoFilesToExportErr: "Aucun fichier .apkg à exporter.",

            // Paths / Merge modal
            pathsTitle: "Éditer & fusionner des paquets (.apkg)",
            pathsSubtitleEmpty: "Importe un ou plusieurs fichiers .apkg (simples ou Super .apkg) pour corriger leurs chemins",
            pathsSummaryLoaded: "{files} fichier{fs} · {decks} paquet{ds} · {cards} carte{cs}{mod}",
            pathsModifiedPart: " · {count} modifié{s}",
            pathsImportTitle: "Importer des fichiers .apkg",
            pathsDropStatus: "Glisser-déposer des fichiers .apkg ici ou cliquer pour importer",
            pathsReadingStatus: "Lecture des fichiers .apkg en cours...",
            pathsBatchHeading: "Actions en lot",
            pathsApplyFavHeading: "Appliquer un favori",
            pathsAddFavBtn: "+ Favori",
            pathsAddFavTitle: "Ajouter un favori personnalisé",
            pathsKeepLeafLabel: "Garder le dernier niveau (chapitre)",
            pathsReplaceHeading: "Remplacer les chemins",
            pathsFindPlaceholder: "Ancien chemin à cibler (optionnel)",
            pathsReplacePlaceholder: "Nouveau chemin (ex: Cours::Physique)",
            pathsAddParentHeading: "Ajouter un dossier parent",
            pathsPrefixPlaceholder: "Ex : Cours",
            pathsPrefixBtn: "+ Préfixe",
            pathsMergeBtn: "Fusionner en 1 Super .apkg",
            pathsMergeCountBtn: "Fusionner en 1 Super .apkg ({count} paquets)",
            pathsDownloadModifiedBtn: "Télécharger le .apkg modifié",
            pathsDownloadSepZipBtn: "Télécharger séparément (.zip)",
            pathsNoFileLoaded: "Aucun fichier .apkg chargé pour le moment.",
            pathsOutputNameTitle: "Nom du fichier .apkg exporté (modifiable)",
            pathsRecentFormatTag: " · Anki récent (Zstd)",
            pathsDownloadSingleBtn: "Télécharger .apkg",
            pathsExporting: "Export...",
            pathsRemoveFileTitle: "Retirer ce fichier",
            pathsBeforeLabel: "Avant : ",
            pathsAfterLabel: "Après : ",
            pathsOrigPathTitle: "Chemin d'origine",
            pathsModifiedBadge: "Modifié",
            pathsResetBtn: "Rétablir",
            pathsResetTitle: "Rétablir le chemin d'origine",
            pathsTargetLabel: "Cibler :",
            pathsTargetTitle: "Cibler uniquement « {path} » (cliquer pour activer/désactiver)",
            pathsFavAddedMsg: "Favori « {path} » ajouté !",
            pathsFavEmptyErr: "Indique un chemin favori (ex : Cours::Maths).",
            pathsBaseAppliedKeep: "Base « {path} » appliquée sur {count} paquet{s} (chapitres conservés) !",
            pathsBaseAppliedAll: "Chemin « {path} » appliqué sur {count} paquet{s} !",
            pathsSelectAtLeastOne: "Sélectionne au moins un fichier .apkg.",
            pathsFilesLoadedMsg: "{count} fichier{s} .apkg chargé{s} !",
            pathsReplaceMissingErr: "Indique le nouveau chemin (ou un texte à chercher et remplacer).",
            pathsReplaceInvalidErr: "Indique un nouveau chemin valide.",
            pathsUpdatedCountMsg: "{count} chemin{s} mis à jour !",
            pathsNotFoundMsg: "Aucune occurrence de « {val} » trouvée.",
            pathsPrefixEmptyErr: "Saisis un dossier parent à ajouter (ex : Cours::Maths).",
            pathsPrefixAddedMsg: "Préfixe « {prefix} » ajouté à tous les paquets !",
            pathsMerging: "Fusion en cours...",
            pathsMergedDoneMsg: "Super paquet « {name} » fusionné et téléchargé !",
            pathsMergeErr: "Erreur de fusion : {msg}",
            pathsCompiling: "Compilation en cours...",
            pathsZipExportedMsg: "{count} paquets exportés dans {name} !",
            pathsExportErr: "Erreur lors de l'export : {msg}",
            pathsDownloadedMsg: "« {name} » téléchargé !",

            // Annotate modal
            annTitle: "Annoter la capture",
            annDesktopHint: "Ctrl/Cmd + molette pour zoomer · Espace + glisser pour déplacer",
            annTouchHint: "Pincer à 2 doigts pour zoomer et déplacer",
            annToolPen: "Stylo",
            annToolPenTitle: "Stylo / Stylet",
            annToolArrow: "Flèche",
            annToolRect: "Cadre",
            annToolRectTitle: "Encadrer une zone",
            annToolMask: "Occulter",
            annToolMaskTitle: "Cadre occultant : masquer une zone (formule, légende, réponse...)",
            annToolText: "Texte",
            annToolTextTitle: "Ajouter du texte au clavier",
            annToolEraser: "Gomme",
            annToolEraserTitle: "Gomme : toucher ou cliquer un élément pour le supprimer",
            annToolPan: "Déplacer",
            annToolPanTitle: "Déplacer l'image zoomée (ou maintenir Espace)",
            annColorsAria: "Couleurs",
            annColorRed: "Rouge",
            annColorBlue: "Bleu",
            annColorBlack: "Noir",
            annColorGreen: "Vert",
            annWidthAria: "Épaisseur du trait",
            annWidthThin: "Trait fin",
            annWidthMedium: "Trait moyen",
            annWidthThick: "Trait épais",
            annZoomOutTitle: "Zoom arrière (⌘-)",
            annZoomResetTitle: "Ajuster à l'écran (⌘0)",
            annZoomInTitle: "Zoom avant (⌘+)",
            annUndoBtn: "↩ Annuler",
            annUndoTitle: "Annuler la dernière action (⌘Z / Ctrl+Z)",
            annClearBtn: "Effacer",
            annClearTitle: "Effacer toutes les annotations",
            annTextPlaceholder: "Taper votre texte...",
            annFooterHint: "L'image originale est conservée : tu peux rouvrir et modifier tes annotations à tout moment.",
            annCancelBtn: "Annuler",
            annSplitBtn: "Recto masqué + Verso révélé",
            annSplitTitle: "Place l'image avec cadre occultant au Recto et l'image révélée au Verso",
            annSaveBtn: "Enregistrer",
            annSavedMsg: "Capture annotée !",
            annClearedMsg: "Annotations retirées.",
            annSplitSavedMsg: "Recto masqué et Verso révélé créés !",
            annLoadErr: "Impossible d'ouvrir l'image à annoter.",

            // Recto shortcuts modal
            shortcutsTitle: "Raccourcis Recto",
            shortcutsSubtitle: "Personnalisez les boutons rapides insérés dans le champ Recto.",
            shortcutsColBtn: "Bouton",
            shortcutsColText: "Texte inséré",
            shortcutsAddBtn: "+ Ajouter",
            shortcutsResetBtn: "Réinitialiser",
            shortcutsTip: "Astuce : laissez un espace à la fin du texte inséré pour enchaîner directement votre saisie.",
            shortcutsEmpty: "Aucun raccourci. Cliquez sur « + Ajouter » pour en créer un.",
            shortcutsLabelPlaceholder: "Bouton",
            shortcutsTextPlaceholder: "Texte inséré (ex : Définition de )",
            shortcutsMoveUp: "Monter",
            shortcutsMoveDown: "Descendre",
            shortcutsDelete: "Supprimer ce raccourci",
            shortcutsIncompleteErr: "Complétez le nom et le texte de la ligne #{num}.",
            shortcutsSavedMsg: "Raccourcis Recto enregistrés !",

            // AnkiConnect popover & submission
            ankiPopoverAria: "Statut AnkiConnect",
            ankiConnectedTitle: "AnkiConnect : Connecté",
            ankiDisconnectedTitle: "AnkiConnect : Déconnecté",
            ankiConnectedDesc: "Connexion directe active avec l'application Anki. Les cartes créées sont envoyées instantanément dans le paquet choisi.",
            ankiDisconnectedDesc: "Ce point indique le lien direct avec Anki Desktop (greffon AnkiConnect). Consulte le GitHub pour l'installer/configurer, ou bascule en mode .apkg pour exporter sans configuration.",
            ankiPillConnectedTitle: "Connecté à Anki (cliquer pour infos)",
            ankiPillDisconnectedTitle: "Déconnecté d'Anki (cliquer pour infos)",
            ankiRecheckBtn: "Retester la connexion",
            frontEmptyErr: "Ajoute du texte ou une capture au Recto d'abord.",
            backEmptyErr: "Ajoute du texte ou une capture au Verso d'abord.",
            sendingBtn: "Envoi...",
            cardCreatedMsg: "Carte créée !",
            decksSyncedMsg: "{count} paquet{s} synchronisé{s} depuis Anki !",
            ankiModelNotFoundErr: "Modèle « {model} » introuvable dans Anki. Modifie le modèle dans Configuration ci-dessus (ex : « Basique » ou « Basic »).",
            ankiDuplicateErr: "Cette carte existe déjà dans Anki (Recto en doublon).",
            ankiDeckNotFoundErr: "Paquet « {deck} » introuvable dans Anki. Clique sur Rafraîchir les paquets en haut et choisis un paquet existant.",
            genericError: "Erreur : {msg}",
            ankiConnectUnreachableHtml: '<div class="font-bold text-red-400">AnkiConnect non détecté</div><div class="font-normal mt-1">Anki Desktop n\'est pas ouvert ou le greffon AnkiConnect n\'est pas encore installé/configuré — voir le <a href="https://github.com/fuyuu1201/AnkiCreator#optional-connect-anki-desktop-ankiconnect" target="_blank" rel="noopener noreferrer" class="underline font-semibold text-theme-accent">guide GitHub ↗</a>.</div><div class="font-normal mt-1 flex flex-wrap items-center justify-between gap-1.5"><span>Tu veux juste créer des fichiers .apkg sans config ?</span><button type="button" id="btn-err-switch-apkg" class="px-2 py-1 rounded bg-theme-accent text-black font-bold text-[11px] shrink-0">Passer en mode .apkg</button></div>',
            ankiConnectUnreachablePlain: "AnkiConnect non détecté. Voir le GitHub pour l'installer, ou passe en mode .apkg en haut à gauche.",
            switchedToApkgMsg: "Mode .apkg activé — ta carte est conservée, clique pour l'ajouter au lot !",

            // Undo labels & messages
            undoCardRemovedAnki: "Carte annulée et retirée d'Anki !",
            undoDraftRestored: "Brouillon restauré (non supprimé d'Anki).",
            undoCardRemovedApkg: "Carte annulée et retirée du lot .apkg !",
            undoPerformed: "Annulé : {label}",
            undoTypingFront: "Saisie Recto",
            undoTypingBack: "Saisie Verso",
            undoFormula: "Formule ({side})",
            undoShortcut: "Raccourci « {label} »",
            undoDeleteCapture: "Suppression de capture ({side})",
            undoAddCapture: "Ajout de capture ({side})",
            undoPasteFront: "Collage Recto",
            undoPasteBack: "Collage Verso",
            undoCreateCard: "Création de carte",
            undoExportAdd: "Ajout au lot .apkg",
            undoAnnotation: "Annotation ({side})",
            undoOcclusion: "Occultation (Recto masqué + Verso révélé)",

            // Units
            unitKB: "Ko",
            unitMB: "Mo"
        },

        en: {
            // Header & mode
            modeSwitcherTitle: "Choose export mode",
            statusPillTitle: "AnkiConnect status (click for details)",
            statusPillAria: "AnkiConnect connection status",
            statusConnected: "Connected",
            statusDisconnected: "Disconnected",
            statusApkgMode: ".apkg Mode",
            syncDecksTitle: "Refresh decks",
            themeToggleTitle: "Switch theme",
            pathsBtnLabel: "Paths",
            pathsBtnTitle: "Import .apkg files to edit their deck paths or merge them",
            langQuickTitle: "Switch to French (FR)",
            langQuickAria: "Switch language to French",
            helpBtnTitle: "User guide, offline mode, language and shortcuts",

            // Configuration
            configHeading: "Settings",
            targetDeckLabel: "Target deck",
            deckSearchPlaceholder: "Filter decks...",
            showAllDecksTitle: "Show all decks",
            deckCountZero: "0 decks",
            expandAll: "Expand all",
            collapseAll: "Collapse all",
            deckKbdHint: "↑↓ Enter",
            saveFavTitle: "Save this path as a favorite",
            quickFavsTitle: "Quick favorites",
            favInlinePlaceholder: "e.g. Courses::Math",
            closeLabel: "Close",
            closeEscTitle: "Close (Esc)",
            decksInMemoryTitle: "Decks in memory",
            modelPrefix: "Note type: ",
            defaultModelName: "Basic",
            activeDeckTitle: "Active deck: {path}",
            noDecksFound: "No decks found",
            deckRatioCount: "{filtered} / {total} deck{s}",
            subdecksTitle: "{count} subdeck{s}",
            toggleSubdecksTitle: "Expand / collapse subdecks",
            toggleSubdecksAria: "Expand or collapse",

            // Math keyboard
            mathKbHeading: "Math Keyboard",
            mathTargetPrefix: "Target: {side}",
            mathEnvStepHint: "1. Open \\( … \\) first",
            mathEnvStepHintTitle: "Click to see why",
            mathEnvExplain: "Anki & MathJax only render symbols inside \\( … \\) (inline) or \\[ … \\] (block). Without them, commands like \\frac show as plain text.",
            mathEnvActive: "✓ Inside LaTeX",
            mathEnvActiveTitle: "Cursor is inside a LaTeX block: symbols below are ready (click for tip)",
            mathInlineTitle: "1. Open inline math",
            mathBlockTitle: "1. Open block math",
            mathFracTitle: "Fraction",
            mathExpTitle: "Superscript",
            mathSubTitle: "Subscript",
            mathComplexTitle: "Underlined complex",
            mathVecTitle: "Vector",
            mathAbsTitle: "Modulus / Absolute value",
            mathSqrtTitle: "Square root",
            mathIntTitle: "Integral",
            mathSumTitle: "Sum",
            mathForallTitle: "For all",
            mathExistsTitle: "There exists",
            mathInTitle: "Element of",
            mathSubsetTitle: "Subset of",
            mathImpliesTitle: "Implies",
            mathIffTitle: "If and only if",
            mathToTitle: "Tends to",
            mathInftyTitle: "Infinity",
            mathDeltaCapTitle: "Capital Delta (change, discriminant)",
            mathPhiTitle: "phi",
            mathOmegaTitle: "omega",
            mathAlphaTitle: "alpha",
            mathBetaTitle: "beta",
            mathThetaTitle: "theta",
            mathPiTitle: "pi",
            mathMoreTitle: "More symbols",
            mathNexistsTitle: "Does not exist",
            mathRealsTitle: "Real numbers",
            mathComplexSetTitle: "Complex numbers",
            mathFieldKTitle: "Field K (R or C)",
            mathApproxTitle: "Approximately equal",
            mathNeqTitle: "Not equal",
            mathLeTitle: "Less than or equal",
            mathGeTitle: "Greater than or equal",
            mathDerivTitle: "Time derivative",
            mathLimTitle: "Limit",
            mathGammaTitle: "gamma",
            mathDeltaTitle: "delta",
            mathEpsilonTitle: "epsilon",
            mathLambdaTitle: "lambda",
            mathMuTitle: "mu",
            mathRhoTitle: "rho",
            mathSigmaTitle: "sigma",
            mathOmegaCapTitle: "Capital Omega (ohm, angular velocity)",

            // Front & Back
            frontLabel: "Front",
            backLabel: "Back",
            captureHere: "Capture here",
            captureFrontTitle: "When active, PDF captures are added to the Front",
            captureBackTitle: "When active, PDF captures are added to the Back",
            quickEditBtn: "Quick edit",
            quickEditTitle: "Automatically open the annotation editor right after each capture",
            frontPlaceholder: "e.g. Definition of...",
            backPlaceholder: "Optional text or note on the back...",
            latexPreviewFront: "LaTeX Preview (Front)",
            latexPreviewBack: "LaTeX Preview (Back)",
            backPlaceholderBox: "Select an area on the PDF to add it here.",
            readyForCapture: "Ready for capture",
            rectoShortcutsAria: "Front shortcuts",
            customizeShortcutsTitle: "Customize Front quick-insert buttons",
            customizeShortcutsAria: "Customize Front shortcuts",
            shortcutsBtnFallback: "Shortcuts",
            insertShortcutTitle: 'Insert "{text}"',
            annotateImgTitle: "Click to annotate (draw / text)",
            annotateBtnTitle: "Annotate capture (draw / text)",
            deleteCaptureTitle: "Delete capture",
            annotatedBadge: "Annotated",
            captureAddedMsg: "Capture added ({side})",

            // Footer
            editingCardBanner: "Editing a card from the batch",
            editingCardNum: "Editing card #{num} from the batch",
            quitBtn: "Exit",
            quitEditTitle: "Exit editing without saving",
            queueCardsReady: "{count} card{s} ready",
            queueCardsDecks: "{cards} cards · {decks} decks",
            newDeckBtn: "+ Deck",
            newDeckTitle: "Keep this deck in memory and start a new deck",
            exportBtn: "Export",
            undoBtn: "Undo",
            undoTitle: "Undo last action (Cmd/Ctrl + Z)",
            undoNothingTitle: "Nothing to undo (Cmd/Ctrl + Z)",
            undoActionTitle: "Undo: {label} (Cmd/Ctrl + Z)",
            createCardBtn: "Create card",
            saveEditBtn: "Save changes",
            addToBatchBtn: "Add to batch (.apkg)",
            addToBatchCountBtn: "Add to batch ({count})",
            footerKbdHtml: '<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Enter</kbd> Submit · <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd> Undo',
            dailyCountShort: "{count} today",
            dailyCountTitle: "{count} card{s} created today (click to reset)",
            dailyResetConfirm: "Reset today's card counter to 0?",
            dailyResetDone: "Daily counter reset to 0.",

            // PDF toolbar & empty states
            openPdfBtn: "Open PDF",
            openPdfShort: "PDF",
            openingPdf: "Opening...",
            openPdfTitle: "Open one or more PDF files",
            pdfSwitcherTitle: "Switch between loaded PDFs",
            loadedPdfsHeading: "Loaded PDFs ({count})",
            addPdfShortBtn: "+ Add",
            noFile: "No file",
            openPdfsAria: "Open PDFs",
            pageNavTitle: "Page navigation (keyboard or arrows)",
            prevPageTitle: "Previous page (← or PageUp)",
            prevPageAria: "Previous page",
            nextPageTitle: "Next page (→ or PageDown)",
            nextPageAria: "Next page",
            pageNumAria: "Page number",
            pageNumTitle: "Type a page number and press Enter",
            touchModeTitle: "Touch mode: Scroll (long-press or stylus / Apple Pencil to capture) / Capture directly with finger",
            touchModeScroll: "Scroll",
            touchModeCapture: "Capture",
            touchModeDrawMsg: "Capture mode: drag with 1 finger to crop (2 fingers to scroll).",
            touchModeScrollMsg: "Scroll mode: hold 0.3s or use a stylus to capture.",
            textModeLabel: "Text",
            textModeTitle: "Select text on real PDFs (temporarily pauses drag-to-crop)",
            textModeOnMsg: "Text mode on: highlight text on the PDF to send it to Front or Back.",
            textModeOffMsg: "Crop mode restored: drag on the PDF to capture an image.",
            textPopoverAria: "Selected text actions",
            sendToFrontBtn: "→ Front",
            sendToBackBtn: "→ Back",
            copyTextTitle: "Copy selected text",
            pdfTextAddedMsg: "Text added ({side})",
            pdfTextCopiedMsg: "Text copied to clipboard.",
            undoInsertPdfText: "PDF text ({side})",
            closeTabTitle: "Close this tab",
            closeTabAria: "Close {name}",
            pdfOpenError: 'Unable to open "{name}".',
            pdfReopenError: 'Unable to reopen "{name}".',
            pdfInvalidError: '"{name}" appears corrupted or is not a valid PDF file.',
            pdfPasswordError: 'Unable to unlock "{name}" (password required).',
            pdfOnlyFilesErr: "Only PDF files can be opened here (to add an image to a card, paste it with ⌘/Ctrl + V).",
            pdfPwdTitle: "Password-protected PDF",
            pdfPwdLabel: "Password",
            pdfPwdPlaceholder: "Enter PDF password...",
            pdfPwdToggleTitle: "Show / hide password",
            pdfPwdWrongErr: "Incorrect password. Please try again.",
            pdfPwdUnlockBtn: "Unlock",
            pdfsOpenedMsg: "{count} PDFs opened in tabs.",
            pdfOfflineMissingError: "PDF.js is unavailable offline: make sure the lib/ folder is present or reconnect to the Internet.",
            emptyForestTitle: "Enchanted Forest",
            emptyForestSub: "Load a PDF to start creating flashcards",
            emptySpaceTitle: "System Standby",
            emptySpaceSub: "Load a PDF to start creating flashcards",
            emptyMinimalTitle: "No PDF open",
            emptyMinimalSub: "Import a document to get started",
            emptyScrapbookTitle: "Notebook ready",
            emptyScrapbookSub: "Open a PDF to clip your study cards",
            emptyPastelBar: "✿ PASTEL STUDIO ✿",
            emptyPastelTitle: "Welcome ✿",
            emptyPastelSub: "Open a PDF to start making flashcards",
            emptyPastelBadgeOffline: "♣ 100% OFFLINE",
            emptyPastelBadgePixel: "★ PIXEL MODE",

            // Themes
            themeForestTitle: "AnkiCreator — Forest",
            themeSpaceTitle: "AnkiCreator — Space",
            themeMinimalTitle: "AnkiCreator — Minimal",
            themeScrapbookTitle: "AnkiCreator — Scrapbook",
            themePastelTitle: "AnkiCreator — Pastel",
            themeNextForest: "Switch to Forest theme",
            themeNextSpace: "Switch to Space theme",
            themeNextMinimal: "Switch to Minimal theme",
            themeNextScrapbook: "Switch to Scrapbook theme",
            themeNextPastel: "Switch to Pastel theme",
            switchToDarkMode: "Switch to dark mode",
            switchToLightMode: "Switch to light mode",

            // Mobile nav
            mobileNavAria: "Mobile navigation",
            mobileTabCard: "Card",

            // Help modal
            helpTitle: "Complete Guide — AnkiCreator",
            helpSubtitle: "Flashcard creation, Super .apkg, deck path editing, and offline mode for Mac & iPad",
            helpLangLabel: "Language",
            helpReplayTourBtn: "Visual tour",
            tourBadge: ".apkg Guide",
            tourSkipBtn: "Skip",
            tourBackBtn: "Back",
            tourNextBtn: "Next →",
            tourFinishBtn: "Start creating",
            tourSlides: [
                {
                    image: "docs/screenshots/scanned-notes-space.png",
                    alt: "Cropping handwritten notes from a PDF directly into an Anki card Back",
                    title: "1. Open any PDF & crop in seconds",
                    bullets: [
                        '<strong class="text-theme-text">Drop or open one or more PDFs</strong> — textbooks, lecture slides, or scanned handwritten notes (no OCR needed).',
                        '<strong class="text-theme-text">Drag a box directly on the page</strong> to crop any theorem, formula, or diagram into Front or Back (or paste screenshots with <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + V</kbd>).',
                        '<strong class="text-theme-text">Digital PDFs & tablets:</strong> Toggle <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Text</kbd> to highlight prose and send it to Front/Back in 1 click. On tablets, crop with a stylus or hold 0.3s with one finger.'
                    ]
                },
                {
                    image: "docs/screenshots/annotator-occlusion.png",
                    alt: "Image annotator masking part of a theorem with a red question-mark occlusion box",
                    title: "2. 1-click Image Occlusion & Quick edit",
                    bullets: [
                        '<strong class="text-theme-text">Click any capture</strong> (or enable <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Quick edit</kbd> next to Back to auto-open after every crop).',
                        '<strong class="text-theme-text">Hide what you want to recall</strong> with red <strong class="text-theme-text">?</strong> occlusion boxes, arrows, labels, or freehand drawings — your original crop is always kept.',
                        '<strong class="text-theme-text">Masked Front + Revealed Back</strong> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Enter</kbd>) splits an occluded card in one click.'
                    ]
                },
                {
                    image: "docs/screenshots/export-modal.png",
                    alt: "Multi-deck export modal building 1 Super .apkg file",
                    title: "3. Queue decks & export 1 Super .apkg",
                    bullets: [
                        '<strong class="text-theme-text">Set your deck path</strong> in <strong class="text-theme-text">Settings</strong> (<span class="font-mono">Course::Maths::Chapter 1</span>), then click <strong class="text-theme-text">Add to batch (.apkg)</strong> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Enter</kbd>).',
                        '<strong class="text-theme-text">Multiple decks:</strong> Hit <kbd class="bg-theme-dark px-1 rounded border border-theme-border">+ Deck</kbd> to queue cards for several chapters in one session.',
                        '<strong class="text-theme-text">Export straight to Anki:</strong> Click <strong class="text-theme-text">Export</strong> to download <strong class="text-theme-text">1 Super .apkg</strong> — open it in Anki Desktop, AnkiMobile, or AnkiDroid and every card lands in the right sub-deck automatically.'
                    ]
                },
                {
                    image: "docs/screenshots/math-keyboard-space.png",
                    alt: "Guided LaTeX Math Keyboard with live MathJax preview",
                    title: "4. LaTeX, Paths Merger, Themes & Offline",
                    bullets: [
                        '<strong class="text-theme-text">Guided Math Keyboard:</strong> Insert <span class="font-mono">\\( … \\)</span> blocks with live offline MathJax previews, and customize your Front quick-insert chips via <kbd class="bg-theme-dark px-1 rounded border border-theme-border">✎</kbd>.',
                        '<strong class="text-theme-text">Paths editor:</strong> Rename or merge existing <span class="font-mono">.apkg</span> decks anytime from the <strong class="text-theme-text">Paths</strong> button at the top.',
                        '<strong class="text-theme-text">5 themes & 100% offline:</strong> Switch looks from the PDF toolbar. Want direct Anki Desktop sync later? Toggle <strong class="text-theme-text">Anki</strong> mode at the top-left (requires AnkiConnect).'
                    ]
                }
            ],
            helpSec1Title: "1. PDF, Captures & Annotations",
            helpSec1Items: [
                '<strong class="text-white">Multi-PDF tabs:</strong> Open or drag multiple scanned PDFs (even 100 MB+). Only visible pages are read from disk and inactive tabs hibernate automatically to save RAM on iPad.',
                '<strong class="text-white">Capture (Mouse / Stylus / Apple Pencil):</strong> Drag a rectangle directly on the PDF or paste a screenshot with <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + V</kbd>.',
                '<strong class="text-white">Touch controls:</strong> Hold <strong>0.3s</strong> then drag to capture, or switch the <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Scroll / Capture</kbd> button.',
                '<strong class="text-white">Text selection (real PDFs):</strong> Toggle <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Text</kbd> in the PDF toolbar to highlight and copy text without conflicting with cropping (or send it straight to <strong>→ Front</strong> / <strong>→ Back</strong> in 1 click).',
                '<strong class="text-white">Axis-locked scrolling:</strong> Single-finger scroll stays vertically aligned when zoomed in (pinch with <strong>2 fingers</strong> to zoom and pan freely).',
                '<strong class="text-white">Annotate & Occlude:</strong> Tap any added image to draw, add text, or place occlusion masks (<strong class="text-white">Masked Front + Revealed Back</strong> in 1 click — or turn on <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Quick edit</kbd>).'
            ],
            helpSec2Title: "2. Multi-Decks & Super .apkg",
            helpSec2Items: [
                '<strong class="text-white">Anki hierarchy:</strong> Build subdecks by typing <kbd class="bg-theme-bg px-1 rounded border border-theme-border">::</kbd> or <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Enter</kbd> (e.g. <span class="font-mono text-gray-200">Courses::Math</span>).',
                '<strong class="text-white">Personal favorites:</strong> Click the star to the right of the path (or <kbd class="bg-theme-bg px-1 rounded border border-theme-border">+</kbd>) to save your favorite deck paths locally.',
                '<strong class="text-white">Queue multiple decks:</strong> Click <kbd class="bg-theme-bg px-1 rounded border border-theme-border">+ Deck</kbd> to keep current cards in memory and start a new deck. Click any deck pill to switch between them.',
                '<strong class="text-white">Edit a queued card:</strong> Open <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Export</kbd>, expand the deck (or search), and click the pencil icon to edit it.',
                '<strong class="text-white">Super .apkg:</strong> Export all your decks in <strong>1 single .apkg file</strong> (Anki sorts them automatically) or as separate files in a <kbd class="bg-theme-bg px-1 rounded border border-theme-border">.zip</kbd>.'
            ],
            helpSec3Title: "3. Edit Paths & Merge (Paths)",
            helpSec3Items: [
                '<strong class="text-white">Batch import:</strong> Click <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Paths</kbd> at the top to import one or more <kbd class="bg-theme-bg px-1 rounded border border-theme-border">.apkg</kbd> files (single or Super .apkg).',
                '<strong class="text-white">Fast batch editing:</strong> Apply a favorite while keeping chapter names, find & replace deck paths, or prepend a parent folder to all decks.',
                '<strong class="text-white">Super .apkg merge:</strong> When 2 or more files are loaded, <strong class="text-white">Merge into 1 Super .apkg</strong> combines all cards and media without conflicts.'
            ],
            helpSec4Title: "4. Offline Mode & Shortcuts",
            helpSec4Items: [
                '<strong class="text-white">100% offline built-in:</strong> All libraries are already bundled in <span class="font-mono text-theme-accent">lib/</span>. Add the web app to your Home Screen or unzip the complete folder locally — everything works without Internet.',
                '<strong class="text-white">Customizable Front shortcuts:</strong> Click the pencil button at the end of the Front shortcut bar to edit, reorder, or create your own quick-insert buttons.',
                '<strong class="text-white">Submit card:</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + Enter</kbd>',
                '<strong class="text-white">Undo:</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd>',
                '<strong class="text-white">PDF zoom:</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">⌘/Ctrl + +</kbd> / <kbd class="bg-theme-bg px-1 rounded border border-theme-border">-</kbd> (or 2-finger pinch)',
                '<strong class="text-white">PDF navigation:</strong> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">←</kbd> <kbd class="bg-theme-bg px-1 rounded border border-theme-border">→</kbd> arrows or <kbd class="bg-theme-bg px-1 rounded border border-theme-border">PageUp</kbd>/<kbd class="bg-theme-bg px-1 rounded border border-theme-border">PageDown</kbd>. No <kbd class="bg-theme-bg px-1 rounded border border-theme-border">Option</kbd> keys are blocked.'
            ],
            offlineFullMath: "100% offline mode active (PDF, .apkg engine, and MathJax loaded locally).",
            offlineFullNoMath: "Offline mode active (PDF and .apkg engine ready locally).",
            offlineOnlineHtml: 'Online mode (CDN fallback): make sure the <code class="font-mono text-theme-accent">lib/</code> folder is complete (or add the web app to your Home Screen) to work 100% offline.',

            // Export modal
            exportTitle: "Export Anki Decks (.apkg)",
            exportMemoryHeading: "Decks & cards in memory",
            clearAllBtn: "Clear all",
            exportSearchPlaceholder: "Search for a card or deck...",
            exportFormatHeading: "Export format",
            exportSuperTitle: "1 Super .apkg",
            exportSuperSub: "Recommended (1 import)",
            exportZipTitle: "Separate (.zip)",
            exportZipSub: "1 file per deck",
            exportFilenameLabel: "Downloaded file name",
            exportAdvancedSummary: "Advanced: force a single deck path",
            exportOverrideLabel: "Group all cards into this path",
            downloadApkgBtn: "Download .apkg file",
            downloadSuperApkgBtn: "Download Super .apkg ({count} decks)",
            downloadSeparateZipBtn: "Download {count} separate files (.zip)",
            generatingApkg: "Generating .apkg...",
            compilingZip: "Building ZIP...",
            noCardsInBatch: "No cards in the batch.",
            noCardsMatchSearch: "No cards match your search.",
            exportSummary: "{cards} card{cs} · {decks} deck{ds} · {imgs} image{is}{size}",
            textOnly: "Text only",
            imgCountLabel: "{count} image{s}",
            cardDefaultTitle: "Card {num}",
            frontImgFallback: "[Front Image]",
            renamePathBtn: "Path",
            renamePathTitle: "Rename this deck's path",
            renamePathPlaceholder: "e.g. Courses::Math::Chapter 1",
            downloadSingleDeckTitle: "Download only this deck as .apkg",
            editCardInEditorTitle: "Edit this card in the editor",
            removeCardFromBatchTitle: "Remove this card from the batch",
            toggleDeckCardsTitle: "Show/hide cards in {path}",
            addCardBeforeExport: "Add at least one card before exporting.",
            confirmClearQueue: "Permanently clear all {count} card{s} in memory?",
            batchCleared: "Batch cleared.",
            deckRenamedMsg: 'Deck renamed to "{path}"!',
            cardEditedMsg: "Card updated in the batch!",
            cardLoadedForEditMsg: "Card loaded in editor — edit and save.",
            cardAddedToBatchMsg: 'Card added to "{deck}" ({count})!',
            newDeckReadyMsg: "New deck ready — previous decks stay in memory.",
            invalidPathMsg: "Enter a valid path (e.g. Courses::Math).",
            favSavedMsg: 'Favorite "{path}" saved!',
            favRemovedMsg: 'Favorite "{path}" removed.',
            pathAppliedMsg: 'Path "{path}" applied.',
            applyFavTitle: "Apply: {path}",
            removeFavTitle: 'Remove "{path}" from favorites',
            addFavTitle: "Add a favorite path",
            savePathFavTitle: 'Save "{path}" as favorite',
            removeEmptyDeckTitle: "Remove this empty deck",
            folderPlaceholder: "Folder",
            subfolderPlaceholder: "Subfolder",
            subfolderNumPlaceholder: "Subfolder {num}",
            deleteLevelTitle: "Remove this level",
            addLevelBtn: "+ Level",
            addSubfolderBtn: "+ Subfolder",
            addSubfolderTitle: "Add a subfolder (::)",
            iosSheetTitle: "Export ready",
            iosSheetDesc: "Choose how to open or save your deck.",
            iosShareBtn: "Open in Anki / Share",
            iosShareUnavailable: "Sharing unavailable: use Download below.",
            iosDownloadBtn: "Download to Files",
            deckReadyMsg: 'Deck "{name}" ready to save!',
            deckDownloadedMsg: 'Deck "{name}" downloaded!',
            fileReadyMsg: 'File "{name}" ready to save!',
            fileDownloadedMsg: 'File "{name}" downloaded!',
            zipReadyMsg: "{count} decks ready as .zip!",
            zipDownloadedMsg: "{count} decks downloaded as .zip!",
            exportApkgError: ".apkg export error: {msg}",
            exportZipError: ".zip export error: {msg}",
            apkgEngineOfflineErr: ".apkg engine unavailable offline: make sure the lib/ folder is complete or reconnect to the Internet.",
            sqlLibMissingErr: "sql.js library not loaded: make sure the lib/ folder is complete or reconnect to the Internet.",
            jszipLibMissingErr: "JSZip library not loaded: make sure the lib/ folder is complete or reconnect to the Internet.",
            zstdLibMissingErr: "Zstd decompressor (lib/fzstd.min.js) is missing for recent Anki .apkg files (.anki21b). Make sure the lib/ folder is complete or reconnect to the Internet.",
            apkgDbNotFoundErr: 'Database "{name}" was not found inside the .apkg archive.',
            apkgInvalidFileErr: '"{name}" is not a valid Anki .apkg file.',
            apkgNoFilesToExportErr: "No .apkg files to export.",

            // Paths / Merge modal
            pathsTitle: "Edit & Merge Decks (.apkg)",
            pathsSubtitleEmpty: "Import one or more .apkg files (single or Super .apkg) to edit their deck paths",
            pathsSummaryLoaded: "{files} file{fs} · {decks} deck{ds} · {cards} card{cs}{mod}",
            pathsModifiedPart: " · {count} modified",
            pathsImportTitle: "Import .apkg files",
            pathsDropStatus: "Drag and drop .apkg files here or click to import",
            pathsReadingStatus: "Reading .apkg files...",
            pathsBatchHeading: "Batch actions",
            pathsApplyFavHeading: "Apply a favorite",
            pathsAddFavBtn: "+ Favorite",
            pathsAddFavTitle: "Add a custom favorite",
            pathsKeepLeafLabel: "Keep last level (chapter)",
            pathsReplaceHeading: "Replace paths",
            pathsFindPlaceholder: "Old path to target (optional)",
            pathsReplacePlaceholder: "New path (e.g. Courses::Physics)",
            pathsAddParentHeading: "Add a parent folder",
            pathsPrefixPlaceholder: "e.g. Courses",
            pathsPrefixBtn: "+ Prefix",
            pathsMergeBtn: "Merge into 1 Super .apkg",
            pathsMergeCountBtn: "Merge into 1 Super .apkg ({count} decks)",
            pathsDownloadModifiedBtn: "Download modified .apkg",
            pathsDownloadSepZipBtn: "Download separately (.zip)",
            pathsNoFileLoaded: "No .apkg file loaded yet.",
            pathsOutputNameTitle: "Exported .apkg filename (editable)",
            pathsRecentFormatTag: " · Recent Anki (Zstd)",
            pathsDownloadSingleBtn: "Download .apkg",
            pathsExporting: "Exporting...",
            pathsRemoveFileTitle: "Remove this file",
            pathsBeforeLabel: "Before: ",
            pathsAfterLabel: "After: ",
            pathsOrigPathTitle: "Original path",
            pathsModifiedBadge: "Modified",
            pathsResetBtn: "Reset",
            pathsResetTitle: "Restore original path",
            pathsTargetLabel: "Target:",
            pathsTargetTitle: 'Target only "{path}" (click to toggle)',
            pathsFavAddedMsg: 'Favorite "{path}" added!',
            pathsFavEmptyErr: "Enter a favorite path (e.g. Courses::Math).",
            pathsBaseAppliedKeep: 'Base "{path}" applied to {count} deck{s} (chapters kept)!',
            pathsBaseAppliedAll: 'Path "{path}" applied to {count} deck{s}!',
            pathsSelectAtLeastOne: "Select at least one .apkg file.",
            pathsFilesLoadedMsg: "{count} .apkg file{s} loaded!",
            pathsReplaceMissingErr: "Enter the new path (or text to find and replace).",
            pathsReplaceInvalidErr: "Enter a valid new path.",
            pathsUpdatedCountMsg: "{count} path{s} updated!",
            pathsNotFoundMsg: 'No occurrence of "{val}" found.',
            pathsPrefixEmptyErr: "Enter a parent folder to prepend (e.g. Courses::Math).",
            pathsPrefixAddedMsg: 'Prefix "{prefix}" added to all decks!',
            pathsMerging: "Merging...",
            pathsMergedDoneMsg: 'Super deck "{name}" merged and downloaded!',
            pathsMergeErr: "Merge error: {msg}",
            pathsCompiling: "Building...",
            pathsZipExportedMsg: "{count} decks exported to {name}!",
            pathsExportErr: "Export error: {msg}",
            pathsDownloadedMsg: '"{name}" downloaded!',

            // Annotate modal
            annTitle: "Annotate capture",
            annDesktopHint: "Ctrl/Cmd + wheel to zoom · Space + drag to pan",
            annTouchHint: "Pinch with 2 fingers to zoom and pan",
            annToolPen: "Pen",
            annToolPenTitle: "Pen / Stylus",
            annToolArrow: "Arrow",
            annToolRect: "Box",
            annToolRectTitle: "Draw a rectangle",
            annToolMask: "Occlude",
            annToolMaskTitle: "Occlusion box: hide a region (formula, label, answer...)",
            annToolText: "Text",
            annToolTextTitle: "Add typed text",
            annToolEraser: "Eraser",
            annToolEraserTitle: "Eraser: click or tap an element to remove it",
            annToolPan: "Pan",
            annToolPanTitle: "Pan zoomed image (or hold Space)",
            annColorsAria: "Colors",
            annColorRed: "Red",
            annColorBlue: "Blue",
            annColorBlack: "Black",
            annColorGreen: "Green",
            annWidthAria: "Stroke width",
            annWidthThin: "Thin stroke",
            annWidthMedium: "Medium stroke",
            annWidthThick: "Thick stroke",
            annZoomOutTitle: "Zoom out (⌘-)",
            annZoomResetTitle: "Fit to screen (⌘0)",
            annZoomInTitle: "Zoom in (⌘+)",
            annUndoBtn: "↩ Undo",
            annUndoTitle: "Undo last action (⌘Z / Ctrl+Z)",
            annClearBtn: "Clear",
            annClearTitle: "Clear all annotations",
            annTextPlaceholder: "Type your text...",
            annFooterHint: "The original image is kept: you can reopen and edit your annotations anytime.",
            annCancelBtn: "Cancel",
            annSplitBtn: "Masked Front + Revealed Back",
            annSplitTitle: "Places the masked image on the Front and the revealed image on the Back",
            annSaveBtn: "Save",
            annSavedMsg: "Capture annotated!",
            annClearedMsg: "Annotations removed.",
            annSplitSavedMsg: "Masked Front and Revealed Back created!",
            annLoadErr: "Unable to open the image for annotation.",

            // Recto shortcuts modal
            shortcutsTitle: "Front Shortcuts",
            shortcutsSubtitle: "Customize the quick-insert buttons for the Front field.",
            shortcutsColBtn: "Button",
            shortcutsColText: "Inserted text",
            shortcutsAddBtn: "+ Add",
            shortcutsResetBtn: "Reset",
            shortcutsTip: "Tip: include a trailing space at the end of the inserted text to keep typing seamlessly.",
            shortcutsEmpty: 'No shortcuts. Click "+ Add" to create one.',
            shortcutsLabelPlaceholder: "Button",
            shortcutsTextPlaceholder: "Inserted text (e.g. Definition of )",
            shortcutsMoveUp: "Move up",
            shortcutsMoveDown: "Move down",
            shortcutsDelete: "Delete this shortcut",
            shortcutsIncompleteErr: "Fill in both button label and text on row #{num}.",
            shortcutsSavedMsg: "Front shortcuts saved!",

            // AnkiConnect popover & submission
            ankiPopoverAria: "AnkiConnect status",
            ankiConnectedTitle: "AnkiConnect: Connected",
            ankiDisconnectedTitle: "AnkiConnect: Disconnected",
            ankiConnectedDesc: "Direct connection active with the Anki app. Created cards are sent instantly to the selected deck.",
            ankiDisconnectedDesc: "Shows the direct link to desktop Anki (AnkiConnect add-on). Check the GitHub README to install & configure it, or switch to .apkg mode to export with no setup.",
            ankiPillConnectedTitle: "Connected to Anki (click for details)",
            ankiPillDisconnectedTitle: "Disconnected from Anki (click for details)",
            ankiRecheckBtn: "Retry connection",
            frontEmptyErr: "Add text or crop an image for the Front first.",
            backEmptyErr: "Add text or crop an image for the Back first.",
            sendingBtn: "Sending...",
            cardCreatedMsg: "Card created!",
            decksSyncedMsg: "Synced {count} deck{s} from Anki!",
            ankiModelNotFoundErr: 'Note type "{model}" was not found in Anki. Change Note type in Settings above (e.g. "Basic" or "Basique").',
            ankiDuplicateErr: "This card already exists in Anki (duplicate Front field).",
            ankiDeckNotFoundErr: 'Deck "{deck}" was not found in Anki. Click Refresh decks at the top and pick an existing deck.',
            genericError: "Error: {msg}",
            ankiConnectUnreachableHtml: '<div class="font-bold text-red-400">AnkiConnect not connected</div><div class="font-normal mt-1">Anki Desktop is closed or the AnkiConnect add-on isn\'t installed/configured yet — check the <a href="https://github.com/fuyuu1201/AnkiCreator#optional-connect-anki-desktop-ankiconnect" target="_blank" rel="noopener noreferrer" class="underline font-semibold text-theme-accent">GitHub setup guide ↗</a>.</div><div class="font-normal mt-1 flex flex-wrap items-center justify-between gap-1.5"><span>Just want to create .apkg files with no setup?</span><button type="button" id="btn-err-switch-apkg" class="px-2 py-1 rounded bg-theme-accent text-black font-bold text-[11px] shrink-0">Switch to .apkg mode</button></div>',
            ankiConnectUnreachablePlain: "AnkiConnect isn't installed or connected. Check the GitHub guide to set it up, or switch to .apkg mode at the top-left.",
            switchedToApkgMsg: "Switched to .apkg mode — your card is still here, click to add it to the batch!",

            // Undo labels & messages
            undoCardRemovedAnki: "Card undone and removed from Anki!",
            undoDraftRestored: "Draft restored (not deleted from Anki).",
            undoCardRemovedApkg: "Card undone and removed from .apkg batch!",
            undoPerformed: "Undone: {label}",
            undoTypingFront: "Front typing",
            undoTypingBack: "Back typing",
            undoFormula: "Formula ({side})",
            undoShortcut: 'Shortcut "{label}"',
            undoDeleteCapture: "Delete capture ({side})",
            undoAddCapture: "Add capture ({side})",
            undoPasteFront: "Paste Front",
            undoPasteBack: "Paste Back",
            undoCreateCard: "Create card",
            undoExportAdd: "Add to .apkg batch",
            undoAnnotation: "Annotation ({side})",
            undoOcclusion: "Occlusion (Masked Front + Revealed Back)",

            // Units
            unitKB: "KB",
            unitMB: "MB"
        }
    };

    const t = (key, vars = null) => {
        const table = DICT[currentLang] || DICT.fr;
        let val = table[key];
        if (val === undefined) val = DICT.fr[key];
        if (val === undefined) return key;
        if (typeof val !== 'string' || !vars) return val;
        return val.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
    };

    const pluralS = (count) => (count > 1 ? 's' : '');
    const pluralEn = (count) => (count === 1 ? '' : 's');
    const plural = (count) => (currentLang === 'en' ? pluralEn(count) : pluralS(count));

    const sideLabel = (side) => (side === 'verso' ? t('backLabel') : t('frontLabel'));

    const syncLangToggleUi = () => {
        const isEn = currentLang === 'en';
        const btnFr = document.getElementById('btn-lang-fr');
        const btnEn = document.getElementById('btn-lang-en');
        if (btnFr && btnEn) {
            btnFr.classList.toggle('bg-theme-accent', !isEn);
            btnFr.classList.toggle('text-black', !isEn);
            btnFr.classList.toggle('text-gray-400', isEn);
            btnFr.setAttribute('aria-pressed', !isEn ? 'true' : 'false');

            btnEn.classList.toggle('bg-theme-accent', isEn);
            btnEn.classList.toggle('text-black', isEn);
            btnEn.classList.toggle('text-gray-400', !isEn);
            btnEn.setAttribute('aria-pressed', isEn ? 'true' : 'false');
        }
        const btnQuick = document.getElementById('btn-lang-quick');
        if (btnQuick) {
            btnQuick.textContent = isEn ? 'EN' : 'FR';
        }
    };

    const renderHelpLists = () => {
        const sections = [
            ['help-sec1-list', 'helpSec1Items'],
            ['help-sec2-list', 'helpSec2Items'],
            ['help-sec3-list', 'helpSec3Items'],
            ['help-sec4-list', 'helpSec4Items']
        ];
        sections.forEach(([id, key]) => {
            const ul = document.getElementById(id);
            const items = t(key);
            if (ul && Array.isArray(items)) {
                ul.innerHTML = items.map((html) => `<li>${html}</li>`).join('');
            }
        });
    };

    const applyDomTranslations = (root = document) => {
        root.querySelectorAll('[data-i18n]').forEach((el) => {
            el.textContent = t(el.dataset.i18n);
        });
        root.querySelectorAll('[data-i18n-html]').forEach((el) => {
            el.innerHTML = t(el.dataset.i18nHtml);
        });
        root.querySelectorAll('[data-i18n-title]').forEach((el) => {
            el.title = t(el.dataset.i18nTitle);
        });
        root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            el.placeholder = t(el.dataset.i18nPlaceholder);
        });
        root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
            el.setAttribute('aria-label', t(el.dataset.i18nAria));
        });
        renderHelpLists();
        syncLangToggleUi();
    };

    const setLang = (nextLang) => {
        const normalized = nextLang === 'en' ? 'en' : 'fr';
        const prevLang = currentLang;
        currentLang = normalized;
        document.documentElement.lang = normalized;
        try { localStorage.setItem(LANG_STORAGE_KEY, normalized); } catch {}

        // Bascule le nom de modèle par défaut (Basique <-> Basic) seulement s'il n'a pas été personnalisé
        const modelInput = document.getElementById('model-name');
        if (modelInput) {
            const cur = modelInput.value.trim();
            if (cur === '' || cur === 'Basique' || cur === 'Basic') {
                const nextDefault = t('defaultModelName');
                modelInput.value = nextDefault;
                const lbl = document.getElementById('model-summary-label');
                if (lbl) lbl.textContent = nextDefault;
            }
        }

        applyDomTranslations();
        if (prevLang !== normalized || true) {
            window.dispatchEvent(new CustomEvent('anki-lang-changed', { detail: { lang: normalized } }));
        }
    };

    const init = () => {
        document.documentElement.lang = currentLang;
        document.getElementById('btn-lang-fr')?.addEventListener('click', () => setLang('fr'));
        document.getElementById('btn-lang-en')?.addEventListener('click', () => setLang('en'));
        document.getElementById('btn-lang-quick')?.addEventListener('click', () => {
            setLang(currentLang === 'en' ? 'fr' : 'en');
        });
        const modelInput = document.getElementById('model-name');
        if (modelInput && !localStorage.getItem('anki_last_model')) {
            const nextDefault = t('defaultModelName');
            modelInput.value = nextDefault;
            const lbl = document.getElementById('model-summary-label');
            if (lbl) lbl.textContent = nextDefault;
        }
        applyDomTranslations();
    };

    document.documentElement.lang = currentLang;

    AnkiApp.i18n = {
        getLang: () => currentLang,
        isEnglish: () => currentLang === 'en',
        t,
        plural,
        sideLabel,
        setLang,
        applyDomTranslations,
        init
    };
})();
