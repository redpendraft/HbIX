// Страницы справки загружаются из generator-help.json при первом открытии.
(function () {
    const toggle = document.getElementById('generator-help-toggle');
    const panel = document.getElementById('generator-help');
    if (!toggle || !panel) return;

    const body = document.getElementById('generator-help-body');
    const slide = document.getElementById('generator-help-slide');
    const image = document.getElementById('generator-help-image');
    const caption = document.getElementById('generator-help-caption');
    const status = document.getElementById('generator-help-status');
    const navigation = document.getElementById('generator-help-navigation');
    const previous = document.getElementById('generator-help-previous');
    const next = document.getElementById('generator-help-next');
    const counter = document.getElementById('generator-help-count');

    let pages = null;
    let index = 0;
    let loading = false;

    function text(value) {
        return typeof value === 'string' ? value.trim() : '';
    }

    function localized(russian, english) {
        return document.documentElement.lang === 'en' ? english || russian : russian || english;
    }

    function updateImage(path) {
        if (!path) {
            image.hidden = true;
            image.removeAttribute('src');
        } else if (image.getAttribute('src') !== path) {
            image.hidden = true;
            image.src = path;
        }
    }

    function render() {
        if (panel.hidden) return;
        const page = pages?.[index];
        slide.hidden = !page;
        status.hidden = Boolean(page);
        navigation.hidden = !pages || pages.length < 2;
        if (!page) {
            if (loading) {
                status.textContent = localized('Загрузка справки…', 'Loading help…');
            } else if (pages) {
                status.textContent = localized('В справке пока нет страниц.', 'No help pages yet.');
            } else {
                status.textContent = localized('Не удалось загрузить справку.', 'Could not load help.');
            }
            return;
        }

        updateImage(page.path);
        caption.textContent = localized(page.text, page.text_en);
        caption.hidden = !caption.textContent;
        counter.textContent = (index + 1) + ' / ' + pages.length;
        previous.disabled = index === 0;
        next.disabled = index === pages.length - 1;
    }

    async function loadPages() {
        loading = true;
        render();
        try {
            const response = await fetch('generator-help.json', { cache: 'no-cache' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const entries = await response.json();
            if (!Array.isArray(entries)) throw new Error('ожидается массив страниц');
            pages = entries.map(function (entry) {
                return { path: text(entry?.path), text: text(entry?.text), text_en: text(entry?.text_en) };
            }).filter(function (page) { return page.path || page.text || page.text_en; });
        } catch (error) {
            console.warn('generator-help.json → ' + error.message);
        } finally {
            loading = false;
            render();
        }
    }

    function step(direction) {
        const page = index + direction;
        if (!pages || page < 0 || page >= pages.length) return;
        index = page;
        body.scrollTop = 0;
        render();
    }

    image.addEventListener('load', function () { image.hidden = false; });
    image.addEventListener('error', function () { image.hidden = true; });
    previous.addEventListener('click', function () { step(-1); });
    next.addEventListener('click', function () { step(1); });

    toggle.addEventListener('click', function () {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
        if (panel.hidden) return;
        if (pages === null && !loading) loadPages();
        else render();
    });

    new MutationObserver(render).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['lang']
    });
})();
