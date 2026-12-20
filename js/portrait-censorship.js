// Мозаика по PNG-маскам из elements/cen/. Положение галочки хранится в браузере.
const Censorship = (function () {
    const storageKey = 'grob:censorship';
    const rulesFile = 'censorship.json';
    const reportedMasks = new Set();
    let enabled = true;
    let rulesLoading;
    let sourceCtx;
    let sampleCtx;
    let mosaicCtx;

    function init(checkbox, redraw) {
        if (!checkbox) return;
        try {
            enabled = localStorage.getItem(storageKey) !== '0';
        } catch {
            // С закрытым доступом к памяти браузера переключатель действует до перезагрузки.
        }
        checkbox.checked = enabled;
        checkbox.addEventListener('change', function () {
            enabled = checkbox.checked;
            try {
                localStorage.setItem(storageKey, enabled ? '1' : '0');
            } catch {
                // Запрет записи не мешает перерисовке.
            }
            redraw();
        });
    }

    function conditionFields(group) {
        return group && typeof group === 'object' && !Array.isArray(group) ? Object.entries(group) : [];
    }

    async function readRules() {
        try {
            const response = await fetch(rulesFile);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const rules = await response.json();
            if (!Array.isArray(rules)) throw new Error('ожидается массив правил');

            return rules.flatMap(function (rule, index) {
                const mask = typeof rule?.mask === 'string' ? rule.mask.trim() : '';
                const when = conditionFields(rule?.when);
                const pixelSize = rule?.pixel_size ?? 12;
                if (/^[^/\\]+\.png$/i.test(mask) && when.length &&
                    Number.isSafeInteger(pixelSize) && pixelSize >= 2) {
                    // Как у света, каждый объект в списке unless — отдельное исключение.
                    // Если unless один объект, каждое его поле — отдельное исключение.
                    const unless = Array.isArray(rule.unless)
                        ? rule.unless.map(conditionFields).filter(function (group) { return group.length > 0; })
                        : conditionFields(rule.unless).map(function (field) { return [field]; });
                    return [{ mask, when, unless, pixelSize }];
                }
                console.warn(rulesFile + ' → проверьте правило №' + (index + 1));
                return [];
            });
        } catch (error) {
            console.warn(rulesFile + ' → ' + error.message);
            return [];
        }
    }

    async function loadMasks(values, loadImage, width, height) {
        if (!enabled) return [];
        const rules = await (rulesLoading ??= readRules());
        const matching = rules.filter(function ({ when, unless }) {
            function matchesField([field, expected]) {
                if (!Object.hasOwn(values, field)) return false;
                return Array.isArray(expected) ? expected.includes(values[field]) : values[field] === expected;
            }
            return when.every(matchesField) && !unless.some(function (group) {
                return group.every(matchesField);
            });
        });

        const masks = await Promise.all(matching.map(async function ({ mask, pixelSize }) {
            const path = 'cen/' + encodeURIComponent(mask);
            const image = await loadImage(path);
            if (image?.naturalWidth === width && image.naturalHeight === height) return { image, pixelSize };
            if (!reportedMasks.has(mask)) {
                reportedMasks.add(mask);
                const problem = image ? 'ожидается PNG ' + width + '×' + height : 'не удалось загрузить PNG';
                console.warn('Цензура → ' + problem + ' в elements/cen/' + mask);
            }
            return null;
        }));
        return masks.filter(Boolean);
    }

    function makeContext(width, height) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas.getContext('2d');
    }

    function apply(ctx, masks) {
        if (!masks.length) return;
        const { width, height } = ctx.canvas;
        if (!sourceCtx || sourceCtx.canvas.width !== width || sourceCtx.canvas.height !== height) {
            sourceCtx = makeContext(width, height);
            sampleCtx = makeContext(1, 1);
            mosaicCtx = makeContext(width, height);
            mosaicCtx.imageSmoothingEnabled = false;
        }

        // Берём цвета всех мозаик с исходного изображения, включая свет.
        sourceCtx.clearRect(0, 0, width, height);
        sourceCtx.drawImage(ctx.canvas, 0, 0);
        ctx.save();
        for (const { image, pixelSize } of masks) {
            const size = Math.min(pixelSize, Math.max(width, height));
            const columns = Math.ceil(width / size);
            const rows = Math.ceil(height / size);
            sampleCtx.canvas.width = columns;
            sampleCtx.canvas.height = rows;
            sampleCtx.imageSmoothingQuality = 'high';
            sampleCtx.drawImage(sourceCtx.canvas, 0, 0, columns, rows);

            mosaicCtx.clearRect(0, 0, width, height);
            mosaicCtx.globalCompositeOperation = 'source-over';
            mosaicCtx.drawImage(sampleCtx.canvas, 0, 0, columns * size, rows * size);
            mosaicCtx.globalCompositeOperation = 'destination-in';
            mosaicCtx.drawImage(image, 0, 0);

            // Заменяем пиксели по альфе маски, в том числе на прозрачном портрете.
            ctx.globalCompositeOperation = 'destination-out';
            ctx.drawImage(image, 0, 0);
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(mosaicCtx.canvas, 0, 0);
        }
        ctx.restore();
    }

    return { init, loadMasks, apply };
})();
