/* Подстановка имён файлов слоёв и координат для тела, груди, одежды, рук и предметов.
   Общие шаблоны находятся в layers соответствующего раздела database.json.
   view, type, form, shoulder и chestpose берутся с тела, grip_right и grip_left — с выбранных предметов.
   body_offsets сдвигает связанные слои вместе. */

const Assembly = (function () {
    const reported = new Map();
    const typeTag = /^type_(\d+)$/;
    const formTag = /^form_(\d+)$/;
    const chestposeTag = /^chestpose_(\d+)$/;
    const shoulderTag = /^shoulder_y(\d+)$/;
    const viewTag = /^view_(.+)$/;
    const gripTag = /^grip_(\d+)$/;
    const chestTag = /^chest_(open|close)$/;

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

    function context() {
        const selected = State.selection;
        const body = State.find('body', selected.body);
        const dress = State.find('dress', selected.dress);
        const rightItem = State.find('item_right', selected.item_right);
        const leftItem = State.find('item_left', selected.item_left);

        return Object.assign({}, selected, {
            view: tagValue(body, viewTag),
            type: tagValue(body, typeTag),
            form: tagValue(body, formTag),
            chestpose: tagValue(body, chestposeTag),
            shoulder: tagValue(body, shoulderTag),
            chestMode: tagValue(dress, chestTag) || 'open',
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

    function resolve(layerKey, values = context()) {
        const config = Config.assemblyLayers[layerKey];
        if (!config || (config.chestMode && config.chestMode !== values.chestMode)) return null;

        const section = State.section(config.from);
        if (!section || !section.layers || !State.find(config.from, values[config.from])) return null;
        const path = filename(section.layers[layerKey], values, config.from + '.' + layerKey);
        if (!path) return null;

        const offset = offsetFor(layerKey, values);
        const x = section.x ?? 0;
        const y = section.y ?? 0;
        const dx = offset.x ?? 0;
        const dy = offset.y ?? 0;
        if (![x, y, dx, dy].every(Number.isFinite)) {
            report(layerKey, 'x и y должны быть числами');
            return null;
        }

        return { path: path, x: x + dx, y: y + dy, optional: config.optional === true };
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

    return { context: context, filename: filename, handles: handles, offsetFor: offsetFor, resolve: resolve, problems: problems };
})();
