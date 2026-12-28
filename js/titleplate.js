/* Подпись рисуется отдельно после портрета, его перекраски, тени и контура.
   Кривая — cubic Bezier: p0, p1, p2, p3, каждая точка [x, y].
   Координаты относительно PNG плашки; x/y раздела и элемента двигают всё вместе. */
const Titleplate = (function () {
    const reported = new Map();
    const fontCache = new Map();

    function report(message) {
        if (reported.has(message)) return;
        reported.set(message, { field: 'titleplate', text: message });
        console.warn('Подпись → ' + message);
    }

    function rgb(hex) {
        const value = parseInt(hex.slice(1), 16);
        return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    }

    function hexColor(value) {
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    }

    function point(value) {
        return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
    }

    function selectedInk() {
        const color = State.find('title_palettes', State.selection.title_color)?.colors?.[0];
        return hexColor(color) ? rgb(color) : null;
    }

    function letteringSettings(settings, title, ink, x, y, label) {
        const points = ['p0', 'p1', 'p2', 'p3'];
        const curve = settings.curve;
        if (title && (!curve || !points.every(function (name) { return point(curve[name]); }))) {
            report('У ' + label + ' нужны точки text.curve.p0, p1, p2, p3 в формате [x, y].');
            return null;
        }
        const fontSize = settings.font_size === undefined ? 32 : settings.font_size;
        const minimum = settings.min_font_size === undefined ? 8 : settings.min_font_size;
        const padding = settings.padding === undefined ? 8 : settings.padding;
        const spacing = settings.letter_spacing === undefined ? 0 : settings.letter_spacing;
        const threshold = settings.alpha_threshold === undefined ? 128 : settings.alpha_threshold;
        if (![fontSize, minimum, padding, spacing, threshold].every(Number.isFinite) ||
            minimum < 1 || Math.floor(fontSize) < Math.ceil(minimum) || fontSize > 256 || padding < 0 ||
            spacing < 0 || threshold < 1 || threshold > 255) {
            report('Проверь font_size, min_font_size, padding, letter_spacing и alpha_threshold у ' + label + '.');
            return null;
        }
        return {
            label: label, x: x, y: y, title: title, ink: ink,
            curve: title ? points.map(function (name) { return curve[name].slice(); }) : null,
            fontFamily: State.find('title_font', State.selection.title_font)?.family,
            fontSize: Math.floor(fontSize), minFontSize: Math.ceil(minimum),
            padding: padding, spacing: spacing, threshold: threshold
        };
    }

    function snapshot() {
        const id = State.selection.titleplate;
        if (!id) return null;
        const item = State.find('titleplate', id);
        const section = State.section('titleplate');
        if (!item || !item.path || !section) {
            report('У плашки №' + id + ' не указан path.');
            return null;
        }
        const text = Key.validateTitle(State.selection.title || '');
        if (!text.ok) {
            report(text.error);
            return null;
        }
        const palette = State.find('titleplate_palettes', State.selection.titleplate_color);
        const ink = selectedInk();
        const references = State.database.titleplate_palettes && State.database.titleplate_palettes.reference;
        if (!palette || !Array.isArray(references) || references.length !== 6 ||
            !Array.isArray(palette.colors) || palette.colors.length !== 6 ||
            !references.every(hexColor) || !palette.colors.every(hexColor) || !ink) {
            report('Нужны шесть опорных и шесть выбранных цветов плашки; цвет текста задаётся одним #RRGGBB.');
            return null;
        }
        const x = (section.x || 0) + (item.x || 0);
        const y = (section.y || 0) + (item.y || 0);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            report('Смещения x/y плашки должны быть числами.');
            return null;
        }
        const lettering = letteringSettings(item.text || {}, text.text, ink, x, y, 'плашки №' + id);
        return lettering && {
            ...lettering, id: id, path: item.path,
            refs: references.map(rgb), colors: palette.colors.map(rgb)
        };
    }

    function canvas(width, height) {
        const result = document.createElement('canvas');
        result.width = width;
        result.height = height;
        return result;
    }

    // ---- Google Fonts ----------------------------------------------------

    function fontCSS(family) {
        return family ? JSON.stringify(family) + ', serif' : 'serif';
    }

    function loadStylesheet(family) {
        if (fontCache.has(family)) return fontCache.get(family);

        const loading = new Promise(function (resolve, reject) {
            const link = document.createElement('link');

            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=' +
                encodeURIComponent(family).replace(/%20/g, '+') +
                '&display=swap';

            const timer = setTimeout(function () {
                link.remove();
                reject(new Error('Превышено время загрузки CSS'));
            }, 5000);

            link.onload = function () {
                clearTimeout(timer);
                resolve();
            };

            link.onerror = function () {
                clearTimeout(timer);
                link.remove();
                reject(new Error('Не удалось загрузить CSS'));
            };

            document.head.appendChild(link);
        });

        fontCache.set(family, loading);
        return loading;
    }

    function previewFont(family) {
        if (family) {
            loadStylesheet(family).catch(function () {});
        }

        return fontCSS(family);
    }

    async function loadFont(family, text) {
        if (!family) return 'serif';

        let timer;

        try {
            await loadStylesheet(family);

            const faces = await Promise.race([
                document.fonts.load(
                    '40px ' + JSON.stringify(family), text
                ),
                new Promise(function (resolve, reject) {
                    timer = setTimeout(function () {
                        reject(new Error('Превышено время загрузки шрифта'));
                    }, 5000);
                })
            ]);

            if (!faces.length) {
                throw new Error('Шрифт не найден');
            }

            return fontCSS(family);

        } catch (error) {
            report('Не удалось загрузить шрифт ' +
                family + ': ' + error.message);

            return 'serif';

        } finally {
            clearTimeout(timer);
        }
    }

    function bezier(points, t) {
        const u = 1 - t;
        return [
            u * u * u * points[0][0] + 3 * u * u * t * points[1][0] + 3 * u * t * t * points[2][0] + t * t * t * points[3][0],
            u * u * u * points[0][1] + 3 * u * u * t * points[1][1] + 3 * u * t * t * points[2][1] + t * t * t * points[3][1]
        ];
    }

    function tangent(points, t) {
        const u = 1 - t;
        const dx = 3 * u * u * (points[1][0] - points[0][0]) +
            6 * u * t * (points[2][0] - points[1][0]) + 3 * t * t * (points[3][0] - points[2][0]);
        const dy = 3 * u * u * (points[1][1] - points[0][1]) +
            6 * u * t * (points[2][1] - points[1][1]) + 3 * t * t * (points[3][1] - points[2][1]);
        return Math.atan2(dy, dx);
    }

    function pathTable(points) {
        const rows = [{ t: 0, length: 0 }];
        let previous = points[0], total = 0;
        for (let i = 1; i <= 256; i++) {
            const t = i / 256, current = bezier(points, t);
            total += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
            rows.push({ t: t, length: total });
            previous = current;
        }
        return { rows: rows, length: total };
    }

    function along(table, distance) {
        const target = Math.max(0, Math.min(table.length, distance));
        let low = 0, high = table.rows.length - 1;
        while (high - low > 1) {
            const middle = (low + high) >> 1;
            if (table.rows[middle].length < target) low = middle; else high = middle;
        }
        const a = table.rows[low], b = table.rows[high];
        const fraction = b.length === a.length ? 0 : (target - a.length) / (b.length - a.length);
        return a.t + (b.t - a.t) * fraction;
    }

    function graphemes(text) {
        return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
            ? Array.from(new Intl.Segmenter('ru', { granularity: 'grapheme' }).segment(text), function (part) { return part.segment; })
            : Array.from(text);
    }

    function layout(ctx, letters, spacing) {
        let width = 0, previous = '';
        const glyphs = letters.map(function (letter, index) {
            const glyphWidth = ctx.measureText(letter).width;
            const kerning = previous
                ? ctx.measureText(previous + letter).width - ctx.measureText(previous).width - glyphWidth : 0;
            if (index) width += spacing + kerning;
            const result = { text: letter, center: width + glyphWidth / 2 };
            width += glyphWidth;
            previous = letter;
            return result;
        });
        return { width: width, glyphs: glyphs };
    }

    // Публичный метод также позволяет проверить маску текста отдельно от PNG плашки.
    function textCanvas(settings, family, width, height) {
        const output = canvas(width, height);
        if (!settings.title) return output;
        const ctx = output.getContext('2d', { willReadFrequently: true });
        const table = pathTable(settings.curve);
        const available = table.length - 2 * settings.padding;
        if (available <= 0) {
            report('У ' + settings.label + ' слишком короткая кривая текста.');
            return output;
        }
        const letters = graphemes(settings.title);
        let positioned = null;
        for (let size = settings.fontSize; size >= settings.minFontSize; size--) {
            ctx.font = size + 'px ' + family;
            const candidate = layout(ctx, letters, settings.spacing);
            if (candidate.width <= available) {
                positioned = candidate;
                break;
            }
        }
        if (!positioned) {
            report('Текст не помещается на кривой ' + settings.label + ' даже при min_font_size. Укороти подпись или измени кривую/размер.');
            return output;
        }
        const start = (table.length - positioned.width) / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#000000';
        positioned.glyphs.forEach(function (glyph) {
            const t = along(table, start + glyph.center), position = bezier(settings.curve, t);
            ctx.save();
            ctx.translate(settings.x + position[0], settings.y + position[1]);
            ctx.rotate(tangent(settings.curve, t));
            ctx.fillText(glyph.text, 0, 0);
            ctx.restore();
        });
        const pixels = ctx.getImageData(0, 0, width, height);
        for (let i = 0; i < pixels.data.length; i += 4) {
            pixels.data[i] = settings.ink[0];
            pixels.data[i + 1] = settings.ink[1];
            pixels.data[i + 2] = settings.ink[2];
            pixels.data[i + 3] = pixels.data[i + 3] >= settings.threshold ? 255 : 0;
        }
        ctx.putImageData(pixels, 0, 0);
        return output;
    }

    async function prepareText(settings, width, height) {
        if (!settings?.title) return null;

        const family = await loadFont(
            settings.fontFamily,
            settings.title
        );

        return textCanvas(settings, family, width, height);
    }

    function prepareTokenText(base, width, height, color) {
        const title = Key.validateTitle(State.selection.title);
        const ink = hexColor(color) ? rgb(color) : selectedInk();
        if (!title.ok || !title.text || !ink) return Promise.resolve(null);

        const y = Math.round(height * 0.9);
        const options = {
            curve: { p0: [width * 0.1, y], p1: [width * 0.35, y], p2: [width * 0.65, y], p3: [width * 0.9, y] },
            ...base.text
        };
        const settings = letteringSettings(options, title.text, ink, 0, 0, 'основы токена №' + base.id);
        return prepareText(settings, width, height);
    }

    async function prepare(settings, loadImage, width, height) {
        if (!settings) return null;
        try {
            const [image, lettering] = await Promise.all([
                loadImage(settings.path), prepareText(settings, width, height)
            ]);
            if (!image) {
                report('Нет PNG плашки: ' + settings.path);
                return null;
            }
            const plate = canvas(image.width, image.height);
            const plateCtx = plate.getContext('2d', { willReadFrequently: true });
            plateCtx.drawImage(image, 0, 0);
            Recolor.apply(plateCtx, [{ refs: settings.refs, targets: settings.colors }]);
            const output = canvas(width, height), ctx = output.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(plate, settings.x, settings.y);
            if (lettering) ctx.drawImage(lettering, 0, 0);
            return output;
        } catch (error) {
            report('Ошибка отрисовки плашки №' + settings.id + ': ' + error.message);
            return null;
        }
    }

    return {
        snapshot: snapshot, prepare: prepare, prepareTokenText: prepareTokenText, textCanvas: textCanvas,
        previewFont: previewFont,
        problems: function () { return Array.from(reported.values()); }
    };
})();
