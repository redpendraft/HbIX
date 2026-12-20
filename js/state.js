/* =============================================================================
   state.js — ДАННЫЕ: база (database.json) и ТЕКУЩИЙ ВЫБОР персонажа
   -----------------------------------------------------------------------------
   State.database   — содержимое database.json
   State.selection  — что сейчас выбрано: { nose: 5, skin_color: 3, chin: 1, ... }
                      Имена полей такие же, как в key_schema (database.json).
                      Дополнительно хранит галочки-связки (link_eyes и т. д.).

   ГЛАВНОЕ ПРАВИЛО: допустимые номера определяет key_schema.
     { "name": "brow", "length": 2, "min": 1, "max": 16 }
     значит: в ключе 2 цифры, наименьший номер 01, наибольший 16.
   Поля с номерами в меню, кубики, кнопка NEW, выпадающие списки цветов и
   проверка вводимого ключа берут границы только отсюда:
     State.range(поле)    — { min, max, length } из key_schema
     State.choices(поле)  — элементы базы, которые можно выбрать (номер в пределах схемы);
                            у позы (Config.numberOnly) — все номера схемы, даже если
                            раздела в базе нет
     State.allows(поле, номер) — можно ли такой номер
     State.problems()     — что не сходится между базой и key_schema

   Это единственное место, где «живёт» персонаж. Меню, ключ и портрет
   только читают State.selection или меняют его.
   ============================================================================= */

const State = (function () {

    let database = null;
    const selection = Object.assign({}, Config.defaults);

    // ---- Загрузка database.json ---------------------------------------------
    // Если не получилось — выбрасывает ошибку, в тексте которой понятно написано, что не так.
    function load() {
        const name = Config.databaseFile;

        return fetch(name).then(function (response) {
            if (!response.ok) {
                throw new Error('Не удалось загрузить ' + name + ' (код ответа ' + response.status + '). ' +
                    'Проверьте, что файл лежит рядом с index.html.');
            }
            return response.json().catch(function (error) {
                throw new Error('В файле ' + name + ' ошибка: ' + error.message + '. ' +
                    'Чаще всего это лишняя или пропущенная запятая, скобка или кавычка.');
            });
        }, function () {
            throw new Error('Не удалось открыть ' + name + '. ' +
                'Страницу нужно открывать через сервер (например, Live Server), а не двойным кликом по файлу.');
        }).then(function (data) {
            database = data;
            return data;
        });
    }

    // ---- Доступ к разделам базы ---------------------------------------------
    // Раздел базы по имени поля меню (skin_color → skin_palettes, остальные — как есть)
    function section(name) {
        if (!database) return undefined;
        return database[Config.databaseSection[name] || name];
    }

    function items(name) {
        const s = section(name);
        return (s && s.items) || [];
    }

    // Части без своих картинок (поза — см. Config.numberOnly): раздела в базе может не быть
    function isNumberOnly(field) {
        return Config.numberOnly.indexOf(field) !== -1;
    }

    function find(name, id) {
        const found = items(name).find(function (item) { return item.id === id; });
        if (found || !isNumberOnly(name)) return found;

        // Для части без картинок отсутствие в базе — не беда: это просто номер без названия
        return allows(name, id) ? { id: id, name: '', tags: [] } : undefined;
    }

    // ---- Цветовые каналы (таблица Config.channels) --------------------------
    function channel(field) {
        return Config.channels.find(function (c) { return c.field === field; });
    }

    function channelsOfGroup(group) {
        return Config.channels.filter(function (c) { return c.group === group; });
    }

    // Все каналы, входящие в связку (link_eyes, link_hair …)
    function channelsOfLink(linkName) {
        return Config.channels.filter(function (c) { return c.link === linkName; });
    }

    // ---- key_schema: допустимые номера ----------------------------------------
    function schema() {
        return (database && database.key_schema) || [];
    }

    // У поля со знаком в ключе хранится расстояние от min до значения.
    function maximumInKey(entry) {
        return Math.pow(10, entry.length) - 1 + Math.min(entry.min ?? 0, 0);
    }

    // { min, max, length } поля — ровно то, что записано в key_schema.
    // Если max не записан или не помещается в length цифр, берётся самое большое число,
    // которое помещается (на такую ошибку укажет State.problems()).
    // Если поля в key_schema нет — null.
    function range(field) {
        const entry = schema().find(function (f) { return f.name === field; });
        if (!entry) return null;

        const fits = maximumInKey(entry);
        return {
            min: entry.min ?? 0,
            max: Math.min(entry.max === undefined ? fits : entry.max, fits),
            length: entry.length
        };
    }

    // Можно ли такой номер у этого поля (по key_schema)
    function allows(field, id) {
        const r = range(field);
        return Boolean(r) && typeof id === 'number' && id >= r.min && id <= r.max;
    }

    // Из какого раздела базы берутся элементы поля:
    // «hair» → hair, «skin_color» → skin_palettes, «helmet_color_a» → helmet_palettes
    function sectionNameOf(field) {
        const c = channel(field);
        return c ? c.palette : (Config.databaseSection[field] || field);
    }

    // Элементы базы, которые МОЖНО выбрать у поля: номер в пределах key_schema.
    // Элементы за пределами схемы (и пропущенные номера) в выбор не попадают.
    function choices(field) {
        const listed = items(sectionNameOf(field)).filter(function (item) { return allows(field, item.id); });
        if (!isNumberOnly(field)) return listed;

        // Поза: выбрать можно любой номер из key_schema, названия — где они есть в базе
        const r = range(field);
        if (!r) return listed;

        const all = [];
        for (let id = r.min; id <= r.max; id++) {
            all.push(listed.find(function (item) { return item.id === id; }) || { id: id, name: '', tags: [] });
        }
        return all;
    }

    // ---- Проверка: сходятся ли база и key_schema ------------------------------
    // Возвращает список { field, text }. Пустой список — всё сходится.

    // [9, 10] → "9–10",  [3, 5, 6, 7] → "3, 5–7"
    function formatNumbers(list) {
        const sorted = list.slice().sort(function (a, b) { return a - b; });
        const groups = [];
        sorted.forEach(function (n) {
            const last = groups[groups.length - 1];
            if (last && n === last[1] + 1) last[1] = n; else groups.push([n, n]);
        });
        const parts = groups.map(function (g) { return g[0] === g[1] ? String(g[0]) : g[0] + '–' + g[1]; });
        return parts.length > 6 ? parts.slice(0, 6).join(', ') + ' …' : parts.join(', ');
    }

    // Поля, о которых знает config.js: части лица, цветовые каналы, простые числа
    function wiredFields() {
        const list = [];
        Config.categories.concat(Config.channels.map(function (c) { return c.field; }), Config.plainFields, Config.tokenFields)
            .forEach(function (name) { if (list.indexOf(name) === -1) list.push(name); });
        return list;
    }

    function problems() {
        const found = [];
        const report = function (field, text) { found.push({ field: field, text: text }); };
        const wired = wiredFields();
        const inSchema = {};

        schema().forEach(function (entry) {
            const name = entry.name;
            inSchema[name] = true;

            const fits = maximumInKey(entry);
            if ((entry.min ?? 0) > (entry.max === undefined ? fits : entry.max)) {
                report(name, 'min больше max');
            }
            if (entry.max !== undefined && entry.max > fits) {
                report(name, 'max = ' + entry.max + ' не помещается в ' + entry.length + ' зн. — увеличьте length');
            }

            if (wired.indexOf(name) === -1) {
                report(name, 'поле есть в key_schema, но не подключено в config.js');
                return;
            }
            if (Config.plainFields.indexOf(name) !== -1) return;   // у простого числа нет раздела в базе

            const sectionName = sectionNameOf(name);
            const numberOnly = isNumberOnly(name);   // поза: раздел в базе нужен только для названий
            if (!section(sectionName)) {
                if (!numberOnly) report(name, 'в database.json нет раздела «' + sectionName + '»');
                return;
            }

            const r = range(name);
            const ids = items(sectionName).map(function (item) { return item.id; });
            const outside = ids.filter(function (id) { return id < r.min || id > r.max; });
            const repeated = ids.filter(function (id, i) { return ids.indexOf(id) !== i; });
            const missing = [];
            for (let id = r.min; id <= r.max; id++) {
                if (ids.indexOf(id) === -1) missing.push(id);
            }

            if (outside.length) {
                report(name, 'в базе есть №' + formatNumbers(outside) + ', а по key_schema допустимо ' +
                    r.min + '–' + r.max + ' — выбрать ' + (outside.length === 1 ? 'его' : 'их') + ' нельзя');
            }
            if (missing.length && !numberOnly) {
                report(name, 'в базе нет №' + formatNumbers(missing) + ' из допустимых ' +
                    r.min + '–' + r.max + ' — картинки не будет, кубик пропускает');
            }
            if (repeated.length) {
                report(name, 'в базе номер повторяется: ' + formatNumbers(repeated));
            }
        });

        wired.forEach(function (name) {
            if (!inSchema[name]) report(name, 'поле подключено в config.js, но его нет в key_schema — в ключ оно не попадёт');
        });
        return found.concat(Assembly.problems(), Titleplate.problems());
    }

    return {
        get database() { return database; },
        selection: selection,
        load: load,
        section: section,
        items: items,
        find: find,
        channel: channel,
        channelsOfGroup: channelsOfGroup,
        channelsOfLink: channelsOfLink,
        schema: schema,
        range: range,
        allows: allows,
        choices: choices,
        isNumberOnly: isNumberOnly,
        problems: problems
    };
})();
