// Кнопки инфоблока берутся из info.json. Для всех фонов указывайте только имя файла из menuimg/.
(async function () {
    const block = document.querySelector('.information');
    const nav = block?.querySelector('.information-links');
    if (!nav) return;

    function image(name) {
        const file = typeof name === 'string' ? name.trim() : '';
        if (!file) return '';
        if (/[/\\]/.test(file) || file === '.' || file === '..') {
            console.warn('info.json → укажите имя файла без пути', file);
            return '';
        }
        return 'url("menuimg/' + encodeURIComponent(file) + '")';
    }

    // Загрузка инфоблока не задерживает запуск генератора.
    let info;
    try {
        const response = await fetch('info.json', { cache: 'no-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        info = await response.json();
        if (!Array.isArray(info?.links)) throw new Error('ожидается массив links');
    } catch (error) {
        console.warn('info.json → ' + error.message);
        return;
    }

    const idle = image(info.background) || 'none';
    info.links.forEach(function (item, index) {
        const link = document.createElement('a');
        const text = typeof item?.text === 'string' ? item.text.trim() : '';
        const url = typeof item?.url === 'string' ? item.url.trim() : '';
        link.href = url;
        if (!text || !url || !['https:', 'http:', 'mailto:'].includes(link.protocol)) {
            console.warn('info.json → проверьте text и url кнопки №' + (index + 1));
            return;
        }
        link.target = '_blank';
        link.rel = 'noopener';
        link.className = 'button';
        link.textContent = text;
        if (item.aria_label) link.setAttribute('aria-label', item.aria_label);
        link.dataset.background = image(item.background);
        nav.appendChild(link);
    });

    function updateBackground() {
        const active = nav.querySelector('a:hover') || nav.querySelector('a:focus-visible');
        block.style.setProperty('--information-image', active?.dataset.background || idle);
    }

    // После перехода между кнопками браузер уже обновит :hover и :focus-visible.
    for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
        nav.addEventListener(event, function () { requestAnimationFrame(updateBackground); });
    }
    updateBackground();
})();
