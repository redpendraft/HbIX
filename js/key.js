/* Ключ: читаемая подпись=цифровая часть. Пустая подпись — только цифры.
   Можно вставить имя PNG целиком. Порядок цифр берётся из текущего key_schema. */
const Key = (function () {
    function schemaLength(fields) {
        return fields.reduce(function (sum, field) { return sum + field.length; }, 0);
    }

    function totalLength() {
        return schemaLength(State.schema());
    }

    function utf8Length(text) {
        let bytes = 0;
        for (const letter of text) {
            const value = letter.codePointAt(0);
            bytes += value <= 127 ? 1 : value <= 2047 ? 2 : value <= 65535 ? 3 : 4;
        }
        return bytes;
    }

    function validateTitle(value) {
        const text = String(value === undefined || value === null ? '' : value).normalize('NFC').trim();
        if (Array.from(text).length > Config.caption.maxLength) {
            return { ok: false, error: 'Подпись: не больше ' + Config.caption.maxLength + ' символов.' };
        }
        if (!/^[\p{Script=Latin}\p{Script=Cyrillic}\p{M}0-9 _'-]*$/u.test(text)) {
            return { ok: false, error: 'Подпись: допустимы буквы, цифры, пробел, дефис, подчёркивание и апостроф. Знак = — разделитель ключа.' };
        }
        if (utf8Length(text) + totalLength() + 5 > Config.caption.maxFilenameBytes) {
            return { ok: false, error: 'Подпись слишком длинная для имени PNG с полным ключом.' };
        }
        return { ok: true, text: text };
    }

    function normalize(value) {
        let text = String(value || '').trim();
        if (text.length >= 2 && text[0] === '"' && text[text.length - 1] === '"') text = text.slice(1, -1);
        text = text.replace(/\.png$/i, '');
        // Браузер может добавить « (1)» при повторном скачивании того же имени.
        return text.replace(/(\d) \(\d+\)$/, '$1');
    }

    function encode() {
        let numeric = '';
        State.schema().forEach(function (field) {
            const range = State.range(field.name);
            let value = State.selection[field.name];
            if (!Number.isInteger(value)) value = range.min;
            if (value < range.min || value > range.max) {
                console.warn('Ключ: «' + field.name + '» = ' + value + ' вне диапазона ' + range.min + '–' + range.max + '.');
                value = Math.min(Math.max(value, range.min), range.max);
            }
            // Например, для min = -960 значение -30 записывается как 0930.
            numeric += String(value - Math.min(range.min, 0)).padStart(range.length, '0');
        });
        const title = validateTitle(State.selection.title);
        if (!title.ok) throw new Error(title.error);
        return title.text ? title.text + '=' + numeric : numeric;
    }

    function decode(value) {
        const text = normalize(value);
        const separator = text.indexOf('=');
        const title = validateTitle(separator === -1 ? '' : text.slice(0, separator));
        if (!title.ok) return title;
        const numeric = separator === -1 ? text : text.slice(separator + 1);
        if (!/^\d+$/.test(numeric)) {
            return { ok: false, error: 'После знака = должны идти только цифры ключа; в подписи знак = не используется.' };
        }
        let fields = State.schema();
        const length = schemaLength(fields);
        const values = {};
        if (numeric.length !== length) {
            // Цвет украшений находится в конце ключа. Сохраняем старые длины.
            const beforeGloves = fields.filter(function (field) { return field.name !== 'gloves_enabled'; });
            const beforeTitleFont = beforeGloves.filter(function (field) { return field.name !== 'title_font'; });
            const beforeDecorColor = beforeTitleFont.filter(function (field) { return field.name !== 'decor_color'; });
            const beforeFabricColor = beforeDecorColor.filter(function (field) { return field.name !== 'dress_color_d'; });
            const beforeTextColor = beforeFabricColor.filter(function (field) { return field.name !== 'token_text_color'; });
            const previousFields = [
                beforeGloves,
                beforeTitleFont,
                beforeDecorColor,
                beforeFabricColor,
                beforeTextColor,
                beforeTextColor.filter(function (field) { return field.name !== 'token_color'; }),
                beforeFabricColor.filter(function (field) { return !Config.tokenFields.includes(field.name); })
            ].find(function (schema) { return numeric.length === schemaLength(schema); });
            if (!previousFields) {
                return { ok: false, error: 'В цифровой части ' + numeric.length +
                    ' цифр. Текущий ключ должен содержать ' + length + '.' };
            }
            fields = previousFields;
            Config.tokenFields.concat('dress_color_d', 'decor_color', 'title_font', 'gloves_enabled').forEach(function (name) {
                const range = State.range(name);
                if (range) values[name] = Math.min(range.max, Math.max(range.min, Config.defaults[name] ?? range.min));
            });
        }
        let cursor = 0;
        for (const field of fields) {
            const range = State.range(field.name);
            const number = Number(numeric.slice(cursor, cursor + range.length)) + Math.min(range.min, 0);
            if (number < range.min || number > range.max) {
                return { ok: false, error: 'Часть «' + field.name + '» = ' + number + ', а по key_schema допустимо от ' + range.min + ' до ' + range.max };
            }
            values[field.name] = number;
            cursor += range.length;
        }
        values.title = title.text;
        return { ok: true, values: values };
    }

    function apply(value, options) {
        const result = decode(value);
        if (!result.ok) return result;
        Object.assign(State.selection, result.values);
        if (options && options.detectLinks) {
            Config.links.forEach(function (name) {
                const channels = State.channelsOfLink(name);
                if (channels.length) State.selection[name] = channels.every(function (channel) {
                    return State.selection[channel.field] === State.selection[channels[0].field];
                });
            });
        }
        return result;
    }

    return { totalLength: totalLength, normalize: normalize, encode: encode, decode: decode, apply: apply, validateTitle: validateTitle };
})();
