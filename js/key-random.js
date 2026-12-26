/* =============================================================================
   key-random.js — СЛУЧАЙНАЯ ГЕНЕРАЦИЯ (кнопка NEW и кубики 🎲)
   -----------------------------------------------------------------------------
   Random.item('hair')       — выбрать случайную причёску (не ту, что уже выбрана)
   Random.colors('hair_color') — перебросить цвета группы, исключая текущий цвет при наличии выбора
   Random.chin()             — случайный подбородок
   Random.section(name, isLocked) — незакреплённые строки и цвета одного раздела
   Random.everything(isLocked, pools) — новый персонаж из незакрытых частей, повторы допустимы
   pools — необязательные списки вариантов из generation.json только для кнопки NEW

   Всё это только меняет State.selection. Поля меню и картинку обновляют
   другие части программы (см. app.js).
   ============================================================================= */

const Random = (function () {

    function anyOf(list) {
        return list[Math.floor(Math.random() * list.length)];
    }

    // Только кубик строки исключает текущий вариант при наличии другого.
    function roll(list, currentId, forNewPortrait) {
        const candidates = forNewPortrait ? list : list.filter(function (item) { return item.id !== currentId; });
        return anyOf(candidates.length ? candidates : list);
    }

    // ---- Части лица ------------------------------------------------------------
    // Выбирается только из допустимых номеров (key_schema), которые есть в базе.
    function item(category, forNewPortrait = false, pools) {
        if (category === Config.shadow.field && Config.shadow.enabled === false) return;
        if (category === Config.contourShine.field && Config.contourShine.enabled === false) return;
        const fields = Config.itemGroups[category] || [category];
        fields.forEach(function (field) {
            const list = pools?.get(field) ?? State.choices(field);
            if (list.length) State.selection[field] = roll(list, State.selection[field], forNewPortrait).id;
        });
    }

    function chin(pools) {
        const list = pools?.get('chin');
        State.selection.chin = list ? anyOf(list).id : (Math.random() < 0.5 ? 1 : 0);
    }

    // ---- Цвета -----------------------------------------------------------------
    // group — имя группы из Config.channels: 'skin_color', 'iris_color', 'hair_color' …
    // Если у группы включена связка (например, link_hair), все каналы
    // получают цвет главного канала. Иначе каждый канал бросается отдельно.
    // Цвета выбираются только из допустимых номеров (key_schema) каждого канала.
    // NEW включает и вариант «без цвета», если он предусмотрен в палитре.
    function colors(group, forNewPortrait = false, pools) {
        const sel = State.selection;
        const channels = State.channelsOfGroup(group);
        const main = channels.find(function (c) { return c.main; });

        channels.forEach(function (channel) {
            let list = pools?.get(channel.field) ?? State.choices(channel.field);
            if (!forNewPortrait && channel.emptyId !== undefined) {
                list = list.filter(function (palette) { return palette.id !== channel.emptyId; });
            }
            if (!list.length) return;

            const followsMain = channel.link && !channel.main && sel[channel.link] && main &&
                State.allows(channel.field, sel[main.field]);
            if (followsMain) {
                sel[channel.field] = sel[main.field];
            } else {
                sel[channel.field] = roll(list, sel[channel.field], forNewPortrait).id;
            }
        });
    }

    // Раздел и NEW используют одни и те же замки, группы и связки цветов.
    function section(name, isLocked, pools) {
        const parts = Config.randomSections[name];
        parts.items.forEach(function (category) {
            if (isLocked(category)) return;
            item(category, true, pools);
            if (category === 'jaw') chin(pools);
        });
        parts.colors.forEach(function (group) {
            if (!isLocked(group)) colors(group, true, pools);
        });
    }

    function everything(isLocked, pools) {
        Object.keys(Config.randomSections).forEach(function (name) {
            section(name, isLocked, pools);
        });
    }

    return {
        item: item,
        chin: chin,
        colors: colors,
        section: section,
        everything: everything
    };
})();
