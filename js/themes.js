(() => {
    const { state, dom } = AnkiApp;

    const IS_IPAD_OR_TOUCH = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (IS_IPAD_OR_TOUCH) {
        document.documentElement.classList.add('is-touch');
    }

    const THEME_ORDER = ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
    const MINIMAL_MODE_STORAGE_KEY = 'anki_creator_minimal_mode';

    const SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"/></svg>';
    const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/></svg>';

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

        // Pastilles décoratives dans la barre PDF (visibles uniquement sur le thème Pastel)
        if (!document.querySelector('#pdf-toolbar .pastel-mac-dots')) {
            const toolbarLeft = document.querySelector('#pdf-toolbar > div:first-child');
            if (toolbarLeft) {
                const dotsHtml = `
                    <div class="pastel-mac-dots" aria-hidden="true">
                        <span class="pastel-mac-dot pastel-mac-dot-red"></span>
                        <span class="pastel-mac-dot pastel-mac-dot-yellow"></span>
                        <span class="pastel-mac-dot pastel-mac-dot-green"></span>
                    </div>`;
                toolbarLeft.insertAdjacentHTML('afterbegin', dotsHtml);
            }
        }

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
                            <span data-i18n="emptyPastelBar">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBar') : '✿ STUDIO PASTEL ✿'}</span>
                            <span class="pastel-empty-card-dots">♥ ✦ ♥</span>
                        </div>
                        <div class="pastel-empty-card-body">
                            <div class="pastel-bunny-float">
                                ${renderPixelSvg(PASTEL_SPRITES.heroBunny.grid, PASTEL_SPRITES.heroBunny.pal, 'pastel-hero-svg')}
                            </div>
                            <div class="pastel-pixel-divider" aria-hidden="true">
                                ${flw}${leaf}${flw}${leaf}${flw}
                            </div>
                            <p class="pastel-empty-title" data-i18n="emptyPastelTitle">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelTitle') : 'Bienvenue ✿'}</p>
                            <p class="pastel-empty-sub" data-i18n="emptyPastelSub">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelSub') : 'Ouvrez un PDF pour commencer vos fiches'}</p>
                            <div class="pastel-stamps-row" aria-hidden="true">
                                <span class="pastel-stamp pastel-stamp-pink">♥ ANKI CREATOR</span>
                                <span class="pastel-stamp pastel-stamp-green" data-i18n="emptyPastelBadgeOffline">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBadgeOffline') : '♣ 100% HORS-LIGNE'}</span>
                                <span class="pastel-stamp pastel-stamp-blue" data-i18n="emptyPastelBadgePixel">${AnkiApp.i18n ? AnkiApp.i18n.t('emptyPastelBadgePixel') : '★ MODE PIXEL'}</span>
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
        forest: { titleKey: 'themeForestTitle', nextIcon: THEME_ICONS.space, nextTitleKey: 'themeNextSpace', themeColor: '#171d18', colorScheme: 'dark' },
        space: { titleKey: 'themeSpaceTitle', nextIcon: THEME_ICONS.minimal, nextTitleKey: 'themeNextMinimal', themeColor: '#171a20', colorScheme: 'dark' },
        minimal: { titleKey: 'themeMinimalTitle', nextIcon: THEME_ICONS.scrapbook, nextTitleKey: 'themeNextScrapbook', themeColor: '#111216', colorScheme: 'dark' },
        scrapbook: { titleKey: 'themeScrapbookTitle', nextIcon: THEME_ICONS.pastel, nextTitleKey: 'themeNextPastel', themeColor: '#efe9dc', colorScheme: 'light' },
        pastel: { titleKey: 'themePastelTitle', nextIcon: THEME_ICONS.forest, nextTitleKey: 'themeNextForest', themeColor: '#ffe8f1', colorScheme: 'light' }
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

    // --- Toggle Clair / Sombre raffiné pour le thème Minimal ---
    const syncMinimalModeToggleUi = () => {
        const isLight = minimalMode === 'light';
        const toggleTitle = AnkiApp.i18n
            ? AnkiApp.i18n.t(isLight ? 'switchToDarkMode' : 'switchToLightMode')
            : (isLight ? 'Passer en mode sombre' : 'Passer en mode clair');
        const desktopToggle = document.getElementById('btn-minimal-mode-toggle');
        if (desktopToggle) {
            desktopToggle.setAttribute('aria-pressed', isLight ? 'false' : 'true');
            desktopToggle.title = toggleTitle;
            desktopToggle.setAttribute('aria-label', toggleTitle);
        }

        const mobileToggle = document.getElementById('btn-minimal-mode-toggle-mobile');
        if (mobileToggle) {
            mobileToggle.innerHTML = isLight ? MOON_SVG : SUN_SVG;
            mobileToggle.title = toggleTitle;
            mobileToggle.setAttribute('aria-label', toggleTitle);
        }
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

        if (state.currentTheme === 'minimal') {
            updateBrowserThemeColor(nextMode === 'light' ? '#fbfbfc' : '#111216', nextMode);
        }
    };

    const toggleMinimalMode = () => {
        setMinimalMode(minimalMode === 'dark' ? 'light' : 'dark', { animate: true });
    };

    const ensureMinimalModeToggles = () => {
        const desktopThemeBtn = document.getElementById('btn-theme-toggle');
        if (desktopThemeBtn && !document.getElementById('btn-minimal-mode-toggle')) {
            const btn = document.createElement('button');
            btn.id = 'btn-minimal-mode-toggle';
            btn.type = 'button';
            btn.className = 'minimal-mode-toggle';
            btn.innerHTML = `
                <span class="minimal-mode-thumb" aria-hidden="true"></span>
                <span class="minimal-mode-icon minimal-mode-icon-sun" aria-hidden="true">${SUN_SVG}</span>
                <span class="minimal-mode-icon minimal-mode-icon-moon" aria-hidden="true">${MOON_SVG}</span>
            `;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleMinimalMode();
            });
            desktopThemeBtn.insertAdjacentElement('beforebegin', btn);
        }

        const mobileThemeBtn = document.getElementById('btn-theme-toggle-mobile');
        if (mobileThemeBtn && !document.getElementById('btn-minimal-mode-toggle-mobile')) {
            const mBtn = document.createElement('button');
            mBtn.id = 'btn-minimal-mode-toggle-mobile';
            mBtn.type = 'button';
            mBtn.className = 'minimal-mode-toggle-mobile';
            mBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleMinimalMode();
            });
            mobileThemeBtn.insertAdjacentElement('beforebegin', mBtn);
        }

        syncMinimalModeToggleUi();
    };

    const buildForestParticles = () => {
        const forest = document.getElementById('forest-backdrop');
        if (!forest || forest.dataset.populated === 'true') return;
        forest.dataset.populated = 'true';

        const frag = document.createDocumentFragment();
        const leafCount = IS_IPAD_OR_TOUCH ? 10 : 16;
        const fireflyCount = IS_IPAD_OR_TOUCH ? 12 : 20;
        const sporeCount = IS_IPAD_OR_TOUCH ? 18 : 30;

        const leafPalette = ['#93be76', '#a8d48a', '#eab464', '#e5826f', '#c7cf74'];
        for (let i = 0; i < leafCount; i++) {
            const leaf = document.createElement('div');
            leaf.className = 'forest-leaf';
            const color = leafPalette[i % leafPalette.length];
            leaf.style.left = `${(4 + Math.random() * 92).toFixed(2)}%`;
            leaf.style.setProperty('--fall-dur', `${(10 + Math.random() * 9).toFixed(2)}s`);
            leaf.style.setProperty('--fall-delay', `${(-Math.random() * 16).toFixed(2)}s`);
            leaf.style.setProperty('--sway', `${((Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 22)).toFixed(0)}px`);
            leaf.style.setProperty('--leaf-op', (0.65 + Math.random() * 0.25).toFixed(2));
            leaf.innerHTML = `<svg width="6" height="6" viewBox="0 0 4 4" shape-rendering="crispEdges">
                <rect x="1" y="0" width="2" height="1" fill="${color}"/>
                <rect x="0" y="1" width="3" height="2" fill="${color}"/>
                <rect x="1" y="3" width="1" height="1" fill="${color}"/>
            </svg>`;
            frag.appendChild(leaf);
        }

        const fireflyColors = ['#f6d878', '#f9e69b', '#b8f28c'];
        for (let i = 0; i < fireflyCount; i++) {
            const ff = document.createElement('div');
            ff.className = 'forest-firefly';
            const size = Math.random() < 0.35 ? 3 : 2;
            ff.style.width = `${size}px`;
            ff.style.height = `${size}px`;
            ff.style.backgroundColor = fireflyColors[i % fireflyColors.length];
            ff.style.left = `${(3 + Math.random() * 94).toFixed(2)}%`;
            ff.style.top = `${(12 + Math.random() * 78).toFixed(2)}%`;
            ff.style.setProperty('--glow-dur', `${(2.2 + Math.random() * 2.8).toFixed(2)}s`);
            ff.style.setProperty('--float-dur', `${(5.5 + Math.random() * 5.5).toFixed(2)}s`);
            ff.style.setProperty('--delay', `${(-Math.random() * 6).toFixed(2)}s`);
            ff.style.setProperty('--fx', `${((Math.random() - 0.5) * 26).toFixed(0)}px`);
            ff.style.setProperty('--fy', `${(-8 - Math.random() * 18).toFixed(0)}px`);
            frag.appendChild(ff);
        }

        const sporeColors = ['#f6d878', '#87d6c0', '#f5eedc', '#a8d48a'];
        for (let i = 0; i < sporeCount; i++) {
            const sp = document.createElement('div');
            sp.className = 'forest-sparkle';
            const color = sporeColors[i % sporeColors.length];
            sp.style.left = `${(2 + Math.random() * 96).toFixed(2)}%`;
            sp.style.top = `${(4 + Math.random() * 88).toFixed(2)}%`;
            sp.style.setProperty('--dur', `${(2.4 + Math.random() * 3.8).toFixed(2)}s`);
            sp.style.setProperty('--delay', `${(-Math.random() * 4).toFixed(2)}s`);
            if (i % 6 === 0) {
                sp.innerHTML = `<svg width="6" height="6" viewBox="0 0 3 3" shape-rendering="crispEdges">
                    <rect x="1" y="0" width="1" height="3" fill="${color}"/>
                    <rect x="0" y="1" width="3" height="1" fill="${color}"/>
                </svg>`;
            } else {
                const size = Math.random() < 0.3 ? 2 : 1;
                sp.style.width = `${size}px`;
                sp.style.height = `${size}px`;
                sp.style.backgroundColor = color;
            }
            frag.appendChild(sp);
        }
        forest.appendChild(frag);
    };

    const buildSpaceStarfield = () => {
        const field = document.getElementById('space-starfield');
        if (!field || field.dataset.populated === 'true') return;
        field.dataset.populated = 'true';

        const frag = document.createDocumentFragment();
        const starCount = IS_IPAD_OR_TOUCH ? 36 : 64;
        const starColors = ['#dce4f0', '#7de2e6', '#d4e66c', '#f28b9c', '#ecc06d', '#9ba8bd'];
        for (let i = 0; i < starCount; i++) {
            const star = document.createElement('div');
            star.className = 'space-star';
            const size = Math.random() < 0.22 ? 3 : (Math.random() < 0.55 ? 2 : 1);
            star.style.width = `${size}px`;
            star.style.height = `${size}px`;
            star.style.backgroundColor = Math.random() < 0.65 ? '#dce4f0' : starColors[Math.floor(Math.random() * starColors.length)];
            star.style.left = `${(Math.random() * 98).toFixed(2)}%`;
            star.style.top = `${(Math.random() * 98).toFixed(2)}%`;
            star.style.setProperty('--dur', `${(2.2 + Math.random() * 4.5).toFixed(2)}s`);
            star.style.setProperty('--delay', `${(Math.random() * 4).toFixed(2)}s`);
            star.style.setProperty('--min-op', (0.15 + Math.random() * 0.25).toFixed(2));
            star.style.setProperty('--max-op', (0.65 + Math.random() * 0.35).toFixed(2));
            frag.appendChild(star);
        }
        field.appendChild(frag);
    };

    const buildPastelRoomParticles = () => {
        const room = document.getElementById('pastel-room-backdrop');
        if (!room || room.dataset.populated === 'true') return;
        room.dataset.populated = 'true';

        const frag = document.createDocumentFragment();
        const driftCount = IS_IPAD_OR_TOUCH ? 8 : 14;
        const twinkleCount = IS_IPAD_OR_TOUCH ? 10 : 16;

        const heartSvg = (fill) =>
            `<svg width="10" height="9" viewBox="0 0 7 6" shape-rendering="crispEdges">
                <rect x="1" y="0" width="2" height="1" fill="${fill}"/>
                <rect x="4" y="0" width="2" height="1" fill="${fill}"/>
                <rect x="0" y="1" width="7" height="2" fill="${fill}"/>
                <rect x="1" y="3" width="5" height="1" fill="${fill}"/>
                <rect x="2" y="4" width="3" height="1" fill="${fill}"/>
                <rect x="3" y="5" width="1" height="1" fill="${fill}"/>
            </svg>`;

        const leafSvg = (fill) =>
            `<svg width="10" height="10" viewBox="0 0 7 7" shape-rendering="crispEdges">
                <rect x="1" y="0" width="2" height="2" fill="${fill}"/>
                <rect x="4" y="0" width="2" height="2" fill="${fill}"/>
                <rect x="0" y="2" width="7" height="2" fill="${fill}"/>
                <rect x="1" y="4" width="2" height="2" fill="${fill}"/>
                <rect x="4" y="4" width="2" height="2" fill="${fill}"/>
                <rect x="3" y="5" width="1" height="2" fill="${fill}"/>
            </svg>`;

        const petalSvg = (fill) =>
            `<svg width="8" height="8" viewBox="0 0 5 5" shape-rendering="crispEdges">
                <rect x="1" y="0" width="3" height="1" fill="${fill}"/>
                <rect x="0" y="1" width="5" height="2" fill="${fill}"/>
                <rect x="1" y="3" width="3" height="1" fill="${fill}"/>
                <rect x="2" y="4" width="1" height="1" fill="${fill}"/>
            </svg>`;

        const driftPalette = ['#f7a2c4', '#86c970', '#ffbdd7', '#a2d98e', '#f9b3cf'];
        for (let i = 0; i < driftCount; i++) {
            const p = document.createElement('div');
            p.className = 'pastel-particle';
            p.style.left = `${(6 + Math.random() * 88).toFixed(2)}%`;
            p.style.setProperty('--pastel-dur', `${(11 + Math.random() * 9).toFixed(2)}s`);
            p.style.setProperty('--pastel-delay', `${(-Math.random() * 16).toFixed(2)}s`);
            p.style.setProperty('--pastel-sway', `${((Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 20)).toFixed(0)}px`);
            p.style.setProperty('--pastel-op', (0.55 + Math.random() * 0.25).toFixed(2));
            const color = driftPalette[i % driftPalette.length];
            if (i % 3 === 0) p.innerHTML = heartSvg(color);
            else if (i % 3 === 1) p.innerHTML = leafSvg('#82c76c');
            else p.innerHTML = petalSvg('#f9b4cf');
            frag.appendChild(p);
        }

        const sparklePalette = ['#f6d465', '#f79ec1', '#9ed688', '#8ec2f0'];
        for (let i = 0; i < twinkleCount; i++) {
            const sp = document.createElement('div');
            sp.className = 'pastel-twinkle';
            sp.style.left = `${(4 + Math.random() * 92).toFixed(2)}%`;
            sp.style.top = `${(12 + Math.random() * 80).toFixed(2)}%`;
            sp.style.setProperty('--pastel-dur', `${(2.4 + Math.random() * 3.2).toFixed(2)}s`);
            sp.style.setProperty('--pastel-delay', `${(-Math.random() * 4).toFixed(2)}s`);
            const color = sparklePalette[i % sparklePalette.length];
            sp.innerHTML = `<svg width="9" height="9" viewBox="0 0 5 5" shape-rendering="crispEdges">
                <rect x="2" y="0" width="1" height="5" fill="${color}"/>
                <rect x="0" y="2" width="5" height="1" fill="${color}"/>
                <rect x="2" y="2" width="1" height="1" fill="#ffffff"/>
            </svg>`;
            frag.appendChild(sp);
        }

        room.appendChild(frag);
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

        if (validTheme === 'space') buildSpaceStarfield();
        else if (validTheme === 'forest') buildForestParticles();
        else if (validTheme === 'pastel') buildPastelRoomParticles();

        const meta = THEME_META[validTheme];
        const toggleBtn = document.getElementById('btn-theme-toggle');
        const toggleIcon = document.getElementById('theme-toggle-icon');

        document.title = AnkiApp.i18n ? AnkiApp.i18n.t(meta.titleKey) : 'AnkiCreator';
        if (validTheme === 'minimal') {
            updateBrowserThemeColor(minimalMode === 'light' ? '#fbfbfc' : '#111216', minimalMode);
        } else {
            updateBrowserThemeColor(meta.themeColor, meta.colorScheme);
        }

        const nextTitle = AnkiApp.i18n ? AnkiApp.i18n.t(meta.nextTitleKey) : '';
        if (toggleIcon) toggleIcon.innerHTML = meta.nextIcon;
        if (toggleBtn) toggleBtn.title = nextTitle;

        const mobileToggleBtn = document.getElementById('btn-theme-toggle-mobile');
        const mobileToggleIcon = document.getElementById('theme-toggle-icon-mobile');
        if (mobileToggleIcon) mobileToggleIcon.innerHTML = meta.nextIcon;
        if (mobileToggleBtn) mobileToggleBtn.title = nextTitle;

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
    };

    const desktopThemeBtn = document.getElementById('btn-theme-toggle');
    desktopThemeBtn?.addEventListener('click', () => {
        const idx = THEME_ORDER.indexOf(state.currentTheme);
        const nextIdx = (idx + 1) % THEME_ORDER.length;
        applyTheme(THEME_ORDER[nextIdx]);
    });

    // Restaurer le thème sauvegardé
    let initialTheme = state.currentTheme;
    try {
        const saved = localStorage.getItem('anki_creator_theme');
        if (saved && THEME_ORDER.includes(saved)) initialTheme = saved;
    } catch {}

    window.addEventListener('anki-lang-changed', () => {
        const meta = THEME_META[state.currentTheme] || THEME_META.forest;
        document.title = AnkiApp.i18n ? AnkiApp.i18n.t(meta.titleKey) : 'AnkiCreator';
        const nextTitle = AnkiApp.i18n ? AnkiApp.i18n.t(meta.nextTitleKey) : '';
        const toggleBtn = document.getElementById('btn-theme-toggle');
        const mobileToggleBtn = document.getElementById('btn-theme-toggle-mobile');
        if (toggleBtn) toggleBtn.title = nextTitle;
        if (mobileToggleBtn) mobileToggleBtn.title = nextTitle;
        syncMinimalModeToggleUi();
    });

    AnkiApp.themes = { applyTheme, setMinimalMode, toggleMinimalMode, THEME_ORDER };
    applyTheme(initialTheme);
})();
