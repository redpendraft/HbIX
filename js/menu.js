/* =============================================================================
   menu.js — МЕНЮ: числовые поля, кнопки «ноль», замки, кубики 🎲
   -----------------------------------------------------------------------------
   Правая панель страницы. Здесь живёт всё, что связано с полями частей лица
   (нос, брови, глаза, рот …).  Выпадающие списки цветов — в menu-palettes.js,
   списки названий — в menu-names.js, строка с ключом (NEW, отмена, SAVE) —
   в menu-keyline.js.

   Menu.init(onChange)      — подключить поля и кнопки (один раз при запуске)
   Menu.syncFromState()     — показать в полях то, что сейчас выбрано в State.selection
   Menu.isLocked(имя)       — закрыта ли часть замком 🔒

   onChange — функция, которую меню зовёт после любого изменения пользователем.
   ============================================================================= */

const Menu = (function () {

    let onChange = function () {};

    function el(id) {
        return document.getElementById(id);
    }

    // ---- Замки ----------------------------------------------------------------
    // name — часть ('hair', 'nose' …) или группа цветов ('hair_color' …)
    function isLocked(name) {
        const id = Config.locks[name];
        const box = id ? el(id) : null;
        return Boolean(box && box.checked);
    }

    // Уровень хранится в ключе. Цвет всегда берётся с выбранного фона.
    function syncShineSlider() {
        const slider = el('contour_shine_range');
        if (!slider) return;
        const value = State.selection[Config.contourShine.field] ?? 0;
        slider.value = value;
        slider.setAttribute('aria-valuetext', Config.contourShine.opacity[value] + '%');
        slider.style.setProperty('--shine-color', Portrait.contourShineColor || '#705050');
        slider.style.setProperty('--shine-position', (value / slider.max * 100) + '%');
    }

    // ---- Показать выбор в полях ------------------------------------------------
    // options.fromKey — значения пришли из ключа (ввод ключа, отмена/повтор):
    //                   кнопки «ноль» тоже выставляются по ключу.
    // options.links   — выставить галочки-связки по State.selection.
    function syncFromState(options) {
        const opts = options || {};
        const sel = State.selection;

        Config.categories.forEach(function (category) {
            if (!State.section(category) && !State.isNumberOnly(category)) return;

            const value = sel[category];
            if (value === undefined) return;

            const numberInput = el(category);
            if (numberInput && numberInput.value !== String(value)) numberInput.value = value;

            const zeroBox = el('zero-' + category);
            if (zeroBox) {
                const fields = Config.itemGroups[category] || [category];
                const allZero = fields.every(function (field) { return sel[field] === 0; });
                if (opts.fromKey) zeroBox.checked = allZero;
                else if (!allZero) zeroBox.checked = false;
            }
        });

        const chinBox = el('show_chin');
        if (chinBox) chinBox.checked = (sel.chin === 1);

        const lightBox = el('light_enabled');
        if (lightBox) lightBox.checked = (sel.light_enabled === 1);

        const glovesBox = el('gloves-dress');
        if (glovesBox) glovesBox.checked = (sel.gloves_enabled === 1);

        if (opts.links) {
            Config.links.forEach(function (linkName) {
                const box = el(linkName);
                if (box) box.checked = Boolean(sel[linkName]);
            });
        }

        syncShineSlider();
        MenuNames.sync();
        MenuPalettes.syncAll();
        MenuTitleplate.syncFromState();
    }

    // ---- Поля одной части (число и «ноль») ----------------------------------------
    function bindCategory(category) {
        // Границы номера — из key_schema. Если части в key_schema нет, её нет и в ключе:
        // поле остаётся неактивным (причина будет в предупреждениях при запуске).
        const range = State.range(category);
        if (!range) return;

        const numberInput = el(category);
        const zeroBox = el('zero-' + category);
        const lockBox = Config.locks[category] ? el(Config.locks[category]) : null;

        // «Ноль» (без волос, без бороды …) возможен, только если в key_schema min = 0
        if (zeroBox && range.min !== 0) zeroBox.disabled = true;

        if (numberInput) {
            numberInput.min = range.min;
            numberInput.max = range.max;

            numberInput.addEventListener('input', function () {
                if (numberInput.disabled) return;
                let value = parseInt(numberInput.value, 10);
                if (isNaN(value)) value = 0;

                const min = parseInt(numberInput.min, 10);
                const max = parseInt(numberInput.max, 10);
                if (value < min) value = min;
                if (value > max) value = max;

                State.selection[category] = value;
                syncFromState();
                onChange();
            });
        }

        if (zeroBox) {
            if (!zeroBox.disabled && Config.startup[category] === 0) {
                zeroBox.checked = true;
                if (lockBox) lockBox.checked = true;
            }
            zeroBox.addEventListener('change', function () {
                if (zeroBox.checked) {
                    const fields = Config.itemGroups[category] || [category];
                    fields.forEach(function (field) { State.selection[field] = 0; });
                    syncFromState();
                    if (lockBox) lockBox.checked = true;   // «без волос» заодно запирает часть от кнопки NEW
                    onChange();
                } else if (lockBox) {
                    lockBox.checked = false;
                }
            });
        }
    }

    function bindShineSlider() {
        const field = Config.contourShine.field;
        const slider = el('contour_shine_range');
        const range = State.range(field);
        if (!slider || !range) return;
        slider.min = range.min;
        slider.max = range.max;
        slider.addEventListener('input', function () {
            State.selection[field] = slider.valueAsNumber;
            el(field).value = slider.value;
            if (slider.valueAsNumber > 0) el('zero-' + field).checked = false;
            syncShineSlider();
            onChange({ preview: true });
        });
        slider.addEventListener('change', function () {
            onChange({ alreadyDrawn: true });
        });
    }

    // ---- Кубики 🎲 ------------------------------------------------------------------
    function bindDice() {
        Object.keys(Config.randomSections).forEach(function (name) {
            const button = el('random_' + name + 'category');
            if (!button) return;
            button.addEventListener('click', function (event) {
                event.preventDefault(); // клик по кубику внутри summary не сворачивает раздел
                Random.section(name, isLocked, MenuGeneration.pools);
                syncFromState();
                onChange(); // один ключ и один шаг отмены на весь раздел
            });
        });

        Object.keys(Config.itemDice).forEach(function (buttonId) {
            const button = el(buttonId);
            if (!button) return;
            const category = Config.itemDice[buttonId];

            button.addEventListener('click', function () {
                if (button.disabled) return;

                Random.item(category);

                // При выборе нового украшения одновременно меняем его цвет.
                if (category === 'decor') {
                    Random.colors('decor_color');
                }

                syncFromState();
                onChange();
            });
        });

        Object.keys(Config.colorDice).forEach(function (buttonId) {
            const button = el(buttonId);
            if (!button) return;
            const group = Config.colorDice[buttonId];

            button.addEventListener('click', function () {
                Random.colors(group);
                syncFromState();
                onChange();
            });
        });
    }

    // ---- Подбородок ---------------------------------------------------------------------
    function bindChin() {
        const chinBox = el('show_chin');
        if (!chinBox) return;

        State.selection.chin = chinBox.checked ? 1 : 0;
        chinBox.addEventListener('change', function () {
            State.selection.chin = chinBox.checked ? 1 : 0;
            onChange();
        });
    }

    // ---- Запуск ---------------------------------------------------------------------------
    function init(changeCallback) {
        onChange = changeCallback;

        // Firefox может восстановить галочки без значений прошлого портрета.
        // Сначала берём отметки из HTML, затем bindCategory применит Config.startup.
        document.querySelectorAll('input[id^="lock-"], input[id^="zero-"], input[id^="link_"]').forEach(function (box) {
            box.checked = box.defaultChecked;
        });

        Config.categories.forEach(bindCategory);
        bindShineSlider();
        bindDice();
        bindChin();

        const lightBox = el('light_enabled');
        if (lightBox) lightBox.addEventListener('change', function () {
            State.selection.light_enabled = lightBox.checked ? 1 : 0;
            onChange();
        });
        const glovesBox = el('gloves-dress');
        if (glovesBox) glovesBox.addEventListener('change', function () {
            State.selection.gloves_enabled = glovesBox.checked ? 1 : 0;
            onChange();
        });
    }

    return {
        init: init,
        syncFromState: syncFromState,
        isLocked: isLocked
    };
})();
