// Only translate interface copy. Author-supplied content is marked translate="no".
(() => {
    const root = document.documentElement;
    const english = root.lang === 'en';
    const messages = window.siteMessages || {};

    function translate(value) {
        if (!english) return value;
        const key = value.trim();
        let result = Object.hasOwn(messages, key) ? messages[key] : undefined;
        if (result === undefined) {
            const count = /^(?:共 )?(\d+) 篇文章$/.exec(key);
            if (count) result = count[1] + (count[1] === '1' ? ' post' : ' posts');
            else if (/^\d+ 分钟阅读$/.test(key)) result = parseInt(key, 10) + ' min read';
            else if (key.startsWith('分类: ')) result = 'Category: ' + key.slice(4);
            else if (key.startsWith('标签: ')) result = 'Tag: ' + key.slice(4);
            else if (key.startsWith('欢迎来到 ') && key.endsWith('。')) result = 'Welcome to ' + key.slice(4, -1) + '.';
            else {
                const title = /^(归档|分类|标签|关于)( - .+)$/.exec(key);
                if (title) result = messages[title[1]] + title[2];
            }
        }
        return result === undefined ? value : value.replace(key, () => result);
    }

    function localize(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            if (node.data.trim()) node.data = translate(node.data);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, svg, [translate="no"]')) return;
        for (const name of ['aria-label', 'alt', 'title', 'placeholder', 'data-alt', 'data-caption', 'content']) {
            if (node.hasAttribute(name)) node.setAttribute(name, translate(node.getAttribute(name)));
        }
        for (const child of node.childNodes) localize(child);
    }

    function applyTheme() {
        const mode = root.dataset.theme;
        for (const button of document.querySelectorAll('[data-theme-toggle]')) {
            const label = mode === 'dark' ? ['切换到明亮模式', 'Switch to light mode'] : ['切换到黑暗模式', 'Switch to dark mode'];
            button.title = button.ariaLabel = window.sitePreferences.text(...label);
        }
        for (const shot of document.querySelectorAll('.screenshot[data-light]')) {
            const url = shot.dataset[mode + (english ? 'En' : '')];
            shot.querySelector('img').src = url;
            for (const link of shot.querySelectorAll('a')) link.href = url;
        }
        const style = getComputedStyle(document.body);
        const canvas = style.getPropertyValue('--background') || style.getPropertyValue('--paper');
        if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas.trim());
        const frame = document.querySelector('iframe.giscus-frame');
        frame?.contentWindow?.postMessage({ giscus: { setConfig: { theme: mode, lang: english ? 'en' : 'zh-CN' } } }, 'https://giscus.app');
    }

    if (english) {
        localize(document.head);
        localize(document.body);
        document.querySelector('meta[property="og:locale"]')?.setAttribute('content', 'en_US');
    }
    for (const controls of document.querySelectorAll('.site-controls')) {
        controls.hidden = false;
        controls.querySelector('[data-theme-toggle]').addEventListener('click', () => {
            window.sitePreferences.setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
        });
        const language = controls.querySelector('[data-language-toggle]');
        language.textContent = english ? '中文' : 'EN';
        language.lang = english ? 'zh-CN' : 'en';
        language.title = language.ariaLabel = english ? '切换为中文' : 'Switch to English';
        language.addEventListener('click', () => {
            const url = new URL(location.href);
            url.searchParams.set('lang', english ? 'zh' : 'en');
            location.assign(url);
        });
    }
    applyTheme();
    document.addEventListener('site-theme', applyTheme);
})();
