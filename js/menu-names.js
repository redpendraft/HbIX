/* =============================================================================
   menu-names.js — ВЫПАДАЮЩИЕ СПИСКИ НАЗВАНИЙ (брови, челюсть, рот, серьги, причёска …)
   -----------------------------------------------------------------------------
   Рядом с числом части лица может стоять список с названиями. В index.html это
   пустой блок:   <div id="hair_name" class="name-select namemiddle200"></div>
   (id = имя части + «_name», ширина — класс name…, см. style.css).
   Скрипт сам наполняет такой блок: кнопка с названием выбранного варианта
   и список всех вариантов.

   • Какие варианты можно выбрать, определяет key_schema (State.choices),
     а названия берутся из database.json.
   • В списке перед названием стоит номер варианта — у многих названия одинаковые
     или не заполнены. Если названия нет, на кнопке пишется «№ 05».
   • С клавиатуры: ↑ ↓ Home End — двигаться по списку, Enter — выбрать, Esc — закрыть;
     набранные буквы (или цифры номера) переходят к подходящему варианту.

   Открытие и закрытие списка (общее для всех списков) — в menu-dropdown.js.

   MenuNames.init(onChange) — построить списки и повесить события
   MenuNames.sync()         — показать названия по State.selection
   ============================================================================= */

const MenuNames = (function () {

    const TYPING_PAUSE = 800;   // миллисекунд: после такой паузы набор букв начинается заново

    let onChange = function () {};
    const lists = {};           // имя части → её список (см. build)

    // Номер так, как он пишется в ключе: 5 → «05» (сколько цифр — по length из key_schema)
    function numberText(category, id) {
        return String(id).padStart(State.range(category).length, '0');
    }

    // Надпись на кнопке: название варианта, а если названия нет — «№ 05»
    function labelOf(category, id) {
        const name = MenuLanguage.name(State.find(category, id));
        return name || MenuLanguage.text('№ ', 'No. ') + numberText(category, id);
    }

    // ---- Подсветка вариантов в открытом списке ------------------------------------
    // «Активный» вариант — тот, что обведён рамкой при выборе с клавиатуры.

    function indexOfSelected(list) {
        return list.options.findIndex(function (option) {
            return option.id === State.selection[list.category];
        });
    }

    function clearActive(list) {
        if (list.active >= 0) list.options[list.active].element.classList.remove('is-active');
        list.active = -1;
    }

    // Обвести вариант рамкой и прокрутить список ровно настолько, чтобы он был виден
    function activate(list, index) {
        if (!list.options.length) return;

        clearActive(list);
        list.active = Math.max(0, Math.min(list.options.length - 1, index));

        const element = list.options[list.active].element;
        const dropdown = list.dropdown;
        element.classList.add('is-active');

        if (element.offsetTop < dropdown.scrollTop) {
            dropdown.scrollTop = element.offsetTop;
        } else if (element.offsetTop + element.offsetHeight > dropdown.scrollTop + dropdown.clientHeight) {
            dropdown.scrollTop = element.offsetTop + element.offsetHeight - dropdown.clientHeight;
        }
    }

    // При открытии прокрутить список к выбранному варианту (по возможности — на середину)
    function scrollToSelected(list) {
        clearActive(list);

        const index = indexOfSelected(list);
        if (index === -1) {
            list.dropdown.scrollTop = 0;
            return;
        }
        const element = list.options[index].element;
        list.dropdown.scrollTop = element.offsetTop - (list.dropdown.clientHeight - element.offsetHeight) / 2;
    }

    // ---- Выбор варианта -------------------------------------------------------------------
    function choose(category, id) {
        const list = lists[category];

        Dropdown.close(list.dropdown);
        list.trigger.focus({ preventScroll: true });

        if (State.selection[category] === id) return;   // тот же вариант — менять нечего

        State.selection[category] = id;
        Menu.syncFromState();
        onChange();
    }

    // ---- Клавиатура ---------------------------------------------------------------------------
    function openWithKeyboard(list) {
        Dropdown.open(list.dropdown);
        scrollToSelected(list);
        activate(list, Math.max(0, indexOfSelected(list)));
    }

    // Набраны буквы или цифры: перейти к первому варианту, название (или номер) которого так начинается
    function typeAhead(list, character) {
        const now = Date.now();
        if (now - list.typedAt > TYPING_PAUSE) list.typed = '';
        list.typed += character.toLowerCase();
        list.typedAt = now;

        const found = list.options.findIndex(function (option) {
            return option.name.indexOf(list.typed) === 0 || option.number.indexOf(list.typed) === 0;
        });
        if (found === -1) return;

        if (!Dropdown.isOpen(list.dropdown)) Dropdown.open(list.dropdown);
        activate(list, found);
    }

    function onKeyDown(list, event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;   // Ctrl+Z и другие сочетания — не для списка

        const key = event.key;
        const opened = Dropdown.isOpen(list.dropdown);
        const typing = list.typed !== '' && Date.now() - list.typedAt <= TYPING_PAUSE;

        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
            event.preventDefault();
            if (!opened) {
                openWithKeyboard(list);
            } else if (key === 'Home') {
                activate(list, 0);
            } else if (key === 'End') {
                activate(list, list.options.length - 1);
            } else {
                // рамки ещё нет (список открыли мышью) — двигаемся от выбранного варианта
                const from = list.active >= 0 ? list.active : indexOfSelected(list);
                activate(list, from + (key === 'ArrowDown' ? 1 : -1));
            }
        } else if (key === 'Enter' || (key === ' ' && !typing)) {
            event.preventDefault();
            if (!opened) {
                openWithKeyboard(list);
            } else if (list.active >= 0) {
                choose(list.category, list.options[list.active].id);
            } else {
                Dropdown.close(list.dropdown);
            }
        } else if (key === 'Tab') {
            Dropdown.close(list.dropdown);   // фокус уходит дальше — список закрываем
        } else if (key.length === 1) {
            event.preventDefault();
            typeAhead(list, key);
        }
        // Esc закрывает список в menu-dropdown.js
    }

    // ---- Построение одного списка ------------------------------------------------------------------
    function build(category) {
        const box = document.getElementById(category + '_name');
        if (!box || !State.range(category)) return;   // нет блока в index.html или части нет в key_schema

        box.innerHTML = '';

        const trigger = document.createElement('div');
        trigger.className = 'custom-select-trigger';
        trigger.tabIndex = 0;                          // до списка можно дойти клавишей Tab

        const dropdown = document.createElement('div');
        dropdown.className = 'custom-select-dropdown';

        const list = {
            category: category,
            trigger: trigger,
            dropdown: dropdown,
            options: [],        // В порядке номеров; названия используются для поиска с клавиатуры.
            active: -1,         // какой вариант обведён рамкой (номер в options) или -1
            typed: '',          // что набрано на клавиатуре
            typedAt: 0
        };

        // Только допустимые по key_schema варианты, по порядку номеров
        State.choices(category).slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (item) {
            const name = MenuLanguage.name(item);
            const number = numberText(category, item.id);

            const option = document.createElement('div');
            option.className = 'custom-select-option';

            const numberSpan = document.createElement('span');
            numberSpan.className = 'name-num';
            numberSpan.textContent = number;

            const nameSpan = document.createElement('span');
            nameSpan.className = 'name-text';
            nameSpan.textContent = name;

            if (category === 'title_font') {
                nameSpan.style.fontFamily = Titleplate.previewFont(item.family);
                nameSpan.style.fontSize = '18px';
            }

            option.appendChild(numberSpan);
            option.appendChild(nameSpan);
            option.addEventListener('click', function () { choose(category, item.id); });
            dropdown.appendChild(option);

            list.options.push({
                id: item.id, item, name: name.toLowerCase(), number, element: option, nameElement: nameSpan
            });
        });

        box.appendChild(trigger);
        box.appendChild(dropdown);
        lists[category] = list;

        Dropdown.bind(trigger, dropdown, {
            isBlocked: function () { return list.options.length === 0; },   // выбирать не из чего
            onOpen: function () { scrollToSelected(list); }
        });
        trigger.addEventListener('keydown', function (event) { onKeyDown(list, event); });
    }

    // ---- Показать выбор -------------------------------------------------------------------------------
    function sync() {
        Object.keys(lists).forEach(function (category) {
            const list = lists[category];
            const value = State.selection[category];
            if (value === undefined) return;

            const label = labelOf(category, value);
            if (list.trigger.textContent !== label) list.trigger.textContent = label;
            list.trigger.title = label;   // подсказка при наведении, если название не поместилось
            if (category === 'title_font') {
                const font = State.find('title_font', value);

                list.trigger.style.fontFamily =
                    Titleplate.previewFont(font?.family);
            }

            list.options.forEach(function (option) {
                option.element.classList.toggle('is-selected', option.id === value);
            });
        });
    }

    function refreshLanguage() {
        Object.values(lists).forEach(function (list) {
            clearActive(list);
            list.typed = '';
            list.options.forEach(function (option) {
                const name = MenuLanguage.name(option.item);
                option.nameElement.textContent = name;
                option.name = name.toLowerCase();
            });
        });
        sync();
    }

    // ---- Запуск -------------------------------------------------------------------------------------------
    function init(changeCallback) {
        onChange = changeCallback;
        Config.categories.forEach(build);
        MenuLanguage.onChange(refreshLanguage);
    }

    return {
        init: init,
        sync: sync
    };
})();
