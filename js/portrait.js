/* =============================================================================
   portrait.js — ОТРИСОВКА ПОРТРЕТА
   -----------------------------------------------------------------------------
   Берёт текущий выбор (State.selection), для каждого слоя из Config.renderOrder
   находит нужный PNG и собирает картинку в три приёма:
     1. ПОРТРЕТ — слои друг на друга на прозрачном холсте, затем перекраска по
        палитрам (перекраска — в portrait-recolor.js). Фон сюда не попадает.
     2. ТЕНЬ — отдельный холст; белое убирается, тёмное обрезается по портрету.
     3. ИТОГ — фон, подсветка силуэта, портрет с тенью, свет по тегам, мозаика, подпись.
   Поэтому палитры никогда не перекрашивают фон, а фон можно выключить целиком.
   Какие слои считаются фоном — Config.background.layers.

   Portrait.init(canvas)   — подключить холст (один раз при запуске)
   Portrait.draw()         — перерисовать портрет
   Portrait.ready()        — обещание «последняя отрисовка закончена» (нужно для SAVE)
   Portrait.canvas         — холст (для сохранения в PNG)
   Portrait.setBackground(true/false) — включить или выключить фон (и перерисовать)
   Portrait.backgroundEnabled — включён ли фон (общий выключатель)
   Portrait.backgroundVisible — будет ли фон нарисован сейчас: он включён и выбран не «нулевой» фон
                            (номер фона 0 — галочка «без фона» в меню — значит, фона нет совсем)
   Portrait.imagePath(путь) — полный адрес картинки: к пути из базы добавляется папка Config.imagesFolder
   Portrait.hiddenLayers   — слои, выключенные в dev-инспекторе
   Portrait.layerFile(слой) — какой файл сейчас используется для слоя (для инспектора)

   Здесь нет ни меню, ни ключа — только картинка.
   ============================================================================= */

const Portrait = (function () {

    let canvas = null;
    let ctx = null;
    let portraitCanvas = null;   // скрытый прозрачный холст: сюда собирается ТОЛЬКО портрет, здесь же идёт перекраска
    let portraitCtx = null;
    let shineCtx = null;
    let shadowCtx = null;
    let captionFreeCtx = null;
    let hasCaption = false;

    let backgroundEnabled = Config.background.enabled !== false;   // можно переключить: setBackground()

    const hiddenLayers = {};            // слои, выключенные в dev-инспекторе
    const imageCache = new Map();       // путь → обещание картинки (чтобы не грузить файлы заново)
    const IMAGE_CACHE_LIMIT = 500;
    const reportedMissing = new Set();
    let catalogReady;
    let imageCatalog = null;

    let drawing = false;
    let drawPending = false;
    let lastDraw = Promise.resolve();

    // ---- Подключение холста -----------------------------------------------------
    function init(canvasElement) {
        catalogReady = readImageCatalog();  // одновременно с загрузкой database.json
        canvas = canvasElement;
        canvas.width = Config.canvas.width;
        canvas.height = Config.canvas.height;
        ctx = canvas.getContext('2d');

        portraitCanvas = document.createElement('canvas');
        portraitCanvas.width = canvas.width;
        portraitCanvas.height = canvas.height;
        // Мы часто читаем пиксели для перекраски — браузеру так удобнее работать
        portraitCtx = portraitCanvas.getContext('2d', { willReadFrequently: true });
        shineCtx = null;
        shadowCtx = null;
        captionFreeCtx = null;
        hasCaption = false;
    }

    // ---- Фон -----------------------------------------------------------------------
    function isBackgroundLayer(layerKey) {
        return Config.background.layers.indexOf(layerKey) !== -1;
    }

    // Нужен ли сейчас фон: он включён целиком (Config / панель разработчика)
    // и выбран не «нулевой» фон (галочка «без фона» — номер 0)
    function backgroundVisible() {
        if (!backgroundEnabled) return false;
        return State.selection[Config.background.field] !== 0;
    }

    // ---- Адрес картинки ----------------------------------------------------------
    function imageFolder() {
        const folder = String(Config.imagesFolder || '').trim();
        return folder && !folder.endsWith('/') ? folder + '/' : folder;
    }

    // В database.json путь можно писать без папки: «nose_01.png» → «elements/nose_01.png».
    // Путь, который уже начинается с этой папки, и полные адреса (http://…, data:…, /…) не меняются.
    function imagePath(path) {
        if (!path) return path;

        const folder = imageFolder();
        if (!folder) return path;

        const clean = String(path).replace(/^\.\//, '');
        if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(clean)) return clean;
        return clean.indexOf(folder) === 0 ? clean : folder + clean;
    }

    // ---- Какой файл нужен слою ---------------------------------------------------

    // Раздел базы, из которого слой берёт картинку: самое длинное начало имени слоя
    // (по границам «_»), которое есть разделом в database.json:
    //   hair_front → hair,  item_right_front → item_right,  skull → skull.
    // Для особых имён категория указана явно в Config.layerCategory.
    function categoryOfLayer(layerKey) {
        if (Config.layerCategory[layerKey]) return Config.layerCategory[layerKey];

        const parts = layerKey.split('_');
        for (let count = parts.length; count >= 1; count--) {
            const candidate = parts.slice(0, count).join('_');
            if (State.database[candidate]) return candidate;
        }
        return layerKey;
    }

    // Добавить суффикс перед расширением: "a/b.png" + "_j3" → "a/b_j3.png"
    function withSuffix(path, suffix) {
        const dot = path.lastIndexOf('.');
        return dot === -1 ? path + suffix : path.slice(0, dot) + suffix + path.slice(dot);
    }

    // Число для суффикса вроде _j3: как выбрано (3) или, если у правила pad: true, с нулями («03»)
    function factorNumber(rule, value) {
        const range = rule.pad ? State.range(rule.field) : null;
        return range ? String(value).padStart(range.length, '0') : String(value);
    }

    function hasTag(item, tag) {
        return Boolean(item && item.tags && item.tags.includes(tag));
    }

    // Правила головы находятся в базе. Подмена выигрывает у скрытия обычного
    // слоя: например, человеческая челюсть скрыта, но её скелетный аналог нужен.
    function headRule(layerKey) {
        if (!Config.head.layers.includes(layerKey)) return { hidden: false, folder: null };
        const head = State.find(Config.head.field, State.selection[Config.head.field]);
        if (!head) return { hidden: true, folder: null };
        const replaces = Array.isArray(head.replace_layers) && head.replace_layers.includes(layerKey);
        if (replaces) {
            const folder = typeof head.folder === 'string' ? head.folder.trim() : '';
            // Неверная подмена не должна незаметно возвращать обычную голову.
            if (!folder) return { hidden: true, folder: null };
            return { hidden: false, folder: folder.replace(/\/?$/, '/') };
        }
        const hidden = head.hide_layers === 'all' ||
            (Array.isArray(head.hide_layers) && head.hide_layers.includes(layerKey));
        return { hidden: hidden, folder: null };
    }

    function withHeadFolder(layer, head) {
        if (!layer || !head.folder) return layer;
        // Подмена получает окончательное имя, включая номера и суффиксы.
        const filename = layer.path.split(/[?#]/, 1)[0].split('/').pop();
        const path = head.folder + filename;
        // Карты разных голов изолированы даже при одинаковых именах PNG.
        return Object.assign({}, layer, { path: path, auxiliaryPath: path });
    }

    // Обычные зубы обрезаются по открытому рту. Подменённые зубы специальной
    // головы — самостоятельный PNG, не зависящий от рта и его маски.
    function resolveTeeth(head) {
        const db = State.database;
        const sel = State.selection;
        const cfg = Config.teeth;

        if (!db.teeth) return null;

        const teeth = State.find('teeth', sel.teeth);
        if (!teeth || !teeth.path) return null;

        const layer = {
            path: teeth.path,
            x: db.teeth.x || 0,
            y: db.teeth.y || 0
        };
        if (head.folder) return layer;

        const mouth = db.mouth && State.find('mouth', sel.mouth);
        if (!mouth || !hasTag(mouth, cfg.openMouthTag) || !mouth[cfg.maskField]) return null;

        return Object.assign(layer, {
            kind: 'teeth',
            maskPath: mouth[cfg.maskField],
            maskX: db.mouth.x || 0,
            maskY: db.mouth.y || 0
        });
    }

    // Определить, что рисовать в слое. Возвращает { path, x, y } или null (слой пуст).
    // ignoreInspector — не учитывать выключение слоёв в dev-инспекторе.
    function resolveLayer(layerKey, ignoreInspector, assemblyContext = Assembly.context()) {
        const sel = State.selection;
        // Отключение перчаток костюма
        if (sel.gloves_enabled === 0 && layerKey.startsWith('hand_dress_')) {
            return null;
        }

        if (!ignoreInspector && hiddenLayers[layerKey]) return null;

        const head = headRule(layerKey);
        if (head.hidden) return null;

        // Подбородок: вместо «щёк» рисуется «подбородок» (и наоборот)
        const chinOn = sel.chin === 1;
        if (layerKey === Config.chinLayers.whenOff && chinOn) return null;
        if (layerKey === Config.chinLayers.whenOn && !chinOn) return null;

        if (layerKey === Config.teeth.layer) return withHeadFolder(resolveTeeth(head), head);

        // Слои, которые прячутся по правилам (например, волосы под шлемом)
        for (let i = 0; i < Config.hideRules.length; i++) {
            const rule = Config.hideRules[i];
            if (rule.layers.includes(layerKey) &&
                hasTag(State.find(rule.whenCategory, sel[rule.whenCategory]), rule.hasTag)) {
                return null;
            }
        }

        if (Assembly.handles(layerKey)) {
            return withHeadFolder(Assembly.resolve(layerKey, assemblyContext, catalogVariant), head);
        }

        const category = categoryOfLayer(layerKey);
        const section = State.database[category];
        if (!section) return null;

        const item = State.find(category, sel[category]);
        if (!item) return null;

        const template = section.layers?.[layerKey];
        let path;
        if (template !== undefined) {
            // Своё поле элемента переопределяет шаблон, включая null и пустую строку.
            path = Object.prototype.hasOwnProperty.call(item, layerKey)
                ? item[layerKey]
                : Assembly.filename(template, assemblyContext, category + '.' + layerKey);
        } else {
            // Обычный слой берёт своё поле или общий path элемента. Явно
            // назначенные в Config.layerCategory слои берут только своё поле.
            path = Config.layerCategory[layerKey] ? item[layerKey] : (item[layerKey] || item.path);
        }
        if (!path) return null;

        let x = section.x || 0;
        let y = section.y || 0;

        // Серьги сдвигаются вместе с выбранным ухом
        const offset = Config.earringOffset;
        if (category === offset.category) {
            const ear = State.find(offset.fromCategory, sel[offset.fromCategory]);
            if (ear) {
                x += ear[offset.x] || 0;
                y += ear[offset.y] || 0;
            }
        }

        // Контекст содержит и поля ключа, и значения тегов выбранного тела.
        for (const rule of Config.factorRules) {
            if (rule.category !== category) continue;
            if (rule.layer && rule.layer !== layerKey) continue;
            if (rule.tag && !hasTag(item, rule.tag)) continue;

            const value = assemblyContext[rule.field];
            if (value === null || value === undefined) continue;
            path = withSuffix(path, rule.suffix + factorNumber(rule, value));
            if (!rule.combine) break;
        }



                const layer = { path: path, x: x, y: y };

                // Маска шлема обрезает переднюю бороду и усы с тегом maskcut.
                const helmet = State.database.helmet;

                const needsHelmetMask =
                    (layerKey === 'beard_front' && sel.beard !== 0) ||
                    (category === 'tache' && sel.tache !== 0 && hasTag(item, 'maskcut'));

                    if (needsHelmetMask && sel.helmet !== 0 && helmet?.helmet_mask) {

                    const maskPath = Assembly.filename(
                        helmet.helmet_mask, assemblyContext, 'helmet.helmet_mask'
                    );

                    if (maskPath) {
                        Object.assign(layer, {
                            kind: 'helmet-mask',
                            maskPath: maskPath,
                            maskX: helmet.x || 0,
                            maskY: helmet.y || 0
                        });
                    }
                }

                return withHeadFolder(layer, head);
    }

    // Имя файла, выбранного по правилам слоя (для dev-инспектора).
    function layerFile(layerKey) {
        const layer = resolveLayer(layerKey, true);
        return layer ? layer.path.split('/').pop() : null;
    }

    // ---- Загрузка картинок ---------------------------------------------------------
    // В каталоге лежат имена файлов и пути к ним внутри elements/, с учётом регистра.
    async function readImageCatalog() {
        const file = Config.imageCatalogFile;
        const folder = imageFolder();
        if (!file || !folder) return null;
        try {
            const response = await fetch(file, { cache: 'no-cache' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const paths = await response.json();
            if (!Array.isArray(paths) || !paths.length || !paths.every(function (path) {
                return typeof path === 'string' && /\.png$/i.test(path) && !path.startsWith('/') &&
                    !path.includes('\\') && !path.split('/').includes('..');
            })) throw new Error('ожидается непустой список относительных путей PNG');
            return { root: new URL(folder, document.baseURI), files: new Set(paths) };
        } catch (error) {
            console.warn('Не удалось прочитать ' + file + '. Загружаем картинки напрямую.', error);
            return null;
        }
    }

    // Адрес сайта может содержать имя репозитория. Внешние адреса каталог не ограничивает.
    function inCatalog(catalog, url) {
        if (!catalog) return true;
        const full = new URL(url, document.baseURI);
        if (!full.href.startsWith(catalog.root.href) || !/\.png$/i.test(full.pathname)) return true;
        const path = full.pathname.slice(catalog.root.pathname.length);
        try { return catalog.files.has(decodeURIComponent(path)); }
        catch { return catalog.files.has(path); }
    }

    // Вариант ищем только по уже загруженному списку. Без каталога берём базовый PNG.
    function catalogVariant(path, suffix) {
        if (!imageCatalog) return null;
        const variant = withSuffix(path, suffix);
        return inCatalog(imageCatalog, imagePath(variant)) ? variant : null;
    }

    // Портрет и токен используют общий каталог и общий кеш. Одновременные запросы
    // одного файла ждут одну загрузку. После сбоя следующая отрисовка запросит его снова.
    async function loadImage(path) {
        const url = imagePath(path);
        if (!url) return null;
        const catalog = await catalogReady;
        if (imageCache.has(url)) return imageCache.get(url);
        if (!inCatalog(catalog, url)) return null;

        const img = new Image();
        const promise = new Promise(function (resolve) {
            img.onload = function () { resolve(img); };
            img.onerror = function () {
                if (imageCache.get(url) === promise) imageCache.delete(url);
                resolve(null);
            };
        });

        imageCache.set(url, promise);
        if (imageCache.size > IMAGE_CACHE_LIMIT) {
            imageCache.delete(imageCache.keys().next().value);   // выбросить самую старую
        }
        img.src = url;
        return promise;
    }

    // Если файла нет — вместо него берём пустую заглушку (и один раз предупреждаем в консоли,
    // с полным адресом файла: именно его программа искала)
    function loadMissingLayerImage(path) {
        const url = imagePath(path);
        if (!reportedMissing.has(url)) {
            reportedMissing.add(url);
            console.warn('Нет файла: ' + url);
        }
        return loadImage(Config.nullImage);
    }

    // Имя берётся после всех подстановок позы, шлема и других деталей.
    // У слоя может не быть своей тени.
    function loadAuxiliaryImage(path, folder, relativePath) {
        const filename = path.split(/[?#]/, 1)[0].split('/').pop();
        return /\.png$/i.test(filename) ? loadImage(folder + (relativePath || filename)) : null;
    }

    // Изображение + маска → одна картинка размером с холст.
    // destination-in: оставить непрозрачную область маски.
    // destination-out: удалить непрозрачную область маски.
    function buildMaskedLayer(layer, image, maskImg, operation) {
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = canvas.width;
        maskCanvas.height = canvas.height;
        const maskCtx = maskCanvas.getContext('2d');

        maskCtx.drawImage(image, layer.x, layer.y, image.width, image.height);
        maskCtx.globalCompositeOperation = operation;
        maskCtx.drawImage(maskImg, layer.maskX, layer.maskY, maskImg.width, maskImg.height);

        return { img: maskCanvas, x: 0, y: 0 };
    }


        // Тень следует итоговому имени и смещению слоя.
        async function loadLayer(layer, withShadow) {
            if (!layer) return null;

            const originalLoading = loadImage(layer.path);
            // Незавершённые необязательные детали можно оставить без PNG.
            if (layer.optional && !(await originalLoading)) {
                // При устаревшем каталоге или ошибке загрузки возвращаемся к базовому рисунку.
                return layer.fallback ? loadLayer(layer.fallback, withShadow) : null;
            }

            const masked = layer.kind === 'teeth' || layer.kind === 'helmet-mask';

            const [original, mask, shadow] = await Promise.all([
                originalLoading,
                masked ? loadImage(layer.maskPath) : null,
                withShadow ? loadAuxiliaryImage(layer.path, Config.shadow.folder, layer.auxiliaryPath) : null
            ]);

            // Для зубов маска обязательна.
            if (layer.kind === 'teeth' && (!original || !mask)) {
                return null;
            }

            // Маска шлема для бороды и усов необязательна.
            if (masked && original && mask) {
                const operation = layer.kind === 'teeth'
                    ? 'destination-in'
                    : 'destination-out';

                const result = buildMaskedLayer(layer, original, mask, operation);

                if (shadow) {
                    result.shadow = buildMaskedLayer(layer, shadow, mask, operation).img;
                }

                return result;
            }

            if (original) return { img: original, shadow: shadow, x: layer.x, y: layer.y };

            const fallback = await loadMissingLayerImage(layer.path);
            return fallback ? { img: fallback, x: layer.x, y: layer.y } : null;
        }


    // Ползунок и портрет используют один цвет. Без тега #RRGGBB подсветка пропускается.
    function contourShineColor() {
        const field = Config.background.field;
        const tags = State.find(field, State.selection[field])?.tags;
        if (!Array.isArray(tags)) return null;
        return tags.find(tag => typeof tag === 'string' && /^#[0-9a-f]{6}$/i.test(tag)) || null;
    }

    function drawContourShine(shine) {
        if (!shineCtx) {
            const buffer = document.createElement('canvas');
            buffer.width = canvas.width;
            buffer.height = canvas.height;
            shineCtx = buffer.getContext('2d');
        }

        // Сначала объединяем силуэты. В местах пересечения яркость не удваивается.
        shineCtx.clearRect(0, 0, canvas.width, canvas.height);
        for (const { x, y } of Config.contourShine.offsets) {
            shineCtx.drawImage(portraitCanvas, x, y);
        }
        shineCtx.globalCompositeOperation = 'source-in';
        shineCtx.fillStyle = shine.color;
        shineCtx.fillRect(0, 0, canvas.width, canvas.height);
        shineCtx.globalCompositeOperation = 'source-over';

        ctx.save();
        ctx.globalAlpha = shine.opacity;
        ctx.drawImage(shineCtx.canvas, 0, 0);
        ctx.restore();
    }

    // Сначала складываем бинарные PNG в обычном порядке слоёв. Белая область
    // верхнего PNG закрывает нижнюю тень; белое удаляется только после сборки.
    // Промежуточные оттенки на полупрозрачных краях переводятся в альфу.
    function composeShadow(layers) {
        if (!shadowCtx) {
            const shadowCanvas = document.createElement('canvas');
            shadowCanvas.width = canvas.width;
            shadowCanvas.height = canvas.height;
            shadowCtx = shadowCanvas.getContext('2d', { willReadFrequently: true });
        }

        shadowCtx.clearRect(0, 0, canvas.width, canvas.height);
        layers.forEach(function (layer) {
            shadowCtx.drawImage(layer.shadow, layer.x, layer.y);
        });

        const color = parseInt(Config.shadow.color.slice(1), 16);
        const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
        const darkDistance = 765 - r - g - b;
        const pixels = shadowCtx.getImageData(0, 0, canvas.width, canvas.height);
        const data = pixels.data;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] === 0) continue;
            const coverage = Math.min(1, Math.max(0, (765 - data[i] - data[i + 1] - data[i + 2]) / darkDistance));
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = Math.round(data[i + 3] * coverage);
        }
        shadowCtx.putImageData(pixels, 0, 0);

        // Маска берётся с целого портрета, без фона и подсветки. Тень может выходить
        // за границы породившего её элемента, но остаётся внутри персонажа.
        shadowCtx.globalCompositeOperation = 'destination-in';
        shadowCtx.drawImage(portraitCanvas, 0, 0);
        shadowCtx.globalCompositeOperation = 'source-over';
        return shadowCtx.canvas;
    }

    // ---- Свет -------------------------------------------------------------------------
    function matchesLightField([field, expected]) {
        const selected = State.selection[field];
        return Number.isInteger(selected) &&
            (Array.isArray(expected) ? expected.includes(selected) : expected === selected);
    }

    function matchesLightGroup(group) {
        if (!group || typeof group !== 'object' || Array.isArray(group)) return false;
        const fields = Object.entries(group);
        return fields.length > 0 && fields.every(matchesLightField);
    }

    function lightApplies(item) {
        // Все требования when должны выполняться одновременно.
        const required = Array.isArray(item.when) ? item.when : [item.when];
        if (item.when !== undefined && !required.every(matchesLightGroup)) return false;

        // Каждый объект в списке unless — отдельное исключение.
        const excluded = item.unless;
        if (Array.isArray(excluded)) return !excluded.some(matchesLightGroup);
        return !excluded || !Object.entries(excluded).some(matchesLightField);
    }

    // В тегах можно писать mode_soft_light или mode_soft-light.
    const lightModes = new Set([
        'source-over', 'screen', 'multiply', 'overlay', 'darken', 'lighten', 'lighter',
        'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion',
        'hue', 'saturation', 'color', 'luminosity'
    ]);

    function lightStyle(item) {
        let mode;
        let opacity;
        const tags = Array.isArray(item.tags) ? item.tags : [];
        for (const tag of tags) {
            if (typeof tag !== 'string' || !tag.startsWith('mode_')) continue;
            const value = tag.slice(5).replace(/_/g, '-');
            const percent = /^opacity(\d{1,3})$/.exec(value);
            if (percent && Number(percent[1]) <= 100) opacity = Number(percent[1]) / 100;
            else if (value === 'normal') mode = 'source-over';
            else if (lightModes.has(value)) mode = value;
        }

        // Старые эффекты без режима сохраняют screen. Один mode_opacity25
        // означает обычное наложение 25 %, вместе с mode_screen — screen 25 %.
        return {
            mode: mode ?? (opacity === undefined ? 'screen' : 'source-over'),
            opacity: opacity ?? 1
        };
    }

    function loadLight(assemblyContext) {
        const section = State.database.light;
        if (State.selection.light_enabled !== 1 || !section || !Array.isArray(section.items)) {
            return Promise.resolve([]);
        }

        const matches = section.items.filter(function (item) {
            return item && typeof item.path === 'string' && item.path.trim() && lightApplies(item);
        });
        const x = section.x ?? 0;
        const y = section.y ?? 0;
        const rightHandOffset = Assembly.offsetFor('hand_front_right', assemblyContext);
        return Promise.all(matches.map(function (item) {
            const path = 'shine/' + item.path.trim();
            const offset = hasTag(item, 'handholdsright') ? rightHandOffset : null;
            const style = lightStyle(item);
            return loadImage(path).then(function (image) {
                const url = imagePath(path);
                if (!image && !reportedMissing.has(url)) {
                    reportedMissing.add(url);
                    console.warn('Нет PNG света: ' + url);
                }
                return image ? { image, x: x + (offset?.x ?? 0), y: y + (offset?.y ?? 0), ...style } : null;
            });
        })).then(function (layers) { return layers.filter(Boolean); });
    }

    // ---- Сборка -----------------------------------------------------------------------
    // loadedLayers идут в том же порядке, что и Config.renderOrder.
    // withBackground — нужно ли подложить фон (решено в момент вызова draw).
    function compose(loadedLayers, colorSnapshot, withBackground, shine, shadowOpacity, lightLayers, masks, caption) {
        // 1. Портрет — на прозрачном холсте, без фона
        portraitCtx.clearRect(0, 0, portraitCanvas.width, portraitCanvas.height);
        Config.renderOrder.forEach(function (layerKey, i) {
            const layer = loadedLayers[i];
            if (layer && !isBackgroundLayer(layerKey)) {
                portraitCtx.drawImage(layer.img, layer.x, layer.y, layer.img.width, layer.img.height);
            }
        });

        // 2. Перекраска — только портрета: фон к этому моменту ещё не нарисован
        Recolor.apply(portraitCtx, colorSnapshot);

        // Тень накладывается после перекраски, сохраняя цвет #18191a. source-atop
        // сохраняет исходную прозрачность портрета на его полупрозрачных краях.
        if (shadowOpacity > 0) {
            const shadows = loadedLayers.filter(function (layer) { return layer && layer.shadow; });
            if (shadows.length) {
                const shadow = composeShadow(shadows);
                portraitCtx.save();
                portraitCtx.globalCompositeOperation = 'source-atop';
                portraitCtx.globalAlpha = shadowOpacity;
                portraitCtx.drawImage(shadow, 0, 0);
                portraitCtx.restore();
            }
        }

        // 3. Итог — фон, подсветка силуэта, портрет
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (withBackground) {
            ctx.fillStyle = Config.background.color;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            Config.renderOrder.forEach(function (layerKey, i) {
                const layer = loadedLayers[i];
                if (layer && isBackgroundLayer(layerKey)) {
                    ctx.drawImage(layer.img, layer.x, layer.y, layer.img.width, layer.img.height);
                }
            });
        }
        if (shine?.color) drawContourShine(shine);
        ctx.drawImage(portraitCanvas, 0, 0);

        lightLayers.forEach(function (layer) {
            ctx.save();
            ctx.globalCompositeOperation = layer.mode;
            ctx.globalAlpha = layer.opacity;
            ctx.drawImage(layer.image, layer.x, layer.y);
            ctx.restore();
        });

        Censorship.apply(ctx, masks);

        hasCaption = Boolean(caption);
        if (hasCaption) {
            // Рамка токена с собственным текстом использует портрет до нанесения плашки.
            if (!captionFreeCtx) {
                const captionFree = document.createElement('canvas');
                captionFree.width = canvas.width;
                captionFree.height = canvas.height;
                captionFreeCtx = captionFree.getContext('2d');
            }
            captionFreeCtx.clearRect(0, 0, canvas.width, canvas.height);
            captionFreeCtx.drawImage(canvas, 0, 0);
            ctx.drawImage(caption, 0, 0);
        }
    }

    // ---- Главная функция -------------------------------------------------------------
    // История и ключ меняются при каждом действии. Пока идёт сборка, достаточно
    // запомнить, что нужна ещё одна. Она возьмёт последний выбор из State.selection.
    function draw() {
        if (!State.database || !ctx) return Promise.resolve();

        canvas.removeAttribute('data-rendered');
        drawPending = true;
        if (!drawing) {
            drawing = true;
            // SAVE ждёт одно и то же обещание до завершения всей серии.
            lastDraw = Promise.resolve().then(drawLatest);
        }
        return lastDraw;
    }

    async function drawLatest() {
        try {
            // Выбираем имена файлов после загрузки images.json, в том числе при первом запуске.
            imageCatalog = await catalogReady;
            while (drawPending) {
                drawPending = false;
                await drawOne();
            }
        } finally {
            drawing = false;
        }
    }

    async function drawOne() {
        // Токен дождётся portrait:rendered перед обновлением и сохранением.
        document.dispatchEvent(new CustomEvent('portrait:draw'));

        // Что рисовать и какими цветами — фиксируем сразу, в момент вызова.
        // Если фона нет (выключен или выбран номер 0), его картинки даже не загружаются.
        const withBackground = backgroundVisible();
        const colorSnapshot = Recolor.snapshot();
        const level = State.selection[Config.contourShine.field];
        const shine = Config.contourShine.enabled && level > 0
            ? { color: contourShineColor(), opacity: Config.contourShine.opacity[level] / 100 } : null;
        const shadowOpacity = Config.shadow.enabled === false ? 0 :
            Math.max(0, Math.min(100, Number(State.selection[Config.shadow.field]) || 0)) / 100;
        const assemblyContext = Assembly.context();
        const loading = Config.renderOrder.map(function (layerKey) {
            if (layerKey === 'titleplate') return null;
            const portraitLayer = !isBackgroundLayer(layerKey);
            if (!portraitLayer && !withBackground) return null;
            const layer = resolveLayer(layerKey, false, assemblyContext);
            return loadLayer(layer, shadowOpacity > 0 && portraitLayer);
        });

        const captionSnapshot = hiddenLayers.titleplate ? null : Titleplate.snapshot();
        const captionLoading = Titleplate.prepare(captionSnapshot, loadImage, canvas.width, canvas.height);
        const lightLoading = loadLight(assemblyContext);
        const maskLoading = Censorship.loadMasks(assemblyContext, loadImage, canvas.width, canvas.height);
        const [loadedLayers, lightLayers, masks, caption] = await Promise.all([
            Promise.all(loading), lightLoading, maskLoading, captionLoading
        ]);
        if (drawPending) return;   // устаревшую сборку не показываем
        compose(loadedLayers, colorSnapshot, withBackground, shine, shadowOpacity, lightLayers, masks, caption);
        canvas.setAttribute('data-rendered', '');
        canvas.dispatchEvent(new Event('portrait:rendered'));
    }

    function ready() {
        return lastDraw;
    }

    // Включить или выключить фон целиком (картинка фона и цвет под ней) и перерисовать
    function setBackground(enabled) {
        backgroundEnabled = Boolean(enabled);
        return draw();
    }

    return {
        get canvas() { return canvas; },
        get canvasWithoutCaption() { return hasCaption ? captionFreeCtx.canvas : canvas; },
        get backgroundEnabled() { return backgroundEnabled; },
        get backgroundVisible() { return backgroundVisible(); },
        get contourShineColor() { return contourShineColor(); },
        init: init,
        draw: draw,
        ready: ready,
        setBackground: setBackground,
        imagePath: imagePath,
        loadImage: loadImage,
        hiddenLayers: hiddenLayers,
        layerFile: layerFile
    };
})();
