(() => {
    const root = document.documentElement;
    const system = matchMedia('(prefers-color-scheme: dark)');
    function read(key) {
        try {
            return localStorage.getItem(key);
        } catch { return null; }
    }
    function save(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch { /* URL and current-page controls still work with storage disabled. */ }
    }
    const requested = new URLSearchParams(location.search).get('lang');
    const language = requested === 'en' || requested === 'zh' ? requested : read('language');
    root.lang = language === 'en' ? 'en' : 'zh-CN';
    if (requested === 'en' || requested === 'zh') save('language', requested);
    let preferred = read('theme');
    function apply() {
        root.dataset.theme = ['light', 'dark'].includes(preferred) ? preferred : (system.matches ? 'dark' : 'light');
        document.dispatchEvent(new Event('site-theme'));
    }
    window.sitePreferences = {
        setTheme(value) { preferred = value; save('theme', value); apply(); },
        text(zh, en) { return root.lang === 'en' ? en : zh; }
    };
    apply();
    system.addEventListener('change', apply);
    window.addEventListener('pageshow', event => {
        if (event.persisted) { preferred = read('theme'); apply(); }
    });
})();
