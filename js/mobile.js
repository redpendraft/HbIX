/* Только компоновка. Не пересоздаём Canvas, iframe, поля и состояние. */
(function () {
    const layout = document.querySelector('.all');
    const portrait = document.getElementById('mobile-portrait');
    const token = document.getElementById('mobile-token');
    const preview = document.getElementById('mobile-preview');
    const frame = document.getElementById('token-workspace');
    const help = document.getElementById('generator-help-toggle');
    // Должно совпадать с порогом в mobile.css.
    const narrow = window.matchMedia('(max-width: 1239px)');
    let showToken = false;
    let hidePreview = false;

    function updateText() {
        const en = document.documentElement.lang === 'en';
        preview.textContent = hidePreview
            ? (en ? 'Show preview' : 'Показать вид')
            : (en ? 'Hide preview' : 'Скрыть вид');
    }

    function syncFrame() {
        // Встроенный редактор загружается один раз, даже когда его вкладка скрыта.
        frame.contentDocument?.documentElement?.classList.toggle('hbix-mobile-token', narrow.matches);
    }

    function closeHelp() {
        if (help.getAttribute('aria-expanded') === 'true') help.click();
    }

    function render() {
        layout.classList.toggle('mobile-token-active', narrow.matches && showToken);
        layout.classList.toggle('mobile-preview-hidden', narrow.matches && hidePreview);
        portrait.setAttribute('aria-pressed', String(!showToken));
        token.setAttribute('aria-pressed', String(showToken));
        preview.setAttribute('aria-pressed', String(hidePreview));
        preview.disabled = showToken;
        updateText();
        syncFrame();
    }

    function changeView(nextToken) {
        Dropdown.closeAll(null);
        closeHelp();
        showToken = nextToken;
        render();
    }

    portrait.addEventListener('click', () => changeView(false));
    token.addEventListener('click', () => changeView(true));
    preview.addEventListener('click', () => {
        Dropdown.closeAll(null);
        closeHelp();
        hidePreview = !hidePreview;
        render();
    });
    frame.addEventListener('load', syncFrame);
    narrow.addEventListener('change', () => {
        Dropdown.closeAll(null);
        showToken = false;
        hidePreview = false;
        render();
    });
    MenuLanguage.onChange(updateText);
    render();
})();
