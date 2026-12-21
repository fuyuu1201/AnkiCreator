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
    document.getElementById('btn-toggle-config').addEventListener('click', () => {
        const content = document.getElementById('config-content');
        content.classList.toggle('hidden');
        content.classList.toggle('flex');
        document.getElementById('config-chevron').classList.toggle('rotate-180');
    });

    const mathContent = document.getElementById('math-content');
    const mathChevron = document.getElementById('math-chevron');
    const setMathKeyboardOpen = (isOpen) => {
        if (!mathContent) return;
        mathContent.classList.toggle('hidden', !isOpen);
        mathContent.classList.toggle('flex', isOpen);
        mathChevron?.classList.toggle('rotate-180', isOpen);
        try { localStorage.setItem('anki_math_kb_open', isOpen ? '1' : '0'); } catch {}
    };
    let savedMathOpen = false;
    try { savedMathOpen = localStorage.getItem('anki_math_kb_open') === '1'; } catch {}
    setMathKeyboardOpen(savedMathOpen);
    document.getElementById('btn-toggle-math')?.addEventListener('click', () => {
        setMathKeyboardOpen(mathContent.classList.contains('hidden'));
    });

    const syncModelSummaryLabel = () => {
        const lbl = document.getElementById('model-summary-label');
        if (lbl && dom.modelInput) lbl.textContent = dom.modelInput.value.trim() || t('defaultModelName');
    };
    dom.modelInput?.addEventListener('input', syncModelSummaryLabel);
    syncModelSummaryLabel();

    const modal = document.getElementById('tutorial-modal');
    document.getElementById('btn-help').addEventListener('click', () => modal.classList.remove('hidden'));
    document.getElementById('btn-close-modal').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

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

        const annotateModal = document.getElementById('annotate-modal');
        if (annotateModal && !annotateModal.classList.contains('hidden')) return;

        if (document.querySelector('dialog[open]')) return;

        const exportModal = document.getElementById('export-apkg-modal');
        const apkgPathsModal = document.getElementById('apkg-paths-modal');
        const helpModal = document.getElementById('tutorial-modal');
        const otherModalOpen = (exportModal && !exportModal.classList.contains('hidden')) ||
                               (apkgPathsModal && !apkgPathsModal.classList.contains('hidden')) ||
                               (helpModal && !helpModal.classList.contains('hidden'));
        if (otherModalOpen) {
            if (e.key === 'Escape') {
                e.preventDefault();
                exportModal?.classList.add('hidden');
                apkgPathsModal?.classList.add('hidden');
                helpModal?.classList.add('hidden');
            }
            return;
        }
        const isCmdZ = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z';

        if (isCmdZ) {
            if (e.target === dom.deckSearchInput) return;
            e.preventDefault();
            undo.perform();
            return;
        }

        if ((e.metaKey || e.ctrlKey) && ['+', '=', '-'].includes(e.key)) {
            e.preventDefault();
            if (state.pdfDoc) {
                pdf.applyZoom(e.key === '-' ? state.currentScale / 1.15 : state.currentScale * 1.15);
            }
            return;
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
            updateLeftPanelScrollShadow();
        }
    };

    document.getElementById('btn-mobile-tab-card')?.addEventListener('click', () => setMobilePane('card'));
    document.getElementById('btn-mobile-tab-pdf')?.addEventListener('click', () => setMobilePane('pdf'));
    document.getElementById('btn-theme-toggle-mobile')?.addEventListener('click', () => {
        document.getElementById('btn-theme-toggle')?.click();
    });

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

    // Indicateur de statut hors-ligne dans la modale d'aide (sans emoji clavier)
    const updateOfflineStatusBanner = () => {
        const banner = document.getElementById('offline-status-banner');
        const st = window.__ANKI_OFFLINE_STATUS__;
        if (!banner || !st) return;
        if (st.isFullyOffline) {
            banner.className = 'flex items-center gap-2 text-xs rounded-lg border border-theme-border bg-green-500/20 text-green-400 px-3 py-2 shrink-0';
            banner.innerHTML = `${AnkiApp.icons.checkCircle}<span>${
                st.mathjax === 'local'
                    ? t('offlineFullMath')
                    : t('offlineFullNoMath')
            }</span>`;
        } else {
            banner.className = 'flex items-center gap-2 text-xs rounded-lg border border-theme-border bg-theme-dark text-gray-300 px-3 py-2 shrink-0';
            banner.innerHTML = `${AnkiApp.icons.globe}<span>${t('offlineOnlineHtml')}</span>`;
        }
    };
    updateOfflineStatusBanner();
    window.addEventListener('anki-offline-status-updated', updateOfflineStatusBanner);
    // --- Tutoriel visuel de bienvenue (mode .apkg, affiché une seule fois aux nouveaux visiteurs) ---
    const TOUR_STORAGE_KEY = 'anki_creator_tour_seen_v1';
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

    const onboardingDialog = document.getElementById('onboarding-dialog');
    const onboardingImg = document.getElementById('onboarding-img');
    const onboardingTitle = document.getElementById('onboarding-title');
    const onboardingBullets = document.getElementById('onboarding-bullets');
    const onboardingDots = document.getElementById('onboarding-dots');
    const onboardingCounter = document.getElementById('onboarding-step-counter');
    const btnOnboardingPrev = document.getElementById('btn-onboarding-prev');
    const btnOnboardingNext = document.getElementById('btn-onboarding-next');
    const btnOnboardingSkip = document.getElementById('btn-onboarding-skip');
    const btnOnboardingLang = document.getElementById('btn-onboarding-lang');
    const btnReplayTour = document.getElementById('btn-replay-tour');

    let onboardingStep = 0;

    const getTourSlides = () => {
        const slides = i18n?.t?.('tourSlides');
        return Array.isArray(slides) ? slides : [];
    };

    const markTourSeen = () => {
        try { localStorage.setItem(TOUR_STORAGE_KEY, '1'); } catch {}
    };

    const renderOnboardingSlide = () => {
        const slides = getTourSlides();
        if (!slides.length) return;
        onboardingStep = Math.max(0, Math.min(slides.length - 1, onboardingStep));
        const slide = slides[onboardingStep];

        if (onboardingImg) {
            onboardingImg.src = slide.image;
            onboardingImg.alt = slide.alt || slide.title || '';
        }
        // Précharge discrètement la diapositive suivante
        const nextSlide = slides[onboardingStep + 1];
        if (nextSlide?.image) {
            const preload = new Image();
            preload.src = nextSlide.image;
        }

        if (onboardingTitle) onboardingTitle.textContent = slide.title || '';
        if (onboardingBullets) {
            onboardingBullets.innerHTML = (slide.bullets || []).map((b) => `<li>${b}</li>`).join('');
        }
        if (onboardingCounter) {
            onboardingCounter.textContent = `${onboardingStep + 1} / ${slides.length}`;
        }
        if (btnOnboardingLang) {
            btnOnboardingLang.textContent = (i18n?.getLang?.() || 'fr').toUpperCase();
        }
        if (btnOnboardingPrev) {
            const hidePrev = onboardingStep === 0;
            btnOnboardingPrev.hidden = hidePrev;
            btnOnboardingPrev.classList.toggle('hidden', hidePrev);
        }
        if (btnOnboardingNext) {
            const isLast = onboardingStep === slides.length - 1;
            btnOnboardingNext.textContent = isLast ? t('tourFinishBtn') : t('tourNextBtn');
        }
        if (onboardingDots) {
            onboardingDots.innerHTML = '';
            slides.forEach((_, idx) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = `onboarding-dot${idx === onboardingStep ? ' is-active' : ''}`;
                dot.setAttribute('role', 'tab');
                dot.setAttribute('aria-selected', idx === onboardingStep ? 'true' : 'false');
                dot.setAttribute('aria-label', `${idx + 1} / ${slides.length}`);
                dot.addEventListener('click', () => {
                    onboardingStep = idx;
                    renderOnboardingSlide();
                });
                onboardingDots.appendChild(dot);
            });
        }
    };

    const closeOnboarding = () => {
        markTourSeen();
        if (onboardingDialog?.open) onboardingDialog.close();
        else onboardingDialog?.removeAttribute('open');
    };

    const openOnboarding = (startStep = 0) => {
        if (!onboardingDialog) return;
        onboardingStep = startStep;
        renderOnboardingSlide();
        if (typeof onboardingDialog.showModal === 'function') {
            if (!onboardingDialog.open) onboardingDialog.showModal();
        } else {
            onboardingDialog.setAttribute('open', '');
        }
        btnOnboardingNext?.focus();
    };

    btnOnboardingPrev?.addEventListener('click', () => {
        if (onboardingStep > 0) {
            onboardingStep--;
            renderOnboardingSlide();
        }
    });
    btnOnboardingNext?.addEventListener('click', () => {
        const slides = getTourSlides();
        if (onboardingStep < slides.length - 1) {
            onboardingStep++;
            renderOnboardingSlide();
        } else {
            closeOnboarding();
        }
    });
    btnOnboardingSkip?.addEventListener('click', closeOnboarding);
    btnOnboardingLang?.addEventListener('click', () => {
        if (!i18n) return;
        i18n.setLang(i18n.getLang() === 'en' ? 'fr' : 'en');
    });
    onboardingDialog?.addEventListener('cancel', (e) => {
        e.preventDefault();
        closeOnboarding();
    });
    onboardingDialog?.addEventListener('click', (e) => {
        if (e.target === onboardingDialog) closeOnboarding();
    });
    onboardingDialog?.addEventListener('keydown', (e) => {
        if (!onboardingDialog.open) return;
        const slides = getTourSlides();
        if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (onboardingStep < slides.length - 1) {
                onboardingStep++;
                renderOnboardingSlide();
            }
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (onboardingStep > 0) {
                onboardingStep--;
                renderOnboardingSlide();
            }
        }
    });
    btnReplayTour?.addEventListener('click', () => {
        document.getElementById('tutorial-modal')?.classList.add('hidden');
        openOnboarding(0);
    });

    AnkiApp.onboarding = { open: openOnboarding, close: closeOnboarding };

    window.addEventListener('anki-lang-changed', () => {
        syncStatusPopoverContent();
        updateOfflineStatusBanner();
        syncModelSummaryLabel();
        AnkiApp.stats?.render();
        if (onboardingDialog?.open) renderOnboardingSlide();
    });

    // Initialisation i18n + export .apkg + chemins
    if (i18n) i18n.init();
    if (AnkiApp.exporter) AnkiApp.exporter.init();
    if (AnkiApp.apkgPaths) AnkiApp.apkgPaths.init();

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

    const forceTourParam = (() => {
        try { return new URLSearchParams(window.location.search).get('tour') === '1'; } catch { return false; }
    })();
    if (forceTourParam || (!isReturningVisitor && state.appMode === 'apkg')) {
        setTimeout(() => {
            if (!forceTourParam && state.exportQueue.length > 0) {
                markTourSeen();
                return;
            }
            openOnboarding(0);
        }, 350);
    }

    setTimeout(() => {
        if (state.appMode === 'direct') anki.checkAnki();
    }, 800);
})();
