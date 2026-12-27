(function () {
    try {
        var rawLang = localStorage.getItem('anki_creator_lang');
        var savedLang;
        if (rawLang === 'en' || rawLang === 'fr') {
            savedLang = rawLang;
        } else {
            var navLangs = Array.isArray(navigator.languages) && navigator.languages.length
                ? navigator.languages
                : [navigator.language || 'en'];
            savedLang = navLangs.some(function (l) { return /^fr\b/i.test(String(l || '')); }) ? 'fr' : 'en';
        }
        document.documentElement.lang = savedLang;
        var saved = localStorage.getItem('anki_creator_theme') || 'forest';
        var minimalMode = localStorage.getItem('anki_creator_minimal_mode') === 'light' ? 'light' : 'dark';
        var colors = {
            forest: ['#151c16', 'dark'],
            space: ['#121720', 'dark'],
            minimal: minimalMode === 'light' ? ['#f6f5f1', 'light'] : ['#141517', 'dark'],
            scrapbook: ['#f3ede0', 'light'],
            pastel: ['#fff5f8', 'light']
        };
        var active = colors[saved] ? saved : 'forest';
        var entry = colors[active];
        document.documentElement.setAttribute('data-theme', active);
        document.documentElement.setAttribute('data-minimal-mode', minimalMode);
        document.documentElement.style.backgroundColor = entry[0];
        document.documentElement.style.colorScheme = entry[1];
        var m = document.querySelector('meta[name="theme-color"]');
        if (m) m.setAttribute('content', entry[0]);
    } catch (e) {}
})();
