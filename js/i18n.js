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
            modelHint: "Modèle Anki — laisse « Basique » si tu ne sais pas.",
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
            mathEnvHideBtn: "J'ai compris, masquer",
            mathEnvActive: "Dans LaTeX",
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
            mathMoreTitle: "Afficher plus de symboles",
            mathMoreBtn: "Plus ▾",
            mathLessBtn: "Moins ▴",
            mathCustomizeTitle: "Personnaliser les boutons du clavier LaTeX",
            mathCustomizeAria: "Personnaliser le clavier Math LaTeX",
            mathEditTitle: "Clavier Math LaTeX",
            mathEditSubtitle: "Modifie, réordonne, déplace entre Principal / Plus ou ajoute tes propres raccourcis LaTeX.",
            mathTabMain: "Principal",
            mathTabExtra: "Tiroir « Plus »",
            mathColLatex: "Code LaTeX",
            mathColSection: "Section",
            mathMoveToExtra: "→ Plus",
            mathMoveToMain: "→ Principal",
            mathMoveToExtraTitle: "Déplacer dans le tiroir « Plus »",
            mathMoveToMainTitle: "Déplacer dans le clavier principal",
            mathLatexPlaceholder: "Ex : \\ce{} ou \\partial ",
            mathEditEmpty: "Aucun bouton dans cette section. Clique sur « + Ajouter » pour en créer un.",
            mathEditIncompleteErr: "Complète le bouton et le code LaTeX de la ligne #{num}.",
            mathInsertStopTitle: "Insérer un arrêt Tab (#)",
            mathEditTip: "Astuce : Tab saute automatiquement d'un {} ou # au suivant et sort du bloc LaTeX (hors LaTeX, Tab agit normalement). Clique sur # pour ajouter un arrêt curseur.",
            mathEditSavedMsg: "Clavier Math LaTeX enregistré !",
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
            queueCountOpenTitle: "Voir, modifier ou vider les cartes en mémoire",
            newDeckBtn: "+ Paquet",
            newDeckTitle: "Garder ce paquet en mémoire et passer à un nouveau paquet",
            exportBtn: "Gérer / Exporter",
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
            textAutoExitLabel: "Auto-retour",
            textAutoExitTitle: "Revenir automatiquement en mode Capture après avoir envoyé du texte",
            textAutoExitOnMsg: "Auto-retour actif : revient en mode Capture après envoi.",
            textAutoExitOffMsg: "Auto-retour désactivé : reste en mode Texte pour plusieurs sélections.",
            textModeOnMsg: "Mode Texte actif : surlignez du texte sur le PDF pour l'envoyer au Recto ou au Verso.",
            textModeOffMsg: "Mode Capture rétabli : glissez sur le PDF pour découper une image.",
            textPopoverAria: "Actions sur le texte sélectionné",
            sendToFrontBtn: "→ Recto",
            sendToBackBtn: "→ Verso",
            copyTextTitle: "Copier le texte sélectionné",
            pdfTextAddedMsg: "Texte ajouté ({side})",
            pdfTextAddedAutoExitMsg: "Texte ajouté ({side}) · Mode Capture rétabli",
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
            minimalEmptyKbdHtml: "<kbd>⌘/Ctrl + Entrée</kbd> · <kbd>⌘/Ctrl + Z</kbd>",
            emptyScrapbookTitle: "Carnet prêt à annoter",
            emptyScrapbookSub: "Ouvrez un PDF pour découper vos fiches de cours",
            emptyPastelBar: "STUDIO PASTEL",
            emptyPastelTitle: "Bienvenue",
            emptyPastelSub: "Ouvrez un PDF pour commencer vos fiches",
            emptyPastelBadgeOffline: "100% HORS-LIGNE",
            emptyPastelBadgePixel: "MODE PIXEL",
            emptyOpenPdfCue: "+ Ouvrir ou déposer un PDF",
            pdfDropLabel: "Déposer le PDF ici",

            // Themes
            appPageTitle: "AnkiCreator: PDF to Anki Flashcards Creator",
            helpGithubOfflineNote: "100 % gratuit, open source & utilisable hors-ligne",
            helpGithubRepoBtn: "GitHub · ZIP hors-ligne",
            themeForestTitle: "AnkiCreator — Forêt Enchantée",
            themeSpaceTitle: "AnkiCreator — Système",
            themeMinimalTitle: "AnkiCreator — Minimal",
            themeScrapbookTitle: "AnkiCreator — Carnet",
            themePastelTitle: "AnkiCreator — Studio Pastel",
            themeNextForest: "Passer au thème Forêt Enchantée",
            themeNextSpace: "Passer au thème Système",
            themeNextMinimal: "Passer au thème Minimal",
            themeNextMinimalDark: "Passer au thème Minimal Dark",
            themeNextMinimalLight: "Passer au thème Minimal Light",
            themeNextScrapbook: "Passer au thème Carnet",
            themeNextPastel: "Passer au thème Studio Pastel",
            switchToDarkMode: "Passer en mode sombre",
            switchToLightMode: "Passer en mode clair",

            // Mobile nav
            mobileNavAria: "Navigation mobile",
            mobileTabCard: "Carte",

            // Help modal
            helpTitle: "Guide complet — AnkiCreator",
            helpSubtitle: "Création de cartes, Super .apkg, correction de chemins et mode hors-ligne Mac & iPad",
            settingsBtnTitle: "Paramètres & Thèmes",
            settingsTitle: "Paramètres et Thèmes",
            settingsSubtitle: "Apparence, langue, préférences et sauvegarde multi-appareils",
            settingsThemesHeading: "Thème visuel",
            settingsThemesAria: "Choisir un thème",
            settingsThemesHint: "Astuce : clique le logo pour changer vite",
            themeNameForest: "Forêt Enchantée",
            themeNameSpace: "Système",
            themeNameMinimalDark: "Minimal Dark",
            themeNameMinimalLight: "Minimal Light",
            themeNameScrapbook: "Carnet",
            themeNamePastel: "Studio Pastel",
            helpLangLabel: "Langue",
            settingsExportModeLabel: "Mode d'export",
            settingsExportModeDesc: "Fichiers .apkg hors-ligne (défaut) ou envoi en direct via AnkiConnect.",
            modeApkgOption: ".apkg (Hors-ligne)",
            modeDirectOption: "Anki (AnkiConnect)",
            ankiApiKeyLabel: "Clé API AnkiConnect (optionnelle)",
            ankiApiKeyDesc: "Conservée uniquement localement (jamais incluse dans l'export .json).",
            ankiApiKeyPlaceholder: "Laisser vide si non configurée",
            ankiInvalidApiKeyErr: "Clé API AnkiConnect invalide ou manquante. Vérifie la clé dans Réglages.",
            helpReplayTourBtn: "Tutoriel interactif",
            helpTopicsBtn: "En savoir plus",
            tourDotsAria: "Étapes du tutoriel",
            tourSkipBtn: "Passer",
            tourBackBtn: "Retour",
            tourNextBtn: "Suivant →",
            tourFinishBtn: "C'est parti !",
            tourMoreBtn: "En savoir plus →",
            tourBackToTopicsBtn: "← Autres sujets",
            tourPart2Title: "Tu maîtrises l'essentiel ! Envie d'en savoir plus ?",
            tourPart2Subtitle: "Choisis une fonction ci-dessous pour une démo guidée en direct, ou commence tout de suite à créer tes cartes.",
            tourHubBackBtn: "← Revoir Partie 1",
            tourTopicVisited: "Vu",
            spot1Title: "1. Ouvre un ou plusieurs PDF",
            spot1Body: '<p>Clique sur <strong>Ouvrir PDF</strong> (ou glisse-dépose tes cours, polycopiés ou notes manuscrites scannées — même protégés par mot de passe).</p><p class="text-[11px] opacity-80">Clique ci-dessous pour charger un <strong>PDF d\'exemple</strong> et tester en direct !</p>',
            spot1NextBtn: "Charger le PDF d'exemple →",
            spot2CropTitle: "2. Capture directement sur le PDF",
            spot2CropBodyDesktop: '<p>Trace un cadre à la <strong>souris ou au trackpad</strong> sur le théorème encadré.</p><p class="text-[11px] opacity-80">Choisis la cible avec <strong>Capturer ici</strong> (<span class="tour-key tour-key-c2">Recto</span> ou <span class="tour-key tour-key-c1">Verso</span>).</p>',
            spot2CropBodyTouch: '<p>Trace un cadre sur le théorème : <strong>stylet</strong> directement, ou <strong>maintien 0,3 s</strong> au doigt (ou passe sur <span class="tour-key tour-key-c1">Capturer</span>).</p><p class="text-[11px] opacity-80">Choisis <span class="tour-key tour-key-c2">Recto</span> ou <span class="tour-key tour-key-c1">Verso</span> avec <strong>Capturer ici</strong>.</p>',
            spot2CropBodyMobile: '<p>Trace un cadre sur le théorème : <strong>stylet</strong> directement, ou <strong>maintien 0,3 s</strong> au doigt (ou passe sur <span class="tour-key tour-key-c1">Capturer</span>).</p><p class="text-[11px] opacity-80">La cible (Recto / Verso) se choisit dans l\'onglet <strong>Carte</strong>.</p>',
            spotCalloutFront: "Recto",
            spotCalloutBack: "Verso",
            spotCalloutCapture: "Capturer",
            spotCalloutText: "Texte",
            spotCalloutAutoExit: "Auto-retour",
            spotCropNiceMsg: "Super capture ! Passons à l'annotation.",
            spotReactTargetMsg: "Parfait ! Tes prochaines captures iront au {side}.",
            spotReactCaptureOnMsg: "Mode Capturer activé ! Glisse directement sur le PDF.",
            spotReactScrollOnMsg: "Mode Défiler activé (maintiens 0,3 s ou utilise le stylet pour capturer).",
            spotReactTextOnMsg: "Mode Texte activé ! Surligne une phrase sur le PDF, ou désactive-le pour capturer.",
            spotReactTextOffMsg: "Mode Texte désactivé — tu peux maintenant tracer un cadre sur le PDF !",
            spotReactQuickEditOnMsg: "Édition auto activée ! L'annotateur s'ouvrira après chaque capture.",
            spotReactQuickEditOffMsg: "Édition auto désactivée.",
            spotReactFavSavedMsg: "Chemin ajouté aux favoris !",
            spot3AnnTitle: "3. Annoter & Occulter en 1 clic",
            spot4Body: '<p><strong>Clique sur une capture</strong> pour dessiner, ajouter du texte ou poser des <strong>masques occultants</strong>.</p><p class="text-[11px] opacity-80">Utilise <strong>Recto masqué + Verso révélé</strong> pour créer une carte d\'occultation en 1 clic.</p>',
            spot4TryAnnotatorBtn: "Essayer l'éditeur d'occultation sur cette capture",
            spot5Body: '<p>Active <strong>Édition auto</strong> juste au-dessus du Verso pour ouvrir automatiquement l\'éditeur d\'occultation <strong>dès que tu fais une capture</strong>.</p><p class="text-[11px] opacity-80">Idéal pour enchaîner les cartes d\'occultation sans clic supplémentaire !</p>',
            spot6Body: '<p>Organise tes cartes en sous-paquets Anki avec <kbd class="bg-theme-dark px-1 rounded border border-theme-border">::</kbd> ou <span class="tour-key tour-key-c2">+ Niveau</span> (ex : <span class="font-mono">Cours::Maths::Chapitre 1</span>), puis utilise <strong>+ Paquet</strong> pour préparer plusieurs chapitres à la suite.</p><p class="text-[11px] opacity-80">Clique sur l\'<span class="tour-key tour-key-c1">étoile</span> pour tes favoris, et ouvre la barre discrète <strong>Tags</strong> juste dessous pour étiqueter tes cartes.</p>',
            spot4BatchTitle: "4. Ajoute au lot .apkg",
            spot7Body: '<p>Clique sur <strong>Ajouter au lot (.apkg)</strong> (ou <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Entrée</kbd>) pour enregistrer la carte en mémoire.</p><p class="text-[11px] opacity-80">Une erreur ? Utilise <span class="tour-key tour-key-c2">Annuler</span> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd>).</p>',
            spot5ExportTitle: "5. Exporte en 1 Super .apkg",
            spot8Body: '<p>Quand ta session est finie, clique sur <strong>Gérer / Exporter</strong> pour vérifier tes cartes et télécharger <strong>1 seul Super .apkg</strong>.</p><p class="text-[11px] opacity-80">Ouvre ce fichier dans Anki (ordinateur, iPhone/iPad ou Android) : chaque carte se range dans le bon sous-paquet !</p>',

            // Partie 2 : cartes du menu & mini-tutoriels
            topicQuickEditTitle: "Mode Édition auto",
            topicQuickEditDesc: "Ouvre l'éditeur d'annotation et d'occultation après chaque capture.",
            topicQuickEditS1Title: "Mode Édition auto (gain de temps)",
            topicDecksTitle: "Sous-paquets (::), Favoris & Tags",
            topicDecksDesc: "Sous-paquets Anki, favoris, + Paquet et tags rapides.",
            topicDecksS1Title: "Sous-paquets (::), Favoris & Tags",
            topicLatexTitle: "Clavier Math LaTeX & Raccourcis Recto",
            topicLatexDesc: "Formules LaTeX, arrêts Tab et aperçu hors-ligne.",
            topicLatexS1Title: "Clavier Math LaTeX guidé",
            topicLatexS1Body: '<p><strong>1.</strong> Clique sur <span class="tour-key tour-key-c1">\\( … \\)</span> pour ouvrir un bloc mathématique, puis choisis un symbole.</p><p class="text-[11px] opacity-80"><strong>Astuce :</strong> utilise <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Tab</kbd> pour sauter d\'un <span class="font-mono">{}</span> ou <span class="font-mono">#</span> au suivant et sortir du bloc LaTeX (hors LaTeX, Tab agit normalement). Le clavier est replié par défaut.</p>',
            topicLatexS2Title: "Raccourcis Recto personnalisables",
            topicLatexS2Body: '<p>Clique sur <strong>Déf</strong>, <strong>Thm</strong>, <strong>Dém</strong>, etc. pour démarrer une carte encore plus vite.</p><p class="text-[11px] opacity-80">Clique sur le <span class="tour-key tour-key-c1">crayon</span> au bout de la barre pour modifier, réordonner ou créer tes propres boutons rapides.</p>',

            topicTextTitle: "Mode Sélection de texte (vrais PDF)",
            topicTextDesc: "Surligne du texte sur un vrai PDF pour l'envoyer en 1 clic.",
            topicTextS1Title: "Bouton Texte & Auto-retour",
            topicTextS1Body: '<p>Sur un vrai PDF numérique (pas un scan), clique sur <strong>Texte</strong> en haut pour l\'essayer (laissé désactivé par défaut).</p><p class="text-[11px] opacity-80">Dès qu\'il est actif, le bouton <span class="tour-key tour-key-c1">Auto-retour</span> apparaît juste à côté (actif par défaut et mémorisé) : après l\'envoi d\'un texte, tu reviens automatiquement en mode Capture. Désactive-le pour enchaîner plusieurs sélections !</p>',
            topicTextS2Title: "Surligne → Envoie en 1 clic",
            topicTextS2Body: '<p><strong>Essaie maintenant :</strong> active <span class="tour-key tour-key-c2">Texte</span> puis sélectionne une phrase sur la page d\'exemple (ex : <em>Theoreme de Pythagore</em>).</p><p>Une bulle flottante <strong>→ Recto | → Verso | Copier</strong> apparaît aussitôt ! Avec <span class="tour-key tour-key-c1">Auto-retour</span> actif, tu repasses tout seul en mode Capture juste après l\'envoi.</p>',

            topicTouchTitle: "Défiler / Capturer (Tablette & Mobile)",
            topicTouchDesc: "Défilement, appui long 0,3 s, Apple Pencil et mode Capture.",
            topicTouchS1Title: "Bouton Défiler / Capturer",
            topicTouchS1Body: '<ul><li><strong>Mode Défiler (par défaut) :</strong> 1 doigt fait défiler la page sans accroc ; <strong>maintiens 0,3 s + glisse</strong> pour capturer au doigt, ou pince à 2 doigts pour zoomer.</li><li><strong>Apple Pencil & Stylets Android (S Pen, USI…) :</strong> Capture directement <em>même en mode Défiler</em> avec rejet de la paume !</li><li><strong>Mode Capturer :</strong> Clique sur ce bouton pour tracer directement à 1 doigt sans attendre 0,3 s (clique dessus pour tester !).</li></ul>',

            topicPathsTitle: "Chemins : corriger & fusionner des .apkg",
            topicPathsDesc: "Renomme en lot ou fusionne plusieurs .apkg en 1 Super .apkg.",
            topicPathsS1Title: "Éditeur & Fusionneur de fichiers .apkg",
            topicPathsS1Body: '<p>Le bouton <strong>Chemins</strong> ouvre un outil autonome pour tes <span class="font-mono">.apkg</span> existants (y compris les exports Anki récents <span class="font-mono">.anki21b</span> Zstd) :</p><ul><li>Renomme ou réorganise des dizaines de paquets en 1 clic.</li><li>Fusionne plusieurs <span class="font-mono">.apkg</span> en <strong>1 seul Super .apkg</strong> sans doublon de médias.</li></ul>',
            topicPathsPreviewBtn: "Ouvrir un aperçu de l'outil Chemins",

            topicSettingsTitle: "Thèmes, AnkiConnect & Sauvegarde",
            topicSettingsDesc: "6 thèmes, mode AnkiConnect et sauvegarde .json.",
            topicThemesS1Title: "5 thèmes (6 ambiances)",
            topicThemesS1Body: '<p>Ouvre <strong>Paramètres &amp; Thèmes</strong> (engrenage en haut à gauche) pour choisir en 1 clic entre <strong>Forêt</strong>, <strong>Espace</strong>, <strong>Minimal Dark</strong>, <strong>Minimal Light</strong>, <strong>Scrapbook</strong> et <strong>Pastel</strong>.</p><p class="text-[11px] opacity-80">Astuce : tu peux aussi cliquer directement sur le <strong>logo</strong> pour passer rapidement d\'un thème à l\'autre !</p>',
            topicThemesS2Title: "100 % Hors-ligne & Mode AnkiConnect",
            topicThemesS2Body: '<ul><li><span class="tour-key tour-key-primary">Mode .apkg</span> (défaut) : Zéro installation et <strong>100 % hors-ligne</strong> (ajoute la page à ton écran d\'accueil ou télécharge le ZIP hors-ligne sur GitHub).</li><li><span class="tour-key tour-key-c1">Mode Anki (AnkiConnect)</span> (optionnel) : Change de mode dans <strong>Paramètres (engrenage)</strong> pour envoyer tes cartes en direct vers Anki Desktop (guide de config sur GitHub).</li></ul>',
            topicConfigS1Title: "Sauvegarde & transfert (.json)",
            topicConfigS1Body: '<p>Toujours dans <strong>Paramètres &amp; Thèmes</strong>, exporte ou importe ta configuration (<span class="font-mono">.json</span> versionné) :</p><ul><li>Langue, thème (et mode Minimal), mode <span class="font-mono">.apkg</span> / AnkiConnect, Édition auto, clavier Math et Tags.</li><li>Favoris, chemins de paquets, raccourcis Recto et boutons LaTeX personnalisés.</li></ul>',
            topicConfigOpenBtn: "Ouvrir Paramètres maintenant",

            configSyncTitle: "Configuration multi-appareils (.json)",
            configSyncDesc: "Exporte ou importe tes préférences (thème, langue, favoris, raccourcis Recto & Math).",
            helpMathHintLabel: "Indicateur LaTeX",
            helpMathHintDesc: "Affiche le rappel « Ouvre \\( … \\) d'abord » dans le clavier Math",
            toggleShown: "Affiché",
            toggleHidden: "Masqué",
            configExportBtn: "Exporter config",
            configImportBtn: "Importer config",
            configExportSuccess: "Configuration exportée ({filename}).",
            configImportSuccess: "Configuration importée et appliquée !",
            configImportInvalidErr: "Fichier de configuration invalide ou corrompu.",
            configImportFutureWarn: "Configuration importée (format v{version}, plus récent que cette version).",
            qualityPrefix: "Qualité : ",
            captureQualityLabel: "Qualité image",
            captureQualityAria: "Qualité des captures",
            qualityCompact: "Compact",
            qualityCompactTitle: "Fichiers plus légers (≤ 1000 px, WebP 72%)",
            qualityStandard: "Standard",
            qualityStandardTitle: "Recommandé : équilibre netteté / poids (≤ 1400 px, WebP 80%)",
            qualityHigh: "Haute",
            qualityHighTitle: "Haute résolution pour schémas denses (≤ 2400 px, WebP 88%)",
            qualityHintCompact: "Fichiers les plus légers — idéal si tu crées beaucoup de cartes ou manques de place.",
            qualityHintStandard: "Recommandé — texte net et fichiers compacts pour presque tous les cours.",
            qualityHintHigh: "Netteté maximale — utile pour les formules minuscules ou schémas très denses (fichiers plus lourds).",
            tagsLabel: "Tags",
            tagsSummaryCount: "{count} tags",
            tagsSummaryKept: "{count} gardés",
            tagsKeepBtn: "Garder",
            tagsKeepTitle: "Conserver les tags sélectionnés après l'ajout de la carte",
            tagsKeepOnMsg: "Tags conservés entre les cartes.",
            tagsKeepOffMsg: "Tags réinitialisés après chaque carte.",
            tagsPlaceholder: "Ajouter un tag (Entrée ou espace)...",
            saveTagTitle: "Enregistrer ce tag (ou les tags actifs) en accès rapide",
            saveTagAria: "Enregistrer en accès rapide",
            savedTagsTitle: "Tags enregistrés",
            savedTagToggleTitle: "Ajouter le tag {tag}",
            savedTagActiveTitle: "Retirer le tag {tag}",
            unsaveTagTitle: "Supprimer {tag} de l'accès rapide",
            removeTagTitle: "Retirer {tag}",
            undoTagsChange: "modification des tags",
            tagSaveEmptyHint: "Saisis ou ajoute un tag avant de l'enregistrer.",
            tagSavedMsg: "Tag enregistré en accès rapide.",
            tagAlreadySavedMsg: "Déjà présent dans les tags enregistrés.",
            helpSec1Title: "1. PDF, Captures & Annotations",
            helpTab1: "Captures & PDF",
            helpTab2: "Paquets & Tags",
            helpTab3: "Éditer & Fusionner",
            helpTab4: "Raccourcis & Hors-ligne",
            helpShortcutsHeading: "Raccourcis clavier",
            helpOfflineHeading: "Hors-ligne & Synchronisation",
            helpSec1Items: [
                {
                    title: "Multi-PDF en onglets",
                    desc: "Ouvre plusieurs PDF (100 Mo+). Seules les pages visibles sont lues et les onglets inactifs hibernent."
                },
                {
                    title: "Capture rapide",
                    desc: "Trace un rectangle sur le PDF ou colle une image avec <kbd>⌘/Ctrl + V</kbd>."
                },
                {
                    title: "Gestes tactiles",
                    badge: "Écrans tactiles",
                    desc: "Maintiens 0,3 s puis glisse pour capturer, ou bascule <kbd>Défiler / Capturer</kbd>. Pince à 2 doigts pour zoomer."
                },
                {
                    title: "Sélection de texte",
                    desc: "Active <kbd>Texte</kbd> sur les PDF numériques pour surligner et envoyer vers Recto ou Verso en 1 clic."
                },
                {
                    title: "Annotation et occultation",
                    desc: "Clique une capture pour dessiner ou masquer une zone (<kbd>Recto masqué + Verso révélé</kbd>)."
                }
            ],
            helpSec2Title: "2. Multi-paquets, Tags & Super .apkg",
            helpSec2Items: [
                {
                    title: "Arborescence Anki",
                    desc: "Crée des sous-paquets avec <kbd>::</kbd> ou <kbd>Entrée</kbd> et sauvegarde tes favoris avec l'étoile."
                },
                {
                    title: "Tags rapides",
                    desc: "Déplie <kbd>Tags</kbd> sous Configuration pour ajouter, épingler (Garder) ou sauvegarder tes tags."
                },
                {
                    title: "Enchaîner plusieurs paquets",
                    desc: "Clique <kbd>+ Paquet</kbd> pour garder les cartes en mémoire et passer au chapitre suivant."
                },
                {
                    title: "Modifier une carte du lot",
                    desc: "Ouvre <kbd>Gérer / Exporter</kbd>, déplie un paquet ou recherche une carte, puis clique sur le crayon."
                },
                {
                    title: "Export Super .apkg",
                    desc: "Exporte tout en 1 fichier .apkg (rangement automatique dans Anki) ou séparé en <kbd>.zip</kbd>."
                }
            ],
            helpSec3Title: "3. Corriger & Fusionner (Chemins)",
            helpSec3Items: [
                {
                    title: "Import multiple",
                    desc: "Clique <kbd>Chemins</kbd> en haut (ou glisse tes fichiers) pour ouvrir un ou plusieurs .apkg."
                },
                {
                    title: "Actions en lot",
                    desc: "Bascule entre <kbd>Favori</kbd>, <kbd>Remplacer</kbd> et <kbd>Préfixe</kbd> pour corriger tous les chemins d'un coup."
                },
                {
                    title: "Garder le chapitre",
                    desc: "Conserve le dernier niveau de chaque paquet lors de l'application d'un favori ou d'un remplacement."
                },
                {
                    title: "Fusion Super .apkg",
                    desc: "À partir de 2 fichiers, réunis toutes les cartes et images dans 1 Super .apkg sans conflit."
                }
            ],
            helpSec4Title: "4. Hors-ligne & Raccourcis",
            helpSec4Shortcuts: [
                { label: "Valider la carte", keys: "<kbd>⌘/Ctrl + Entrée</kbd>" },
                { label: "Annuler", keys: "<kbd>⌘/Ctrl + Z</kbd>" },
                { label: "Zoom PDF", keys: "<kbd>⌘/Ctrl + / -</kbd>" },
                { label: "Navigation PDF", keys: "<kbd>← / →</kbd>" },
                { label: "Navigation LaTeX", keys: "<kbd>Tab</kbd>" }
            ],
            helpSec4Items: [
                {
                    title: "AnkiConnect",
                    badge: "Optionnel",
                    desc: "Bascule vers AnkiConnect dans Paramètres pour synchroniser en direct avec Anki Desktop."
                },
                {
                    title: "Mode hors-ligne",
                    desc: "Tout est embarqué dans <span class=\"font-mono\">lib/</span> (PDF, .apkg, MathJax, polices). Fonctionne sans Internet."
                },
                {
                    title: "Config multi-appareils (.json)",
                    desc: "Exporte ou importe thème, langue, favoris et raccourcis depuis Paramètres."
                }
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
            editMissingMediaErr: "Impossible d'ouvrir cette carte : au moins une image est introuvable en stockage local.",
            multiTabEditConflictWarn: "Attention : cette carte a été modifiée ou supprimée dans un autre onglet.",
            multiTabEditSavedAsCopyMsg: "Modifiée dans un autre onglet — enregistrée en carte séparée pour ne rien perdre.",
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
            apkgInvalidErr: "Archive .apkg invalide (tables SQLite Anki manquantes ou non conformes).",
            apkgNoFilesToExportErr: "Aucun fichier .apkg à exporter.",
            apkgTooLargeErr: "Archive .apkg trop volumineuse (limite de sécurité dépassée).",
            apkgDamagedMediaErr: "Fichier media endommagé ou invalide dans l'archive .apkg.",
            apkgTooManyEntriesErr: "Archive .apkg refusée : trop de fichiers internes.",
            idbQuotaErr: "Stockage local plein : exporte ou vide le lot avant d'ajouter d'autres cartes. Ton brouillon a été conservé.",
            idbSaveErr: "Impossible d'enregistrer la carte dans le stockage local (navigation privée ?). Ton brouillon a été conservé.",
            exportMissingMediaWarn: "Attention : {count} image(s) introuvable(s) en mémoire locale n'ont pas pu être incluses dans l'export.",
            pasteUnsupportedImgErr: "Format d'image non pris en charge (seuls PNG, JPEG, WebP, GIF, BMP et AVIF sont acceptés).",

            // Paths / Merge modal
            pathsTitle: "Éditer et fusionner des paquets (.apkg)",
            pathsSubtitleEmpty: "Importe un ou plusieurs fichiers .apkg (simples ou Super .apkg) pour corriger leurs chemins",
            pathsExistingCardsNote: "Note : l'importateur d'Anki ne déplace pas les cartes qui existent déjà dans ta collection.",
            pathsSummaryLoaded: "{files} fichier{fs} · {decks} paquet{ds} · {cards} carte{cs}{mod}",
            pathsModifiedPart: " · {count} modifié{s}",
            pathsImportTitle: "Importer des fichiers .apkg",
            pathsDropStatus: "Glisser-déposer des fichiers .apkg ici ou cliquer pour importer",
            pathsReadingStatus: "Lecture des fichiers .apkg en cours...",
            pathsBatchHeading: "Actions en lot",
            pathsTabFav: "Favori",
            pathsTabReplace: "Remplacer",
            pathsTabPrefix: "Préfixe",
            pathsImportMoreBtn: "+ Importer d'autres fichiers .apkg",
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
            ankiConnectUnreachablePlain: "AnkiConnect non détecté. Voir le GitHub pour l'installer, ou passe en mode .apkg dans Paramètres (engrenage).",
            switchedToApkgMsg: "Mode .apkg activé — ta carte est conservée, clique pour l'ajouter au lot !",

            // Undo labels & messages
            undoCardRemovedAnki: "Carte annulée et retirée d'Anki !",
            ankiConnectTimeoutErr: "AnkiConnect n'a pas répondu à temps (état inconnu dans Anki — vérifie avant de renvoyer).",
            undoAnkiTimeoutErr: "Délai dépassé lors de la suppression dans Anki (état inconnu — l'action reste annulable).",
            undoAnkiDeleteFailedErr: "Impossible de supprimer la carte dans Anki (l'action reste dans Annuler).",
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
            modelHint: "Anki template — keep \"Basic\" if unsure.",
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
            mathEnvHideBtn: "Got it, hide",
            mathEnvActive: "Inside LaTeX",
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
            mathMoreTitle: "Show more symbols",
            mathMoreBtn: "More ▾",
            mathLessBtn: "Less ▴",
            mathCustomizeTitle: "Customize LaTeX Math Keyboard buttons",
            mathCustomizeAria: "Customize LaTeX Math Keyboard",
            mathEditTitle: "LaTeX Math Keyboard",
            mathEditSubtitle: "Edit, reorder, move between Main / More, or add your own custom LaTeX shortcuts.",
            mathTabMain: "Main",
            mathTabExtra: '"More" drawer',
            mathColLatex: "LaTeX code",
            mathColSection: "Section",
            mathMoveToExtra: "→ More",
            mathMoveToMain: "→ Main",
            mathMoveToExtraTitle: 'Move to "More" drawer',
            mathMoveToMainTitle: "Move to Main keyboard",
            mathLatexPlaceholder: "e.g. \\ce{} or \\partial ",
            mathEditEmpty: 'No buttons in this section. Click "+ Add" to create one.',
            mathEditIncompleteErr: "Fill in both button label and LaTeX code on row #{num}.",
            mathInsertStopTitle: "Insert Tab stop (#)",
            mathEditTip: "Tip: Tab jumps between {} or # stops and exits the LaTeX block (outside LaTeX, Tab behaves normally). Click # to insert a cursor stop.",
            mathEditSavedMsg: "LaTeX Math Keyboard saved!",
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
            queueCountOpenTitle: "View, edit, or clear queued cards",
            newDeckBtn: "+ Deck",
            newDeckTitle: "Keep this deck in memory and start a new deck",
            exportBtn: "Manage / Export",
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
            textAutoExitLabel: "Auto-exit",
            textAutoExitTitle: "Automatically return to Crop mode after sending text",
            textAutoExitOnMsg: "Auto-exit on: returns to Crop mode after sending text.",
            textAutoExitOffMsg: "Auto-exit off: stays in Text mode for multiple selections.",
            textModeOnMsg: "Text mode on: highlight text on the PDF to send it to Front or Back.",
            textModeOffMsg: "Crop mode restored: drag on the PDF to capture an image.",
            textPopoverAria: "Selected text actions",
            sendToFrontBtn: "→ Front",
            sendToBackBtn: "→ Back",
            copyTextTitle: "Copy selected text",
            pdfTextAddedMsg: "Text added ({side})",
            pdfTextAddedAutoExitMsg: "Text added ({side}) · Crop mode restored",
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
            minimalEmptyKbdHtml: "<kbd>⌘/Ctrl + Enter</kbd> · <kbd>⌘/Ctrl + Z</kbd>",
            emptyScrapbookTitle: "Notebook ready",
            emptyScrapbookSub: "Open a PDF to clip your study cards",
            emptyPastelBar: "PASTEL STUDIO",
            emptyPastelTitle: "Welcome",
            emptyPastelSub: "Open a PDF to start making flashcards",
            emptyPastelBadgeOffline: "100% OFFLINE",
            emptyPastelBadgePixel: "PIXEL MODE",
            emptyOpenPdfCue: "+ Open or drop a PDF",
            pdfDropLabel: "Drop PDF here",

            // Themes
            appPageTitle: "AnkiCreator: PDF to Anki Flashcards Creator",
            helpGithubOfflineNote: "100% free, open source & works offline",
            helpGithubRepoBtn: "GitHub · Offline ZIP",
            themeForestTitle: "AnkiCreator — Enchanted Forest",
            themeSpaceTitle: "AnkiCreator — System",
            themeMinimalTitle: "AnkiCreator — Minimal",
            themeScrapbookTitle: "AnkiCreator — Notebook",
            themePastelTitle: "AnkiCreator — Pastel Studio",
            themeNextForest: "Switch to Enchanted Forest theme",
            themeNextSpace: "Switch to System theme",
            themeNextMinimal: "Switch to Minimal theme",
            themeNextMinimalDark: "Switch to Minimal Dark theme",
            themeNextMinimalLight: "Switch to Minimal Light theme",
            themeNextScrapbook: "Switch to Notebook theme",
            themeNextPastel: "Switch to Pastel Studio theme",
            switchToDarkMode: "Switch to dark mode",
            switchToLightMode: "Switch to light mode",

            // Mobile nav
            mobileNavAria: "Mobile navigation",
            mobileTabCard: "Card",

            // Help modal
            helpTitle: "Complete Guide — AnkiCreator",
            helpSubtitle: "Flashcard creation, Super .apkg, deck path editing, and offline mode for Mac & iPad",
            settingsBtnTitle: "Settings & Themes",
            settingsTitle: "Settings & Themes",
            settingsSubtitle: "Appearance, language, preferences, and cross-device backup",
            settingsThemesHeading: "Visual theme",
            settingsThemesAria: "Choose a theme",
            settingsThemesHint: "Tip: click the logo to cycle quickly",
            themeNameForest: "Enchanted Forest",
            themeNameSpace: "System",
            themeNameMinimalDark: "Minimal Dark",
            themeNameMinimalLight: "Minimal Light",
            themeNameScrapbook: "Notebook",
            themeNamePastel: "Pastel Studio",
            helpLangLabel: "Language",
            settingsExportModeLabel: "Export mode",
            settingsExportModeDesc: "Offline .apkg files (default) or live sync via AnkiConnect.",
            modeApkgOption: ".apkg (Offline)",
            modeDirectOption: "Anki (AnkiConnect)",
            ankiApiKeyLabel: "AnkiConnect API key (optional)",
            ankiApiKeyDesc: "Stored locally only (never included in .json config exports).",
            ankiApiKeyPlaceholder: "Leave empty if not configured",
            ankiInvalidApiKeyErr: "Invalid or missing AnkiConnect API key. Check the key in Settings.",
            helpReplayTourBtn: "Interactive tour",
            helpTopicsBtn: "Feature guides",
            tourDotsAria: "Tutorial steps",
            tourSkipBtn: "Skip",
            tourBackBtn: "Back",
            tourNextBtn: "Next →",
            tourFinishBtn: "Start creating!",
            tourMoreBtn: "Explore more →",
            tourBackToTopicsBtn: "← All topics",
            tourPart2Title: "You know the basics! Want to learn more about...",
            tourPart2Subtitle: "Pick any feature below for a quick interactive demo, or jump straight in and start making cards.",
            tourHubBackBtn: "← Replay Part 1",
            tourTopicVisited: "Done",
            spot1Title: "1. Open one or more PDFs",
            spot1Body: '<p>Click <strong>Open PDF</strong> (or drag &amp; drop textbooks, slides, or scanned handwritten notes — even password-protected PDFs).</p><p class="text-[11px] opacity-80">Click below to load a built-in <strong>sample lesson PDF</strong> and try everything live!</p>',
            spot1NextBtn: "Load sample PDF →",
            spot2CropTitle: "2. Crop straight off the PDF",
            spot2CropBodyDesktop: '<p>Drag a box with your <strong>mouse or trackpad</strong> over the highlighted theorem.</p><p class="text-[11px] opacity-80">Pick where it lands with <strong>Capture here</strong> (<span class="tour-key tour-key-c2">Front</span> or <span class="tour-key tour-key-c1">Back</span>).</p>',
            spot2CropBodyTouch: '<p>Drag a box over the theorem: <strong>stylus</strong> directly, or <strong>hold 0.3s</strong> with a finger (or toggle <span class="tour-key tour-key-c1">Capture</span>).</p><p class="text-[11px] opacity-80">Pick <span class="tour-key tour-key-c2">Front</span> or <span class="tour-key tour-key-c1">Back</span> with <strong>Capture here</strong>.</p>',
            spot2CropBodyMobile: '<p>Drag a box over the theorem: <strong>stylus</strong> directly, or <strong>hold 0.3s</strong> with a finger (or toggle <span class="tour-key tour-key-c1">Capture</span>).</p><p class="text-[11px] opacity-80">Switch target (Front / Back) in the <strong>Card</strong> tab.</p>',
            spotCalloutFront: "Front",
            spotCalloutBack: "Back",
            spotCalloutCapture: "Capture",
            spotCalloutText: "Text",
            spotCalloutAutoExit: "Auto-exit",
            spotCropNiceMsg: "Nice crop! Moving on to annotations.",
            spotReactTargetMsg: "Got it! Your next captures will land on {side}.",
            spotReactCaptureOnMsg: "Capture mode ON! Drag directly on the PDF to crop.",
            spotReactScrollOnMsg: "Scroll mode ON (hold 0.3s or use a stylus to crop).",
            spotReactTextOnMsg: "Text mode ON! Highlight words on the PDF, or toggle it off to crop.",
            spotReactTextOffMsg: "Text mode OFF — drag a rectangle on the PDF to crop!",
            spotReactQuickEditOnMsg: "Quick edit ON! The occlusion editor will now open after every crop.",
            spotReactQuickEditOffMsg: "Quick edit OFF.",
            spotReactFavSavedMsg: "Saved to favorites!",
            spot3AnnTitle: "3. Annotate & 1-click Occlusion",
            spot4Body: '<p><strong>Click any capture</strong> to draw, add labels, or place red <strong>occlusion masks</strong>.</p><p class="text-[11px] opacity-80">Hit <strong>Masked Front + Revealed Back</strong> to create an occlusion card in 1 click.</p>',
            spot4TryAnnotatorBtn: "Try the occlusion editor on this capture",
            spot5Body: '<p>Turn on <strong>Quick edit</strong> right above Back so the occlusion &amp; annotation editor opens <strong>automatically right after every crop</strong>.</p><p class="text-[11px] opacity-80">Huge time-saver when making lots of image-occlusion cards!</p>',
            spot6Body: '<p>Build nested Anki decks with <kbd class="bg-theme-dark px-1 rounded border border-theme-border">::</kbd> or <span class="tour-key tour-key-c2">+ Level</span> (e.g. <span class="font-mono">Course::Maths::Chapter 1</span>), and use <strong>+ Deck</strong> to queue multiple chapters in one session.</p><p class="text-[11px] opacity-80">Click the <span class="tour-key tour-key-c1">star icon</span> for favorites, and expand the slim <strong>Tags</strong> bar right below to tag your cards.</p>',
            spot4BatchTitle: "4. Add to .apkg batch",
            spot7Body: '<p>Click <strong>Add to batch (.apkg)</strong> (or press <kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Enter</kbd>) to queue this card.</p><p class="text-[11px] opacity-80">Made a mistake? Use <span class="tour-key tour-key-c2">Undo</span> (<kbd class="bg-theme-dark px-1 rounded border border-theme-border">⌘/Ctrl + Z</kbd>).</p>',
            spot5ExportTitle: "5. Export 1 Super .apkg",
            spot8Body: '<p>When you\'re done, click <strong>Manage / Export</strong> to review cards and download <strong>1 Super .apkg</strong> file.</p><p class="text-[11px] opacity-80">Open that file in Anki (Desktop, iOS, or Android) and every card lands in the right sub-deck!</p>',

            // Part 2: Topic picker & feature mini-tutorials
            topicQuickEditTitle: "Quick Edit Mode",
            topicQuickEditDesc: "Open the annotation & occlusion editor after every crop.",
            topicQuickEditS1Title: "Quick Edit Mode (super fast)",
            topicDecksTitle: "Subdecks (::), Favorites & Tags",
            topicDecksDesc: "Nested decks, favorites, + Deck queueing, and quick tags.",
            topicDecksS1Title: "Subdecks (::), Favorites & Tags",
            topicLatexTitle: "Math Keyboard (LaTeX) & Front Chips",
            topicLatexDesc: "LaTeX formulas, Tab stops, and live offline preview.",
            topicLatexS1Title: "Guided LaTeX Math Keyboard",
            topicLatexS1Body: '<p><strong>1.</strong> Click <span class="tour-key tour-key-c1">\\( … \\)</span> to open a math block, then pick any symbol.</p><p class="text-[11px] opacity-80"><strong>Tip:</strong> press <kbd class="bg-theme-dark px-1 rounded border border-theme-border">Tab</kbd> to jump between <span class="font-mono">{}</span> or <span class="font-mono">#</span> stops and exit the math block (outside LaTeX, Tab behaves normally). Collapsed by default.</p>',
            topicLatexS2Title: "Customizable Front Shortcuts",
            topicLatexS2Body: '<p>Click chips like <strong>Def</strong>, <strong>Thm</strong>, or <strong>Proof</strong> to start cards faster.</p><p class="text-[11px] opacity-80">Click the <span class="tour-key tour-key-c1">pencil button</span> at the end of the bar to edit, reorder, or create your own quick-insert buttons.</p>',

            topicTextTitle: "Text Selection Mode (Digital PDFs)",
            topicTextDesc: "Highlight text on digital PDFs and send it in 1 click.",
            topicTextS1Title: "Text Button & Auto-exit",
            topicTextS1Body: '<p>Working with a digital PDF (not a scan)? Click <strong>Text</strong> in the toolbar to try it (left off by default).</p><p class="text-[11px] opacity-80">Once active, the <span class="tour-key tour-key-c1">Auto-exit</span> toggle appears right beside it (on by default and remembered): after sending text, you jump straight back to Crop mode. Turn it off to highlight multiple passages in a row!</p>',
            topicTextS2Title: "Highlight → Send in 1 click",
            topicTextS2Body: '<p><strong>Try it now:</strong> turn <span class="tour-key tour-key-c2">Text</span> on, then highlight any words on the sample PDF (e.g. <em>Pythagorean Theorem</em>).</p><p>A floating <strong>→ Front | → Back | Copy</strong> pill pops up right above your selection! With <span class="tour-key tour-key-c1">Auto-exit</span> on, it returns to Crop mode automatically right after sending.</p>',

            topicTouchTitle: "Scroll vs Capture (Tablet & Mobile)",
            topicTouchDesc: "Scrolling, 0.3s hold-to-crop, Apple Pencil, and Capture mode.",
            topicTouchS1Title: "Scroll / Capture Toggle",
            topicTouchS1Body: '<ul><li><strong>Scroll mode (default):</strong> 1 finger scrolls smoothly; <strong>hold 0.3s + drag</strong> to crop with your finger, or pinch with 2 fingers to zoom &amp; pan.</li><li><strong>Apple Pencil &amp; Android Styluses (S Pen, USI…):</strong> Crop directly <em>even in Scroll mode</em> with automatic palm rejection!</li><li><strong>Capture mode:</strong> Flip this button for instant 1-finger cropping without holding (click it to test!).</li></ul>',

            topicPathsTitle: "Paths: Edit & Merge Existing .apkg Files",
            topicPathsDesc: "Batch-rename or merge multiple .apkg files into 1 Super .apkg.",
            topicPathsS1Title: ".apkg Path Editor & Merger",
            topicPathsS1Body: '<p>Click <strong>Paths</strong> to reorganize existing <span class="font-mono">.apkg</span> files (including modern Anki <span class="font-mono">.anki21b</span> Zstd exports):</p><ul><li>Rename or move dozens of decks in 1 click using favorites or find &amp; replace.</li><li>Merge multiple <span class="font-mono">.apkg</span> files into <strong>1 Super .apkg</strong> with zero media conflicts.</li></ul>',
            topicPathsPreviewBtn: "Preview the Paths editor now",

            topicSettingsTitle: "Themes, AnkiConnect & Backup",
            topicSettingsDesc: "6 themes, AnkiConnect mode, and .json backup.",
            topicThemesS1Title: "5 Themes (6 Looks)",
            topicThemesS1Body: '<p>Open <strong>Settings &amp; Themes</strong> (gear icon in the top-left) to pick directly between <strong>Forest</strong>, <strong>Space</strong>, <strong>Minimal Dark</strong>, <strong>Minimal Light</strong>, <strong>Scrapbook</strong>, and <strong>Pastel</strong>.</p><p class="text-[11px] opacity-80">Tip: you can also click the <strong>logo</strong> anytime as a quick theme-cycle shortcut!</p>',
            topicThemesS2Title: "100% Offline & Optional AnkiConnect",
            topicThemesS2Body: '<ul><li><span class="tour-key tour-key-primary">.apkg mode</span> (default): Works everywhere with zero setup &amp; <strong>100% offline</strong> (Add to Home Screen or download the Offline ZIP on GitHub).</li><li><span class="tour-key tour-key-c1">Anki (AnkiConnect)</span> (optional): Switch modes in <strong>Settings (gear icon)</strong> to push cards live into Anki Desktop (setup steps in GitHub README).</li></ul>',
            topicConfigS1Title: "Backup & Transfer (.json)",
            topicConfigS1Body: '<p>Also in <strong>Settings &amp; Themes</strong>, export or import your versioned <span class="font-mono">.json</span> configuration:</p><ul><li>Language, theme (and Minimal mode), <span class="font-mono">.apkg</span> / AnkiConnect mode, Quick edit, Math keyboard, and Tags state.</li><li>Favorites, saved deck paths, custom Front shortcuts, and LaTeX keyboard buttons.</li></ul>',
            topicConfigOpenBtn: "Open Settings now",

            configSyncTitle: "Cross-device configuration (.json)",
            configSyncDesc: "Export or import your settings (theme, language, favorites, Front & Math shortcuts).",
            helpMathHintLabel: "LaTeX indicator",
            helpMathHintDesc: "Show the “Open \\( … \\) first” reminder in the Math keyboard",
            toggleShown: "Shown",
            toggleHidden: "Hidden",
            configExportBtn: "Export config",
            configImportBtn: "Import config",
            configExportSuccess: "Configuration exported ({filename}).",
            configImportSuccess: "Configuration imported and applied!",
            configImportInvalidErr: "Invalid or corrupted configuration file.",
            configImportFutureWarn: "Configuration imported (schema v{version}, newer than this app version).",
            qualityPrefix: "Quality: ",
            captureQualityLabel: "Image quality",
            captureQualityAria: "Capture quality",
            qualityCompact: "Compact",
            qualityCompactTitle: "Smaller files (≤ 1000 px, WebP 72%)",
            qualityStandard: "Standard",
            qualityStandardTitle: "Recommended: balanced sharpness / size (≤ 1400 px, WebP 80%)",
            qualityHigh: "High",
            qualityHighTitle: "High resolution for dense diagrams (≤ 2400 px, WebP 88%)",
            qualityHintCompact: "Smallest files — best if you make lots of cards or have limited storage.",
            qualityHintStandard: "Recommended — crisp text and small files for almost every subject.",
            qualityHintHigh: "Maximum sharpness — for tiny formulas or dense diagrams (larger files).",
            tagsLabel: "Tags",
            tagsSummaryCount: "{count} tags",
            tagsSummaryKept: "{count} kept",
            tagsKeepBtn: "Keep",
            tagsKeepTitle: "Keep selected tags after adding the card",
            tagsKeepOnMsg: "Tags stay active across cards.",
            tagsKeepOffMsg: "Tags clear after each card.",
            tagsPlaceholder: "Add a tag (Enter or space)...",
            saveTagTitle: "Save this tag (or active tags) for quick access",
            saveTagAria: "Save tag for quick access",
            savedTagsTitle: "Saved tags",
            savedTagToggleTitle: "Add tag {tag}",
            savedTagActiveTitle: "Remove tag {tag}",
            unsaveTagTitle: "Remove {tag} from saved tags",
            removeTagTitle: "Remove {tag}",
            undoTagsChange: "tags change",
            tagSaveEmptyHint: "Type or add a tag before saving it.",
            tagSavedMsg: "Tag saved for quick access.",
            tagAlreadySavedMsg: "Already in saved tags.",
            helpSec1Title: "1. PDF, Captures & Annotations",
            helpTab1: "Captures & PDF",
            helpTab2: "Decks & Tags",
            helpTab3: "Edit & Merge",
            helpTab4: "Shortcuts & Offline",
            helpShortcutsHeading: "Keyboard shortcuts",
            helpOfflineHeading: "Offline & Sync",
            helpSec1Items: [
                {
                    title: "Multi-PDF tabs",
                    desc: "Open several PDFs (100 MB+). Only visible pages load and inactive tabs hibernate."
                },
                {
                    title: "Quick capture",
                    desc: "Drag a rectangle on the PDF or paste an image with <kbd>⌘/Ctrl + V</kbd>."
                },
                {
                    title: "Touch gestures",
                    badge: "Touchscreens",
                    desc: "Hold 0.3s then drag to capture, or toggle <kbd>Scroll / Capture</kbd>. Pinch with 2 fingers to zoom."
                },
                {
                    title: "Text selection",
                    desc: "Toggle <kbd>Text</kbd> on digital PDFs to highlight and send text to Front or Back in 1 click."
                },
                {
                    title: "Annotate and occlude",
                    desc: "Click any capture to draw or mask a region (<kbd>Masked Front + Revealed Back</kbd>)."
                }
            ],
            helpSec2Title: "2. Multi-Decks, Tags & Super .apkg",
            helpSec2Items: [
                {
                    title: "Anki deck hierarchy",
                    desc: "Build subdecks with <kbd>::</kbd> or <kbd>Enter</kbd> and star favorite paths."
                },
                {
                    title: "Quick tags",
                    desc: "Expand <kbd>Tags</kbd> under Settings to add, pin (Keep), or save tags."
                },
                {
                    title: "Queue multiple decks",
                    desc: "Click <kbd>+ Deck</kbd> to keep current cards in memory and start the next chapter."
                },
                {
                    title: "Edit a queued card",
                    desc: "Open <kbd>Manage / Export</kbd>, expand a deck or search, then click the pencil icon."
                },
                {
                    title: "Super .apkg export",
                    desc: "Export all decks in 1 .apkg file (auto-sorted in Anki) or separately as a <kbd>.zip</kbd>."
                }
            ],
            helpSec3Title: "3. Edit Paths & Merge (Paths)",
            helpSec3Items: [
                {
                    title: "Batch import",
                    desc: "Click <kbd>Paths</kbd> at the top (or drag files) to open one or more .apkg files."
                },
                {
                    title: "Batch actions",
                    desc: "Switch between <kbd>Favorite</kbd>, <kbd>Replace</kbd>, and <kbd>Prefix</kbd> to update every path at once."
                },
                {
                    title: "Keep chapter",
                    desc: "Preserve each deck's last segment when applying a favorite or replacement path."
                },
                {
                    title: "Super .apkg merge",
                    desc: "With 2 or more files loaded, combine all cards and media into 1 conflict-free Super .apkg."
                }
            ],
            helpSec4Title: "4. Offline Mode & Shortcuts",
            helpSec4Shortcuts: [
                { label: "Submit card", keys: "<kbd>⌘/Ctrl + Enter</kbd>" },
                { label: "Undo", keys: "<kbd>⌘/Ctrl + Z</kbd>" },
                { label: "PDF zoom", keys: "<kbd>⌘/Ctrl + / -</kbd>" },
                { label: "PDF navigation", keys: "<kbd>← / →</kbd>" },
                { label: "LaTeX Tab stops", keys: "<kbd>Tab</kbd>" }
            ],
            helpSec4Items: [
                {
                    title: "AnkiConnect",
                    badge: "Optional",
                    desc: "Switch to AnkiConnect in Settings for live sync with Anki Desktop."
                },
                {
                    title: "Offline mode",
                    desc: "Everything is bundled in <span class=\"font-mono\">lib/</span> (PDF, .apkg, MathJax, fonts). Works without Internet."
                },
                {
                    title: "Cross-device config (.json)",
                    desc: "Export or import theme, language, favorites, and shortcuts from Settings."
                }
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
            editMissingMediaErr: "Cannot open this card: at least one image is missing from local storage.",
            multiTabEditConflictWarn: "Warning: this card was modified or deleted in another tab.",
            multiTabEditSavedAsCopyMsg: "Edited in another tab — saved as a separate card so neither version is lost.",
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
            apkgInvalidErr: "Invalid .apkg archive (missing or non-table Anki SQLite tables).",
            apkgNoFilesToExportErr: "No .apkg files to export.",
            apkgTooLargeErr: ".apkg archive is too large (safety limit exceeded).",
            apkgDamagedMediaErr: "Damaged or invalid media map inside the .apkg archive.",
            apkgTooManyEntriesErr: ".apkg archive rejected: too many internal files.",
            idbQuotaErr: "Local storage is full: export or clear your batch before adding more cards. Your draft was kept.",
            idbSaveErr: "Could not save card to local storage (Private Browsing?). Your draft was kept.",
            exportMissingMediaWarn: "Warning: {count} missing local image(s) could not be included in the export.",
            pasteUnsupportedImgErr: "Unsupported image format (only PNG, JPEG, WebP, GIF, BMP, and AVIF are accepted).",

            // Paths / Merge modal
            pathsTitle: "Edit & Merge Decks (.apkg)",
            pathsSubtitleEmpty: "Import one or more .apkg files (single or Super .apkg) to edit their deck paths",
            pathsExistingCardsNote: "Note: Anki's importer does not move cards that already exist in your collection.",
            pathsSummaryLoaded: "{files} file{fs} · {decks} deck{ds} · {cards} card{cs}{mod}",
            pathsModifiedPart: " · {count} modified",
            pathsImportTitle: "Import .apkg files",
            pathsDropStatus: "Drag and drop .apkg files here or click to import",
            pathsReadingStatus: "Reading .apkg files...",
            pathsBatchHeading: "Batch actions",
            pathsTabFav: "Favorite",
            pathsTabReplace: "Replace",
            pathsTabPrefix: "Prefix",
            pathsImportMoreBtn: "+ Import more .apkg files",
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
            ankiConnectUnreachablePlain: "AnkiConnect isn't installed or connected. Check the GitHub guide to set it up, or switch to .apkg mode in Settings (gear icon).",
            switchedToApkgMsg: "Switched to .apkg mode — your card is still here, click to add it to the batch!",

            // Undo labels & messages
            undoCardRemovedAnki: "Card undone and removed from Anki!",
            ankiConnectTimeoutErr: "AnkiConnect timed out — status unknown in Anki (check before retrying).",
            undoAnkiTimeoutErr: "Timed out deleting card in Anki — status unknown (Undo restored).",
            undoAnkiDeleteFailedErr: "Could not delete the card in Anki (Undo restored).",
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

    const hasOwn = Object.prototype.hasOwnProperty;
    const t = (key, vars = null) => {
        const table = DICT[currentLang] || DICT.fr;
        let val = hasOwn.call(table, key) ? table[key] : undefined;
        if (val === undefined && hasOwn.call(DICT.fr, key)) val = DICT.fr[key];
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
        [['btn-tour-lang-fr', 'btn-tour-lang-en'], ['btn-tour-hub-lang-fr', 'btn-tour-hub-lang-en']].forEach(([frId, enId]) => {
            const frEl = document.getElementById(frId);
            const enEl = document.getElementById(enId);
            if (frEl) {
                frEl.classList.toggle('is-active', !isEn);
                frEl.setAttribute('aria-pressed', !isEn ? 'true' : 'false');
            }
            if (enEl) {
                enEl.classList.toggle('is-active', isEn);
                enEl.setAttribute('aria-pressed', isEn ? 'true' : 'false');
            }
        });
    };

    const renderHelpLists = () => {
        const escapeHtml = (s) => String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        const sections = [
            ['help-sec1-list', 'helpSec1Items'],
            ['help-sec2-list', 'helpSec2Items'],
            ['help-sec3-list', 'helpSec3Items'],
            ['help-sec4-list', 'helpSec4Items']
        ];
        sections.forEach(([id, key]) => {
            const ul = document.getElementById(id);
            const items = t(key);
            if (!ul || !Array.isArray(items)) return;
            ul.innerHTML = items.map((item) => {
                if (typeof item === 'string') return `<li class="guide-row">${item}</li>`;
                const badgeHtml = item.badge
                    ? `<span class="guide-row-badge">${escapeHtml(item.badge)}</span>`
                    : '';
                return `<li class="guide-row"><div class="guide-row-head"><span class="guide-row-title">${escapeHtml(item.title)}</span>${badgeHtml}</div><p class="guide-row-desc">${item.desc}</p></li>`;
            }).join('');
        });

        const kbdGrid = document.getElementById('help-sec4-shortcuts');
        const shortcuts = t('helpSec4Shortcuts');
        if (kbdGrid && Array.isArray(shortcuts)) {
            kbdGrid.innerHTML = shortcuts.map((sc) =>
                `<div class="guide-kbd-item"><span class="guide-kbd-label">${escapeHtml(sc.label)}</span>${sc.keys}</div>`
            ).join('');
        }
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
        const modelInput = document.getElementById('model-name');
        let hasSavedModel = false;
        try { hasSavedModel = Boolean(localStorage.getItem('anki_last_model')); } catch {}
        if (modelInput && !hasSavedModel) {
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
