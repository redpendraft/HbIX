/* =============================================================================
   portrait-recolor.js — ПЕРЕКРАСКА ПО ПАЛИТРАМ
   -----------------------------------------------------------------------------
   Все PNG нарисованы «опорными» цветами (reference в database.json).
   После сборки портрета каждый пиксель, цвет которого совпал с опорным
   (с допуском ±1 по каждому каналу), заменяется на цвет выбранной палитры.

   Recolor.snapshot()      — запомнить, какие цвета сейчас выбраны
   Recolor.apply(ctx, снимок) — перекрасить картинку на холсте ctx

   Порядок и список палитр берутся из Config.channels (сверху вниз = приоритет).
   ============================================================================= */

const Recolor = (function () {

    const KEEP = -1;   // «цвет опорный, но заменять не на что» — пиксель остаётся как есть

    function hexToRgb(hex) {
        const num = parseInt(String(hex).replace('#', ''), 16);
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }

    function pack(r, g, b) {
        return (r << 16) | (g << 8) | b;
    }

    // ---- Снимок выбранных цветов -------------------------------------------------
    // Список групп в порядке приоритета: { refs: [[r,g,b]…], targets: [[r,g,b]…] }
    function snapshot() {
        const db = State.database;
        const sel = State.selection;
        const groups = [];

        Config.channels.forEach(function (channel) {
            if (channel.isolated || !channel.reference) return;
            const palette = db[channel.palette];
            if (!palette) return;

            const refs = (palette[channel.reference] || []).map(hexToRgb);
            const chosen = palette.items.find(function (p) { return p.id === sel[channel.field]; });
            const targets = chosen ? chosen.colors.map(hexToRgb) : [];

            groups.push({ refs: refs, targets: targets });
        });
        return groups;
    }

    // ---- Таблица «цвет на картинке → новый цвет» ---------------------------------
    // Для каждого опорного цвета добавляются и его соседи (±1), чтобы повторить
    // прежнюю проверку «почти совпадает». Если цвет подходит нескольким
    // опорным, выигрывает самый первый (как и раньше).
    function buildLookup(groups) {
        const lookup = new Map();

        groups.forEach(function (group) {
            group.refs.forEach(function (ref, j) {
                const target = group.targets[j];
                const value = target ? pack(target[0], target[1], target[2]) : KEEP;

                for (let dr = -1; dr <= 1; dr++) {
                    for (let dg = -1; dg <= 1; dg++) {
                        for (let db = -1; db <= 1; db++) {
                            const r = ref[0] + dr, g = ref[1] + dg, b = ref[2] + db;
                            if (r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255) continue;
                            const key = pack(r, g, b);
                            if (!lookup.has(key)) lookup.set(key, value);
                        }
                    }
                }
            });
        });
        return lookup;
    }

    // ---- Перекраска ----------------------------------------------------------------
    function apply(ctx, groups) {
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;
        const lookup = buildLookup(groups);

        // Рядом стоящие пиксели часто одного цвета — запоминаем последний ответ
        let lastKey = -1;
        let lastValue;

        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] === 0) continue;   // прозрачный пиксель

            const key = pack(data[i], data[i + 1], data[i + 2]);
            let value;
            if (key === lastKey) {
                value = lastValue;
            } else {
                value = lookup.get(key);
                lastKey = key;
                lastValue = value;
            }

            if (value !== undefined && value !== KEEP) {
                data[i] = (value >> 16) & 255;
                data[i + 1] = (value >> 8) & 255;
                data[i + 2] = value & 255;
            }
        }
        ctx.putImageData(imageData, 0, 0);
    }

    function applyPalette(ctx, references, colors) {
        const valid = [references, colors].every(function (list) {
            return Array.isArray(list) && list.length && list.every(function (color) {
                return typeof color === 'string' && /^#[\da-f]{6}$/i.test(color);
            });
        });
        if (valid) apply(ctx, [{ refs: references.map(hexToRgb), targets: colors.map(hexToRgb) }]);
    }

    return {
        snapshot: snapshot,
        apply: apply,
        applyPalette: applyPalette
    };
})();
