(() => {
    const { state, dom } = AnkiApp;

    const IS_IPAD_OR_TOUCH = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (IS_IPAD_OR_TOUCH) {
        document.documentElement.classList.add('is-touch');
    }

    const THEME_ORDER = ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
    const THEME_CYCLE = ['forest', 'space', 'minimal-dark', 'minimal-light', 'scrapbook', 'pastel'];
    const MINIMAL_MODE_STORAGE_KEY = 'anki_creator_minimal_mode';

    let minimalMode = 'dark';
    try {
        const savedMode = localStorage.getItem(MINIMAL_MODE_STORAGE_KEY);
        if (savedMode === 'light' || savedMode === 'dark') minimalMode = savedMode;
    } catch {}

    let minimalSwitchTimer = null;

    // Générateur léger de sprites SVG pixelisés (shape-rendering="crispEdges", 100 % hors-ligne)
    const renderPixelSvg = (grid, palette, className = '') => {
        const h = grid.length;
        const w = h > 0 ? grid[0].length : 0;
        let rects = '';
        for (let y = 0; y < h; y++) {
            const row = grid[y];
            let x = 0;
            while (x < row.length) {
                const ch = row[x];
                const color = palette[ch];
                if (!color) {
                    x++;
                    continue;
                }
                let run = 1;
                while (x + run < row.length && row[x + run] === ch) run++;
                rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${color}"/>`;
                x += run;
            }
        }
        return `<svg class="${className}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
    };

    const PASTEL_SPRITES = {
        bunnyLogo: {
            grid: [
                '......GG.GG.....',
                '.......GGG......',
                '...OO...G..OO...',
                '..OWWO....OWWO..',
                '..OWPO....OWPO..',
                '..OWPOOOOOOWPO..',
                '..OWWWWWWWWWWO..',
                '.OWWWWWWWWWWWWO.',
                '.OWWWDWWWWDWWWO.',
                '.OWWBBWPPWBBWWO.',
                '.OWWWWWWWWWWWWO.',
                '..OOWWWWWWWWOO..',
                '...OWWPPPPWWO...',
                '....OOWWWWOO....',
                '....Y......Y....',
                '................'
            ],
            pal: { O: '#8c5a70', W: '#fffdf9', P: '#f7a6c6', B: '#ffbfd6', D: '#4a2c3a', G: '#7bc466', Y: '#f7d86b' }
        },
        heroBunny: {
            grid: [
                '................................',
                '.....Y...................Y......',
                '............GG.GG...............',
                '.............GGG................',
                '........OO....G...OO............',
                '.......OWWO......OWWO...........',
                '.......OWPO......OWPO...........',
                '.......OWPOOOOOOOWPO............',
                '.......OWWWWWWWWWWWWO...........',
                '......OWWWWWWWWWWWWWWO....GG....',
                '......OWWWWDWWWWWDWWWWO..GGGG...',
                '......OWWWBBWPPPWBBWWWO..ORRO...',
                '......OWWWWWWWPWWWWWWWO.ORSRRO..',
                '.......OOWWWWWWWWWWWOO..ORRRO...',
                '........OWWWPPPPWWWWO....ORO....',
                '...OOOOOOWWWWWWWWWWWOO..........',
                '..OCWCCWOCWWWWWWWWWWWO...G.G....',
                '..OCWWCWOCWWWO..OWWWWO..GGGGG...',
                '..OCWCCWO.OOO....OOOO....GGG....',
                '..OOOOOO..................G.....',
                '....GGGGGGGGGGGGGGGGGGGGGG......',
                '..GGGGGGGGGGGGGGGGGGGGGGGGGG....',
                '....gggggggggggggggggg......',
                '................................'
            ],
            pal: {
                O: '#8a586e', W: '#fffdf9', P: '#f79ec1', B: '#ffc2d9',
                D: '#472838', G: '#83c76e', g: '#b7e0a6', R: '#ef6f91',
                S: '#ffe5a3', C: '#d8ecff', Y: '#f7d560'
            }
        },
        topLeft: {
            grid: [
                '........................',
                '..OOOOO..........OOOOO..',
                '.OPPPPPP.OOOOOO.PPPPPPO.',
                '.OPQQPPPOPPPPPPOPPQQPPO.',
                '.OPQQPPPOPQPPQPOPPQQPPO.',
                '..OPPPPPOPPPPPPOPPPPPO..',
                '...OOOOO.OOOOOO.OOOOO...',
                '......OPPPO..OPPPO......',
                '.....OPPPPO..OPPPPO.....',
                '....OPPPO......OPPPO....',
                '....OO............OO....',
                '.....G............G.....',
                '....GGG..........GGG....',
                '...ORRRRO.......GGGGG...',
                '..ORSRSRRO.......GGG....',
                '..ORRRSRRO........G.....',
                '...ORRRRO...............',
                '....ORRO................',
                '.....OO.................',
                '........................'
            ],
            pal: { O: '#b86e8e', P: '#f9b3cf', Q: '#ffe0ec', G: '#7ac266', R: '#f06e90', S: '#fff0b8' }
        },
        topRight: {
            grid: [
                '........................',
                '............GG..........',
                '..........GGGG..........',
                '.........GG..GG...Y.....',
                '........G.....G..YYY....',
                '.......G.......G..Y.....',
                '......G........G........',
                '....OOOO......OOOO......',
                '...ORRRRO....ORRRRO.....',
                '..ORWWRRRO..ORWWRRRO....',
                '..ORRRRRRO..ORRRRRRO....',
                '...ORRRRO....ORRRRO.....',
                '....OOOO......OOOO......',
                '..................PP....',
                '...Y.............PPPP...',
                '..YYY...........PPYYPP..',
                '...Y.............PPPP...',
                '..................PP....',
                '........................',
                '........................'
            ],
            pal: { O: '#9e4c68', R: '#f26a8d', W: '#ffdbe6', G: '#78bf64', Y: '#f6d465', P: '#fab6d1' }
        },
        botLeft: {
            grid: [
                '..........................',
                '..........................',
                '....OOOO....OOOO..........',
                '...OGWWGO..OGWWGO.........',
                '...OGDWGO..OGDWGO.........',
                '..OGGGGGGGGGGGGGGO........',
                '..OGGGBGGGGGGGBGGO........',
                '..OGGGGGGGGGGGGGGO..OOOO..',
                '..OGGGLLGGGGLLGGGO.OPWWPO.',
                '...OGLLLLLLLLLLGO.OPPPPPPO',
                '...OGGLLLLLLLLGGO.OPWPPWPO',
                '..OGGGOLLLLLLOGGGO.OOOOOO.',
                '..OOOO.OOOOOO.OOOO..OSSO..',
                '....................OSSO..',
                '.gggggggggggggggggggggggg.',
                'gggggggggggggggggggggggggg',
                '..........................'
            ],
            pal: {
                O: '#5c7c4e', G: '#8fd179', L: '#d8f0c7', W: '#ffffff',
                D: '#382a33', B: '#f8a7c4', P: '#f27c9d', S: '#fff5e4', g: '#b8dfa4'
            }
        },
        botRight: {
            grid: [
                '..........................',
                '..................MM......',
                '....PP.PP.........M.M.....',
                '...PPPPPPP........M.......',
                '....PPPPP........MM.......',
                '.....PPP.........MM.......',
                '......P...................',
                '.....OO......OO...........',
                '....OWWO....OWWO..........',
                '....OWPOOOOOOWPO..........',
                '...OWWWWWWWWWWWWO.........',
                '..OWWWDDWWWWDDWWWO...OO...',
                '..OWWBBWWPPWWBBWWWO.OWWO..',
                '..OWWWWWWWWWWWWWWWWOOWO...',
                '..OOWWWWWWWWWWWWWWWWOO....',
                '.CCCCCCCCCCCCCCCCCCCCCC...',
                '.cccccccccccccccccccccc...',
                '..........................'
            ],
            pal: {
                O: '#8c6678', W: '#fffaf0', P: '#f7a6c6', B: '#ffc4da',
                D: '#573a48', M: '#7cb8e8', C: '#f9cde0', c: '#e8a8c4'
            }
        },
        miniFlower: {
            grid: ['...PPP...', '..PPPPP..', '.PP.Y.PP.', 'PPYYYYYPP', 'PPYYYYYPP', '.PP.Y.PP.', '..PPPPP..', '...PPP...', '.........'],
            pal: { P: '#f79ec1', Y: '#fce28b' }
        },
        miniLeaf: {
            grid: ['..GG.GG..', '.GGGGGGG.', '.GGGGGGG.', '..GGGGG..', '.GGGGGGG.', '.GGGGGGG.', '..GG.GG..', '....G....', '...G.....'],
            pal: { G: '#83c76e' }
        }
    };

    const ensurePastelDom = () => {
        if (!document.getElementById('logo-pastel')) {
            const anchor = document.getElementById('logo-scrapbook') || document.getElementById('logo-forest');
            if (anchor) {
                const logoHtml = `
                    <div id="logo-pastel" class="header-logo hidden">
                        ${renderPixelSvg(PASTEL_SPRITES.bunnyLogo.grid, PASTEL_SPRITES.bunnyLogo.pal)}
                    </div>`;
                anchor.insertAdjacentHTML('afterend', logoHtml);
            }
        }

        // Pastilles macOS fictives retirées de la barre PDF (le navigateur en possède déjà)
        document.querySelector('#pdf-toolbar .pastel-mac-dots')?.remove();

        if (!document.getElementById('pastel-room-backdrop')) {
            const anchor = document.getElementById('scrapbook-backdrop');
            const rightPanel = document.getElementById('right-panel');
            const backdropHtml = `
                <div id="pastel-room-backdrop" aria-hidden="true">
                    <div class="pastel-lace-top"></div>
                    ${renderPixelSvg(PASTEL_SPRITES.topLeft.grid, PASTEL_SPRITES.topLeft.pal, 'pastel-sprite pastel-sprite-tl')}
                    ${renderPixelSvg(PASTEL_SPRITES.topRight.grid, PASTEL_SPRITES.topRight.pal, 'pastel-sprite pastel-sprite-tr')}
                    ${renderPixelSvg(PASTEL_SPRITES.botLeft.grid, PASTEL_SPRITES.botLeft.pal, 'pastel-sprite pastel-sprite-bl')}
                    ${renderPixelSvg(PASTEL_SPRITES.botRight.grid, PASTEL_SPRITES.botRight.pal, 'pastel-sprite pastel-sprite-br')}
                </div>`;
            if (anchor) anchor.insertAdjacentHTML('afterend', backdropHtml);
            else if (rightPanel) rightPanel.insertAdjacentHTML('afterbegin', backdropHtml);
        }

        if (!document.getElementById('empty-icon-pastel')) {
            const anchor = document.getElementById('empty-icon-scrapbook');
            const emptyParent = document.getElementById('pdf-empty-state');
            const flw = renderPixelSvg(PASTEL_SPRITES.miniFlower.grid, PASTEL_SPRITES.miniFlower.pal, 'pastel-mini-icon');
            const leaf = renderPixelSvg(PASTEL_SPRITES.miniLeaf.grid, PASTEL_SPRITES.miniLeaf.pal, 'pastel-mini-icon');
            const emptyHtml = `
                <div id="empty-icon-pastel" class="hidden flex-col items-center text-center">
                    <div class="pastel-empty-card">
                        <div class="pastel-empty-card-bar">
                            <span data-i18n="emptyPastelBar">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBar') : 'STUDIO PASTEL'}</span>
                            <span class="pastel-empty-card-dots" aria-hidden="true">
                                <svg width="24" height="6" viewBox="0 0 24 6" fill="currentColor" shape-rendering="crispEdges"><rect x="0" y="1" width="4" height="4"/><rect x="10" y="0" width="4" height="6" opacity="0.7"/><rect x="20" y="1" width="4" height="4"/></svg>
                            </span>
                        </div>
                        <div class="pastel-empty-card-body">
                            <div class="pastel-bunny-float">
                                ${renderPixelSvg(PASTEL_SPRITES.heroBunny.grid, PASTEL_SPRITES.heroBunny.pal, 'pastel-hero-svg')}
                            </div>
                            <div class="pastel-pixel-divider" aria-hidden="true">
                                ${flw}${leaf}${flw}${leaf}${flw}
                            </div>
                            <p class="pastel-empty-title" data-i18n="emptyPastelTitle">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelTitle') : 'Bienvenue'}</p>
                            <p class="pastel-empty-sub" data-i18n="emptyPastelSub">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelSub') : 'Ouvrez un PDF pour commencer vos fiches'}</p>
                            <button type="button" class="empty-open-pdf-cue" data-open-pdf-trigger="true" data-i18n="emptyOpenPdfCue">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyOpenPdfCue') : '+ Ouvrir ou déposer un PDF'}</button>
                            <div class="pastel-stamps-row" aria-hidden="true">
                                <span class="pastel-stamp pastel-stamp-pink">ANKI CREATOR</span>
                                <span class="pastel-stamp pastel-stamp-green" data-i18n="emptyPastelBadgeOffline">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBadgeOffline') : '100% HORS-LIGNE'}</span>
                                <span class="pastel-stamp pastel-stamp-blue" data-i18n="emptyPastelBadgePixel">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBadgePixel') : 'MODE PIXEL'}</span>
                            </div>
                        </div>
                    </div>
                </div>`;
            if (anchor) anchor.insertAdjacentHTML('afterend', emptyHtml);
            else if (emptyParent) emptyParent.insertAdjacentHTML('beforeend', emptyHtml);
        }
    };

    const THEME_ICONS = {
        forest: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3L5 14h4l-3 6h12l-3-6h4L12 3z"/></svg>',
        space: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><path d="M3 14c4-3 14-5 18-3"/></svg>',
        minimal: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>',
        scrapbook: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.12 2.12 0 113 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
        pastel: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.2a2.4 2.4 0 012.4 2.4c0 1.4-2.4 3.2-2.4 3.2S9.6 8 9.6 6.6A2.4 2.4 0 0112 4.2zm0 15.6a2.4 2.4 0 01-2.4-2.4c0-1.4 2.4-3.2 2.4-3.2s2.4 1.8 2.4 3.2a2.4 2.4 0 01-2.4 2.4zM4.2 12a2.4 2.4 0 012.4-2.4c1.4 0 3.2 2.4 3.2 2.4s-1.8 2.4-3.2 2.4A2.4 2.4 0 014.2 12zm15.6 0a2.4 2.4 0 01-2.4 2.4c-1.4 0-3.2-2.4-3.2-2.4s1.8-2.4 3.2-2.4a2.4 2.4 0 012.4 2.4z"/></svg>'
    };

    const THEME_META = {
        forest: { titleKey: 'themeForestTitle', nextIcon: THEME_ICONS.space, nextTitleKey: 'themeNextSpace', themeColor: '#151c16', colorScheme: 'dark' },
        space: { titleKey: 'themeSpaceTitle', nextIcon: THEME_ICONS.minimal, nextTitleKey: 'themeNextMinimal', themeColor: '#121720', colorScheme: 'dark' },
        minimal: { titleKey: 'themeMinimalTitle', nextIcon: THEME_ICONS.scrapbook, nextTitleKey: 'themeNextScrapbook', themeColor: '#141517', colorScheme: 'dark' },
        scrapbook: { titleKey: 'themeScrapbookTitle', nextIcon: THEME_ICONS.pastel, nextTitleKey: 'themeNextPastel', themeColor: '#f3ede0', colorScheme: 'light' },
        pastel: { titleKey: 'themePastelTitle', nextIcon: THEME_ICONS.forest, nextTitleKey: 'themeNextForest', themeColor: '#fff5f8', colorScheme: 'light' }
    };

    // Met à jour la couleur de la barre Safari (Mac & iPad) en recréant la balise meta pour forcer le rafraîchissement WebKit
    const updateBrowserThemeColor = (color, colorScheme = 'dark') => {
        if (!color) return;
        document.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());
        const metaTheme = document.createElement('meta');
        metaTheme.name = 'theme-color';
        metaTheme.content = color;
        document.head.appendChild(metaTheme);

        document.documentElement.style.backgroundColor = color;
        document.documentElement.style.colorScheme = colorScheme;
    };

    // --- Sélecteur visuel de thèmes dans Paramètres ---
    const getActiveThemeChoice = () => {
        if (state.currentTheme === 'minimal') {
            return minimalMode === 'light' ? 'minimal-light' : 'minimal-dark';
        }
        return state.currentTheme || 'forest';
    };

    const syncThemePickerUi = () => {
        const grid = document.getElementById('theme-picker-grid');
        if (!grid) return;
        const activeChoice = getActiveThemeChoice();
        grid.querySelectorAll('[data-theme-choice]').forEach((btn) => {
            const isSelected = btn.dataset.themeChoice === activeChoice;
            btn.classList.toggle('is-active', isSelected);
            btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        });
    };

    const syncMinimalModeToggleUi = () => {
        syncThemePickerUi();
    };

    const setMinimalMode = (mode, { animate = false } = {}) => {
        const nextMode = mode === 'light' ? 'light' : 'dark';
        minimalMode = nextMode;
        state.minimalMode = nextMode;

        if (animate) {
            document.documentElement.classList.add('minimal-mode-switching');
            if (minimalSwitchTimer) clearTimeout(minimalSwitchTimer);
            minimalSwitchTimer = setTimeout(() => {
                document.documentElement.classList.remove('minimal-mode-switching');
                minimalSwitchTimer = null;
            }, 280);
        }

        document.documentElement.setAttribute('data-minimal-mode', nextMode);
        try { localStorage.setItem(MINIMAL_MODE_STORAGE_KEY, nextMode); } catch {}
        syncMinimalModeToggleUi();
        AnkiApp.cloudSync?.markPrefsDirty?.();

        if (state.currentTheme === 'minimal') {
            updateBrowserThemeColor(nextMode === 'light' ? '#f6f5f1' : '#141517', nextMode);
        }
    };

    const toggleMinimalMode = () => {
        setMinimalMode(minimalMode === 'dark' ? 'light' : 'dark', { animate: true });
    };

    const ensureMinimalModeToggles = () => {
        // Ancien bouton header retiré : le choix Minimal Dark / Light est désormais dans Paramètres.
        document.getElementById('btn-minimal-mode-toggle')?.remove();
        syncThemePickerUi();
    };

    const buildForestParticles = () => {
        const forest = document.getElementById('forest-backdrop');
        if (!forest || forest.dataset.populated === 'true') return;
        forest.dataset.populated = 'true';

        // 7 lucioles/poussières pixelisées ultra-légères (transform + opacity uniquement)
        const frag = document.createDocumentFragment();
        const motePositions = [
            { x: 18, y: 74, s: 2, d: 13.5, delay: -1.8, dx: 10 },
            { x: 31, y: 66, s: 3, d: 16.0, delay: -5.4, dx: -12 },
            { x: 46, y: 79, s: 2, d: 14.5, delay: -9.2, dx: 14 },
            { x: 58, y: 70, s: 2, d: 17.5, delay: -3.6, dx: -9 },
            { x: 70, y: 76, s: 3, d: 12.8, delay: -7.1, dx: 11 },
            { x: 81, y: 64, s: 2, d: 15.2, delay: -11.0, dx: -10 },
            { x: 25, y: 58, s: 2, d: 18.0, delay: -13.4, dx: 8 }
        ];
        const fireflyColors = ['#eab85c', '#f3d489', '#a9cf89'];
        motePositions.forEach((m, i) => {
            const ff = document.createElement('div');
            ff.className = 'forest-firefly';
            ff.style.width = `${m.s}px`;
            ff.style.height = `${m.s}px`;
            ff.style.backgroundColor = fireflyColors[i % fireflyColors.length];
            ff.style.left = `${m.x}%`;
            ff.style.top = `${m.y}%`;
            ff.style.setProperty('--drift-dur', `${m.d}s`);
            ff.style.setProperty('--delay', `${m.delay}s`);
            ff.style.setProperty('--fx', `${m.dx}px`);
            frag.appendChild(ff);
        });
        forest.appendChild(frag);
    };

    const buildSpaceStarfield = () => {
        const field = document.getElementById('space-starfield');
        if (!field || field.dataset.populated === 'true') return;
        field.dataset.populated = 'true';

        const frag = document.createDocumentFragment();
        const starCount = IS_IPAD_OR_TOUCH ? 28 : 42;
        const twinkleIndices = new Set([3, 9, 15, 21, 27, 33, 39]);
        const starColors = ['#dce4f0', '#5ccfe6', '#e8b059', '#9ab0ca'];
        for (let i = 0; i < starCount; i++) {
            const star = document.createElement('div');
            const isTwinkle = twinkleIndices.has(i);
            star.className = isTwinkle ? 'space-star space-star-twinkle' : 'space-star';
            const size = isTwinkle ? (i % 2 === 0 ? 3 : 2) : (i % 5 === 0 ? 2 : 1);
            star.style.width = `${size}px`;
            star.style.height = `${size}px`;
            star.style.backgroundColor = isTwinkle ? starColors[i % starColors.length] : (i % 4 === 0 ? '#9ab0ca' : '#dce4f0');
            star.style.opacity = isTwinkle ? '0.6' : (0.18 + (i % 5) * 0.08).toFixed(2);
            // Placement déterministe non-colinéaire pour un ciel naturel sans alignements
            const px = ((i * 61.8034 + (i % 7) * 11.3 + 7) % 94) + 3;
            const py = ((i * 38.1966 + i * i * 5.73 + 11) % 88) + 6;
            star.style.left = `${px.toFixed(1)}%`;
            star.style.top = `${py.toFixed(1)}%`;
            if (isTwinkle) {
                star.style.setProperty('--dur', `${(3.8 + (i % 4) * 0.9).toFixed(1)}s`);
                star.style.setProperty('--delay', `${(-i * 0.7).toFixed(1)}s`);
                star.style.setProperty('--min-op', '0.18');
                star.style.setProperty('--max-op', '0.92');
            }
            frag.appendChild(star);
        }
        field.appendChild(frag);
    };

    const buildPastelRoomParticles = () => {
        const room = document.getElementById('pastel-room-backdrop');
        if (!room || room.dataset.populated === 'true') return;
        room.dataset.populated = 'true';

        // 9 scintillements doux (étincelles & mini-cœurs pixelisés, opacity seule, 4–6s)
        const frag = document.createDocumentFragment();
        const heartSvg = (fill) =>
            `<svg width="9" height="8" viewBox="0 0 7 6" shape-rendering="crispEdges">
                <rect x="1" y="0" width="2" height="1" fill="${fill}"/>
                <rect x="4" y="0" width="2" height="1" fill="${fill}"/>
                <rect x="0" y="1" width="7" height="2" fill="${fill}"/>
                <rect x="1" y="3" width="5" height="1" fill="${fill}"/>
                <rect x="2" y="4" width="3" height="1" fill="${fill}"/>
                <rect x="3" y="5" width="1" height="1" fill="${fill}"/>
            </svg>`;
        const sparkleSvg = (fill) =>
            `<svg width="9" height="9" viewBox="0 0 5 5" shape-rendering="crispEdges">
                <rect x="2" y="0" width="1" height="5" fill="${fill}"/>
                <rect x="0" y="2" width="5" height="1" fill="${fill}"/>
                <rect x="2" y="2" width="1" height="1" fill="#ffffff"/>
            </svg>`;

        const spots = [
            { x: 18, y: 26, dur: 4.4, delay: -0.6, kind: 'sparkle', color: '#f4c755' },
            { x: 26, y: 54, dur: 5.2, delay: -2.1, kind: 'heart', color: '#ef92b8' },
            { x: 14, y: 74, dur: 4.8, delay: -1.4, kind: 'sparkle', color: '#8ac978' },
            { x: 76, y: 24, dur: 5.6, delay: -3.2, kind: 'heart', color: '#ef92b8' },
            { x: 84, y: 48, dur: 4.2, delay: -0.9, kind: 'sparkle', color: '#85b9e8' },
            { x: 78, y: 70, dur: 5.0, delay: -2.6, kind: 'sparkle', color: '#f4c755' },
            { x: 38, y: 18, dur: 5.8, delay: -4.0, kind: 'sparkle', color: '#8ac978' },
            { x: 64, y: 84, dur: 4.6, delay: -1.9, kind: 'heart', color: '#f2a4c5' },
            { x: 48, y: 88, dur: 5.4, delay: -3.5, kind: 'sparkle', color: '#85b9e8' }
        ];
        spots.forEach((s) => {
            const sp = document.createElement('div');
            sp.className = 'pastel-twinkle';
            sp.style.left = `${s.x}%`;
            sp.style.top = `${s.y}%`;
            sp.style.setProperty('--pastel-dur', `${s.dur}s`);
            sp.style.setProperty('--pastel-delay', `${s.delay}s`);
            sp.innerHTML = s.kind === 'heart' ? heartSvg(s.color) : sparkleSvg(s.color);
            frag.appendChild(sp);
        });

        room.appendChild(frag);
    };

    const getCurrentThemeChoice = () => {
        if (state.currentTheme === 'minimal') {
            return minimalMode === 'light' ? 'minimal-light' : 'minimal-dark';
        }
        return state.currentTheme;
    };

    const getNextThemeTitleKey = () => {
        const choice = getCurrentThemeChoice();
        const nextMap = {
            forest: 'themeNextSpace',
            space: 'themeNextMinimalDark',
            'minimal-dark': 'themeNextMinimalLight',
            'minimal-light': 'themeNextScrapbook',
            scrapbook: 'themeNextPastel',
            pastel: 'themeNextForest'
        };
        return nextMap[choice] || 'themeNextForest';
    };

    const applyThemeChoice = (choice) => {
        if (choice === 'minimal-light') {
            setMinimalMode('light', { animate: state.currentTheme === 'minimal' });
            applyTheme('minimal');
        } else if (choice === 'minimal-dark') {
            setMinimalMode('dark', { animate: state.currentTheme === 'minimal' });
            applyTheme('minimal');
        } else if (THEME_ORDER.includes(choice)) {
            applyTheme(choice);
        }
    };

    const applyTheme = (themeName) => {
        const validTheme = THEME_ORDER.includes(themeName) ? themeName : 'forest';
        ensurePastelDom();
        ensureMinimalModeToggles();
        document.documentElement.setAttribute('data-minimal-mode', minimalMode);
        state.minimalMode = minimalMode;

        state.currentTheme = validTheme;
        document.documentElement.setAttribute('data-theme', validTheme);
        try { localStorage.setItem('anki_creator_theme', validTheme); } catch {}
        AnkiApp.cloudSync?.markPrefsDirty?.();

        if (validTheme === 'space') buildSpaceStarfield();
        else if (validTheme === 'forest') buildForestParticles();
        else if (validTheme === 'pastel') buildPastelRoomParticles();

        const meta = THEME_META[validTheme];
        const toggleBtn = document.getElementById('btn-theme-toggle');

        document.title = AnkiApp.i18n ? AnkiApp.i18n.t('appPageTitle') : 'AnkiCreator: PDF to Anki Flashcards Creator';
        if (validTheme === 'minimal') {
            updateBrowserThemeColor(minimalMode === 'light' ? '#f6f5f1' : '#141517', minimalMode);
        } else {
            updateBrowserThemeColor(meta.themeColor, meta.colorScheme);
        }

        const nextTitle = AnkiApp.i18n ? AnkiApp.i18n.t(getNextThemeTitleKey()) : '';
        if (toggleBtn) {
            toggleBtn.title = nextTitle;
            toggleBtn.setAttribute('aria-label', nextTitle);
        }

        THEME_ORDER.forEach((t) => {
            const isActive = t === validTheme;
            const logoEl = document.getElementById(`logo-${t}`);
            if (logoEl) logoEl.classList.toggle('hidden', !isActive);

            const emptyEl = document.getElementById(`empty-icon-${t}`);
            if (emptyEl) {
                emptyEl.classList.toggle('hidden', !isActive);
                emptyEl.classList.toggle('flex', isActive);
            }
        });

        if (state.ankiDecks.length > 0 && !dom.deckDropdown.classList.contains('hidden')) {
            AnkiApp.anki?.updateDeckHighlight();
        }
        syncThemePickerUi();
    };

    document.getElementById('theme-picker-grid')?.addEventListener('click', (e) => {
        const card = e.target.closest('[data-theme-choice]');
        if (!card) return;
        applyThemeChoice(card.dataset.themeChoice);
    });

    const themeLogoBtn = document.getElementById('btn-theme-toggle');
    let switchAnimTimer = null;
    themeLogoBtn?.addEventListener('click', () => {
        const idx = THEME_CYCLE.indexOf(getCurrentThemeChoice());
        const nextIdx = (idx + 1) % THEME_CYCLE.length;
        applyThemeChoice(THEME_CYCLE[nextIdx]);
        themeLogoBtn.classList.remove('is-switching');
        void themeLogoBtn.offsetWidth;
        themeLogoBtn.classList.add('is-switching');
        clearTimeout(switchAnimTimer);
        switchAnimTimer = setTimeout(() => {
            themeLogoBtn.classList.remove('is-switching');
        }, 400);
    });

    // Restaurer le thème sauvegardé
    let initialTheme = state.currentTheme;
    try {
        const saved = localStorage.getItem('anki_creator_theme');
        if (saved && THEME_ORDER.includes(saved)) initialTheme = saved;
    } catch {}

    window.addEventListener('anki-lang-changed', () => {
        document.title = AnkiApp.i18n ? AnkiApp.i18n.t('appPageTitle') : 'AnkiCreator: PDF to Anki Flashcards Creator';
        const nextTitle = AnkiApp.i18n ? AnkiApp.i18n.t(getNextThemeTitleKey()) : '';
        const toggleBtn = document.getElementById('btn-theme-toggle');
        if (toggleBtn) {
            toggleBtn.title = nextTitle;
            toggleBtn.setAttribute('aria-label', nextTitle);
        }
        syncMinimalModeToggleUi();
    });

    AnkiApp.themes = { applyTheme, applyThemeChoice, setMinimalMode, toggleMinimalMode, THEME_ORDER, THEME_CYCLE };
    applyTheme(initialTheme);
})();
