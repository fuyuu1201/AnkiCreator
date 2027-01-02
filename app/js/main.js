(() => {
    const { state, dom, editor, pdf, anki, undo, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    // Détection iPad uniquement (Mac inchangé)
    const IS_IPAD = /iPad/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (IS_IPAD) {
        document.documentElement.classList.add('is-ipad');
    }

    // Adaptation dynamique de la hauteur sur iPad / Safari (sans recalcul inutile de :root au scroll)
    let lastAppHeight = -1;
    let lastHasScrollAbove = null;
    let scrollShadowRaf = 0;

    const leftPanelScroll = document.getElementById('left-panel-scroll');
    const leftPanelFooter = document.getElementById('left-panel-footer');

    const updateLeftPanelScrollShadow = () => {
        scrollShadowRaf = 0;
        if (!leftPanelScroll || !leftPanelFooter) return;
        const hasMore = (leftPanelScroll.scrollHeight - leftPanelScroll.scrollTop - leftPanelScroll.clientHeight) > 6;
        if (hasMore !== lastHasScrollAbove) {
            lastHasScrollAbove = hasMore;
            leftPanelFooter.classList.toggle('has-scroll-above', hasMore);
        }
    };

    const scheduleLeftPanelScrollShadow = () => {
        if (!scrollShadowRaf) {
            scrollShadowRaf = requestAnimationFrame(updateLeftPanelScrollShadow);
        }
    };

    const syncViewportHeight = () => {
        const vv = window.visualViewport;
        const height = Math.round(vv ? vv.height : window.innerHeight);
        // Ne réécrit --app-height que si la hauteur a réellement changé (évite le recalcul global des variables CSS dans Safari)
        if (height > 0 && height !== lastAppHeight) {
            lastAppHeight = height;
            document.documentElement.style.setProperty('--app-height', `${height}px`);
            scheduleLeftPanelScrollShadow();
        }
        if (window.scrollY !== 0 || window.scrollX !== 0) {
            window.scrollTo(0, 0);
        }
    };

    leftPanelScroll?.addEventListener('scroll', scheduleLeftPanelScrollShadow, { passive: true });
    if (leftPanelScroll && 'ResizeObserver' in window) {
        const ro = new ResizeObserver(scheduleLeftPanelScrollShadow);
        ro.observe(leftPanelScroll);
    }

    syncViewportHeight();
    scheduleLeftPanelScrollShadow();
    window.addEventListener('resize', syncViewportHeight, { passive: true });
    window.visualViewport?.addEventListener('resize', syncViewportHeight, { passive: true });

    // --- Bulle explicative au clic sur le point de statut AnkiConnect ---
    const statusPill = document.getElementById('status-pill');
    const statusDot = document.getElementById('status-dot');
    const statusText = document.getElementById('status-text');
    const statusPopover = document.getElementById('status-popover');
    const statusPopoverDot = document.getElementById('status-popover-dot');
    const statusPopoverTitle = document.getElementById('status-popover-title');
    const statusPopoverDesc = document.getElementById('status-popover-desc');
    const btnCloseStatusPopover = document.getElementById('btn-close-status-popover');
    const btnRecheckAnki = document.getElementById('btn-recheck-anki');
    const apkgPathWrapper = document.getElementById('apkg-path-config-wrapper');

    const isAnkiConnectedNow = () => {
        if (statusDot && (statusDot.classList.contains('bg-green-500') || statusDot.classList.contains('bg-emerald-500'))) {
            return true;
        }
        const txt = (statusText?.textContent || '').trim().toLowerCase();
        if (txt.includes('déconnect') || txt.includes('deconnect') || txt.includes('disconnect')) return false;
        if (txt.includes('connect')) return true;
        return false;
    };

    const syncStatusPopoverContent = () => {
        if (!statusPopover) return;
        const connected = isAnkiConnectedNow();
        if (statusPopoverDot) {
            statusPopoverDot.className = `w-2.5 h-2.5 rounded-full shrink-0 ${connected ? 'bg-green-500' : 'bg-red-500'}`;
        }
        if (statusPopoverTitle) {
            statusPopoverTitle.textContent = connected ? t('ankiConnectedTitle') : t('ankiDisconnectedTitle');
        }
        if (statusPopoverDesc) {
            statusPopoverDesc.textContent = connected
                ? t('ankiConnectedDesc')
                : t('ankiDisconnectedDesc');
        }
        if (statusPill) {
            statusPill.title = connected
                ? t('ankiPillConnectedTitle')
                : t('ankiPillDisconnectedTitle');
        }
    };

    const closeStatusPopover = () => {
        if (!statusPopover || statusPopover.classList.contains('hidden')) return;
        statusPopover.classList.add('hidden');
        statusPill?.setAttribute('aria-expanded', 'false');
    };

    const positionStatusPopover = () => {
        if (!statusPill || !statusPopover || statusPopover.classList.contains('hidden')) return;
        const rect = statusPill.getBoundingClientRect();
        const popWidth = statusPopover.offsetWidth || 256;
        const left = Math.max(8, Math.min(window.innerWidth - popWidth - 8, rect.left + rect.width / 2 - popWidth / 2));
        const top = rect.bottom + 8;
        statusPopover.style.left = `${Math.round(left)}px`;
        statusPopover.style.top = `${Math.round(top)}px`;
    };

    const toggleStatusPopover = () => {
        if (!statusPopover) return;
        if (!statusPopover.classList.contains('hidden')) {
            closeStatusPopover();
            return;
        }
        syncStatusPopoverContent();
        statusPopover.classList.remove('hidden');
        statusPill?.setAttribute('aria-expanded', 'true');
        positionStatusPopover();
    };

    statusPill?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleStatusPopover();
    });

    btnCloseStatusPopover?.addEventListener('click', closeStatusPopover);
    btnRecheckAnki?.addEventListener('click', () => {
        anki?.checkAnki?.();
        setTimeout(syncStatusPopoverContent, 450);
    });

    document.addEventListener('click', (e) => {
        if (!statusPopover || statusPopover.classList.contains('hidden')) return;
        if (!statusPopover.contains(e.target) && !statusPill?.contains(e.target)) {
            closeStatusPopover();
        }
    });

    window.addEventListener('resize', positionStatusPopover, { passive: true });

    // Synchronise la classe html.is-apkg-mode (pour l'en-tête adaptatif & fermeture auto de la bulle)
    const syncAppModeUi = () => {
        const isApkg = state.appMode === 'apkg' || (apkgPathWrapper && !apkgPathWrapper.classList.contains('hidden'));
        document.documentElement.classList.toggle('is-apkg-mode', Boolean(isApkg));
        if (isApkg) closeStatusPopover();
    };

    if (apkgPathWrapper && 'MutationObserver' in window) {
        new MutationObserver(syncAppModeUi).observe(apkgPathWrapper, { attributes: true, attributeFilter: ['class'] });
    }
    if ((statusText || statusDot) && 'MutationObserver' in window) {
        const statusObs = new MutationObserver(syncStatusPopoverContent);
        if (statusText) statusObs.observe(statusText, { childList: true, characterData: true, subtree: true });
        if (statusDot) statusObs.observe(statusDot, { attributes: true, attributeFilter: ['class'] });
    }

    // --- Menu déroulant des paquets Anki : plus grand verticalement & replié par défaut ---
    const initCollapsibleDeckTree = () => {
        const deckDropdown = dom.deckDropdown || document.getElementById('deck-dropdown');
        const deckList = document.getElementById('deck-list');
        const deckSearchInput = dom.deckSearchInput || document.getElementById('deck-search');
        const btnToggleAll = document.getElementById('btn-deck-toggle-all');
        if (!deckDropdown || !deckList) return;

        const expandedDecks = new Set();
        let isTransforming = false;
        let deckListObserver = null;
        let currentParentPaths = [];
        let isCurrentViewFiltered = false;

        const CHEVRON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>';

        const updateDropdownMaxHeight = () => {
            if (deckDropdown.classList.contains('hidden')) return;
            const rect = deckDropdown.getBoundingClientRect();
            const footerTop = leftPanelFooter ? leftPanelFooter.getBoundingClientRect().top : window.innerHeight;
            const available = Math.max(200, Math.floor(footerTop - rect.top - 12));
            deckDropdown.style.maxHeight = `${available}px`;
        };

        const getCleanItemLabel = (el) => {
            const clone = el.cloneNode(true);
            clone.querySelectorAll('.deck-tree-toggle, .deck-tree-count, .deck-tree-spacer').forEach((n) => n.remove());
            return clone.textContent.replace(/^[↳└├─▸▾\s]+/, '').replace(/[✓✔\s]+$/, '').trim();
        };

        const resolvePathsForItems = (items) => {
            const allDecks = Array.isArray(state.ankiDecks) ? state.ankiDecks : [];
            const filteredDecks = Array.isArray(state.filteredDecks) ? state.filteredDecks : [];
            const allSet = new Set(allDecks);

            // 0. Correspondance directe via data-index et state.filteredDecks (exacte même avec homonymes ou coche ✓)
            if (filteredDecks.length > 0) {
                const byIndex = items.map((el) => {
                    const rawIdx = el.dataset?.index;
                    if (rawIdx === undefined || rawIdx === '') return null;
                    const idx = Number(rawIdx);
                    return Number.isInteger(idx) && idx >= 0 && idx < filteredDecks.length
                        ? filteredDecks[idx]
                        : null;
                });
                if (byIndex.every(Boolean)) return byIndex;
            }

            // 1. Attributs explicites (data-deck, title, etc.)
            const explicit = items.map((el) => {
                const cand = el.dataset?.deck || el.getAttribute('data-deck') || el.dataset?.value || el.dataset?.name || el.getAttribute('title') || '';
                return cand && allSet.has(cand) ? cand : null;
            });
            if (explicit.every(Boolean)) return explicit;

            // 2. Correspondance exacte avec la liste filtrée ou complète
            const labels = items.map(getCleanItemLabel);
            const q = (deckSearchInput?.value || '').trim().toLowerCase();
            const candidateLists = [];

            if (q && allDecks.length > 0) {
                const filtered = allDecks.filter((d) => d.toLowerCase().includes(q));
                candidateLists.push(filtered, [...filtered].sort(), [...filtered].sort((a, b) => a.localeCompare(b)));
            }
            if (allDecks.length > 0 && items.length === allDecks.length) {
                candidateLists.push(allDecks, [...allDecks].sort(), [...allDecks].sort((a, b) => a.localeCompare(b)));
            }

            for (const list of candidateLists) {
                if (list.length !== items.length) continue;
                const exact = list.every((d, i) => d.split('::').pop().trim() === labels[i]);
                if (exact) return list;
            }

            // 3. Repli séquentiel
            const used = new Set();
            return items.map((el, i) => {
                if (explicit[i]) {
                    used.add(explicit[i]);
                    return explicit[i];
                }
                const lbl = labels[i];
                const match = allDecks.find((d) => !used.has(d) && d.split('::').pop().trim() === lbl);
                if (match) {
                    used.add(match);
                    return match;
                }
                return lbl;
            });
        };

        const updateToggleAllButton = () => {
            if (!btnToggleAll) return;
            if (isCurrentViewFiltered || currentParentPaths.length === 0) {
                btnToggleAll.classList.add('hidden');
                return;
            }
            btnToggleAll.classList.remove('hidden');
            btnToggleAll.textContent = expandedDecks.size > 0 ? t('collapseAll') : t('expandAll');
        };

        const applyTreeVisibility = () => {
            const rows = deckList.querySelectorAll(':scope > .deck-tree-row');
            rows.forEach((row) => {
                const path = row.dataset.treePath || '';
                const ancestorsRaw = row.dataset.treeAncestors || '';
                const ancestors = ancestorsRaw ? ancestorsRaw.split('\x1f') : [];

                const visible = isCurrentViewFiltered || ancestors.every((anc) => expandedDecks.has(anc));
                row.classList.toggle('deck-tree-hidden', !visible);

                const toggleBtn = row.querySelector(':scope > .deck-tree-toggle');
                if (toggleBtn) {
                    const isOpen = isCurrentViewFiltered || expandedDecks.has(path);
                    toggleBtn.classList.toggle('is-expanded', isOpen);
                    toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                }
            });
            updateToggleAllButton();
        };

        const enhanceDeckList = () => {
            if (isTransforming) return;
            const rawItems = Array.from(deckList.children).filter((el) => el.nodeType === 1);
            if (rawItems.length === 0) {
                currentParentPaths = [];
                updateToggleAllButton();
                return;
            }
            // Ne touche pas à un éventuel message "Aucun paquet trouvé"
            if (rawItems.length === 1 && state.ankiDecks.length > 0 && rawItems[0].dataset?.index === undefined && !rawItems[0].dataset?.deck && !state.ankiDecks.some((d) => d.split('::').pop().trim() === getCleanItemLabel(rawItems[0]))) {
                currentParentPaths = [];
                updateToggleAllButton();
                return;
            }

            isTransforming = true;
            deckListObserver?.disconnect();
            try {
                const paths = resolvePathsForItems(rawItems);
                const allDecksCount = Array.isArray(state.ankiDecks) ? state.ankiDecks.length : 0;
                isCurrentViewFiltered = allDecksCount > 0 && rawItems.length < allDecksCount;

                const entries = rawItems.map((el, i) => {
                    const path = paths[i] || '';
                    const parts = path.split('::');
                    return { el, path, parts, parentPath: null, children: [], descendantCount: 0 };
                });

                const byPath = new Map();
                entries.forEach((entry) => {
                    if (entry.path && !byPath.has(entry.path)) {
                        byPath.set(entry.path, entry);
                    }
                });

                const roots = [];
                entries.forEach((entry) => {
                    let parent = null;
                    for (let len = entry.parts.length - 1; len >= 1; len--) {
                        const cand = entry.parts.slice(0, len).join('::');
                        if (byPath.has(cand)) {
                            parent = byPath.get(cand);
                            break;
                        }
                    }
                    if (parent) {
                        entry.parentPath = parent.path;
                        parent.children.push(entry);
                    } else {
                        roots.push(entry);
                    }
                });

                const sortNodes = (list) => {
                    list.sort((a, b) => a.parts[a.parts.length - 1].localeCompare(b.parts[b.parts.length - 1], 'fr', { numeric: true, sensitivity: 'base' }));
                    list.forEach((node) => sortNodes(node.children));
                };
                sortNodes(roots);

                const computeDescendants = (node) => {
                    let total = node.children.length;
                    for (const ch of node.children) total += computeDescendants(ch);
                    node.descendantCount = total;
                    return total;
                };
                roots.forEach(computeDescendants);

                const ordered = [];
                const parentPaths = [];
                const walk = (node, ancestors) => {
                    ordered.push({ node, ancestors });
                    if (node.descendantCount > 0) parentPaths.push(node.path);
                    const nextAncestors = [...ancestors, node.path];
                    node.children.forEach((ch) => walk(ch, nextAncestors));
                };
                roots.forEach((r) => walk(r, []));

                currentParentPaths = parentPaths;

                const frag = document.createDocumentFragment();
                ordered.forEach(({ node, ancestors }) => {
                    const { el } = node;
                    el.querySelectorAll(':scope > .deck-tree-toggle, :scope > .deck-tree-count, :scope > .deck-tree-spacer').forEach((n) => n.remove());

                    el.classList.add('deck-tree-row');
                    el.style.setProperty('--deck-depth', String(ancestors.length));
                    el.dataset.treePath = node.path;
                    el.dataset.treeAncestors = ancestors.join('\x1f');

                    if (node.descendantCount > 0) {
                        const toggleBtn = document.createElement('span');
                        toggleBtn.setAttribute('role', 'button');
                        toggleBtn.tabIndex = 0;
                        toggleBtn.className = 'deck-tree-toggle';
                        toggleBtn.title = t('toggleSubdecksTitle');
                        toggleBtn.setAttribute('aria-label', t('toggleSubdecksAria'));
                        toggleBtn.innerHTML = CHEVRON_SVG;

                        const handleToggle = (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (expandedDecks.has(node.path)) {
                                expandedDecks.delete(node.path);
                            } else {
                                expandedDecks.add(node.path);
                            }
                            applyTreeVisibility();
                        };

                        toggleBtn.addEventListener('mousedown', (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                        });
                        toggleBtn.addEventListener('click', handleToggle);
                        toggleBtn.addEventListener('keydown', (e) => {
                            if (e.key === 'Enter' || e.key === ' ') handleToggle(e);
                        });
                        el.insertBefore(toggleBtn, el.firstChild);

                        const badge = document.createElement('span');
                        badge.className = 'deck-tree-count';
                        badge.textContent = String(node.descendantCount);
                        badge.title = t('subdecksTitle', {
                            count: node.descendantCount,
                            s: i18n ? i18n.plural(node.descendantCount) : (node.descendantCount > 1 ? 's' : '')
                        });
                        el.appendChild(badge);
                    } else if (parentPaths.length > 0) {
                        const spacer = document.createElement('span');
                        spacer.className = 'deck-tree-spacer';
                        spacer.setAttribute('aria-hidden', 'true');
                        el.insertBefore(spacer, el.firstChild);
                    }

                    frag.appendChild(el);
                });

                deckList.appendChild(frag);
                applyTreeVisibility();
                updateDropdownMaxHeight();
            } finally {
                isTransforming = false;
                deckListObserver?.observe(deckList, { childList: true });
            }
        };

        btnToggleAll?.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
        });
        btnToggleAll?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (expandedDecks.size > 0) {
                expandedDecks.clear();
            } else {
                currentParentPaths.forEach((p) => expandedDecks.add(p));
            }
            applyTreeVisibility();
        });

        let wasHidden = deckDropdown.classList.contains('hidden');
        new MutationObserver(() => {
            const isHiddenNow = deckDropdown.classList.contains('hidden');
            if (wasHidden && !isHiddenNow) {
                // Toujours démarrer replié à l'ouverture du menu et utiliser toute la hauteur disponible
                expandedDecks.clear();
                applyTreeVisibility();
                requestAnimationFrame(() => {
                    updateDropdownMaxHeight();
                    deckList.scrollTop = 0;
                });
            }
            wasHidden = isHiddenNow;
        }).observe(deckDropdown, { attributes: true, attributeFilter: ['class'] });

        deckListObserver = new MutationObserver(() => {
            enhanceDeckList();
        });
        deckListObserver.observe(deckList, { childList: true });

        window.addEventListener('resize', updateDropdownMaxHeight, { passive: true });
        leftPanelScroll?.addEventListener('scroll', updateDropdownMaxHeight, { passive: true });
        window.addEventListener('anki-lang-changed', updateToggleAllButton);
    };

    initCollapsibleDeckTree();

    // Retour tactile sur les boutons (uniquement sur les thèmes animés)
    document.addEventListener('click', (e) => {
        if (state.currentTheme !== 'forest' && state.currentTheme !== 'space') return;
        const btn = e.target.closest('button');
        if (!btn) return;
        btn.classList.remove('btn-clicked');
        void btn.offsetWidth;
        btn.classList.add('btn-clicked');
    });

    // Séparateur redimensionnable (souris + tactile via Pointer Events)
    let isResizing = false;
    let activeResizePointerId = null;

    dom.resizer.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        isResizing = true;
        activeResizePointerId = e.pointerId;
        dom.resizer.setPointerCapture(e.pointerId);
        dom.resizer.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    });

    dom.resizer.addEventListener('pointermove', (e) => {
        if (!isResizing || e.pointerId !== activeResizePointerId) return;
        const newWidth = Math.max(240, Math.min(window.innerWidth * 0.7, e.clientX));
        dom.leftPanel.style.width = `${newWidth}px`;
        positionStatusPopover();
    });

    const stopResizing = (e) => {
        if (!isResizing) return;
        if (activeResizePointerId !== null && e?.pointerId === activeResizePointerId) {
            try {
                if (dom.resizer.hasPointerCapture?.(activeResizePointerId)) {
                    dom.resizer.releasePointerCapture(activeResizePointerId);
                }
            } catch {}
        }
        isResizing = false;
        activeResizePointerId = null;
        dom.resizer.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    };

    dom.resizer.addEventListener('pointerup', stopResizing);
    dom.resizer.addEventListener('pointercancel', stopResizing);

    // Panneau Configuration, Clavier Math repliable & Modale d'aide
    const btnToggleConfig = document.getElementById('btn-toggle-config');
    btnToggleConfig?.addEventListener('click', () => {
        const content = document.getElementById('config-content');
        content.classList.toggle('hidden');
        content.classList.toggle('flex');
        document.getElementById('config-chevron').classList.toggle('rotate-180');
        btnToggleConfig.setAttribute('aria-expanded', String(!content.classList.contains('hidden')));
    });

    // Mobile : on replie Configuration au démarrage pour laisser la place à l'éditeur de carte
    if (window.matchMedia?.('(max-width: 767px)').matches && btnToggleConfig?.getAttribute('aria-expanded') === 'true') {
        btnToggleConfig.click();
    }

    const mathContent = document.getElementById('math-content');
    const mathChevron = document.getElementById('math-chevron');
    const mathToggleBtn = document.getElementById('btn-toggle-math');
    const setMathKeyboardOpen = (isOpen) => {
        if (!mathContent) return;
        mathContent.classList.toggle('hidden', !isOpen);
        mathContent.classList.toggle('flex', isOpen);
        mathChevron?.classList.toggle('rotate-180', isOpen);
        mathToggleBtn?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        try { localStorage.setItem('anki_math_kb_open', isOpen ? '1' : '0'); } catch {}
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };
    let savedMathOpen = false;
    try { savedMathOpen = localStorage.getItem('anki_math_kb_open') === '1'; } catch {}
    setMathKeyboardOpen(savedMathOpen);
    document.getElementById('math-kb-header')?.addEventListener('click', (e) => {
        if (e.target.closest('#btn-customize-math-shortcuts')) return;
        setMathKeyboardOpen(mathContent.classList.contains('hidden'));
    });

    const tagsContent = document.getElementById('tags-content');
    const tagsChevron = document.getElementById('tags-chevron');
    const tagsToggleBtn = document.getElementById('btn-toggle-tags');
    const setTagsOpen = (isOpen) => {
        if (!tagsContent) return;
        tagsContent.classList.toggle('hidden', !isOpen);
        tagsContent.classList.toggle('flex', isOpen);
        tagsChevron?.classList.toggle('rotate-180', isOpen);
        tagsToggleBtn?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        try { localStorage.setItem('anki_tags_open', isOpen ? '1' : '0'); } catch {}
        AnkiApp.editor?.syncTagsHeaderSummary?.();
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };
    let savedTagsOpen = false;
    try { savedTagsOpen = localStorage.getItem('anki_tags_open') === '1'; } catch {}
    setTagsOpen(savedTagsOpen);
    tagsToggleBtn?.addEventListener('click', () => {
        setTagsOpen(tagsContent.classList.contains('hidden'));
    });

    const syncModelSummaryLabel = () => {
        const lbl = document.getElementById('model-summary-label');
        if (lbl && dom.modelInput) lbl.textContent = dom.modelInput.value.trim() || t('defaultModelName');
    };
    dom.modelInput?.addEventListener('input', syncModelSummaryLabel);
    syncModelSummaryLabel();

    // Animation fluide multi-navigateurs du sous-tiroir Modèle / Qualité
    const configAdvDetails = document.getElementById('config-advanced-details');
    const configAdvSummary = configAdvDetails?.querySelector(':scope > summary');
    let configAdvCloseTimer = null;
    if (configAdvDetails && configAdvSummary) {
        if (configAdvDetails.open) configAdvDetails.classList.add('is-expanded');
        configAdvSummary.addEventListener('click', (e) => {
            e.preventDefault();
            clearTimeout(configAdvCloseTimer);
            const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            if (configAdvDetails.classList.contains('is-expanded')) {
                configAdvDetails.classList.remove('is-expanded');
                if (reduceMotion) {
                    configAdvDetails.classList.remove('is-closing');
                    configAdvDetails.open = false;
                } else {
                    configAdvDetails.classList.add('is-closing');
                    configAdvCloseTimer = setTimeout(() => {
                        configAdvDetails.open = false;
                        configAdvDetails.classList.remove('is-closing');
                    }, 220);
                }
            } else {
                configAdvDetails.classList.remove('is-closing');
                configAdvDetails.open = true;
                void configAdvDetails.offsetHeight;
                configAdvDetails.classList.add('is-expanded');
            }
        });
    }

    const settingsModal = document.getElementById('settings-modal');
    const settingsTabs = Array.from(document.querySelectorAll('#settings-tabs [role="tab"]'));
    const settingsPanelGeneral = document.getElementById('settings-panel-general');
    const settingsPanelSync = document.getElementById('settings-panel-sync');

    const setSettingsTab = (tabName = 'general', { focusTab = false } = {}) => {
        const active = tabName === 'sync' ? 'sync' : 'general';
        for (const tab of settingsTabs) {
            const isSelected = tab.getAttribute('data-settings-tab') === active;
            tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
            tab.setAttribute('tabindex', isSelected ? '0' : '-1');
            tab.classList.toggle('is-active', isSelected);
            if (isSelected && focusTab) tab.focus();
        }
        if (settingsPanelGeneral) {
            const show = active === 'general';
            settingsPanelGeneral.hidden = !show;
            settingsPanelGeneral.classList.toggle('hidden', !show);
        }
        if (settingsPanelSync) {
            const show = active === 'sync';
            settingsPanelSync.hidden = !show;
            settingsPanelSync.classList.toggle('hidden', !show);
        }
    };

    for (const tab of settingsTabs) {
        tab.addEventListener('click', () => {
            setSettingsTab(tab.getAttribute('data-settings-tab') || 'general');
        });
        tab.addEventListener('keydown', (e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            const idx = settingsTabs.indexOf(tab);
            let nextIdx = idx;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % settingsTabs.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + settingsTabs.length) % settingsTabs.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = settingsTabs.length - 1;
            const nextTab = settingsTabs[nextIdx];
            setSettingsTab(nextTab?.getAttribute('data-settings-tab') || 'general', { focusTab: true });
        });
    }

    const openSettingsModal = (initialTab = 'general') => {
        if (!settingsModal) return;
        const tab = (initialTab === 'sync' || initialTab === 'general') ? initialTab : 'general';
        setSettingsTab(tab);
        settingsModal.classList.remove('hidden');
        AnkiApp.modalFocus?.activate(settingsModal);
        AnkiApp.cloudSync?.prewarm?.();
    };
    const closeSettingsModal = (options = {}) => {
        if (!settingsModal || settingsModal.classList.contains('hidden')) return;
        settingsModal.classList.add('hidden');
        AnkiApp.cloudSync?.clearRecoveryKeyDisplay?.();
        AnkiApp.modalFocus?.deactivate(settingsModal, { restoreFocus: options.restoreFocus !== false });
    };
    document.getElementById('btn-settings')?.addEventListener('click', () => openSettingsModal('general'));
    document.getElementById('btn-close-settings-modal')?.addEventListener('click', () => closeSettingsModal());
    settingsModal?.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettingsModal(); });

    const modal = document.getElementById('tutorial-modal');
    const openHelpModal = () => {
        if (!modal) return;
        modal.classList.remove('hidden');
        AnkiApp.modalFocus?.activate(modal);
    };
    const closeHelpModal = (options = {}) => {
        if (!modal || modal.classList.contains('hidden')) return;
        modal.classList.add('hidden');
        AnkiApp.modalFocus?.deactivate(modal, { restoreFocus: options.restoreFocus !== false });
    };
    AnkiApp.ui = { setMathKeyboardOpen, setTagsOpen, syncModelSummaryLabel, setSettingsTab, openSettingsModal, closeSettingsModal, closeHelpModal };
    document.getElementById('btn-help').addEventListener('click', openHelpModal);
    document.getElementById('btn-close-modal').addEventListener('click', () => closeHelpModal());
    modal.addEventListener('click', (e) => { if (e.target === modal) closeHelpModal(); });

    // Économie de batterie quand l'onglet passe en arrière-plan
    document.addEventListener('visibilitychange', () => {
        document.documentElement.classList.toggle('page-hidden', document.hidden);
    });

    // Raccourcis clavier globaux
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && statusPopover && !statusPopover.classList.contains('hidden')) {
            e.preventDefault();
            closeStatusPopover();
            return;
        }

        const webpStageEl = document.getElementById('webp-image-stage');
        if (e.key === 'Escape' && webpStageEl && !webpStageEl.classList.contains('hidden')) {
            e.preventDefault();
            AnkiApp.webpTool?.closeStage?.();
            return;
        }

        const annotateModal = document.getElementById('annotate-modal');
        if (annotateModal && !annotateModal.classList.contains('hidden')) return;

        if (document.querySelector('dialog[open]')) return;
        if (document.getElementById('anki-ios-download-sheet')) return;

        const exportModal = document.getElementById('export-apkg-modal');
        const apkgPathsModal = document.getElementById('apkg-paths-modal');
        const settingsModalEl = document.getElementById('settings-modal');
        const helpModal = document.getElementById('tutorial-modal');
        const otherModalOpen = (exportModal && !exportModal.classList.contains('hidden')) ||
                               (apkgPathsModal && !apkgPathsModal.classList.contains('hidden')) ||
                               (settingsModalEl && !settingsModalEl.classList.contains('hidden')) ||
                               (helpModal && !helpModal.classList.contains('hidden'));
        if (otherModalOpen) {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (exportModal && !exportModal.classList.contains('hidden')) {
                    if (AnkiApp.exporter?.closeModal) AnkiApp.exporter.closeModal();
                    else exportModal.classList.add('hidden');
                }
                if (apkgPathsModal && !apkgPathsModal.classList.contains('hidden')) {
                    if (AnkiApp.apkgPaths?.closeModal) AnkiApp.apkgPaths.closeModal();
                    else apkgPathsModal.classList.add('hidden');
                }
                if (settingsModalEl && !settingsModalEl.classList.contains('hidden')) {
                    closeSettingsModal();
                }
                if (helpModal && !helpModal.classList.contains('hidden')) {
                    closeHelpModal();
                }
            }
            return;
        }
        const isCmdZ = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z';
        const isOtherEditableField = (el) => {
            if (!el || el === dom.frontInput || el === dom.backInput) return false;
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return true;
            if (el.isContentEditable || el.closest?.('[contenteditable="true"]')) return true;
            return false;
        };

        if (isCmdZ) {
            if (AnkiApp.tour?.isActive?.()) return;
            if (AnkiApp.webpTool?.isActive?.()) return;
            if (isOtherEditableField(document.activeElement) || isOtherEditableField(e.target)) return;
            if (e.repeat) return;
            e.preventDefault();
            undo.perform();
            return;
        }

        if ((e.metaKey || e.ctrlKey) && ['+', '=', '-'].includes(e.key)) {
            e.preventDefault();
            const webpStageVisible = document.getElementById('webp-image-stage') &&
                !document.getElementById('webp-image-stage').classList.contains('hidden');
            if (webpStageVisible) {
                AnkiApp.webpTool?.zoomBy?.(e.key === '-' ? 1 / 1.25 : 1.25);
            } else if (state.pdfDoc) {
                pdf.applyZoom(e.key === '-' ? state.currentScale / 1.15 : state.currentScale * 1.15);
            }
            return;
        }

        if ((e.metaKey || e.ctrlKey) && e.key === '0') {
            const webpStageVisible = document.getElementById('webp-image-stage') &&
                !document.getElementById('webp-image-stage').classList.contains('hidden');
            if (webpStageVisible) {
                e.preventDefault();
                AnkiApp.webpTool?.zoomFit?.();
                return;
            }
        }

        const isTyping = e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT';
        if (!isTyping && state.pdfDoc) {
            const scrollAmount = dom.pdfContainer.clientHeight - 50;
            const hasHorizontalScroll = dom.pdfContainer.scrollWidth > dom.pdfContainer.clientWidth + 2;

            if (e.key === '1' || e.key === '&') {
                e.preventDefault();
                dom.pdfContainer.scrollBy({ top: -scrollAmount, behavior: 'smooth' });
            } else if (e.key === '2' || e.key === 'é') {
                e.preventDefault();
                dom.pdfContainer.scrollBy({ top: scrollAmount, behavior: 'smooth' });
            } else if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !hasHorizontalScroll)) {
                e.preventDefault();
                pdf.goToRelativePage(-1);
            } else if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !hasHorizontalScroll)) {
                e.preventDefault();
                pdf.goToRelativePage(1);
            } else if (e.key === 'Home') {
                e.preventDefault();
                pdf.goToPage(1);
            } else if (e.key === 'End') {
                e.preventDefault();
                pdf.goToPage(state.pdfDoc.numPages);
            }
        }

        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            if (AnkiApp.tour?.isActive?.()) return;
            if (AnkiApp.webpTool?.isActive?.()) return;
            if (e.repeat) return;
            e.preventDefault();
            anki.submitToAnki();
        }
    });

    // Navigation Mobile (< 768px) : bascule plein écran Carte <-> PDF
    const isMobileViewport = () => window.innerWidth < 768;

    const setMobilePane = (pane = 'card') => {
        state.mobilePane = pane === 'pdf' ? 'pdf' : 'card';
        document.body.classList.toggle('mobile-view-card', state.mobilePane === 'card');
        document.body.classList.toggle('mobile-view-pdf', state.mobilePane === 'pdf');

        document.getElementById('btn-mobile-tab-card')?.classList.toggle('active', state.mobilePane === 'card');
        document.getElementById('btn-mobile-tab-pdf')?.classList.toggle('active', state.mobilePane === 'pdf');

        if (state.mobilePane === 'pdf' && isMobileViewport()) {
            requestAnimationFrame(() => AnkiApp.pdf?.onPaneShown?.());
        } else {
            const mt = document.getElementById('mobile-toast');
            if (mt) {
                clearTimeout(mt._hideTimer);
                mt.classList.add('hidden');
            }
            updateLeftPanelScrollShadow();
        }
    };

    document.getElementById('btn-mobile-tab-card')?.addEventListener('click', () => setMobilePane('card'));
    document.getElementById('btn-mobile-tab-pdf')?.addEventListener('click', () => setMobilePane('pdf'));

    setMobilePane('card');
    AnkiApp.mobile = { isMobileViewport, setMobilePane };

    // Compteur discret de cartes du jour
    AnkiApp.stats?.render();
    document.getElementById('daily-card-counter')?.addEventListener('click', () => {
        if ((AnkiApp.stats?.getCount() || 0) === 0) return;
        if (window.confirm(t('dailyResetConfirm'))) {
            AnkiApp.stats.reset();
            AnkiApp.utils.showMessage(t('dailyResetDone'));
        }
    });

    // Onglets du guide complet
    const guideTabBtns = Array.from(document.querySelectorAll('[data-guide-tab]'));
    const setGuideTab = (tabNum) => {
        guideTabBtns.forEach((btn) => {
            const isActive = btn.dataset.guideTab === String(tabNum);
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            btn.setAttribute('tabindex', isActive ? '0' : '-1');
        });
        ['1', '2', '3', '4'].forEach((n) => {
            const panel = document.getElementById(`guide-panel-${n}`);
            if (panel) panel.classList.toggle('hidden', n !== String(tabNum));
        });
    };
    guideTabBtns.forEach((btn, idx) => {
        btn.addEventListener('click', () => setGuideTab(btn.dataset.guideTab));
        btn.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = guideTabBtns[(idx + (e.key === 'ArrowRight' ? 1 : -1) + guideTabBtns.length) % guideTabBtns.length];
            setGuideTab(next.dataset.guideTab);
            next.focus();
        });
    });
    setGuideTab('1');

    window.addEventListener('anki-lang-changed', () => {
        syncStatusPopoverContent();
        syncModelSummaryLabel();
        AnkiApp.stats?.render();
    });

    // Initialisation i18n + export .apkg + chemins
    if (i18n) i18n.init();
    if (AnkiApp.exporter) AnkiApp.exporter.init();
    if (AnkiApp.apkgPaths) AnkiApp.apkgPaths.init();
    if (AnkiApp.webpTool) AnkiApp.webpTool.init();

    // Sur iPad uniquement : démarrage automatique en mode .apkg (sur Mac : comportement inchangé)
    if (IS_IPAD && state.appMode !== 'apkg') {
        if (typeof AnkiApp.exporter?.setMode === 'function') {
            AnkiApp.exporter.setMode('apkg');
        } else if (typeof AnkiApp.exporter?.setAppMode === 'function') {
            AnkiApp.exporter.setAppMode('apkg');
        } else {
            document.getElementById('btn-mode-apkg')?.click();
        }
    }

    syncAppModeUi();
    syncStatusPopoverContent();

    const tourParam = (() => {
        try { return new URLSearchParams(window.location.search).get('tour') || ''; } catch { return ''; }
    })();
    if (AnkiApp.tour && (tourParam === '1' || tourParam === 'topics' || (!AnkiApp.tour.isReturningVisitor() && state.appMode === 'apkg'))) {
        setTimeout(() => {
            if (!tourParam && state.exportQueue.length > 0) {
                AnkiApp.tour.markSeen();
                return;
            }
            if (tourParam === 'topics') AnkiApp.tour.openTopics();
            else AnkiApp.tour.start(0);
        }, 450);
    }

    setTimeout(() => {
        if (state.appMode === 'direct') anki.checkAnki();
    }, 800);
    try { navigator.storage?.persist?.().catch?.(() => {}); } catch {}
})();
