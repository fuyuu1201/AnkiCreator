(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    const TOUR_STORAGE_KEY = 'anki_creator_tour_seen_v1';

    let active = false;
    let pausedForAnnotator = false;
    let currentStepIdx = 0;
    let demoTabId = null;
    let demoCardIds = [];
    let demoAddedFrontText = false;
    let preExistingCaptureIds = new Set();
    let prevAlsoHighlightEls = [];
    let positionRaf = 0;
    let captureWatchInterval = 0;
    let savedConfigWasCollapsed = null;
    let prevCaptureCount = 0;
    let prevQueueCount = 0;

    // --- Générateur léger de PDF d'exemple (100 % local, zéro fichier externe) ---
    const createSampleLessonPdfFile = (lang = 'en') => {
        const isFr = lang === 'fr';
        const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

        const title = isFr ? 'Exemple de cours - Tutoriel AnkiCreator' : 'Sample Lesson - AnkiCreator Tour';
        const subtitle = isFr ? 'Utilise cette page pour tester la capture et l\'occultation' : 'Use this sample page to try cropping & image occlusion';
        const thmTitle = isFr ? 'Theoreme de Pythagore' : 'Pythagorean Theorem';
        const thmLine1 = isFr ? 'Dans un triangle rectangle d\'hypotenuse c :' : 'In any right triangle with hypotenuse c:';
        const thmFormula = 'a^2 + b^2 = c^2';
        const thmHint = isFr ? '[ Trace un cadre ici pour t\'entrainer a capturer ! ]' : '[ Drag a rectangle here to practice cropping! ]';
        const defTitle = isFr ? 'Identite d\'Euler' : 'Euler\'s Identity';
        const defLine1 = isFr ? 'Relie les 5 constantes fondamentales des mathematiques :' : 'Connects the 5 fundamental constants of mathematics:';
        const defFormula = 'e^(i * pi) + 1 = 0';
        const tipLine = isFr
            ? 'Astuce : avec de vrais PDF numeriques, active le bouton Texte en haut pour surligner.'
            : 'Tip: on digital PDFs, toggle Text at the top to highlight and send text in 1 click.';

        const ops = [
            // Fond blanc propre
            '1 1 1 rg 0 0 612 792 re f',
            // Bandeau d'en-tete
            '0.12 0.16 0.22 rg 42 708 528 52 re f',
            `BT /F2 17 Tf 0.96 0.98 1 rg 60 735 Td (${esc(title)}) Tj ET`,
            `BT /F1 10.5 Tf 0.75 0.84 0.92 rg 60 718 Td (${esc(subtitle)}) Tj ET`,

            // Encadre 1 : Theoreme principal (zone ideale a capturer)
            '0.99 0.95 0.95 rg 42 448 528 232 re f',
            '0.82 0.28 0.28 RG 2 w 42 448 528 232 re S',
            '0.82 0.28 0.28 rg 42 648 528 32 re f',
            `BT /F2 14 Tf 1 1 1 rg 58 659 Td (${esc(thmTitle)}) Tj ET`,
            `BT /F1 12.5 Tf 0.12 0.14 0.18 rg 58 618 Td (${esc(thmLine1)}) Tj ET`,
            // Formule mise en valeur
            '1 1 1 rg 58 548 250 52 re f',
            '0.85 0.72 0.72 RG 1 w 58 548 250 52 re S',
            `BT /F2 22 Tf 0.1 0.12 0.16 rg 92 567 Td (${esc(thmFormula)}) Tj ET`,
            // Triangle rectangle vectoriel a droite
            '0.16 0.38 0.68 RG 2.2 w 365 510 m 520 510 l 365 612 l h S',
            '0.16 0.38 0.68 RG 1.2 w 365 524 m 379 524 l 379 510 l S',
            'BT /F2 13 Tf 0.16 0.38 0.68 rg 349 558 Td (a) Tj ET',
            'BT /F2 13 Tf 0.16 0.38 0.68 rg 438 494 Td (b) Tj ET',
            'BT /F2 13 Tf 0.82 0.28 0.28 rg 450 568 Td (c) Tj ET',
            // Bandeau d'invitation au crop
            '0.94 0.98 0.92 rg 58 464 496 28 re f',
            '0.35 0.62 0.32 RG 1 w [4 3] 0 d 58 464 496 28 re S [] 0 d',
            `BT /F2 11 Tf 0.18 0.45 0.16 rg 118 474 Td (${esc(thmHint)}) Tj ET`,

            // Encadre 2 : Identite d'Euler
            '0.94 0.96 0.99 rg 42 266 528 150 re f',
            '0.22 0.44 0.74 RG 1.6 w 42 266 528 150 re S',
            '0.22 0.44 0.74 rg 42 386 528 30 re f',
            `BT /F2 13.5 Tf 1 1 1 rg 58 396 Td (${esc(defTitle)}) Tj ET`,
            `BT /F1 12 Tf 0.12 0.14 0.18 rg 58 358 Td (${esc(defLine1)}) Tj ET`,
            `BT /F2 21 Tf 0.12 0.22 0.45 rg 178 306 Td (${esc(defFormula)}) Tj ET`,

            // Note en bas de page
            '0.96 0.96 0.97 rg 42 180 528 54 re f',
            '0.78 0.8 0.84 RG 1 w 42 180 528 54 re S',
            `BT /F1 10.5 Tf 0.28 0.32 0.38 rg 58 203 Td (${esc(tipLine)}) Tj ET`
        ].join('\n') + '\n';

        const objects = [
            '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
            '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
            '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>\nendobj\n',
            `4 0 obj\n<< /Length ${ops.length} >>\nstream\n${ops}endstream\nendobj\n`,
            '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
            '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
        ];

        let pdf = '%PDF-1.4\n';
        const offsets = [0];
        for (const obj of objects) {
            offsets.push(pdf.length);
            pdf += obj;
        }
        const xrefPos = pdf.length;
        pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
        for (let i = 1; i < offsets.length; i++) {
            pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
        }
        pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

        const bytes = new Uint8Array(pdf.length);
        for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
        const filename = isFr ? 'Exemple_Cours.pdf' : 'Sample_Lesson.pdf';
        return new File([bytes], filename, { type: 'application/pdf', lastModified: Date.now() });
    };

    // --- DOM du tour interactif ---
    const overlay = document.getElementById('tour-overlay');
    const dimTop = document.getElementById('tour-dim-top');
    const dimBottom = document.getElementById('tour-dim-bottom');
    const dimLeft = document.getElementById('tour-dim-left');
    const dimRight = document.getElementById('tour-dim-right');
    const ringEl = document.getElementById('tour-ring');
    const cropHintEl = document.getElementById('tour-crop-hint');
    const tooltipEl = document.getElementById('tour-tooltip');
    const arrowEl = document.getElementById('tour-arrow');
    const stepCounterEl = document.getElementById('tour-step-counter');
    const titleEl = document.getElementById('tour-title');
    const bodyEl = document.getElementById('tour-body');
    const actionWrapEl = document.getElementById('tour-extra-action');
    const dotsEl = document.getElementById('tour-dots');
    const btnPrev = document.getElementById('btn-tour-prev');
    const btnNext = document.getElementById('btn-tour-next');
    const btnSkip = document.getElementById('btn-tour-skip');
    const btnLang = document.getElementById('btn-tour-lang');

    const markTourSeen = () => {
        try { localStorage.setItem(TOUR_STORAGE_KEY, '1'); } catch {}
    };

    const isReturningVisitor = (() => {
        try {
            return Boolean(
                localStorage.getItem(TOUR_STORAGE_KEY) ||
                localStorage.getItem('anki_creator_mode') ||
                localStorage.getItem('anki_creator_stats_v1')
            );
        } catch {
            return true;
        }
    })();

    const clearAlsoHighlights = () => {
        prevAlsoHighlightEls.forEach((el) => el.classList.remove('tour-also-highlight'));
        prevAlsoHighlightEls = [];
    };

    const setConfigExpanded = (expand) => {
        const content = document.getElementById('config-content');
        const chevron = document.getElementById('config-chevron');
        if (!content) return;
        const currentlyCollapsed = content.classList.contains('hidden');
        if (savedConfigWasCollapsed === null) savedConfigWasCollapsed = currentlyCollapsed;
        content.classList.toggle('hidden', !expand);
        if (chevron) chevron.classList.toggle('rotate-180', expand);
    };

    const ensureSamplePdfLoaded = async () => {
        if (demoTabId && state.pdfTabs.some((tab) => tab.id === demoTabId)) {
            if (state.activePdfTabId !== demoTabId) {
                await AnkiApp.pdf?.switchToTab?.(demoTabId);
            }
            return;
        }
        // Si l'utilisateur a deja son propre PDF ouvert et qu'il lance manuellement le tutoriel, on ouvre quand meme le PDF d'exemple dans un onglet dedie
        const file = createSampleLessonPdfFile(i18n?.getLang?.() || 'en');
        const beforeIds = new Set(state.pdfTabs.map((tab) => tab.id));
        await AnkiApp.pdf?.openPdfFiles?.([file]);
        const newTab = state.pdfTabs.find((tab) => !beforeIds.has(tab.id));
        if (newTab) {
            demoTabId = newTab.id;
            newTab.isTourDemo = true;
        }
        // Laisse PDF.js finir le premier rendu du canvas
        await new Promise((r) => setTimeout(r, 220));
    };

    const getSampleTheoremRect = () => {
        const pageSlot = dom.zoomLayer?.querySelector('.pdf-page-wrapper');
        const containerRect = dom.pdfContainer?.getBoundingClientRect();
        if (!pageSlot || !containerRect) return containerRect;
        const pRect = pageSlot.getBoundingClientRect();
        // L'encadre du Theoreme de Pythagore occupe x: 6%..94%, y: 14%..44% de la page
        const left = Math.max(containerRect.left + 8, pRect.left + pRect.width * 0.055);
        const top = Math.max(containerRect.top + 8, pRect.top + pRect.height * 0.13);
        const right = Math.min(containerRect.right - 8, pRect.left + pRect.width * 0.945);
        const bottom = Math.min(containerRect.bottom - 8, pRect.top + pRect.height * 0.445);
        if (right - left < 80 || bottom - top < 60) return pRect;
        return {
            left,
            top,
            right,
            bottom,
            width: right - left,
            height: bottom - top
        };
    };

    const autoCropSampleTheoremIfNeeded = () => {
        if (state.captures.verso.length > 0 || state.captures.recto.length > 0) return;
        const pageCanvas = dom.zoomLayer?.querySelector('.pdf-page-wrapper canvas');
        let dataUrl = null;
        if (pageCanvas && pageCanvas.width > 40 && pageCanvas.height > 40) {
            const sx = Math.floor(pageCanvas.width * 0.06);
            const sy = Math.floor(pageCanvas.height * 0.135);
            const sw = Math.floor(pageCanvas.width * 0.88);
            const sh = Math.floor(pageCanvas.height * 0.305);
            const crop = document.createElement('canvas');
            crop.width = Math.max(1, sw);
            crop.height = Math.max(1, sh);
            const ctx = crop.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, crop.width, crop.height);
            ctx.drawImage(pageCanvas, sx, sy, sw, sh, 0, 0, crop.width, crop.height);
            dataUrl = utils.compressCanvasToDataUrl(crop);
            crop.width = 0;
            crop.height = 0;
        } else {
            // Repli vectoriel si le canvas PDF n'est pas encore peint
            const c = document.createElement('canvas');
            c.width = 560;
            c.height = 200;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fdf2f2';
            ctx.fillRect(0, 0, 560, 200);
            ctx.strokeStyle = '#d14747';
            ctx.lineWidth = 4;
            ctx.strokeRect(2, 2, 556, 196);
            ctx.fillStyle = '#d14747';
            ctx.fillRect(2, 2, 556, 40);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 20px sans-serif';
            ctx.fillText(i18n?.isEnglish?.() ? 'Pythagorean Theorem' : 'Théorème de Pythagore', 20, 29);
            ctx.fillStyle = '#1f2937';
            ctx.font = 'bold 34px serif';
            ctx.fillText('a² + b² = c²', 180, 128);
            dataUrl = utils.compressCanvasToDataUrl(c);
            c.width = 0;
            c.height = 0;
        }
        if (dataUrl) {
            const capObj = {
                id: `tour_cap_${Date.now()}`,
                dataUrl,
                originalDataUrl: dataUrl,
                annotations: []
            };
            state.captures.verso.push(capObj);
            AnkiApp.editor?.renderCaptures?.();
        }
    };

    const ensureDemoFrontText = () => {
        if (!dom.frontInput.value.trim()) {
            dom.frontInput.value = i18n?.isEnglish?.() ? 'Pythagorean Theorem?' : 'Théorème de Pythagore ?';
            utils.updateMathPreview('recto');
            demoAddedFrontText = true;
        }
    };

    const ensureDemoCardInQueue = async () => {
        if (state.exportQueue.length > prevQueueCount && demoCardIds.length > 0) return;
        if (state.exportQueue.length === 0) {
            autoCropSampleTheoremIfNeeded();
            ensureDemoFrontText();
            const beforeIds = new Set(state.exportQueue.map((c) => c.id));
            await AnkiApp.exporter?.addCurrentCard?.();
            state.exportQueue.forEach((c) => {
                if (!beforeIds.has(c.id)) demoCardIds.push(c.id);
            });
            demoAddedFrontText = false;
        }
    };

    const getUnionRect = (selectors) => {
        const rects = selectors
            .map((sel) => (typeof sel === 'string' ? document.querySelector(sel) : sel))
            .filter(Boolean)
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0);
        if (!rects.length) return null;
        const left = Math.min(...rects.map((r) => r.left));
        const top = Math.min(...rects.map((r) => r.top));
        const right = Math.max(...rects.map((r) => r.right));
        const bottom = Math.max(...rects.map((r) => r.bottom));
        return { left, top, right, bottom, width: right - left, height: bottom - top };
    };

    // --- Définition des 8 étapes interactives (mode .apkg) ---
    const STEPS = [
        {
            id: 'add-pdf',
            mobilePane: 'pdf',
            preferredSide: 'bottom',
            pad: 6,
            getRect: () => document.getElementById('btn-open-pdf')?.getBoundingClientRect(),
            titleKey: 'spot1Title',
            bodyKey: 'spot1Body',
            nextKey: 'spot1NextBtn'
        },
        {
            id: 'capture-target',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            alsoHighlight: ['#btn-target-recto'],
            onEnter: async () => {
                setConfigExpanded(false);
                await ensureSamplePdfLoaded();
                if (AnkiApp.mobile?.isMobileViewport?.()) {
                    AnkiApp.mobile.setMobilePane('card');
                }
                const el = document.getElementById('btn-target-verso');
                el?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
            },
            getRect: () => document.getElementById('btn-target-verso')?.getBoundingClientRect(),
            titleKey: 'spot2Title',
            bodyKey: 'spot2Body'
        },
        {
            id: 'crop-pdf',
            mobilePane: 'pdf',
            preferredSide: 'left',
            pad: 6,
            showCropHint: true,
            interactiveCrop: true,
            onEnter: async () => {
                await ensureSamplePdfLoaded();
                if (AnkiApp.mobile?.isMobileViewport?.()) {
                    AnkiApp.mobile.setMobilePane('pdf');
                    AnkiApp.pdf?.onPaneShown?.();
                }
                if (dom.pdfContainer) dom.pdfContainer.scrollTop = 0;
                prevCaptureCount = state.captures.recto.length + state.captures.verso.length;
                // S'assure que le mode texte n'est pas actif pour que l'utilisateur puisse dessiner directement
                if (state.pdfTextMode) document.getElementById('btn-pdf-text-mode')?.click();
            },
            getRect: () => getSampleTheoremRect(),
            titleKey: 'spot3Title',
            bodyKey: 'spot3Body'
        },
        {
            id: 'annotate-occlude',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            onEnter: async () => {
                autoCropSampleTheoremIfNeeded();
                if (AnkiApp.mobile?.isMobileViewport?.()) {
                    AnkiApp.mobile.setMobilePane('card');
                }
                const box = document.getElementById('verso-container');
                box?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
            },
            getRect: () => document.getElementById('verso-container')?.getBoundingClientRect(),
            titleKey: 'spot4Title',
            bodyKey: 'spot4Body',
            extraAction: () => {
                const cap = state.captures.verso[0] || state.captures.recto[0];
                const side = state.captures.verso[0] ? 'verso' : 'recto';
                if (!cap || !AnkiApp.annotator?.open) return null;
                return {
                    labelKey: 'spot4TryAnnotatorBtn',
                    onClick: () => {
                        pausedForAnnotator = true;
                        overlay?.classList.add('hidden');
                        AnkiApp.annotator.open(cap.id, side);
                    }
                };
            }
        },
        {
            id: 'quick-edit',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            onEnter: () => {
                const el = document.getElementById('btn-quick-edit');
                el?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
            },
            getRect: () => document.getElementById('btn-quick-edit')?.getBoundingClientRect(),
            titleKey: 'spot5Title',
            bodyKey: 'spot5Body'
        },
        {
            id: 'deck-path',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            onEnter: () => {
                setConfigExpanded(true);
                const el = document.getElementById('apkg-path-config-wrapper');
                el?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
            },
            getRect: () => document.getElementById('apkg-path-config-wrapper')?.getBoundingClientRect(),
            titleKey: 'spot6Title',
            bodyKey: 'spot6Body'
        },
        {
            id: 'add-batch',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            interactiveQueue: true,
            onEnter: () => {
                setConfigExpanded(false);
                autoCropSampleTheoremIfNeeded();
                ensureDemoFrontText();
                prevQueueCount = state.exportQueue.length;
            },
            getRect: () => getUnionRect(['#apkg-export-bar', '#btn-submit']),
            titleKey: 'spot7Title',
            bodyKey: 'spot7Body'
        },
        {
            id: 'export-apkg',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            onEnter: async () => {
                await ensureDemoCardInQueue();
            },
            getRect: () => document.getElementById('btn-open-export-modal')?.getBoundingClientRect(),
            titleKey: 'spot8Title',
            bodyKey: 'spot8Body'
        },
        {
            id: 'extras',
            mobilePane: 'card',
            preferredSide: 'bottom',
            pad: 6,
            alsoHighlight: ['#btn-open-apkg-paths'],
            onEnter: () => {
                const leftScroll = document.getElementById('left-panel-scroll');
                if (leftScroll) leftScroll.scrollTop = 0;
            },
            getRect: () => document.getElementById('btn-open-apkg-paths')?.getBoundingClientRect(),
            titleKey: 'spot9Title',
            bodyKey: 'spot9Body',
            isFinal: true
        }
    ];

    const positionSpotlight = () => {
        if (!active || pausedForAnnotator || !overlay || overlay.classList.contains('hidden')) return;
        const step = STEPS[currentStepIdx];
        if (!step) return;

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const raw = step.getRect?.();
        const pad = step.pad ?? 6;

        let hole;
        if (raw && raw.width > 0 && raw.height > 0) {
            const left = Math.max(0, Math.round(raw.left - pad));
            const top = Math.max(0, Math.round(raw.top - pad));
            const right = Math.min(vw, Math.round(raw.right + pad));
            const bottom = Math.min(vh, Math.round(raw.bottom + pad));
            hole = { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
        } else {
            hole = { left: vw / 2, top: vh / 2, right: vw / 2, bottom: vh / 2, width: 0, height: 0 };
        }

        // 4 panneaux d'assombrissement autour du trou (laisse l'element 100 % cliquable)
        if (dimTop) {
            dimTop.style.top = '0px';
            dimTop.style.left = '0px';
            dimTop.style.width = `${vw}px`;
            dimTop.style.height = `${hole.top}px`;
        }
        if (dimBottom) {
            dimBottom.style.top = `${hole.bottom}px`;
            dimBottom.style.left = '0px';
            dimBottom.style.width = `${vw}px`;
            dimBottom.style.height = `${Math.max(0, vh - hole.bottom)}px`;
        }
        if (dimLeft) {
            dimLeft.style.top = `${hole.top}px`;
            dimLeft.style.left = '0px';
            dimLeft.style.width = `${hole.left}px`;
            dimLeft.style.height = `${hole.height}px`;
        }
        if (dimRight) {
            dimRight.style.top = `${hole.top}px`;
            dimRight.style.left = `${hole.right}px`;
            dimRight.style.width = `${Math.max(0, vw - hole.right)}px`;
            dimRight.style.height = `${hole.height}px`;
        }

        if (ringEl) {
            ringEl.style.left = `${hole.left}px`;
            ringEl.style.top = `${hole.top}px`;
            ringEl.style.width = `${hole.width}px`;
            ringEl.style.height = `${hole.height}px`;
            ringEl.classList.toggle('hidden', hole.width === 0 || hole.height === 0);
        }

        if (cropHintEl) {
            const showHint = Boolean(step.showCropHint && hole.width > 120 && hole.height > 80);
            cropHintEl.classList.toggle('hidden', !showHint);
            if (showHint) {
                cropHintEl.style.left = `${hole.left + 12}px`;
                cropHintEl.style.top = `${hole.top + 12}px`;
                cropHintEl.style.width = `${Math.max(60, hole.width - 24)}px`;
                cropHintEl.style.height = `${Math.max(40, hole.height - 24)}px`;
            }
        }

        // Placement intelligent de la bulle + fleche directionnelle
        if (!tooltipEl || !arrowEl) return;
        const margin = 12;
        const gap = 16;
        const tipW = tooltipEl.offsetWidth || Math.min(340, vw - 24);
        const tipH = tooltipEl.offsetHeight || 200;

        const spaceRight = vw - hole.right - gap - margin;
        const spaceLeft = hole.left - gap - margin;
        const spaceBottom = vh - hole.bottom - gap - margin;
        const spaceTop = hole.top - gap - margin;

        const candidates = [];
        if (step.preferredSide) candidates.push(step.preferredSide);
        ['right', 'left', 'bottom', 'top'].forEach((s) => {
            if (!candidates.includes(s)) candidates.push(s);
        });

        let side = candidates.find((s) => {
            if (s === 'right') return spaceRight >= tipW;
            if (s === 'left') return spaceLeft >= tipW;
            if (s === 'bottom') return spaceBottom >= tipH;
            if (s === 'top') return spaceTop >= tipH;
            return false;
        });

        if (!side) {
            const scores = [
                { s: 'bottom', v: spaceBottom },
                { s: 'top', v: spaceTop },
                { s: 'right', v: spaceRight },
                { s: 'left', v: spaceLeft }
            ].sort((a, b) => b.v - a.v);
            side = scores[0].s;
        }

        const targetCx = hole.left + hole.width / 2;
        const targetCy = hole.top + hole.height / 2;
        let tipLeft = margin;
        let tipTop = margin;

        if (side === 'right') {
            tipLeft = Math.min(vw - tipW - margin, hole.right + gap);
            tipTop = Math.max(margin, Math.min(vh - tipH - margin, targetCy - tipH / 2));
        } else if (side === 'left') {
            tipLeft = Math.max(margin, hole.left - gap - tipW);
            tipTop = Math.max(margin, Math.min(vh - tipH - margin, targetCy - tipH / 2));
        } else if (side === 'bottom') {
            tipLeft = Math.max(margin, Math.min(vw - tipW - margin, targetCx - tipW / 2));
            tipTop = Math.min(vh - tipH - margin, hole.bottom + gap);
        } else {
            tipLeft = Math.max(margin, Math.min(vw - tipW - margin, targetCx - tipW / 2));
            tipTop = Math.max(margin, hole.top - gap - tipH);
        }

        tooltipEl.style.left = `${Math.round(tipLeft)}px`;
        tooltipEl.style.top = `${Math.round(tipTop)}px`;

        // Orientation & ancrage precis de la fleche vers le centre de la cible
        arrowEl.dataset.side = side;
        arrowEl.style.left = '';
        arrowEl.style.top = '';
        arrowEl.style.right = '';
        arrowEl.style.bottom = '';
        if (side === 'right') {
            arrowEl.style.left = '-8px';
            arrowEl.style.top = `${Math.round(Math.max(18, Math.min(tipH - 26, targetCy - tipTop - 7)))}px`;
        } else if (side === 'left') {
            arrowEl.style.right = '-8px';
            arrowEl.style.top = `${Math.round(Math.max(18, Math.min(tipH - 26, targetCy - tipTop - 7)))}px`;
        } else if (side === 'bottom') {
            arrowEl.style.top = '-8px';
            arrowEl.style.left = `${Math.round(Math.max(18, Math.min(tipW - 26, targetCx - tipLeft - 7)))}px`;
        } else {
            arrowEl.style.bottom = '-8px';
            arrowEl.style.left = `${Math.round(Math.max(18, Math.min(tipW - 26, targetCx - tipLeft - 7)))}px`;
        }
    };

    const schedulePosition = () => {
        if (!active || pausedForAnnotator) return;
        if (positionRaf) cancelAnimationFrame(positionRaf);
        positionRaf = requestAnimationFrame(() => {
            positionRaf = 0;
            positionSpotlight();
        });
    };

    const renderStep = async (idx) => {
        clearInterval(captureWatchInterval);
        clearAlsoHighlights();

        currentStepIdx = Math.max(0, Math.min(STEPS.length - 1, idx));
        const step = STEPS[currentStepIdx];

        if (step.mobilePane && AnkiApp.mobile?.isMobileViewport?.()) {
            AnkiApp.mobile.setMobilePane(step.mobilePane);
        }

        if (typeof step.onEnter === 'function') {
            await step.onEnter();
        }
        if (!active) return;

        if (Array.isArray(step.alsoHighlight)) {
            step.alsoHighlight.forEach((sel) => {
                const el = document.querySelector(sel);
                if (el) {
                    el.classList.add('tour-also-highlight');
                    prevAlsoHighlightEls.push(el);
                }
            });
        }

        if (stepCounterEl) stepCounterEl.textContent = `${currentStepIdx + 1} / ${STEPS.length}`;
        if (btnLang) btnLang.textContent = (i18n?.getLang?.() || 'fr').toUpperCase();
        if (titleEl) titleEl.textContent = t(step.titleKey);
        if (bodyEl) bodyEl.innerHTML = t(step.bodyKey);

        if (actionWrapEl) {
            actionWrapEl.innerHTML = '';
            const extra = typeof step.extraAction === 'function' ? step.extraAction() : null;
            if (extra) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btn-tour-extra-action';
                btn.className = 'prefix-btn text-[11px] font-bold px-2.5 py-1.5 w-full justify-center inline-flex items-center gap-1.5';
                btn.textContent = t(extra.labelKey);
                btn.addEventListener('click', extra.onClick);
                actionWrapEl.appendChild(btn);
                actionWrapEl.classList.remove('hidden');
            } else {
                actionWrapEl.classList.add('hidden');
            }
        }

        if (btnPrev) {
            const hidePrev = currentStepIdx === 0;
            btnPrev.hidden = hidePrev;
            btnPrev.classList.toggle('hidden', hidePrev);
        }
        if (btnNext) {
            const nextLabel = step.isFinal
                ? t('tourFinishBtn')
                : (step.nextKey ? t(step.nextKey) : t('tourNextBtn'));
            btnNext.textContent = nextLabel;
        }

        if (dotsEl) {
            dotsEl.innerHTML = '';
            STEPS.forEach((_, i) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = `onboarding-dot${i === currentStepIdx ? ' is-active' : ''}`;
                dot.setAttribute('role', 'tab');
                dot.setAttribute('aria-selected', i === currentStepIdx ? 'true' : 'false');
                dot.setAttribute('aria-label', `${i + 1} / ${STEPS.length}`);
                dot.addEventListener('click', () => renderStep(i));
                dotsEl.appendChild(dot);
            });
        }

        overlay?.classList.remove('hidden');
        // Double rAF pour mesurer apres mise en page & reflow des textes
        requestAnimationFrame(() => {
            positionSpotlight();
            setTimeout(positionSpotlight, 80);
        });

        // Surveillance interactive : si l'utilisateur capture ou ajoute au lot pendant l'etape, on avance automatiquement
        if (step.interactiveCrop) {
            captureWatchInterval = setInterval(() => {
                if (!active || pausedForAnnotator) return;
                const nowCount = state.captures.recto.length + state.captures.verso.length;
                if (nowCount > prevCaptureCount) {
                    clearInterval(captureWatchInterval);
                    utils.showMessage(t('spotCropNiceMsg'));
                    setTimeout(() => {
                        if (active && currentStepIdx === idx) renderStep(idx + 1);
                    }, 450);
                }
            }, 250);
        } else if (step.interactiveQueue) {
            captureWatchInterval = setInterval(() => {
                if (!active || pausedForAnnotator) return;
                if (state.exportQueue.length > prevQueueCount) {
                    const last = state.exportQueue[state.exportQueue.length - 1];
                    if (last && !demoCardIds.includes(last.id)) demoCardIds.push(last.id);
                    clearInterval(captureWatchInterval);
                    setTimeout(() => {
                        if (active && currentStepIdx === idx) renderStep(idx + 1);
                    }, 450);
                }
            }, 250);
        }
    };

    const cleanupDemoArtifacts = async () => {
        // Retire les cartes demo ajoutees au lot pendant le tutoriel et restaure le compteur du jour
        const removedDemoCards = demoCardIds.length;
        for (const cardId of demoCardIds) {
            try { await AnkiApp.exporter?.removeCardById?.(cardId); } catch {}
        }
        if (removedDemoCards > 0) {
            AnkiApp.stats?.increment?.(-removedDemoCards);
        }
        demoCardIds = [];

        // Retire les captures ajoutees pendant le tutoriel (sans toucher aux captures pre-existantes)
        const hadNewRecto = state.captures.recto.some((c) => !preExistingCaptureIds.has(c.id));
        const hadNewVerso = state.captures.verso.some((c) => !preExistingCaptureIds.has(c.id));
        if (hadNewRecto || hadNewVerso) {
            state.captures.recto = state.captures.recto.filter((c) => preExistingCaptureIds.has(c.id));
            state.captures.verso = state.captures.verso.filter((c) => preExistingCaptureIds.has(c.id));
            AnkiApp.editor?.renderCaptures?.();
        }

        if (demoAddedFrontText) {
            dom.frontInput.value = '';
            utils.updateMathPreview('recto');
            demoAddedFrontText = false;
        }

        // Ferme l'onglet PDF d'exemple si present
        if (demoTabId && state.pdfTabs.some((tab) => tab.id === demoTabId)) {
            try { await AnkiApp.pdf?.closeTab?.(demoTabId); } catch {}
        }
        demoTabId = null;

        if (savedConfigWasCollapsed !== null) {
            setConfigExpanded(!savedConfigWasCollapsed);
            savedConfigWasCollapsed = null;
        }
    };

    const stop = async () => {
        if (!active) return;
        active = false;
        pausedForAnnotator = false;
        clearInterval(captureWatchInterval);
        clearAlsoHighlights();
        markTourSeen();
        overlay?.classList.add('hidden');
        await cleanupDemoArtifacts();
    };

    const start = async (startIdx = 0) => {
        if (!overlay) return;
        // Le tutoriel interactif presente le mode .apkg
        if (state.appMode !== 'apkg') {
            AnkiApp.exporter?.setMode?.('apkg');
        }
        active = true;
        pausedForAnnotator = false;
        demoCardIds = [];
        preExistingCaptureIds = new Set([
            ...state.captures.recto.map((c) => c.id),
            ...state.captures.verso.map((c) => c.id)
        ]);
        demoAddedFrontText = false;
        savedConfigWasCollapsed = null;
        await renderStep(startIdx);
    };

    // Reprend le tutoriel quand l'utilisateur ferme l'annotateur apres avoir clique "Essayer l'annotateur"
    const annotatorModal = document.getElementById('annotate-modal');
    if (annotatorModal && 'MutationObserver' in window) {
        new MutationObserver(() => {
            if (active && pausedForAnnotator && annotatorModal.classList.contains('hidden')) {
                pausedForAnnotator = false;
                overlay?.classList.remove('hidden');
                renderStep(Math.min(STEPS.length - 1, currentStepIdx + 1));
            }
        }).observe(annotatorModal, { attributes: true, attributeFilter: ['class'] });
    }

    btnPrev?.addEventListener('click', () => {
        if (active && currentStepIdx > 0) renderStep(currentStepIdx - 1);
    });
    btnNext?.addEventListener('click', () => {
        if (!active) return;
        if (currentStepIdx < STEPS.length - 1) renderStep(currentStepIdx + 1);
        else stop();
    });
    btnSkip?.addEventListener('click', () => stop());
    btnLang?.addEventListener('click', () => {
        if (!i18n) return;
        i18n.setLang(i18n.getLang() === 'en' ? 'fr' : 'en');
    });

    document.getElementById('btn-replay-tour')?.addEventListener('click', () => {
        document.getElementById('tutorial-modal')?.classList.add('hidden');
        start(0);
    });

    window.addEventListener('resize', schedulePosition, { passive: true });
    document.getElementById('left-panel-scroll')?.addEventListener('scroll', schedulePosition, { passive: true });
    dom.pdfContainer?.addEventListener('scroll', schedulePosition, { passive: true });

    window.addEventListener('keydown', (e) => {
        if (!active || pausedForAnnotator) return;
        const tag = document.activeElement?.tagName;
        if (e.key === 'Escape') {
            e.preventDefault();
            stop();
        } else if (e.key === 'ArrowRight' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
            e.preventDefault();
            if (currentStepIdx < STEPS.length - 1) renderStep(currentStepIdx + 1);
        } else if (e.key === 'ArrowLeft' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
            e.preventDefault();
            if (currentStepIdx > 0) renderStep(currentStepIdx - 1);
        }
    });

    window.addEventListener('anki-lang-changed', () => {
        if (active && !pausedForAnnotator) renderStep(currentStepIdx);
    });

    AnkiApp.tour = {
        start,
        stop,
        isActive: () => active,
        isReturningVisitor: () => isReturningVisitor,
        markSeen: markTourSeen
    };
})();
