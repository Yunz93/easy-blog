/**
 * Simple Blog - 前端交互
 * 包含性能优化和安全性增强
 */

// 防抖函数 - 性能优化
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// 图片懒加载 - 性能优化
class LazyLoadImages {
    constructor() {
        this.images = document.querySelectorAll('img[data-src]');
        this.init();
    }
    
    init() {
        if ('IntersectionObserver' in window) {
            const imageObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const img = entry.target;
                        img.src = img.dataset.src;
                        img.removeAttribute('data-src');
                        imageObserver.unobserve(img);
                    }
                });
            }, {
                rootMargin: '50px 0px',
                threshold: 0.01
            });
            
            this.images.forEach(img => imageObserver.observe(img));
        } else {
            // 降级处理
            this.images.forEach(img => {
                img.src = img.dataset.src;
                img.removeAttribute('data-src');
            });
        }
    }
}

// 搜索功能
class Search {
    constructor() {
        this.modal = document.getElementById('searchModal');
        this.input = document.getElementById('searchInput');
        this.results = document.getElementById('searchResults');
        this.closeBtn = document.getElementById('searchClose');
        this.trigger = document.querySelector('.search-trigger');
        
        this.data = [];
        this.isSearchDataLoaded = false;
        this.isLoading = false;
        this.loadError = null;
        this.init();
    }
    
    init() {
        // 绑定事件
        this.trigger?.addEventListener('click', (e) => {
            e.preventDefault();
            this.open();
        });
        
        this.closeBtn?.addEventListener('click', () => this.close());
        
        this.modal?.addEventListener('click', (e) => {
            if (e.target === this.modal) this.close();
        });

        this.results?.addEventListener('click', (e) => {
            if (e.target.closest('.search-result-item')) {
                this.close();
            }
        });
        
        // 使用防抖优化搜索输入性能
        const debouncedSearch = debounce((value) => this.search(value), 200);
        this.input?.addEventListener('input', (e) => debouncedSearch(e.target.value));
        
        document.addEventListener('keydown', (e) => {
            // Cmd/Ctrl + K 打开搜索
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                this.open();
            }
            // ESC 关闭搜索
            if (e.key === 'Escape' && this.modal?.classList.contains('active')) {
                this.close();
            }
        });

    }

    getSearchDataUrl() {
        const url = new URL('/search.json', window.location.origin);
        if (document.body.dataset.buildVersion) {
            url.searchParams.set('v', document.body.dataset.buildVersion);
        }
        return url.toString();
    }

    async loadSearchData() {
        if (this.isSearchDataLoaded || this.isLoading) {
            return;
        }

        this.isLoading = true;
        try {
            const response = await fetch(this.getSearchDataUrl(), {
                cache: 'force-cache'
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            this.data = await response.json();
            this.isSearchDataLoaded = true;
            this.loadError = null;

            if (this.input?.value.trim()) {
                this.search(this.input.value);
            }
        } catch (e) {
            this.loadError = e;
            this.isSearchDataLoaded = false;
            console.error('加载搜索数据失败:', e);
        } finally {
            this.isLoading = false;
        }
    }
    
    open() {
        this.modal?.classList.add('active');
        this.input?.focus();
        if (!this.input.value.trim()) {
            this.results.innerHTML = '';
        }

        if (!this.isSearchDataLoaded && !this.loadError) {
            this.results.innerHTML = `<div class="search-result-item"><div class="search-result-meta">${window.sitePreferences.text('搜索索引加载中...', 'Loading the search index…')}</div></div>`;
            this.loadSearchData();
        } else if (this.input.value.trim()) {
            this.search(this.input.value);
        }
    }
    
    close() {
        this.modal?.classList.remove('active');
    }
    
    search(query) {
        if (!query.trim()) {
            this.results.innerHTML = '';
            return;
        }

        if (this.loadError) {
            this.results.innerHTML = `<div class="search-result-item"><div class="search-result-meta">${window.sitePreferences.text('搜索索引加载失败，请刷新页面后重试', 'Could not load the search index. Refresh the page to try again.')}</div></div>`;
            return;
        }

        if (!this.isSearchDataLoaded) {
            this.results.innerHTML = `<div class="search-result-item"><div class="search-result-meta">${window.sitePreferences.text('搜索索引加载中...', 'Loading the search index…')}</div></div>`;
            return;
        }

        const keywords = this.tokenizeQuery(query);
        const matches = this.data
            .map(item => this.buildSearchResult(item, keywords))
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)
            .slice(0, 10);

        this.renderResults(matches, keywords);
    }

    renderResults(matches, keywords) {
        if (matches.length === 0) {
            this.results.innerHTML = `<div class="search-result-item"><div class="search-result-meta">${window.sitePreferences.text('未找到相关文章', 'No matching posts.')}</div></div>`;
            return;
        }

        this.results.innerHTML = matches.map(({ item, excerpt, sectionTitle, targetPath }) => `
            <a class="search-result-item" href="${this.escapeHtml(targetPath)}">
                <div class="search-result-title">${this.highlightText(item.title, keywords)}</div>
                <div class="search-result-meta">
                    ${this.escapeHtml(item.date || '')} ${item.category ? `· ${this.escapeHtml(item.category)}` : ''}
                </div>
                ${sectionTitle ? `<div class="search-result-section">${window.sitePreferences.text('章节', 'Section')} · ${this.highlightText(sectionTitle, keywords)}</div>` : ''}
                ${excerpt ? `<div class="search-result-excerpt">${this.highlightText(excerpt, keywords)}</div>` : ''}
                ${item.tags?.length ? `
                    <div class="search-result-tags">
                        ${item.tags.map(tag => `<span class="search-result-tag">${this.highlightText(tag, keywords)}</span>`).join('')}
                    </div>
                ` : ''}
            </a>
        `).join('');
    }

    buildSearchResult(item, keywords) {
        const titleScore = this.getMatchScore(item.title, keywords);
        const aliasScore = (item.aliases || []).reduce((score, alias) => score + this.getMatchScore(alias, keywords), 0);
        const descriptionScore = this.getMatchScore(item.description, keywords);
        const categoryScore = this.getMatchScore(item.category, keywords);
        const tagScore = (item.tags || []).reduce((score, tag) => score + this.getMatchScore(tag, keywords), 0);
        const searchEntries = item.search_entries || item.search_paragraphs || [];
        const paragraphMatch = this.findBestParagraph(searchEntries, keywords);

        const score = titleScore * 5 + aliasScore * 4 + descriptionScore * 3 + categoryScore * 2 + tagScore * 2 + paragraphMatch.score * 4;
        if (score === 0) {
            return null;
        }

        const excerptSource = paragraphMatch.text || item.description || '';
        const excerpt = excerptSource ? this.truncateAroundMatch(excerptSource, keywords) : '';

        return {
            item,
            score,
            excerpt,
            sectionTitle: paragraphMatch.sectionTitle,
            targetPath: paragraphMatch.sectionAnchor
                ? `/posts/${item.slug}/#${paragraphMatch.sectionAnchor}`
                : `/posts/${item.slug}/`
        };
    }

    findBestParagraph(paragraphs, keywords) {
        let best = { score: 0, text: '', sectionTitle: '', sectionAnchor: '' };

        paragraphs.forEach((paragraph) => {
            const entry = this.normalizeSearchEntry(paragraph);
            const textScore = this.getMatchScore(entry.text, keywords);
            const sectionScore = this.getMatchScore(entry.sectionTitle, keywords);
            const score = textScore * 2 + sectionScore * 3;

            if (score > best.score) {
                best = {
                    score,
                    text: entry.text,
                    sectionTitle: entry.sectionTitle,
                    sectionAnchor: entry.sectionAnchor
                };
            }
        });

        return best;
    }

    normalizeSearchEntry(entry) {
        if (typeof entry === 'string') {
            return {
                text: entry,
                sectionTitle: '',
                sectionAnchor: ''
            };
        }

        return {
            text: entry?.text || '',
            sectionTitle: entry?.section_title || '',
            sectionAnchor: entry?.section_anchor || ''
        };
    }

    tokenizeQuery(query) {
        const trimmed = query.trim();
        if (!trimmed) {
            return [];
        }

        const parts = trimmed.split(/\s+/).filter(Boolean);
        return parts.length ? parts : [trimmed];
    }

    getMatchScore(text, keywords) {
        if (!text || keywords.length === 0) {
            return 0;
        }

        const lowerText = text.toLowerCase();
        let matchedCount = 0;

        keywords.forEach(keyword => {
            if (lowerText.includes(keyword.toLowerCase())) {
                matchedCount += 1;
            }
        });

        if (matchedCount === 0) {
            return 0;
        }

        return matchedCount === keywords.length ? matchedCount + 1 : matchedCount;
    }

    truncateAroundMatch(text, keywords, radius = 70) {
        if (!text) {
            return '';
        }

        const lowerText = text.toLowerCase();
        const positions = keywords
            .map(keyword => lowerText.indexOf(keyword.toLowerCase()))
            .filter(index => index >= 0);

        if (positions.length === 0 || text.length <= radius * 2) {
            return text;
        }

        const firstMatch = Math.min(...positions);
        const start = Math.max(0, firstMatch - radius);
        const end = Math.min(text.length, firstMatch + radius);

        return `${start > 0 ? '...' : ''}${text.slice(start, end).trim()}${end < text.length ? '...' : ''}`;
    }

    highlightText(text, keywords) {
        if (!text) {
            return '';
        }

        const escapedKeywords = [...new Set(keywords)]
            .filter(Boolean)
            .sort((a, b) => b.length - a.length)
            .map(keyword => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

        if (escapedKeywords.length === 0) {
            return this.escapeHtml(text);
        }

        const pattern = new RegExp(`(${escapedKeywords.join('|')})`, 'giu');
        let lastIndex = 0;
        let html = '';

        for (const match of text.matchAll(pattern)) {
            const index = match.index ?? 0;
            const matchedText = match[0];
            html += this.escapeHtml(text.slice(lastIndex, index));
            html += `<mark class="search-highlight">${this.escapeHtml(matchedText)}</mark>`;
            lastIndex = index + matchedText.length;
        }

        html += this.escapeHtml(text.slice(lastIndex));
        return html;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }
}

// 移动端左侧导航；顶栏的 RSS 和主题按钮始终可操作。
class MobileMenu {
    constructor() {
        this.toggle = document.querySelector('.menu-toggle');
        this.nav = document.querySelector('.nav-links');
        this.backdrop = document.querySelector('.menu-backdrop');
        this.header = document.querySelector('.site-header');
        this.mobile = window.matchMedia('(max-width: 768px)');
        this.isOpen = false;
        this.scrollY = 0;
        this.inertElements = [];
        this.init();
    }

    open() {
        if (!this.mobile.matches || !this.nav || !this.toggle || this.isOpen) return;
        this.isOpen = true;
        this.scrollY = window.scrollY;
        document.body.style.setProperty('--menu-scroll-offset', `-${this.scrollY}px`);
        document.documentElement.classList.add('mobile-menu-open');
        document.body.classList.add('mobile-menu-open');
        this.nav.inert = false;
        this.nav.scrollTop = 0;
        this.nav.classList.add('active');
        this.toggle.setAttribute('aria-expanded', 'true');
        this.toggle.setAttribute('aria-label', window.sitePreferences.text('关闭导航菜单', 'Close navigation'));
        if (this.backdrop) this.backdrop.hidden = false;
        // Keep the header interactive, but remove covered page content from focus.
        this.inertElements = [...document.querySelectorAll('.site-main, .site-footer')]
            .map(element => [element, element.inert]);
        this.inertElements.forEach(([element]) => { element.inert = true; });
        this.nav.querySelector('a')?.focus({ preventScroll: true });
    }

    close(restoreFocus = true) {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.nav?.classList.remove('active');
        if (this.nav) this.nav.inert = this.mobile.matches;
        this.toggle?.setAttribute('aria-expanded', 'false');
        this.toggle?.setAttribute('aria-label', window.sitePreferences.text('打开导航菜单', 'Open navigation'));
        if (this.backdrop) this.backdrop.hidden = true;
        this.inertElements.forEach(([element, wasInert]) => { element.inert = wasInert; });
        this.inertElements = [];
        document.documentElement.classList.remove('mobile-menu-open');
        document.body.classList.remove('mobile-menu-open');
        document.body.style.removeProperty('--menu-scroll-offset');
        window.scrollTo({ top: this.scrollY, behavior: 'instant' });
        if (restoreFocus) this.toggle?.focus({ preventScroll: true });
    }

    init() {
        if (this.nav) this.nav.inert = this.mobile.matches;
        this.toggle?.addEventListener('click', () => {
            if (this.isOpen) this.close();
            else this.open();
        });
        this.nav?.querySelector('.menu-close')?.addEventListener('click', () => this.close());
        this.backdrop?.addEventListener('click', () => this.close());
        this.nav?.querySelectorAll('a').forEach(link => {
            // Search has already focused its input; do not steal focus back.
            link.addEventListener('click', () => this.close(false));
        });
        document.addEventListener('keydown', event => {
            if (!this.isOpen) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                this.close();
            } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                this.close(false);
            } else if (event.key === 'Tab') {
                const controls = [...this.header.querySelectorAll('a[href], button:not([disabled])')]
                    .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
                const first = controls[0];
                const last = controls[controls.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first?.focus();
                }
            }
        });
        this.mobile.addEventListener('change', () => {
            if (!this.mobile.matches) this.close(false);
            if (this.nav) this.nav.inert = this.mobile.matches && !this.isOpen;
        });
        window.addEventListener('pagehide', () => this.close(false));
        let touchStart = null;
        this.nav?.addEventListener('touchstart', event => {
            touchStart = event.touches.length === 1 ? event.touches[0] : null;
        }, { passive: true });
        this.nav?.addEventListener('touchend', event => {
            if (!touchStart || !event.changedTouches.length) return;
            const deltaX = event.changedTouches[0].clientX - touchStart.clientX;
            const deltaY = event.changedTouches[0].clientY - touchStart.clientY;
            if (deltaX < -60 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) this.close();
            touchStart = null;
        }, { passive: true });
        this.nav?.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });
    }
}

// 代码复制功能
class CodeCopy {
    constructor() {
        this.init();
    }
    
    init() {
        document.querySelectorAll('pre').forEach(pre => {
            const button = document.createElement('button');
            button.className = 'copy-button';
            button.type = 'button';
            button.textContent = window.sitePreferences.text('复制', 'Copy');
            pre.classList.add('code-block');
            pre.appendChild(button);

            button.addEventListener('click', async () => {
                const code = pre.querySelector('code')?.textContent || pre.textContent;
                try {
                    await navigator.clipboard.writeText(code);
                    button.textContent = window.sitePreferences.text('已复制!', 'Copied!');
                    button.classList.add('copied');
                    setTimeout(() => {
                        button.textContent = window.sitePreferences.text('复制', 'Copy');
                        button.classList.remove('copied');
                    }, 2000);
                } catch (e) {
                    console.error('复制失败:', e);
                }
            });
        });
    }
}

// 平滑滚动
class SmoothScroll {
    constructor() {
        this.init();
    }
    
    init() {
        document.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', (e) => {
                const targetId = anchor.getAttribute('href');
                if (targetId === '#') return;
                
                const target = document.querySelector(targetId);
                if (target) {
                    e.preventDefault();
                    target.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start'
                    });
                }
            });
        });
    }
}

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    const comments = document.querySelector('.giscus-container');
    if (comments) {
        const script = document.createElement('script');
        Object.assign(script.dataset, comments.dataset, {
            lang: document.documentElement.lang,
            theme: document.documentElement.dataset.theme
        });
        script.src = 'https://giscus.app/client.js';
        script.crossOrigin = 'anonymous';
        script.async = true;
        comments.appendChild(script);
    }
    new Search();
    new MobileMenu();
    new CodeCopy();
    new SmoothScroll();
    new LazyLoadImages();

});
