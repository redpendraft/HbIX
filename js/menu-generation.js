/* Профили кнопки NEW и кубиков разделов. В generation.json ключ профиля произвольный, кроме all.
   name и name_en — подписи. Остальные поля — имена из key_schema и массивы номеров.
   «Всё» означает отсутствие ограничений. Выбор профиля не входит в ключ. */
const MenuGeneration = (function () {
    const pools = new Map();

    // Собираем списки при изменении галочек, а не при каждом нажатии NEW.
    function updatePools(selected) {
        pools.clear();
        const ids = new Map();
        for (const profile of selected) {
            for (const [field, values] of Object.entries(profile)) {
                if (field === 'name' || field === 'name_en') continue;
                if (!Array.isArray(values) || !State.range(field)) {
                    console.warn('generation.json → проверьте поле', field);
                    continue;
                }
                if (!ids.has(field)) ids.set(field, new Set());
                for (const value of values) ids.get(field).add(value);
            }
        }
        for (const [field, allowed] of ids) {
            const list = field === 'chin' ? [{ id: 0 }, { id: 1 }] : State.choices(field);
            const choices = list.filter(item => allowed.has(item.id));
            if (choices.length) pools.set(field, choices);
            if (!choices.length || choices.length < allowed.size) {
                console.warn('generation.json → проверьте номера для', field, [...allowed]);
            }
        }
    }

    async function init() {
        const trigger = document.getElementById('generation-trigger');
        const dropdown = document.getElementById('generation-dropdown');
        if (!trigger || !dropdown) return;

        const options = [];
        function add(id, profile) {
            const label = document.createElement('label');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.autocomplete = 'off';
            box.value = id;
            box.checked = id === 'all';
            const caption = document.createElement('span');
            label.append(box, caption);
            dropdown.appendChild(label);
            options.push({ box, caption, profile });
        }

        add('all', { name: 'Всё', name_en: 'All' });
        const all = options[0].box;
        const selected = () => options.filter(option => option.box !== all && option.box.checked);
        function translate() {
            for (const option of options) option.caption.textContent = MenuLanguage.name(option.profile);
            const names = selected().map(option => option.caption.textContent);
            trigger.textContent = names.join(', ') || options[0].caption.textContent;
            trigger.classList.toggle('has-profile', names.length > 0);
            trigger.title = MenuLanguage.text('Профили для NEW и кубиков разделов — ', 'Profiles for NEW and section dice — ') + trigger.textContent;
            trigger.setAttribute('aria-label', trigger.title);
        }
        MenuLanguage.onChange(translate);
        translate();

        // Если файл недоступен, обычная генерация продолжает работать.
        try {
            const response = await fetch('generation.json', { cache: 'no-cache' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('ожидается объект профилей');
            for (const [id, profile] of Object.entries(data)) {
                if (id === 'all' || !profile || typeof profile !== 'object' || Array.isArray(profile)) continue;
                add(id, { name: id, ...profile });
            }
        } catch (error) {
            console.warn('generation.json → ' + error.message);
            return;
        }
        if (options.length === 1) return;

        function applySelection() {
            const active = selected();
            all.checked = !active.length;
            updatePools(active.map(option => option.profile));
            translate();
        }

        // Только при загрузке страницы: «Человек» и один из доступных профилей пола.
        const human = options.find(option => option.box.value === 'human');
        if (human) {
            human.box.checked = true;
            const variants = options.filter(option => ['male', 'female'].includes(option.box.value));
            if (variants.length) {
                variants[Math.floor(Math.random() * variants.length)].box.checked = true;
            }
        }
        applySelection();
        trigger.disabled = false;
        Dropdown.bind(trigger, dropdown);
        dropdown.addEventListener('change', function (event) {
            if (event.target === all) {
                for (const option of options) option.box.checked = option.box === all;
            }
            applySelection();
        });

        dropdown.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') trigger.focus({ preventScroll: true });
        });
        trigger.parentElement.addEventListener('focusout', function (event) {
            if (event.relatedTarget && !this.contains(event.relatedTarget)) Dropdown.close(dropdown);
        });
    }

    return { init, pools };
})();
