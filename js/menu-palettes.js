/* =============================================================================
   menu-palettes.js — ВЫПАДАЮЩИЕ СПИСКИ ЦВЕТОВ и галочки-связки (II / X)
   -----------------------------------------------------------------------------
   Кожа, глаза, рот, зубы, серьги, волосы/брови/усы/борода, шлем — все эти
   списки устроены одинаково, поэтому строятся по одной таблице: Config.channels.

   Связка (галочка II/X): когда она включена, «главный» цвет (левый глаз,
   первый цвет волос …) копируется во все связанные, а их кнопки выглядят
   неактивными.

   Как список открывается и закрывается (общее для всех списков) — в menu-dropdown.js.

   MenuPalettes.init(onChange) — построить списки и повесить события
   MenuPalettes.syncAll()      — раскрасить кнопки по State.selection
   ============================================================================= */

const MenuPalettes = (function () {

    let onChange = function () {};
    const paletteLabels = [];
    const partsWithColorTags = ['helmet', 'dress', 'item_right', 'item_left'];

    function el(id) {
        return document.getElementById(id);
    }

    // id списка = id кнопки, где «_trigger» заменено на «_dropdown»
    function dropdownIdOf(triggerId) {
        return triggerId.replace(/_trigger$/, '_dropdown');
    }

    // Канал, зависящий от главного (его нельзя менять, пока включена связка)
    function isFollowerLocked(channel) {
        return Boolean(channel.link && !channel.main && State.selection[channel.link]);
    }

    // Записать выбранную палитру в State.selection
    function choose(channel, paletteId) {
        const sel = State.selection;

        if (channel.main && channel.link && sel[channel.link]) {
            // главный канал при включённой связке тянет за собой остальные
            // (если такой номер у них допустим по key_schema)
            State.channelsOfLink(channel.link).forEach(function (c) {
                if (State.allows(c.field, paletteId)) sel[c.field] = paletteId;
            });
        } else {
            sel[channel.field] = paletteId;
        }
    }

    function updateLabel(entry) {
        const name = MenuLanguage.name(entry.palette) || String(entry.palette.id);
        entry.option.title = name;
        if (entry.nameElement) entry.nameElement.textContent = name;
    }

    // ---- Построение одного выпадающего списка ------------------------------------
    function buildDropdown(channel, triggerId) {
        const trigger = el(triggerId);
        const dropdown = el(dropdownIdOf(triggerId));
        if (!trigger || !dropdown) return;

        const grid = channel.group === 'helmet_color' || channel.group === 'dress_color';
        dropdown.classList.add('palette-dropdown');
        dropdown.classList.toggle('palette-dropdown-grid', grid);
        dropdown.classList.toggle('palette-dropdown-skin', channel.field === 'skin_color');
        dropdown.innerHTML = '';

        // В списке — только палитры, номера которых допустимы по key_schema
        State.choices(channel.field).forEach(function (palette) {
            if (palette.id === channel.emptyId) return;
            const option = document.createElement('div');
            option.className = 'custom-select-option';
            option.dataset.value = palette.id;
            const label = { option, palette, nameElement: null };
            if (grid || channel.optionText) {
                label.nameElement = Dropdown.addPalettePreview(option, palette.colors, grid);
            } else {
                option.style.backgroundColor = palette.colors[0] || '#1a1a1a';
            }
            updateLabel(label);
            paletteLabels.push(label);

            option.addEventListener('click', function () {
                if (isFollowerLocked(channel)) return;

                choose(channel, palette.id);
                Dropdown.closeAll(null);
                Menu.syncFromState();
                onChange();
            });
            dropdown.appendChild(option);
        });

        // Открывать/закрывать список кнопка умеет сама (menu-dropdown.js);
        // у зависимого цвета при включённой связке список не открывается
        Dropdown.bind(trigger, dropdown, {
            isBlocked: function () { return isFollowerLocked(channel); },
            onOpen: function () {
                const selected = Array.from(dropdown.children).find(function (option) {
                    return option.classList.contains('is-selected');
                });
                if (selected) {
                    dropdown.scrollTop = selected.offsetTop - (dropdown.clientHeight - selected.offsetHeight) / 2;
                }
            }
        });
    }

    // ---- Внешний вид кнопок -----------------------------------------------------------
    // «Неактивный» вид у кнопок, которые сейчас зависят от главной (связка включена)
    function updateDisabled() {
        Config.channels.forEach(function (channel) {
            const disabled = isFollowerLocked(channel);
            channel.triggers.forEach(function (triggerId) {
                const trigger = el(triggerId);
                if (trigger) trigger.classList.toggle('is-disabled', disabled);
            });
        });
    }

    // colors_abf у выбранного элемента оставляет цветными каналы a, b и f.
    // colors_none штрихует все ячейки. Без тега все ячейки выглядят как обычно.
    function usedColorLetters(part) {
        const tags = State.find(part, State.selection[part])?.tags;
        if (!Array.isArray(tags)) return null;
        const tag = tags.find(function (tag) {
            return typeof tag === 'string' && /^colors_[a-z]+$/.test(tag);
        });
        if (!tag) return null;
        return tag === 'colors_none' ? '' : tag.slice('colors_'.length);
    }

    // Цвет (и иногда название) на кнопках — по текущему выбору
    function syncAll() {
        const markTags = State.find('facemark', State.selection.facemark)?.tags;
        const usedColorsByGroup = new Map();
        partsWithColorTags.forEach(function (part) {
            usedColorsByGroup.set(part + '_color', usedColorLetters(part));
        });

        Config.channels.forEach(function (channel) {
            const palette = State.find(channel.palette, State.selection[channel.field]);
            const letters = usedColorsByGroup.get(channel.group);
            const unused = channel.field === 'facemark_color'
                ? !(Array.isArray(markTags) && markTags.includes('facemark_color'))
                : typeof letters === 'string' && !letters.includes(channel.field.slice(-1));

            channel.triggers.forEach(function (triggerId) {
                const trigger = el(triggerId);
                if (!trigger) return;
                trigger.classList.toggle('is-palette-unused', unused);
                if (!palette) return;
                trigger.style.backgroundColor = palette.colors[0] || '';
                if (channel.triggerText) trigger.textContent = MenuLanguage.name(palette);

                const dropdown = el(dropdownIdOf(triggerId));
                if (!dropdown) return;
                Array.from(dropdown.children).forEach(function (option) {
                    option.classList.toggle('is-selected', Number(option.dataset.value) === palette.id);
                });
            });
        });
        updateDisabled();
    }

    // ---- Галочки-связки -----------------------------------------------------------------
    function bindLinks() {
        Config.links.forEach(function (linkName) {
            const box = el(linkName);
            if (!box) return;

            State.selection[linkName] = box.checked;

            box.addEventListener('change', function () {
                State.selection[linkName] = box.checked;

                if (!box.checked) {
                    updateDisabled();
                    return;
                }

                // Связку включили: все связанные цвета становятся как у главного
                const channels = State.channelsOfLink(linkName);
                const main = channels.find(function (c) { return c.main; });
                if (main) {
                    channels.forEach(function (c) {
                        if (State.allows(c.field, State.selection[main.field])) {
                            State.selection[c.field] = State.selection[main.field];
                        }
                    });
                }
                Menu.syncFromState();
                onChange();
            });
        });
    }

    // ---- Запуск ----------------------------------------------------------------------------
    function init(changeCallback) {
        onChange = changeCallback;

        Config.channels.forEach(function (channel) {
            channel.triggers.forEach(function (triggerId) { buildDropdown(channel, triggerId); });
        });
        bindLinks();
        MenuLanguage.onChange(function () {
            paletteLabels.forEach(updateLabel);
            syncAll();
        });
    }

    return {
        init: init,
        syncAll: syncAll
    };
})();
