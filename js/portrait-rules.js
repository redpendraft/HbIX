/* Подстановка имён файлов слоёв и координат для тела, груди, одежды, рук и предметов.
   Общие шаблоны находятся в layers соответствующего раздела database.json.
   Для dress_chest берём {size} из тега size_N выбранной груди. {chest} остаётся номером варианта.
   view, type, form, shoulder и chestpose берутся с тела, grip_right и grip_left — с выбранных предметов.
   body_offsets сдвигает связанные слои вместе. */

const Assembly = (function () {
    const reported = new Map();
    const typeTag = /^type_(\d+)$/;
    const formTag = /^form_(\d+)$/;
    const chestposeTag = /^chestpose_(\d+)$/;
    const shoulderTag = /^shoulder_y(\d+)$/;
    const viewTag = /^view_(.+)$/;
    const poseTag = /^pose_(\d+)$/;
    const gripTag = /^grip_(\d+)$/;
    const chestTag = /^chest_(open|close)$/;
    const sizeTag = /^size_(\d+)$/;

    function report(field, message) {
        const key = field + ': ' + message;
        if (reported.has(key)) return;
        reported.set(key, { field: field, text: message });
        console.warn('Сборка → ' + key);
    }

    function tagValue(item, pattern) {
        const tags = item && Array.isArray(item.tags) ? item.tags : [];
        for (const tag of tags) {
            const match = typeof tag === 'string' && pattern.exec(tag);
            if (match) return match[1];
        }
        return null;
    }

    // Поза для слоёв и правил света определяется предметом, независимо от цифр ключа.
    // Явный pose_0 действует и у непустого предмета.
    function itemPose(side) {
        const itemField = 'item_' + side;
        const poseField = 'pose_' + side;
        const id = State.selection[itemField];
        const tag = tagValue(State.find(itemField, id), poseTag);
        if (tag !== null) {
            const pose = Number(tag);
            if (State.find(poseField, pose)) return pose;
            report(itemField + ' №' + id, 'для pose_' + tag + ' проверьте ' + poseField + '.items');
        }

        // Без тега пустая рука опущена, с предметом — поза 1, если она доступна.
        return id && State.find(poseField, 1) ? 1 : 0;
    }

    function syncItemPoses() {
        State.selection.pose_right = itemPose('right');
        State.selection.pose_left = itemPose('left');
    }

    function context() {
        const selected = State.selection;
        const body = State.find('body', selected.body);
        const chest = State.find('chest', selected.chest);
        const dress = State.find('dress', selected.dress);
        const rightItem = State.find('item_right', selected.item_right);
        const leftItem = State.find('item_left', selected.item_left);

        return Object.assign({}, selected, {
            sleeves: dress?.sleeves ?? selected.dress,
            gloves: dress?.gloves ?? selected.dress,
            view: tagValue(body, viewTag),
            type: tagValue(body, typeTag),
            form: tagValue(body, formTag),
            chestpose: tagValue(body, chestposeTag),
            shoulder: tagValue(body, shoulderTag),
            // chest_none отключает все три слоя груди, даже если у костюма остался старый тег.
            chestMode: Array.isArray(dress?.tags) && dress.tags.includes('chest_none')
                ? 'none' : tagValue(dress, chestTag) || 'open',
            size: tagValue(chest, sizeTag) || '0',
            grip_right: tagValue(rightItem, gripTag) || '0',
            grip_left: tagValue(leftItem, gripTag) || '0'
        });
    }

    function filename(template, values, label) {
        if (template === undefined || template === null || template === '') return null;
        if (typeof template !== 'string') {
            report(label, 'путь должен быть строкой');
            return null;
        }

        const path = template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(?::(\d+))?\}/g,
            function (placeholder, name, width) {
                if (!Object.prototype.hasOwnProperty.call(values, name) ||
                    values[name] === null || values[name] === undefined || Number(width) > 20) {
                    return placeholder;
                }
                return String(values[name]).padStart(width ? Number(width) : 0, '0');
            });
        if (/[{}]/.test(path)) {
            report(label, 'не удалось подставить значение в «' + path + '»');
            return null;
        }
        return path;
    }

    function handles(layerKey) {
        return Object.prototype.hasOwnProperty.call(Config.assemblyLayers, layerKey);
    }

    function offsetFor(layerKey, values) {
        const { offset, offsetBy = 'type' } = Config.assemblyLayers[layerKey] || {};
        const key = values[offsetBy];
        if (!offset || key == null) return {};
        return State.database.body_offsets?.[key]?.[offset] || {};
    }

    function resolve(layerKey, values = context(), findVariant) {
        const config = Config.assemblyLayers[layerKey];
        if (!config || (config.chestMode && config.chestMode !== values.chestMode)) return null;
        const isDressChest = layerKey === 'dress_chest';
        if (isDressChest && (values.size === '0' || values.chestpose === '0')) return null;

        const section = State.section(config.from);
        if (!section || !section.layers || !State.find(config.from, values[config.from])) return null;
        const path = filename(section.layers[layerKey], values, config.from + '.' + layerKey);
        if (!path) return null;

        // Положение 1 — базовый рисунок. Для остальных положений смещаем только его.
        const offset = isDressChest && values.chestpose === '1' ? {} : offsetFor(layerKey, values);
        const x = section.x ?? 0;
        const y = section.y ?? 0;
        const dx = offset.x ?? 0;
        const dy = offset.y ?? 0;
        if (![x, y, dx, dy].every(Number.isFinite)) {
            report(layerKey, 'x и y должны быть числами');
            return null;
        }

        const base = { path, x: x + dx, y: y + dy, optional: config.optional === true };
        if (isDressChest && Number(values.chestpose) > 1 && findVariant) {
            // Отдельный PNG нарисован на нужном месте. Сохраняем только общие x/y костюма.
            const variant = findVariant(path, '_' + values.chestpose);
            if (variant) return { path: variant, x, y, optional: true, fallback: base };
        }
        return base;
    }

    function problems() {
        const result = [];
        State.items('body').forEach(function (body) {
            if (tagValue(body, typeTag) === null) {
                result.push({ field: 'body', text: 'тело №' + body.id + ': нужен числовой тег, например type_1' });
            }
            if (tagValue(body, viewTag) === null) {
                result.push({ field: 'body', text: 'тело №' + body.id + ': нужен тег внешнего вида, например view_man' });
            }
        });
        return result.concat(Array.from(reported.values()));
    }

    return { syncItemPoses: syncItemPoses, context: context, filename: filename, handles: handles, offsetFor: offsetFor, resolve: resolve, problems: problems };
})();
