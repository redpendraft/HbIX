/* =============================================================================
   menu-dropdown.js — ОБЩЕЕ ПОВЕДЕНИЕ ВЫПАДАЮЩИХ СПИСКОВ
   -----------------------------------------------------------------------------
   Выпадающий список на странице — это пара блоков:
        .custom-select-trigger   — кнопка (видна всегда)
        .custom-select-dropdown  — сам список (открыт, когда у него есть класс «open»)
   Такие пары — это списки цветов (menu-palettes.js) и списки названий (menu-names.js).
   Всё, что у них одинаково, собрано здесь:
     • одновременно открыт только один список;
     • список помещается в видимую область окна;
     • клик в любом другом месте страницы или клавиша Esc закрывают список;
     • клик внутри открытого списка (рамка, полоса прокрутки) его не закрывает.

   Dropdown.bind(кнопка, список, настройки) — подключить пару: клик по кнопке открывает/закрывает.
        настройки.isBlocked() — вернуть true, если сейчас открывать нельзя (необязательно)
        настройки.onOpen()    — что сделать сразу после открытия (необязательно)
   Dropdown.open(список)  Dropdown.close(список)  Dropdown.isOpen(список)
   Dropdown.closeAll(кроме_этого_списка)
   ============================================================================= */

const Dropdown = (function () {
    const anchors = new WeakMap();
    const toolbar = document.getElementById('menu-toolbar');
    const edge = 8;
    const gap = 4;
    let activeDropdown = null;

    function place(dropdown) {
        const trigger = anchors.get(dropdown);
        if (!trigger) return;
        const anchor = trigger.getBoundingClientRect();
        const viewport = window.visualViewport;
        const left = viewport ? viewport.offsetLeft : 0;
        const viewportTop = viewport ? viewport.offsetTop : 0;
        // Списки из прокручиваемого меню не перекрывают шапку. У самой шапки есть свой список.
        const top = toolbar && !toolbar.contains(trigger)
            ? Math.max(viewportTop, toolbar.getBoundingClientRect().bottom) : viewportTop;
        const width = viewport ? viewport.width : document.documentElement.clientWidth;
        const height = viewport ? viewport.height : document.documentElement.clientHeight;
        const right = left + width;
        const bottom = viewportTop + height;

        if (anchor.right <= left || anchor.left >= right || anchor.bottom <= top || anchor.top >= bottom) {
            close(dropdown);
            return;
        }

        const scrollTop = dropdown.scrollTop;
        dropdown.style.setProperty('--dropdown-room-width', Math.max(0, width - 2 * edge) + 'px');
        dropdown.style.setProperty('--dropdown-anchor-width', anchor.width + 'px');
        dropdown.style.removeProperty('--dropdown-room-height');

        const size = dropdown.getBoundingClientRect();
        const below = bottom - anchor.bottom - gap - edge;
        const above = anchor.top - top - gap - edge;
        const openAbove = size.height > below && above > below;
        const room = Math.max(0, openAbove ? above : below);
        const popupHeight = Math.min(size.height, room);

        const x = Math.max(left + edge, Math.min(anchor.left, right - edge - size.width));
        const preferredY = openAbove ? anchor.top - gap - popupHeight : anchor.bottom + gap;
        const y = Math.max(top + edge, Math.min(preferredY, bottom - edge - popupHeight));

        dropdown.style.setProperty('--dropdown-room-height', room + 'px');
        dropdown.style.left = x + 'px';
        dropdown.style.top = y + 'px';
        dropdown.scrollTop = scrollTop;
    }

    function repositionOpen() {
        if (activeDropdown) place(activeDropdown);
    }

    function isOpen(dropdown) {
        return dropdown.classList.contains('open');
    }

    function setExpanded(dropdown, expanded) {
        const trigger = anchors.get(dropdown);
        if (trigger?.hasAttribute('aria-expanded')) trigger.setAttribute('aria-expanded', String(expanded));
    }

    // Открытому списку ставится класс «open», а его обёртке — «is-open»: по ним CSS меняет вид.
    function open(dropdown) {
        closeAll(dropdown);   // открытым может быть только один список
        dropdown.classList.add('open');
        if (dropdown.parentElement) dropdown.parentElement.classList.add('is-open');
        setExpanded(dropdown, true);
        activeDropdown = dropdown;
        place(dropdown);
    }

    function close(dropdown) {
        dropdown.classList.remove('open');
        if (dropdown.parentElement) dropdown.parentElement.classList.remove('is-open');
        setExpanded(dropdown, false);
        if (activeDropdown === dropdown) activeDropdown = null;
    }

    function closeAll(except) {
        document.querySelectorAll('.custom-select-dropdown.open').forEach(function (dropdown) {
            if (dropdown !== except) close(dropdown);
        });
    }

    // ---- Подключение пары «кнопка + список» -------------------------------------------
    function bind(trigger, dropdown, options) {
        const settings = options || {};
        anchors.set(dropdown, trigger);

        trigger.addEventListener('click', function (event) {
            if (settings.isBlocked && settings.isBlocked()) return;

            event.stopPropagation();   // иначе этот же клик дошёл бы до страницы и сразу закрыл список
            if (isOpen(dropdown)) {
                close(dropdown);
            } else {
                open(dropdown);
                if (settings.onOpen) settings.onOpen();
            }
        });
    }

    // ---- Закрытие списков -------------------------------------------------------------------
    document.addEventListener('click', function (event) {
        if (event.target.closest('.custom-select-dropdown')) return;   // клик внутри списка — не закрываем
        closeAll(null);
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeAll(null);
    });

    window.addEventListener('resize', repositionOpen);
    document.addEventListener('scroll', function (event) {
        if (event.target !== activeDropdown) repositionOpen();
    }, true);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', repositionOpen);
        window.visualViewport.addEventListener('scroll', repositionOpen);
    }

    function addPalettePreview(option, colors, showAllColors = false) {
        option.classList.add('palette-preview');
        const strip = document.createElement('span');
        strip.className = 'palette-strip';
        const swatches = showAllColors ? colors : colors.slice(0, 1);
        swatches.forEach(function (color) {
            const swatch = document.createElement('span');
            swatch.style.backgroundColor = color;
            strip.appendChild(swatch);
        });

        const name = document.createElement('span');
        name.className = 'palette-name';
        option.appendChild(strip);
        option.appendChild(name);
        return name;
    }

    return {
        addPalettePreview: addPalettePreview,
        bind: bind,
        open: open,
        close: close,
        closeAll: closeAll,
        isOpen: isOpen
    };
})();
