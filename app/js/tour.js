(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    const TOUR_STORAGE_KEY = 'anki_creator_tour_seen_v1';

    let active = false;
    let viewMode = 'part1'; // 'part1' | 'hub' | 'topic'
    let activeTopicId = null;
    let visitedTopics = new Set();
    let pausedForModalId = null;
    let currentStepIdx = 0;

    let demoTabId = null;
    let demoCardIds = []; // [{ id, countInStats }]
    let demoCaptureIds = new Set();
    let demoAddedFrontText = false;
    let demoFrontTextValue = null;
    let prevAlsoHighlightEls = [];
    let positionRaf = 0;
    let captureWatchInterval = 0;

    let savedAppMode = null;
    let savedConfigWasCollapsed = null;
    let savedMathWasCollapsed = null;
    let savedTextModeWasOn = null;
    let savedTouchMode = null;
    let savedQuickEditMode = null;
    let savedPdfScale = null;
    let currentAllowedRects = [];
    let prevCaptureCount = 0;
    let prevQueueCount = 0;

    // --- Générateur léger de PDF d'exemple (100 % local, zéro fichier externe) ---
    const createSampleLessonPdfFile = (lang = 'en') => {
        const isFr = lang === 'fr';
        const esc = (s) => {
            let out = '';
            const str = String(s);
            for (let i = 0; i < str.length; i++) {
                const ch = str[i];
                const code = ch.charCodeAt(0);
                if (ch === '\\') out += '\\\\';
                else if (ch === '(') out += '\\(';
                else if (ch === ')') out += '\\)';
                else if (code >= 0x80 && code <= 0xff) out += '\\' + code.toString(8).padStart(3, '0');
                else out += ch;
            }
            return out;
        };

        const title = isFr ? 'Exemple de cours - Tutoriel AnkiCreator' : 'Sample Lesson - AnkiCreator Tour';
        const subtitle = isFr ? 'Utilise cette page pour tester la capture et l\'occultation' : 'Use this sample page to try cropping & image occlusion';
        const thmTitle = isFr ? 'Théorème de Pythagore' : 'Pythagorean Theorem';
        const thmLine1 = isFr ? 'Dans un triangle rectangle d\'hypoténuse c :' : 'In any right triangle with hypotenuse c:';
        const thmFormula = 'a² + b² = c²';
        const thmHint = isFr ? '[ Trace un cadre ici pour t\'entraîner à capturer ! ]' : '[ Drag a rectangle here to practice cropping! ]';
        const defTitle = isFr ? 'Identité d\'Euler' : 'Euler\'s Identity';
        const defLine1 = isFr ? 'Relie les 5 constantes fondamentales des mathématiques :' : 'Connects the 5 fundamental constants of mathematics:';
        const tipLine = isFr
            ? 'Astuce : avec de vrais PDF numériques, active le bouton Texte en haut pour surligner.'
            : 'Tip: on digital PDFs, toggle Text at the top to highlight and send text in 1 click.';

        const ops = [
            '1 1 1 rg 0 0 612 792 re f',
            '0.12 0.16 0.22 rg 42 708 528 52 re f',
            `BT /F2 17 Tf 0.96 0.98 1 rg 60 735 Td (${esc(title)}) Tj ET`,
            `BT /F1 10.5 Tf 0.75 0.84 0.92 rg 60 718 Td (${esc(subtitle)}) Tj ET`,

            // Encadré 1 : Théorème de Pythagore
            '0.99 0.95 0.95 rg 42 448 528 232 re f',
            '0.82 0.28 0.28 RG 2 w 42 448 528 232 re S',
            '0.82 0.28 0.28 rg 42 648 528 32 re f',
            `BT /F2 14 Tf 1 1 1 rg 58 659 Td (${esc(thmTitle)}) Tj ET`,
            `BT /F1 12.5 Tf 0.12 0.14 0.18 rg 58 618 Td (${esc(thmLine1)}) Tj ET`,
            '1 1 1 rg 58 548 250 52 re f',
            '0.85 0.72 0.72 RG 1 w 58 548 250 52 re S',
            `BT /F2 22 Tf 0.1 0.12 0.16 rg 92 567 Td (${esc(thmFormula)}) Tj ET`,
            '0.16 0.38 0.68 RG 2.2 w 365 512 m 520 512 l 365 612 l h S',
            '0.16 0.38 0.68 RG 1.2 w 365 526 m 379 526 l 379 512 l S',
            'BT /F2 13 Tf 0.16 0.38 0.68 rg 349 558 Td (a) Tj ET',
            'BT /F2 13 Tf 0.16 0.38 0.68 rg 438 498 Td (b) Tj ET',
            'BT /F2 13 Tf 0.82 0.28 0.28 rg 450 568 Td (c) Tj ET',
            '0.94 0.98 0.92 rg 58 464 496 28 re f',
            '0.35 0.62 0.32 RG 1 w [4 3] 0 d 58 464 496 28 re S [] 0 d',
            `BT /F2 11 Tf 0.18 0.45 0.16 rg 118 474 Td (${esc(thmHint)}) Tj ET`,

            // Encadré 2 : Identité d'Euler
            '0.94 0.96 0.99 rg 42 266 528 150 re f',
            '0.22 0.44 0.74 RG 1.6 w 42 266 528 150 re S',
            '0.22 0.44 0.74 rg 42 386 528 30 re f',
            `BT /F2 13.5 Tf 1 1 1 rg 58 396 Td (${esc(defTitle)}) Tj ET`,
            `BT /F1 12 Tf 0.12 0.14 0.18 rg 58 358 Td (${esc(defLine1)}) Tj ET`,
            'BT /F2 22 Tf 0.12 0.22 0.45 rg 242 308 Td (e) Tj 9.5 Ts /F2 13 Tf (i) Tj /F3 13 Tf (p) Tj 0 Ts /F2 22 Tf ( + 1 = 0) Tj ET',

            // Note en bas de page
            '0.96 0.96 0.97 rg 42 180 528 54 re f',
            '0.78 0.8 0.84 RG 1 w 42 180 528 54 re S',
            `BT /F1 10.5 Tf 0.28 0.32 0.38 rg 58 203 Td (${esc(tipLine)}) Tj ET`
        ].join('\n') + '\n';

        const objects = [
            '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
            '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
            '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >>\nendobj\n',
            `4 0 obj\n<< /Length ${ops.length} >>\nstream\n${ops}endstream\nendobj\n`,
            '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
            '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
            '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>\nendobj\n'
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

    // --- DOM ---
    const overlay = document.getElementById('tour-overlay');
    const maskHolesEl = document.getElementById('tour-mask-holes');
    const ringEl = document.getElementById('tour-ring');
    const calloutRingsEl = document.getElementById('tour-callout-rings');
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
    const btnLangFr = document.getElementById('btn-tour-lang-fr');
    const btnLangEn = document.getElementById('btn-tour-lang-en');

    // DOM Partie 2 Hub
    const hubEl = document.getElementById('tour-hub');
    const hubListEl = document.getElementById('tour-hub-list');
    const btnHubLangFr = document.getElementById('btn-tour-hub-lang-fr');
    const btnHubLangEn = document.getElementById('btn-tour-hub-lang-en');
    const btnHubClose = document.getElementById('btn-tour-hub-close');
    const btnHubBack = document.getElementById('btn-tour-hub-back');
    const btnHubFinish = document.getElementById('btn-tour-hub-finish');

    const isTouchDevice = () => {
        if (document.documentElement.classList.contains('is-touch') || document.documentElement.classList.contains('is-ipad')) {
            return true;
        }
        try {
            return Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) || (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
        } catch {
            return false;
        }
    };

    const syncTourLangButtons = () => {
        const isEn = (i18n?.getLang?.() || 'fr') === 'en';
        [[btnLangFr, btnLangEn], [btnHubLangFr, btnHubLangEn]].forEach(([frBtn, enBtn]) => {
            if (frBtn) {
                frBtn.classList.toggle('is-active', !isEn);
                frBtn.setAttribute('aria-pressed', !isEn ? 'true' : 'false');
            }
            if (enBtn) {
                enBtn.classList.toggle('is-active', isEn);
                enBtn.setAttribute('aria-pressed', isEn ? 'true' : 'false');
            }
        });
    };

    const markTourSeen = () => {
        try { localStorage.setItem(TOUR_STORAGE_KEY, '1'); } catch {}
    };

    const isReturningVisitor = (() => {
        try {
            return Boolean(
                localStorage.getItem(TOUR_STORAGE_KEY) ||
                localStorage.getItem('anki_creator_mode') ||
                localStorage.getItem('anki_daily_stats_v1')
            );
        } catch {
            return true;
        }
    })();

    const clearAlsoHighlights = () => {
        prevAlsoHighlightEls.forEach((el) => el.classList.remove('tour-also-highlight'));
        prevAlsoHighlightEls = [];
        if (calloutRingsEl) calloutRingsEl.innerHTML = '';
    };

    const renderCalloutRings = (step) => {
        const rects = [];
        if (!calloutRingsEl) return rects;
        calloutRingsEl.innerHTML = '';
        if (!Array.isArray(step?.callouts) || step.callouts.length === 0) return rects;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        step.callouts.forEach((c) => {
            const target = document.querySelector(c.selector);
            if (!target) return;
            const r = target.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return;
            const pad = c.pad ?? 4;
            const left = Math.max(2, Math.round(r.left - pad));
            const top = Math.max(2, Math.round(r.top - pad));
            const width = Math.min(vw - left - 2, Math.round(r.width + pad * 2));
            const height = Math.min(vh - top - 2, Math.round(r.height + pad * 2));

            rects.push({ left, top, right: left + width, bottom: top + height, width, height, rx: 8 });

            const ring = document.createElement('div');
            ring.className = `tour-callout-ring tour-callout-${c.color || 'c1'}`;
            ring.style.left = `${left}px`;
            ring.style.top = `${top}px`;
            ring.style.width = `${width}px`;
            ring.style.height = `${height}px`;

            if (c.labelKey) {
                const tag = document.createElement('span');
                tag.className = 'tour-callout-tag';
                tag.textContent = t(c.labelKey);
                const placeAbove = c.tagPos === 'top' || (c.tagPos !== 'bottom' && top + height + 26 > vh);
                if (placeAbove) tag.style.bottom = `${height + 4}px`;
                else tag.style.top = `${height + 4}px`;

                if (c.tagAlign === 'left') {
                    tag.style.right = '0px';
                } else if (c.tagAlign === 'right') {
                    tag.style.left = '0px';
                } else {
                    tag.style.left = '50%';
                    tag.style.transform = 'translateX(-50%)';
                }
                ring.appendChild(tag);
            }
            calloutRingsEl.appendChild(ring);
        });
        return rects;
    };

    const renderSvgMaskHoles = (rects) => {
        if (!maskHolesEl) return;
        const SVG_NS = 'http://www.w3.org/2000/svg';
        maskHolesEl.replaceChildren();
        rects.forEach((r) => {
            if (!r || r.width <= 0 || r.height <= 0) return;
            const rect = document.createElementNS(SVG_NS, 'rect');
            rect.setAttribute('x', String(r.left));
            rect.setAttribute('y', String(r.top));
            rect.setAttribute('width', String(r.width));
            rect.setAttribute('height', String(r.height));
            rect.setAttribute('rx', String(r.rx ?? 10));
            rect.setAttribute('ry', String(r.rx ?? 10));
            rect.setAttribute('fill', 'black');
            maskHolesEl.appendChild(rect);
        });
    };

    const setConfigExpanded = (expand) => {
        const content = document.getElementById('config-content');
        const chevron = document.getElementById('config-chevron');
        if (!content) return;
        const currentlyCollapsed = content.classList.contains('hidden');
        if (savedConfigWasCollapsed === null) savedConfigWasCollapsed = currentlyCollapsed;
        content.classList.toggle('hidden', !expand);
        content.classList.toggle('flex', Boolean(expand));
        if (chevron) chevron.classList.toggle('rotate-180', Boolean(expand));
        document.getElementById('btn-toggle-config')?.setAttribute('aria-expanded', String(Boolean(expand)));
    };

    const setMathExpanded = (expand) => {
        const content = document.getElementById('math-content');
        const chevron = document.getElementById('math-chevron');
        if (!content) return;
        const currentlyCollapsed = content.classList.contains('hidden');
        if (savedMathWasCollapsed === null) savedMathWasCollapsed = currentlyCollapsed;
        content.classList.toggle('hidden', !expand);
        content.classList.toggle('flex', expand);
        if (chevron) chevron.classList.toggle('rotate-180', expand);
        document.getElementById('btn-toggle-math')?.setAttribute('aria-expanded', expand ? 'true' : 'false');
    };

    const setTextModeDemo = (enable) => {
        if (savedTextModeWasOn === null) savedTextModeWasOn = Boolean(state.pdfTextMode);
        if (Boolean(state.pdfTextMode) !== Boolean(enable)) {
            AnkiApp.pdf?.setPdfTextMode?.(Boolean(enable), false);
        }
    };

    const computeSampleFitScale = () => {
        const containerW = dom.pdfContainer?.clientWidth || 0;
        const containerH = dom.pdfContainer?.clientHeight || 0;
        const isMobile = AnkiApp.mobile?.isMobileViewport?.() || window.innerWidth < 768;
        const effW = containerW > 80 ? containerW : (isMobile ? window.innerWidth : Math.max(300, window.innerWidth - 370));
        const effH = containerH > 120 ? containerH : Math.max(400, window.innerHeight - 60);
        const padX = isMobile ? 28 : 56;
        const padY = 40;
        const fitW = Math.max(220, effW - padX) / 612;
        const fitH = Math.max(280, effH - padY) / 792;
        // Adapte parfaitement la largeur (split-screen, iPad, mobile) sans dépasser 115 % sur grand écran
        return Math.max(0.42, Math.min(1.15, fitW, fitH * 1.25));
    };

    const fitSamplePdfToViewport = () => {
        if (!demoTabId || state.activePdfTabId !== demoTabId) return;
        if (!dom.pdfContainer || dom.pdfContainer.clientWidth < 80) return;
        const target = computeSampleFitScale();
        if (Math.abs((state.currentScale || 1.2) - target) > 0.03) {
            AnkiApp.pdf?.applyZoom?.(target);
        }
        if (dom.pdfContainer) {
            dom.pdfContainer.scrollLeft = 0;
        }
    };

    const ensureSamplePdfLoaded = async () => {
        const existing = state.pdfTabs.find((tab) => (
            (demoTabId && tab.id === demoTabId) ||
            tab.isTourDemo ||
            tab.name === 'Exemple_Cours.pdf' ||
            tab.name === 'Sample_Lesson.pdf'
        ));
        if (existing) {
            demoTabId = existing.id;
            existing.isTourDemo = true;
            if (state.activePdfTabId !== existing.id) {
                await AnkiApp.pdf?.switchToTab?.(existing.id);
            }
            fitSamplePdfToViewport();
            return;
        }
        if (savedPdfScale === null) savedPdfScale = state.currentScale || 1.2;
        const initialFit = computeSampleFitScale();
        state.currentScale = initialFit;

        const file = createSampleLessonPdfFile(i18n?.getLang?.() || 'en');
        const beforeIds = new Set(state.pdfTabs.map((tab) => tab.id));
        await AnkiApp.pdf?.openPdfFiles?.([file]);
        const newTab = state.pdfTabs.find((tab) => !beforeIds.has(tab.id));
        if (newTab) {
            demoTabId = newTab.id;
            newTab.isTourDemo = true;
            newTab.currentScale = initialFit;
        }
        await new Promise((r) => setTimeout(r, 220));
        fitSamplePdfToViewport();
    };

    const getSampleTheoremRect = () => {
        const pageSlot = dom.zoomLayer?.querySelector('.pdf-page-wrapper');
        const containerRect = dom.pdfContainer?.getBoundingClientRect();
        if (!pageSlot || !containerRect) return containerRect;
        const pRect = pageSlot.getBoundingClientRect();
        const left = Math.max(containerRect.left + 8, pRect.left + pRect.width * 0.055);
        const top = Math.max(containerRect.top + 8, pRect.top + pRect.height * 0.13);
        const right = Math.min(containerRect.right - 8, pRect.left + pRect.width * 0.945);
        const bottom = Math.min(containerRect.bottom - 8, pRect.top + pRect.height * 0.445);
        if (right - left < 80 || bottom - top < 60) return pRect;
        return { left, top, right, bottom, width: right - left, height: bottom - top };
    };

    const hasRealUserDraft = () => {
        if (state.editingCardId) return true;
        if ((dom.backInput?.value || '').trim().length > 0) return true;
        const frontVal = dom.frontInput?.value || '';
        if (frontVal.trim().length > 0 && !(demoAddedFrontText && frontVal === demoFrontTextValue)) {
            return true;
        }
        if ((state.activeTags || []).length > 0) return true;
        const hasNonDemoCapture = [
            ...(state.captures.recto || []),
            ...(state.captures.verso || [])
        ].some((c) => !demoCaptureIds.has(c.id));
        return hasNonDemoCapture;
    };

    const autoCropSampleTheoremIfNeeded = () => {
        if (hasRealUserDraft()) return;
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
            const capId = `tour_cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            demoCaptureIds.add(capId);
            state.captures.verso.push({
                id: capId,
                dataUrl,
                originalDataUrl: dataUrl,
                annotations: []
            });
            AnkiApp.editor?.renderCaptures?.();
        }
    };

    const setDemoFrontText = (text) => {
        if (hasRealUserDraft()) return;
        const cur = dom.frontInput.value;
        if (!cur.trim() || (demoAddedFrontText && cur === demoFrontTextValue)) {
            dom.frontInput.value = text;
            utils.updateMathPreview('recto');
            demoAddedFrontText = true;
            demoFrontTextValue = text;
        }
    };

    const ensureDemoCardInQueue = async () => {
        if (state.exportQueue.length > prevQueueCount && demoCardIds.length > 0) return;
        if (state.exportQueue.length === 0) {
            const demoFront = i18n?.isEnglish?.() ? 'Pythagorean Theorem?' : 'Théorème de Pythagore ?';
            const demoCardId = await AnkiApp.exporter?.addSyntheticDemoCard?.({
                rectoText: demoFront,
                versoText: 'a² + b² = c²'
            });
            if (demoCardId && !demoCardIds.some((d) => d.id === demoCardId)) {
                demoCardIds.push({ id: demoCardId, countInStats: false });
            }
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

    // --- PARTIE 1 : Les 5 étapes essentielles (.apkg) ---
    const PART1_STEPS = [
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
            id: 'crop-pdf',
            mobilePane: 'pdf',
            preferredSide: 'left',
            pad: 6,
            showCropHint: true,
            interactiveCrop: true,
            get callouts() {
                const list = [];
                if (!AnkiApp.mobile?.isMobileViewport?.()) {
                    list.push(
                        { selector: '#btn-target-recto', color: 'c2', labelKey: 'spotCalloutFront', tagPos: 'bottom' },
                        { selector: '#btn-target-verso', color: 'c1', labelKey: 'spotCalloutBack', tagPos: 'bottom' }
                    );
                }
                if (isTouchDevice()) {
                    list.push({ selector: '#btn-touch-mode', color: 'c1', labelKey: 'spotCalloutCapture', tagPos: 'bottom', tagAlign: 'right' });
                }
                return list;
            },
            onEnter: async () => {
                setConfigExpanded(false);
                setMathExpanded(false);
                await ensureSamplePdfLoaded();
                if (AnkiApp.mobile?.isMobileViewport?.()) {
                    AnkiApp.mobile.setMobilePane('pdf');
                    AnkiApp.pdf?.onPaneShown?.();
                }
                if (dom.pdfContainer) dom.pdfContainer.scrollTop = 0;
                prevCaptureCount = state.captures.recto.length + state.captures.verso.length;
                if (state.pdfTextMode) setTextModeDemo(false);
            },
            getRect: () => getSampleTheoremRect(),
            titleKey: 'spot2CropTitle',
            getBodyKey: () => {
                if (AnkiApp.mobile?.isMobileViewport?.()) return 'spot2CropBodyMobile';
                return isTouchDevice() ? 'spot2CropBodyTouch' : 'spot2CropBodyDesktop';
            }
        },
        {
            id: 'annotate-occlude',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            onEnter: async () => {
                autoCropSampleTheoremIfNeeded();
                if (AnkiApp.mobile?.isMobileViewport?.()) AnkiApp.mobile.setMobilePane('card');
                const targetId = (state.captures.verso.length === 0 && state.captures.recto.length > 0)
                    ? 'recto-container'
                    : 'verso-container';
                document.getElementById(targetId)?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
            },
            getRect: () => {
                const targetId = (state.captures.verso.length === 0 && state.captures.recto.length > 0)
                    ? 'recto-container'
                    : 'verso-container';
                return document.getElementById(targetId)?.getBoundingClientRect();
            },
            titleKey: 'spot3AnnTitle',
            bodyKey: 'spot4Body',
            extraAction: () => {
                const cap = state.captures.verso[0] || state.captures.recto[0];
                const side = state.captures.verso[0] ? 'verso' : 'recto';
                if (!cap || !AnkiApp.annotator?.open) return null;
                return {
                    labelKey: 'spot4TryAnnotatorBtn',
                    onClick: () => {
                        pausedForModalId = 'annotate-modal';
                        overlay?.classList.add('hidden');
                        AnkiApp.annotator.open(cap.id, side);
                    }
                };
            }
        },
        {
            id: 'add-batch',
            mobilePane: 'card',
            preferredSide: 'right',
            pad: 6,
            interactiveQueue: true,
            callouts: [
                { selector: '#btn-undo', color: 'c2', pad: 3 }
            ],
            onEnter: () => {
                setConfigExpanded(false);
                autoCropSampleTheoremIfNeeded();
                setDemoFrontText(i18n?.isEnglish?.() ? 'Pythagorean Theorem?' : 'Théorème de Pythagore ?');
                prevQueueCount = state.exportQueue.length;
            },
            getRect: () => getUnionRect(['#apkg-export-bar', '#btn-submit']),
            titleKey: 'spot4BatchTitle',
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
            titleKey: 'spot5ExportTitle',
            bodyKey: 'spot8Body',
            nextKey: 'tourMoreBtn',
            opensHubOnNext: true
        }
    ];

    // --- PARTIE 2 : Mini-tutoriels à la carte (clairs AVANT même de cliquer) ---
    const TOPICS = [
        {
            id: 'quick-edit',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536M4 20h4l10.5-10.5a2.121 2.121 0 00-3-3L5 17v3z"/></svg>',
            titleKey: 'topicQuickEditTitle',
            descKey: 'topicQuickEditDesc',
            steps: [
                {
                    id: 'quick-edit',
                    mobilePane: 'card',
                    preferredSide: 'right',
                    pad: 6,
                    onEnter: () => {
                        setConfigExpanded(false);
                        document.getElementById('btn-quick-edit')?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
                    },
                    getRect: () => document.getElementById('btn-quick-edit')?.getBoundingClientRect(),
                    titleKey: 'topicQuickEditS1Title',
                    bodyKey: 'spot5Body'
                }
            ]
        },
        {
            id: 'decks',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3L2 8.5 12 14l10-5.5L12 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 13.5L12 19l10-5.5"/></svg>',
            titleKey: 'topicDecksTitle',
            descKey: 'topicDecksDesc',
            steps: [
                {
                    id: 'deck-path',
                    mobilePane: 'card',
                    preferredSide: 'right',
                    pad: 6,
                    callouts: [
                        { selector: '#apkg-path-config-wrapper .apkg-add-level-btn', color: 'c2', pad: 3 },
                        { selector: '#btn-save-fav-config', color: 'c1', pad: 3 }
                    ],
                    onEnter: () => {
                        setConfigExpanded(true);
                        document.getElementById('apkg-path-config-wrapper')?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
                    },
                    getRect: () => document.getElementById('apkg-path-config-wrapper')?.getBoundingClientRect(),
                    titleKey: 'topicDecksS1Title',
                    bodyKey: 'spot6Body'
                }
            ]
        },
        {
            id: 'latex',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5H6l6 7-6 7h12"/></svg>',
            titleKey: 'topicLatexTitle',
            descKey: 'topicLatexDesc',
            steps: [
                {
                    id: 'latex-kb',
                    mobilePane: 'card',
                    preferredSide: 'right',
                    pad: 6,
                    callouts: [
                        { selector: '#math-env-bar', color: 'c1', pad: 3 },
                        { selector: '#math-preview-recto-wrapper', color: 'c2', pad: 3 }
                    ],
                    onEnter: () => {
                        setConfigExpanded(false);
                        setMathExpanded(true);
                        setDemoFrontText('\\( \\int_0^{+\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2} \\)');
                        document.getElementById('math-content')?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
                        // Re-mesure apres le rendu MathJax (250ms debounce) pour englober l'apercu
                        setTimeout(schedulePosition, 360);
                    },
                    getRect: () => getUnionRect(['#math-content', '#math-preview-recto-wrapper']),
                    titleKey: 'topicLatexS1Title',
                    bodyKey: 'topicLatexS1Body'
                },
                {
                    id: 'latex-chips',
                    mobilePane: 'card',
                    preferredSide: 'right',
                    pad: 6,
                    callouts: [
                        { selector: '#recto-prefixes-bar .prefix-customize-btn', color: 'c1', pad: 3 }
                    ],
                    onEnter: () => {
                        setMathExpanded(false);
                        document.getElementById('recto-prefixes-bar')?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
                    },
                    getRect: () => document.getElementById('recto-prefixes-bar')?.getBoundingClientRect(),
                    titleKey: 'topicLatexS2Title',
                    bodyKey: 'topicLatexS2Body'
                }
            ]
        },
        {
            id: 'text',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h14M12 6v13M9 19h6"/></svg>',
            titleKey: 'topicTextTitle',
            descKey: 'topicTextDesc',
            steps: [
                {
                    id: 'text-btn',
                    mobilePane: 'pdf',
                    preferredSide: 'bottom',
                    tooltipGap: 36,
                    pad: 6,
                    callouts: [
                        { selector: '#btn-text-auto-exit', color: 'c1', labelKey: 'spotCalloutAutoExit', tagPos: 'bottom' }
                    ],
                    onEnter: async () => {
                        await ensureSamplePdfLoaded();
                        if (AnkiApp.mobile?.isMobileViewport?.()) {
                            AnkiApp.mobile.setMobilePane('pdf');
                            AnkiApp.pdf?.onPaneShown?.();
                        }
                    },
                    getRect: () => document.getElementById('btn-text-select-mode')?.getBoundingClientRect(),
                    titleKey: 'topicTextS1Title',
                    bodyKey: 'topicTextS1Body'
                },
                {
                    id: 'text-try',
                    mobilePane: 'pdf',
                    preferredSide: 'left',
                    pad: 6,
                    callouts: [
                        { selector: '#btn-text-select-mode', color: 'c2', labelKey: 'spotCalloutText', tagPos: 'bottom' }
                    ],
                    onEnter: async () => {
                        await ensureSamplePdfLoaded();
                        if (dom.pdfContainer) dom.pdfContainer.scrollTop = 0;
                    },
                    getRect: () => getSampleTheoremRect(),
                    titleKey: 'topicTextS2Title',
                    bodyKey: 'topicTextS2Body'
                }
            ]
        },
        {
            id: 'paths',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>',
            titleKey: 'topicPathsTitle',
            descKey: 'topicPathsDesc',
            steps: [
                {
                    id: 'paths-btn',
                    mobilePane: 'card',
                    preferredSide: 'bottom',
                    pad: 6,
                    getRect: () => document.getElementById('btn-open-apkg-paths')?.getBoundingClientRect(),
                    titleKey: 'topicPathsS1Title',
                    bodyKey: 'topicPathsS1Body',
                    extraAction: () => ({
                        labelKey: 'topicPathsPreviewBtn',
                        onClick: () => {
                            pausedForModalId = 'apkg-paths-modal';
                            overlay?.classList.add('hidden');
                            document.getElementById('btn-open-apkg-paths')?.click();
                        }
                    })
                }
            ]
        },
        {
            id: 'settings',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h10M18 7h2M14 7a2 2 0 114 0 2 2 0 01-4 0zM4 17h4M12 17h8M8 17a2 2 0 114 0 2 2 0 01-4 0z"/></svg>',
            titleKey: 'topicSettingsTitle',
            descKey: 'topicSettingsDesc',
            steps: [
                {
                    id: 'themes-btn',
                    mobilePane: 'card',
                    preferredSide: 'bottom',
                    pad: 6,
                    getRect: () => document.getElementById('btn-settings')?.getBoundingClientRect(),
                    titleKey: 'topicThemesS1Title',
                    bodyKey: 'topicThemesS1Body',
                    extraAction: () => ({
                        labelKey: 'topicConfigOpenBtn',
                        onClick: () => {
                            pausedForModalId = 'settings-modal';
                            overlay?.classList.add('hidden');
                            document.getElementById('btn-settings')?.click();
                        }
                    })
                },
                {
                    id: 'modes-switcher',
                    mobilePane: 'card',
                    preferredSide: 'bottom',
                    pad: 6,
                    getRect: () => document.getElementById('btn-settings')?.getBoundingClientRect(),
                    titleKey: 'topicThemesS2Title',
                    bodyKey: 'topicThemesS2Body',
                    extraAction: () => ({
                        labelKey: 'topicConfigOpenBtn',
                        onClick: () => {
                            pausedForModalId = 'settings-modal';
                            overlay?.classList.add('hidden');
                            document.getElementById('btn-settings')?.click();
                        }
                    })
                },
                {
                    id: 'config-btn',
                    mobilePane: 'card',
                    preferredSide: 'bottom',
                    pad: 6,
                    getRect: () => document.getElementById('btn-settings')?.getBoundingClientRect(),
                    titleKey: 'topicConfigS1Title',
                    bodyKey: 'topicConfigS1Body',
                    extraAction: () => ({
                        labelKey: 'topicConfigOpenBtn',
                        onClick: () => {
                            pausedForModalId = 'settings-modal';
                            overlay?.classList.add('hidden');
                            document.getElementById('btn-settings')?.click();
                        }
                    })
                }
            ]
        },
        {
            id: 'touch',
            icon: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M8 9l4-4 4 4M8 15l4 4 4-4"/></svg>',
            titleKey: 'topicTouchTitle',
            descKey: 'topicTouchDesc',
            steps: [
                {
                    id: 'touch-btn',
                    mobilePane: 'pdf',
                    preferredSide: 'bottom',
                    pad: 6,
                    onEnter: async () => {
                        if (savedTouchMode === null) savedTouchMode = state.touchCaptureMode;
                        await ensureSamplePdfLoaded();
                        if (AnkiApp.mobile?.isMobileViewport?.()) {
                            AnkiApp.mobile.setMobilePane('pdf');
                            AnkiApp.pdf?.onPaneShown?.();
                        }
                        if (state.pdfTextMode) setTextModeDemo(false);
                    },
                    getRect: () => document.getElementById('btn-touch-mode')?.getBoundingClientRect(),
                    titleKey: 'topicTouchS1Title',
                    bodyKey: 'topicTouchS1Body'
                }
            ]
        }
    ];

    const getActiveSteps = () => {
        if (viewMode === 'topic') {
            return TOPICS.find((tp) => tp.id === activeTopicId)?.steps || [];
        }
        return PART1_STEPS;
    };

    const setFullBackdrop = () => {
        currentAllowedRects = [];
        renderSvgMaskHoles([]);
        ringEl?.classList.add('hidden');
        cropHintEl?.classList.add('hidden');
        if (calloutRingsEl) calloutRingsEl.innerHTML = '';
    };

    const positionSpotlight = () => {
        if (!active || pausedForModalId || !overlay || overlay.classList.contains('hidden')) return;
        if (viewMode === 'hub') {
            setFullBackdrop();
            return;
        }
        const steps = getActiveSteps();
        const step = steps[currentStepIdx];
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
            hole = { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top), rx: 10 };
        } else {
            hole = { left: vw / 2, top: vh / 2, right: vw / 2, bottom: vh / 2, width: 0, height: 0, rx: 10 };
        }

        if (ringEl) {
            ringEl.style.left = `${hole.left}px`;
            ringEl.style.top = `${hole.top}px`;
            ringEl.style.width = `${hole.width}px`;
            ringEl.style.height = `${hole.height}px`;
            ringEl.classList.toggle('hidden', hole.width === 0 || hole.height === 0);
        }

        const calloutRects = renderCalloutRings(step);
        currentAllowedRects = [];
        if (hole.width > 0 && hole.height > 0) currentAllowedRects.push(hole);
        calloutRects.forEach((cr) => currentAllowedRects.push(cr));
        renderSvgMaskHoles(currentAllowedRects);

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

        if (!tooltipEl || !arrowEl) return;
        const margin = 12;
        const gap = step.tooltipGap ?? 16;
        const tipW = tooltipEl.offsetWidth || Math.min(350, vw - 24);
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
        if (!active || pausedForModalId) return;
        if (positionRaf) cancelAnimationFrame(positionRaf);
        positionRaf = requestAnimationFrame(() => {
            positionRaf = 0;
            positionSpotlight();
        });
    };

    const renderHub = () => {
        clearInterval(captureWatchInterval);
        clearAlsoHighlights();
        if (savedTextModeWasOn !== null) {
            if (Boolean(state.pdfTextMode) !== savedTextModeWasOn) {
                AnkiApp.pdf?.setPdfTextMode?.(savedTextModeWasOn, false);
            }
            savedTextModeWasOn = null;
        }
        viewMode = 'hub';
        activeTopicId = null;

        tooltipEl?.classList.add('hidden');
        hubEl?.classList.remove('hidden');
        if (pausedForModalId) {
            overlay?.classList.add('hidden');
        } else {
            overlay?.classList.remove('hidden');
        }
        setFullBackdrop();
        if (!pausedForModalId && hubEl) {
            AnkiApp.modalFocus?.activate(hubEl);
        }

        syncTourLangButtons();

        if (hubListEl) {
            hubListEl.innerHTML = '';
            TOPICS.forEach((topic) => {
                const isDone = visitedTopics.has(topic.id);
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'tour-topic-card';
                card.dataset.topic = topic.id;
                card.innerHTML = `
                    <span class="tour-topic-icon" aria-hidden="true">${topic.icon}</span>
                    <span class="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span class="flex items-center gap-1.5">
                            <span class="text-xs font-bold text-theme-text truncate">${utils.escapeHtml(t(topic.titleKey))}</span>
                            ${isDone ? `<span class="tour-topic-done">${utils.escapeHtml(t('tourTopicVisited'))}</span>` : ''}
                        </span>
                        <span class="text-[11px] text-gray-400 leading-snug">${utils.escapeHtml(t(topic.descKey))}</span>
                    </span>
                    <span class="tour-topic-arrow shrink-0" aria-hidden="true"><svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></span>
                `;
                card.addEventListener('click', () => startTopic(topic.id));
                hubListEl.appendChild(card);
            });
        }
    };

    const startTopic = async (topicId) => {
        const topic = TOPICS.find((tp) => tp.id === topicId);
        if (!topic) return;
        visitedTopics.add(topicId);
        viewMode = 'topic';
        activeTopicId = topicId;
        AnkiApp.modalFocus?.deactivate(hubEl, { restoreFocus: false });
        hubEl?.classList.add('hidden');
        tooltipEl?.classList.remove('hidden');
        await renderStep(0);
    };

    const renderStep = async (idx) => {
        clearInterval(captureWatchInterval);
        clearAlsoHighlights();

        const steps = getActiveSteps();
        if (!steps.length) return;

        currentStepIdx = Math.max(0, Math.min(steps.length - 1, idx));
        const step = steps[currentStepIdx];

        hubEl?.classList.add('hidden');
        tooltipEl?.classList.remove('hidden');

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

        if (stepCounterEl) stepCounterEl.textContent = `${currentStepIdx + 1} / ${steps.length}`;
        syncTourLangButtons();
        if (btnSkip) {
            btnSkip.textContent = viewMode === 'topic' ? t('tourBackToTopicsBtn') : t('tourSkipBtn');
        }
        const resolvedTitleKey = typeof step.getTitleKey === 'function' ? step.getTitleKey() : step.titleKey;
        const resolvedBodyKey = typeof step.getBodyKey === 'function' ? step.getBodyKey() : step.bodyKey;
        if (titleEl) titleEl.textContent = t(resolvedTitleKey);
        if (bodyEl) bodyEl.innerHTML = t(resolvedBodyKey);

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

        const isLastStep = currentStepIdx === steps.length - 1;
        if (btnPrev) {
            const showPrev = currentStepIdx > 0;
            btnPrev.hidden = !showPrev;
            btnPrev.classList.toggle('hidden', !showPrev);
            btnPrev.textContent = t('tourBackBtn');
        }
        if (btnNext) {
            if (viewMode === 'topic' && isLastStep) {
                btnNext.textContent = t('tourBackToTopicsBtn');
            } else if (step.nextKey) {
                btnNext.textContent = t(step.nextKey);
            } else {
                btnNext.textContent = t('tourNextBtn');
            }
        }

        if (dotsEl) {
            dotsEl.innerHTML = '';
            steps.forEach((_, i) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = `onboarding-dot${i === currentStepIdx ? ' is-active' : ''}`;
                dot.setAttribute('role', 'tab');
                dot.setAttribute('aria-selected', i === currentStepIdx ? 'true' : 'false');
                dot.setAttribute('aria-label', `${i + 1} / ${steps.length}`);
                dot.addEventListener('click', () => renderStep(i));
                dotsEl.appendChild(dot);
            });
        }

        if (pausedForModalId) {
            overlay?.classList.add('hidden');
        } else {
            overlay?.classList.remove('hidden');
            requestAnimationFrame(() => {
                positionSpotlight();
                setTimeout(positionSpotlight, 80);
            });
        }

        if (step.interactiveCrop) {
            captureWatchInterval = setInterval(() => {
                if (!active || pausedForModalId || viewMode !== 'part1') return;
                const nowCount = state.captures.recto.length + state.captures.verso.length;
                if (nowCount > prevCaptureCount) {
                    clearInterval(captureWatchInterval);
                    utils.showMessage(t('spotCropNiceMsg'));
                    setTimeout(() => {
                        if (active && viewMode === 'part1' && currentStepIdx === idx) renderStep(idx + 1);
                    }, 450);
                }
            }, 250);
        } else if (step.interactiveQueue) {
            captureWatchInterval = setInterval(() => {
                if (!active || pausedForModalId || viewMode !== 'part1') return;
                if (state.exportQueue.length > prevQueueCount) {
                    const last = state.exportQueue[state.exportQueue.length - 1];
                    if (last && !demoCardIds.some((d) => d.id === last.id) && !hasRealUserDraft()) {
                        demoCardIds.push({ id: last.id, countInStats: true });
                    }
                    clearInterval(captureWatchInterval);
                    setTimeout(() => {
                        if (active && viewMode === 'part1' && currentStepIdx === idx) renderStep(idx + 1);
                    }, 450);
                }
            }, 250);
        }
    };

    const cleanupDemoArtifacts = async () => {
        let statsToDecrement = 0;
        for (const entry of demoCardIds) {
            const cardId = typeof entry === 'string' ? entry : entry.id;
            if (!cardId) continue;
            try { await AnkiApp.exporter?.removeCardById?.(cardId); } catch {}
            if (typeof entry === 'object' && entry.countInStats) statsToDecrement++;
        }
        if (statsToDecrement > 0) {
            AnkiApp.stats?.increment?.(-statsToDecrement);
        }
        demoCardIds = [];

        if (demoCaptureIds.size > 0) {
            const hadDemoRecto = state.captures.recto.some((c) => demoCaptureIds.has(c.id));
            const hadDemoVerso = state.captures.verso.some((c) => demoCaptureIds.has(c.id));
            if (hadDemoRecto || hadDemoVerso) {
                state.captures.recto = state.captures.recto.filter((c) => !demoCaptureIds.has(c.id));
                state.captures.verso = state.captures.verso.filter((c) => !demoCaptureIds.has(c.id));
                AnkiApp.editor?.renderCaptures?.();
            }
            demoCaptureIds.clear();
        }

        if (demoAddedFrontText && dom.frontInput.value === demoFrontTextValue) {
            dom.frontInput.value = '';
            utils.updateMathPreview('recto');
        }
        demoAddedFrontText = false;
        demoFrontTextValue = null;

        if (savedTextModeWasOn !== null) {
            if (Boolean(state.pdfTextMode) !== savedTextModeWasOn) {
                AnkiApp.pdf?.setPdfTextMode?.(savedTextModeWasOn, false);
            }
            savedTextModeWasOn = null;
        }

        if (savedTouchMode !== null) {
            AnkiApp.pdf?.setTouchCaptureMode?.(savedTouchMode);
            savedTouchMode = null;
        }

        if (savedQuickEditMode !== null && Boolean(state.quickEditMode) !== savedQuickEditMode) {
            document.getElementById('btn-quick-edit')?.click();
            savedQuickEditMode = null;
        } else {
            savedQuickEditMode = null;
        }

        if (demoTabId && state.pdfTabs.some((tab) => tab.id === demoTabId)) {
            try { await AnkiApp.pdf?.closeTab?.(demoTabId); } catch {}
        }
        demoTabId = null;

        if (savedPdfScale !== null) {
            state.currentScale = savedPdfScale;
            const zoomResetBtn = document.getElementById('btn-zoom-reset');
            if (zoomResetBtn && state.pdfTabs.length === 0) {
                zoomResetBtn.textContent = `${Math.round(savedPdfScale * 100)}%`;
            }
            savedPdfScale = null;
        }

        if (savedConfigWasCollapsed !== null) {
            setConfigExpanded(!savedConfigWasCollapsed);
            savedConfigWasCollapsed = null;
        }
        if (savedMathWasCollapsed !== null) {
            setMathExpanded(!savedMathWasCollapsed);
            savedMathWasCollapsed = null;
        }

        if (savedAppMode !== null && state.appMode !== savedAppMode) {
            AnkiApp.exporter?.setMode?.(savedAppMode);
        }
        savedAppMode = null;
    };

    const stop = async () => {
        if (!active) return;
        active = false;
        pausedForModalId = null;
        clearInterval(captureWatchInterval);
        clearAlsoHighlights();
        markTourSeen();
        AnkiApp.modalFocus?.deactivate(hubEl, { restoreFocus: false });
        hubEl?.classList.add('hidden');
        tooltipEl?.classList.remove('hidden');
        overlay?.classList.add('hidden');
        await cleanupDemoArtifacts();
    };

    const findCurrentlyOpenModalId = () => {
        const divModals = ['annotate-modal', 'export-apkg-modal', 'apkg-paths-modal', 'settings-modal', 'tutorial-modal'];
        for (const id of divModals) {
            const el = document.getElementById(id);
            if (el && !el.classList.contains('hidden')) return id;
        }
        const nativeDialogs = ['recto-shortcuts-dialog', 'math-shortcuts-dialog', 'pdf-password-dialog'];
        for (const id of nativeDialogs) {
            const el = document.getElementById(id);
            if (el && el.hasAttribute('open')) return id;
        }
        if (document.getElementById('anki-ios-download-sheet')) return 'anki-ios-download-sheet';
        return null;
    };

    const initSessionState = () => {
        savedAppMode = state.appMode;
        if (state.appMode !== 'apkg') {
            AnkiApp.exporter?.setMode?.('apkg');
        }
        active = true;
        pausedForModalId = findCurrentlyOpenModalId();
        if (pausedForModalId) {
            overlay?.classList.add('hidden');
        }
        demoCardIds = [];
        demoCaptureIds = new Set();
        demoAddedFrontText = false;
        demoFrontTextValue = null;
        savedConfigWasCollapsed = null;
        savedMathWasCollapsed = null;
        savedTextModeWasOn = null;
        savedTouchMode = null;
        savedQuickEditMode = null;
        savedPdfScale = null;
        currentAllowedRects = [];
    };

    const start = async (startIdx = 0) => {
        if (!overlay) return;
        initSessionState();
        viewMode = 'part1';
        activeTopicId = null;
        await renderStep(startIdx);
    };

    const openTopics = () => {
        if (!overlay) return;
        if (!active) initSessionState();
        renderHub();
    };

    // --- Pause/reprise automatique pour TOUTE modale ouverte pendant le tutoriel (clic direct ou bouton d'aide) ---
    const pauseTourForModal = (modalId) => {
        if (!active || pausedForModalId) return;
        pausedForModalId = modalId;
        overlay?.classList.add('hidden');
    };

    const resumeTourFromModal = (modalId) => {
        if (!active || pausedForModalId !== modalId) return;
        pausedForModalId = null;
        overlay?.classList.remove('hidden');
        if (viewMode === 'part1') {
            const cur = PART1_STEPS[currentStepIdx];
            if (modalId === 'annotate-modal' && cur?.id === 'annotate-occlude') {
                renderStep(currentStepIdx + 1);
            } else if (modalId === 'export-apkg-modal' && cur?.id === 'export-apkg') {
                renderHub();
            } else {
                renderStep(currentStepIdx);
            }
        } else if (viewMode === 'topic') {
            if (modalId === 'apkg-paths-modal') {
                renderHub();
            } else {
                renderStep(currentStepIdx);
            }
        } else {
            renderHub();
        }
    };

    ['annotate-modal', 'export-apkg-modal', 'apkg-paths-modal', 'settings-modal', 'tutorial-modal'].forEach((modalId) => {
        const modalEl = document.getElementById(modalId);
        if (modalEl && 'MutationObserver' in window) {
            new MutationObserver(() => {
                if (!active) return;
                const isOpen = !modalEl.classList.contains('hidden');
                if (isOpen && !pausedForModalId) {
                    pauseTourForModal(modalId);
                } else if (!isOpen && pausedForModalId === modalId) {
                    resumeTourFromModal(modalId);
                }
            }).observe(modalEl, { attributes: true, attributeFilter: ['class'] });
        }
    });

    ['recto-shortcuts-dialog', 'math-shortcuts-dialog', 'pdf-password-dialog'].forEach((dialogId) => {
        const dlgEl = document.getElementById(dialogId);
        if (dlgEl && 'MutationObserver' in window) {
            new MutationObserver(() => {
                if (!active) return;
                const isOpen = dlgEl.hasAttribute('open');
                if (isOpen && !pausedForModalId) {
                    pauseTourForModal(dialogId);
                } else if (!isOpen && pausedForModalId === dialogId) {
                    resumeTourFromModal(dialogId);
                }
            }).observe(dlgEl, { attributes: true, attributeFilter: ['open'] });
        }
    });

    if (document.body && 'MutationObserver' in window) {
        new MutationObserver(() => {
            if (!active) return;
            const sheetOpen = Boolean(document.getElementById('anki-ios-download-sheet'));
            if (!sheetOpen && pausedForModalId === 'anki-ios-download-sheet') {
                resumeTourFromModal('anki-ios-download-sheet');
            }
        }).observe(document.body, { childList: true });
    }

    // --- Filtre d'interactions : autorise les clics dans TOUTES les zones lumineuses (cible + boutons colores) et bloque le fond assombri ---
    const isPointInAllowedRects = (x, y) => currentAllowedRects.some(
        (r) => x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2
    );

    const guardDimmedInteractions = (e) => {
        if (!active || pausedForModalId || !overlay || overlay.classList.contains('hidden')) return;
        const target = e.target;
        if (!target) return;

        // Always allow native open dialogs and iOS download sheet (Top Layer)
        if (target.closest?.('dialog[open], #anki-ios-download-sheet')) return;
        // Autorise les clics synthetiques (ex: <label> -> <input type="file">)
        if (target.id === 'file-input') return;
        // Autorise la bulle flottante de selection de texte PDF
        const textPop = document.getElementById('pdf-text-popover');
        if (textPop && textPop.contains(target)) return;

        if (viewMode === 'hub') {
            if (hubEl && hubEl.contains(target)) return;
            e.preventDefault();
            e.stopPropagation();
            return;
        }

        if (tooltipEl && tooltipEl.contains(target)) return;
        if (isPointInAllowedRects(e.clientX, e.clientY)) return;

        e.preventDefault();
        e.stopPropagation();
    };
    document.addEventListener('pointerdown', guardDimmedInteractions, true);
    document.addEventListener('click', guardDimmedInteractions, true);

    // --- Réactions interactives en direct quand l'utilisateur clique sur les boutons mis en évidence ---
    const currentStepId = () => {
        if (!active || pausedForModalId || viewMode === 'hub') return null;
        return getActiveSteps()[currentStepIdx]?.id || null;
    };

    document.getElementById('btn-target-recto')?.addEventListener('click', () => {
        if (currentStepId() === 'capture-target') {
            utils.showMessage(t('spotReactTargetMsg', { side: i18n?.sideLabel?.('recto') || 'Front' }));
            schedulePosition();
        }
    });
    document.getElementById('btn-target-verso')?.addEventListener('click', () => {
        if (currentStepId() === 'capture-target') {
            utils.showMessage(t('spotReactTargetMsg', { side: i18n?.sideLabel?.('verso') || 'Back' }));
            schedulePosition();
        }
    });

    document.getElementById('btn-touch-mode')?.addEventListener('click', () => {
        const sid = currentStepId();
        if (sid === 'crop-pdf' || sid === 'touch-btn') {
            if (savedTouchMode === null) savedTouchMode = state.touchCaptureMode === 'draw' ? 'scroll' : 'draw';
            setTimeout(() => {
                utils.showMessage(state.touchCaptureMode === 'draw' ? t('spotReactCaptureOnMsg') : t('spotReactScrollOnMsg'));
                schedulePosition();
            }, 30);
        }
    });

    document.getElementById('btn-text-select-mode')?.addEventListener('click', () => {
        const sid = currentStepId();
        if (sid === 'crop-pdf' || sid === 'text-btn' || sid === 'text-try') {
            if (savedTextModeWasOn === null) savedTextModeWasOn = !state.pdfTextMode;
            setTimeout(() => {
                utils.showMessage(state.pdfTextMode ? t('spotReactTextOnMsg') : t('spotReactTextOffMsg'));
                schedulePosition();
            }, 30);
        }
    });

    document.getElementById('btn-quick-edit')?.addEventListener('click', () => {
        if (currentStepId() === 'quick-edit') {
            if (savedQuickEditMode === null) savedQuickEditMode = !state.quickEditMode;
            setTimeout(() => {
                utils.showMessage(state.quickEditMode ? t('spotReactQuickEditOnMsg') : t('spotReactQuickEditOffMsg'));
                if (state.quickEditMode) {
                    const snapIdx = currentStepIdx;
                    setTimeout(() => {
                        if (active && viewMode === 'part1' && currentStepIdx === snapIdx) {
                            renderStep(snapIdx + 1);
                        }
                    }, 900);
                }
            }, 30);
        }
    });

    document.getElementById('apkg-path-config-wrapper')?.addEventListener('click', (e) => {
        if (currentStepId() !== 'deck-path') return;
        if (e.target.closest('.apkg-add-level-btn') || e.target.closest('#btn-save-fav-config')) {
            setTimeout(schedulePosition, 60);
        }
    });

    document.getElementById('file-input')?.addEventListener('change', () => {
        if (currentStepId() === 'add-pdf') {
            const snapIdx = currentStepIdx;
            setTimeout(() => {
                if (active && viewMode === 'part1' && currentStepIdx === snapIdx && state.pdfTabs.length > 0) {
                    renderStep(snapIdx + 1);
                }
            }, 450);
        }
    });

    btnPrev?.addEventListener('click', () => {
        if (!active) return;
        if (viewMode === 'topic' && currentStepIdx === 0) {
            renderHub();
        } else if (currentStepIdx > 0) {
            renderStep(currentStepIdx - 1);
        }
    });

    btnNext?.addEventListener('click', () => {
        if (!active) return;
        const steps = getActiveSteps();
        const step = steps[currentStepIdx];
        if (viewMode === 'part1') {
            if (step?.opensHubOnNext || currentStepIdx >= steps.length - 1) {
                renderHub();
            } else {
                renderStep(currentStepIdx + 1);
            }
        } else if (viewMode === 'topic') {
            if (currentStepIdx < steps.length - 1) {
                renderStep(currentStepIdx + 1);
            } else {
                renderHub();
            }
        }
    });

    btnSkip?.addEventListener('click', () => {
        if (!active) return;
        if (viewMode === 'topic') renderHub();
        else stop();
    });

    const bindTourLangBtn = (btn, lang) => {
        btn?.addEventListener('click', (e) => {
            e?.stopPropagation?.();
            i18n?.setLang?.(lang);
            syncTourLangButtons();
        });
    };
    bindTourLangBtn(btnLangFr, 'fr');
    bindTourLangBtn(btnLangEn, 'en');
    bindTourLangBtn(btnHubLangFr, 'fr');
    bindTourLangBtn(btnHubLangEn, 'en');

    btnHubClose?.addEventListener('click', () => stop());
    btnHubFinish?.addEventListener('click', () => stop());
    document.getElementById('tour-cloud-sync-tip')?.addEventListener('click', () => {
        stop();
        AnkiApp.ui?.openSettingsModal?.('sync');
    });
    btnHubBack?.addEventListener('click', () => {
        AnkiApp.modalFocus?.deactivate(hubEl, { restoreFocus: false });
        viewMode = 'part1';
        activeTopicId = null;
        renderStep(0);
    });

    document.getElementById('btn-replay-tour')?.addEventListener('click', () => {
        AnkiApp.ui?.closeHelpModal?.({ restoreFocus: false });
        start(0);
    });
    document.getElementById('btn-replay-topics')?.addEventListener('click', () => {
        AnkiApp.ui?.closeHelpModal?.({ restoreFocus: false });
        openTopics();
    });

    window.addEventListener('resize', () => {
        if (active && demoTabId && state.activePdfTabId === demoTabId) {
            fitSamplePdfToViewport();
        }
        schedulePosition();
    }, { passive: true });
    document.getElementById('left-panel-scroll')?.addEventListener('scroll', schedulePosition, { passive: true });
    dom.pdfContainer?.addEventListener('scroll', schedulePosition, { passive: true });

    window.addEventListener('keydown', (e) => {
        if (!active || pausedForModalId) return;
        const tag = document.activeElement?.tagName;
        if (e.key === 'Escape') {
            e.preventDefault();
            if (viewMode === 'topic') renderHub();
            else stop();
        } else if (viewMode !== 'hub' && e.key === 'ArrowRight' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
            e.preventDefault();
            btnNext?.click();
        } else if (viewMode !== 'hub' && e.key === 'ArrowLeft' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
            e.preventDefault();
            btnPrev?.click();
        }
    });

    window.addEventListener('anki-lang-changed', () => {
        if (!active || pausedForModalId) return;
        if (viewMode === 'hub') renderHub();
        else renderStep(currentStepIdx);
    });

    AnkiApp.tour = {
        start,
        openTopics,
        stop,
        isActive: () => active,
        isReturningVisitor: () => isReturningVisitor,
        markSeen: markTourSeen
    };
})();
