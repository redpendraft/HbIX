/* =============================================================================
   config.js — НАСТРОЙКИ ПРОЕКТА
   -----------------------------------------------------------------------------
   Здесь собраны все «таблицы», которые чаще всего приходится править руками.
   Сам код (остальные файлы) ничего не выдумывает — он читает эти списки.

   Что здесь можно менять:
   • background    — фон: включить/выключить, цвет под картинкой фона
   • renderOrder   — порядок слоёв портрета (снизу вверх)
   • factorRules   — суффиксы имён по выбранным деталям и тегам тела (_j3, _m2, _y1 …)
   • assemblyLayers — владельцы слоёв тела, поз, рукавов, кистей и предметов
   • Правила PNG и смещений для этих слоёв находятся в database.json (см. portrait-rules.js).
   • hideRules     — когда слой прячется (например, волосы под шлемом)
   • channels      — все цветовые палитры (кожа, глаза, волосы …)
   • locks / dice  — какой замок и какой кубик к чему относится

   Текущие допустимые номера частей и число цифр в ключе записаны в
   key_schema в database.json — см. state.js. Две бывшие цифры поз оставлены в резерве.
   Позу каждой руки определяет её предмет (см. portrait-rules.js).
   ============================================================================= */

const Config = (function () {

    const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];
    const TOKEN_DEFAULTS = { token_base: 0, token_zoom: 100, token_hor: 0, token_ver: -100, token_color: 0, token_text_color: 0 };
    const TOKEN_FIELDS = Object.keys(TOKEN_DEFAULTS);

    // Выпадающие списки цвета волос: у каналов b, c, d есть «двойники» —
    // такие же списки рядом с бровями, усами и бородой.
    const HAIR_TRIGGERS = {
        a: ['hair_a_trigger', 'hair_a_main_trigger'],
        b: ['hair_b_trigger', 'brow_b_trigger'],
        c: ['hair_c_trigger', 'tache_c_trigger'],
        d: ['hair_d_trigger', 'beard_d_trigger'],
        e: ['hair_e_trigger'],
        f: ['hair_f_trigger']
    };

    return {

        // ---------------------------------------------------------------------
        // ОБЩЕЕ
        // ---------------------------------------------------------------------
        canvas: { width: 640, height: 1000 },
        databaseFile: 'database.json',

        // Папка с картинками. В database.json пути можно писать без неё:
        //     "path": "nose_01.png"    →  elements/nose_01.png
        // Пути с папкой ("elements/nose_01.png") тоже работают, их можно не переписывать.
        // Это касается всех файлов из базы (слои, зубы, маска рта, костюм …).
        // Пустая строка '' — ничего не добавлять, тогда в базе нужны полные пути.
        imagesFolder: 'elements/',
        // Пути PNG относительно elements/. После изменения набора файлов запусти Update-Images.cmd.
        imageCatalogFile: 'images.json',
        // Пустая картинка-заглушка для отсутствующих файлов. Лежит в папке с картинками;
        // если imagesFolder пустой, впишите сюда полный путь (например, 'elements/null.png').
        nullImage: 'null.png',

        // ---------------------------------------------------------------------
        // ФОН
        // Фон существует отдельно от портрета. Сначала портрет собирается на
        // прозрачном холсте и перекрашивается по палитрам, и только потом под
        // него подкладывается фон. Поэтому палитры (кожа, волосы …) фон не задевают,
        // а сам фон можно выключить целиком.
        //
        //   enabled — false: портрет без фона, на прозрачном холсте (и в PNG при SAVE)
        //   color   — цвет под картинкой фона (виден там, где картинка не закрывает холст)
        //   layers  — какие слои из renderOrder считаются фоном
        //   field   — какое поле ключа хранит номер фона. Номер 0 («без фона», галочка
        //             в меню) — фона нет совсем: холст прозрачный, как при enabled: false
        //
        // Во время работы фон можно выключать и в панели справа (первая строка [LAYERS]).
        // Чтобы номер 0 был допустим, в key_schema у background должно стоять "min": 0.
        // ---------------------------------------------------------------------
        background: { enabled: true, color: '#2c2c2c', layers: ['background'], field: 'background' },

        // Каждый эффект можно вернуть отдельно через enabled: true. Поля ключа сохраняются.
        // Подсветка силуэта. Цвет задаёт тег #RRGGBB выбранного фона.
        // Смещения в пикселях. Значение 0–9 в ключе даёт 0–90% непрозрачности.
        contourShine: {
            enabled: true,
            field: 'contour_shine',
            opacity: [0, 11, 22, 33, 44, 55, 66, 77, 88, 100],
            offsets: [
                { x: -1, y:  0 },
                { x: -2, y: -1 }
            ]
        },

        // Тень: белое убирается после сборки; тёмное накладывается в пределах
        // портрета с непрозрачностью 0–100%, записанной в ключе.
        shadow: { enabled: false, field: 'shadow_opacity', folder: 'shadow/', color: '#18191a' },

        // Слои головы: вариант с hide_layers: "all" скрывает именно их.
        // Шея относится к телу; helmet_back/medium/base здесь не перечислены.
        // Условия вариантов (hide_layers, replace_layers, folder) — в database.json → head.
        head: {
            field: 'head',
            layers: [
                'hair_tail', 'hair_helmet', 'skull', 'hair_back', 'ear_back', 'ear', 'jaw_back',
                'beard_back', 'jaw_cheek', 'jaw_chin', 'stubble', 'beard_medium', 'earring', 'brow_back', 'iris',
                'eyes', 'brow_front', 'nose_back', 'tache_back', 'mouth_back', 'facemark_back', 'decor_back', 'beard_front', 'hair_side',
                'teeth', 'mouth_front', 'tache', 'nose_front', 'facemark_front', 'decor_front', 'hair_front', 'earring_front'
            ]
        },

        caption: {
            maxLength: 40, maxFilenameBytes: 245
        },

        historyLimit: 40,                 // сколько шагов помнит «отмена»

        // true — запоминать последний ключ в браузере и показывать его при
        // следующем открытии страницы. false — при каждом открытии новый персонаж.
        rememberLastKey: false,
        storageKey: 'portrait_key',

        // Значения при открытии страницы, в том числе при восстановлении ключа.(head: 0, )
        startup: { light_enabled: 1, contour_shine: 0, titleplate: 0 },

        // Значения по умолчанию для связок, подбородка, тени, текста и токена.
        defaults: {
            ...TOKEN_DEFAULTS,
            link_eyes: true,
            link_hair: true,
            link_teeth: true,
            chin: 1,
            shadow_opacity: 0,
            decor_color: 0,
            gloves_enabled: 1,
            title_font: 0,
            title: ''
        },

        // Галочки-«связки» (id в index.html = имя в State.selection)
        links: ['link_eyes', 'link_hair', 'link_teeth'],

        // ---------------------------------------------------------------------
        // ПОРЯДОК СЛОЁВ (снизу вверх)
        // Имя слоя вида «категория_слой»: категория берётся из database.json,
        // а картинка — из поля с таким же именем у выбранного элемента.
        // ---------------------------------------------------------------------
        // Задняя часть кисти лежит под предметом. Передняя часть кисти
        // перекрывает item_back, а item_front может перекрывать пальцы.
        // Порядок можно менять здесь по мере подготовки рисунков.
        renderOrder: [
            'background',
            'helmet_back',
            'hair_tail',
            'pose_left',
            'dress_armleft',
            'dress_back',
            'hair_helmet',
            'body',
            'neck',
            'skull',
            'hair_back', 'earring', 'ear_back', 'ear', 'jaw_back',

            'beard_back', 'jaw_cheek', 'jaw_chin', 'stubble',

            'dress_torso', 'chest_open', 'chest_close', 'dress_chest',
            'hand_back_left', 'hand_dress_back_left', 'item_left_back',

            'earring_front', 'brow_back', 'iris',
            'eyes', 'brow_front', 'nose_back', 'tache_back', 'mouth_back', 'facemark_back', 'decor_back',
            'beard_medium',
            'beard_front', 'hair_side',
            'teeth', 'mouth_front',
            'dress_armright_back', 'pose_right', 'dress_armright', 'dress_front',
            'helmet_medium', 'tache', 'nose_front',
            'facemark_front', 'decor_front', 'helmet_base', 'hair_front',
            'hand_back_right', 'hand_dress_back_right', 'item_right_back',
            'hand_front_left', 'hand_dress_front_left', 'hand_front_right', 'hand_dress_front_right',
            'item_left_front', 'item_right_front',
            'titleplate' // отдельный верхний слой; не участвует в общей перекраске
        ],

        // ---------------------------------------------------------------------
        // ЗАВИСИМОСТИ ИМЁН ФАЙЛОВ ОТ ВЫБРАННЫХ ДЕТАЛЕЙ И ТЕГОВ ТЕЛА
        // К имени файла добавляется суффикс и номер поля. Правило с tag требует
        // этого тега у элемента. Правило без tag действует на всю категорию.
        // Пример: борода с тегом jaw_factor и челюсть №3 → beard_front_03_j3.png
        // Обычно срабатывает первое подходящее правило. С combine: true проверяем и следующие.
        //
        // Номер добавляется так, как он выбран (3 → «3»). Если в имени файла он должен
        // быть с нулями (например, 3 → «03»), добавьте правилу  pad: true  — тогда число
        // дополняется нулями до длины, записанной в key_schema.
        //
        // Шапка с тегом skull_factor зависит от черепа: шапка №11 и череп 3 →
        // helmet_base_011_s3.png (так же для helmet_back и helmet_medium — у каких из них
        // есть файл). Если нужно только для одного слоя шапки, добавьте правилу, как у
        // причёски, строку  layer: 'helmet_base'  — остальные слои останутся без _s.
        //
        // shoulder_factor у шлема и shoulder_y1 у тела → helmet_medium_011_y1.png.
        // С обоими тегами шлема получится helmet_medium_011_s3_y1.png.
        // Без тега высоты плеч у тела суффикс _y не добавляется.
        // ---------------------------------------------------------------------
        factorRules: [
            { category: 'beard',    tag: 'jaw_factor',   suffix: '_j', field: 'jaw'   },
            { category: 'stubble',                     suffix: '_j', field: 'jaw'   },
            { category: 'tache',    tag: 'mouth_factor', suffix: '_m', field: 'mouth' },
            { category: 'hair',     tag: 'skull_factor', suffix: '_s', field: 'skull', layer: 'hair_front' },
            { category: 'helmet',   tag: 'skull_factor', suffix: '_s', field: 'skull', combine: true },
            { category: 'helmet',   tag: 'shoulder_factor', suffix: '_y', field: 'shoulder', layer: 'helmet_medium' },
            { category: 'facemark', tag: 'eyes_factor',  suffix: '_e', field: 'eyes'  },
            { category: 'facemark', tag: 'nose_factor',  suffix: '_n', field: 'nose'  },
            { category: 'facemark', tag: 'mouth_factor', suffix: '_m', field: 'mouth' },
            { category: 'facemark', tag: 'jaw_factor',   suffix: '_j', field: 'jaw'   },
            { category: 'decor',    tag: 'nose_factor',  suffix: '_n', field: 'nose'  },
            { category: 'decor',    tag: 'mouth_factor', suffix: '_m', field: 'mouth' }
        ],

        // ---------------------------------------------------------------------
        // ТЕЛО, РУКИ И ОДЕЖДА: кто предоставляет данные конкретного слоя.
        // from — раздел с шаблоном имени. offset — поле со смещением в body_offsets.
        // Строку смещений рук выбирает type, для dress_chest её выбирает тег chestpose_N.
        // chest_open и chest_close рисуются в координатах тела.
        // chestMode берётся из тега костюма и выбирает слои груди и одежды.
        // Отсутствующие PNG предметов используют обычную заглушку null.png.
        // ---------------------------------------------------------------------
        assemblyLayers: {
            body:              { from: 'body' },
            chest_open:        { from: 'body', chestMode: 'open', optional: true },
            chest_close:       { from: 'body', chestMode: 'close', optional: true },
            dress_torso:       { from: 'dress', optional: true },
            dress_back:        { from: 'dress', optional: true },
            dress_front:       { from: 'dress', optional: true },
            dress_chest:       { from: 'dress', offset: 'chest', offsetBy: 'chestpose', chestMode: 'close', optional: true },
            pose_right:        { from: 'pose_right', offset: 'arm_right', optional: true },
            pose_left:         { from: 'pose_left', offset: 'arm_left', optional: true },
            dress_armright_back: { from: 'dress', offset: 'arm_right', optional: true },
            dress_armright:    { from: 'dress', offset: 'arm_right', optional: true },
            dress_armleft:     { from: 'dress', offset: 'arm_left', optional: true },
            hand_front_right:  { from: 'pose_right', offset: 'arm_right', optional: true },
            hand_back_right:   { from: 'pose_right', offset: 'arm_right', optional: true },
            hand_front_left:   { from: 'pose_left', offset: 'arm_left', optional: true },
            hand_back_left:    { from: 'pose_left', offset: 'arm_left', optional: true },
            hand_dress_front_right: { from: 'dress', offset: 'arm_right', optional: true },
            hand_dress_back_right:  { from: 'dress', offset: 'arm_right', optional: true },
            hand_dress_front_left:  { from: 'dress', offset: 'arm_left', optional: true },
            hand_dress_back_left:   { from: 'dress', offset: 'arm_left', optional: true },
            item_right_front:  { from: 'item_right', offset: 'arm_right' },
            item_right_back:   { from: 'item_right', offset: 'arm_right' },
            item_left_front:   { from: 'item_left', offset: 'arm_left' },
            item_left_back:    { from: 'item_left', offset: 'arm_left' }
        },

        // Дополнительные слои берут путь из своего поля в категории.
        // Пустое поле скрывает слой, даже если у элемента есть основной path.
        layerCategory: {
            beard_medium: 'beard',
            tache_back: 'tache',
            earring_front: 'earring'
        },

        // ---------------------------------------------------------------------
        // КОГДА СЛОЙ ПРЯЧЕТСЯ
        // Слои из списка layers не рисуются, если у выбранного элемента
        // категории whenCategory есть тег hasTag.
        // ---------------------------------------------------------------------
        hideRules: [
            { layers: ['hair_front', 'hair_helmet'], whenCategory: 'helmet', hasTag: 'closetop' },
            { layers: ['ear', 'hair_tail', 'hair_back', 'hair_side'], whenCategory: 'helmet', hasTag: 'fullhead' },
            { layers: ['beard_back'], whenCategory: 'helmet', hasTag: 'hidebeardwidth' },
            { layers: ['beard_medium'], whenCategory: 'helmet', hasTag: 'hidebeardheight' },
            { layers: ['beard_front', 'tache', 'earring', 'ear_back', 'earring_front', 'decor_back', 'decor_front'], whenCategory: 'helmet', hasTag: 'noface' }
        ],

        // Зубы рисуются особым образом: только если у рта есть тег openMouthTag,
        // и обрезаются по маске рта (поле maskField у элемента рта).
        teeth: { layer: 'teeth', openMouthTag: 'openmouth', maskField: 'mouth_mask' },

        // Серьги сдвигаются на величину, записанную у выбранного уха.
        earringOffset: { category: 'earring', fromCategory: 'ear', x: 'earring_offset_x', y: 'earring_offset_y' },

        // Подбородок: какой слой челюсти рисуется при включённой/выключенной галочке.
        chinLayers: { whenOn: 'jaw_chin', whenOff: 'jaw_cheek' },

        // ---------------------------------------------------------------------
        // ПОЛЯ МЕНЮ С ЧИСЛОМ (id поля в index.html = имя части в ключе).
        // У некоторых рядом есть ещё и выпадающий список названий: блок с id + «_name»
        // (его наполняет menu-names.js).
        // ---------------------------------------------------------------------
        categories: [
            'head', 'background', 'body', 'chest', 'item_right', 'item_left', 'dress', 'neck', 'skull', 'ear', 'earring', 'jaw', 'brow',
            'iris', 'eyes', 'nose', 'mouth', 'teeth', 'tache', 'beard', 'stubble', 'helmet', 'hair', 'facemark', 'decor',
            'skin_color', 'contour_shine', 'shadow_opacity', 'titleplate', 'title_font'
        ],

        // Числовая настройка без отдельного списка изображений/палитр.
        numberOnly: ['shadow_opacity', 'contour_shine', 'gloves_enabled'],

        // Если раздел в database.json называется не так, как поле меню:
        databaseSection: { skin_color: 'skin_palettes' },

        // Поля токена и поля, которым не нужен перечень вариантов.
        tokenFields: TOKEN_FIELDS,
        plainFields: ['chin', 'light_enabled', 'gloves_enabled', ...TOKEN_FIELDS],

        // Общий кубик и обнуление для связанных полей. В NEW группа идёт под своим ключом.
        itemGroups: { beard: ['beard', 'stubble'] },

        // Кубик заголовка меняет один раздел, NEW проходит все разделы.
        // items — строки (борода включает щетину), colors — группы из channels.
        randomSections: {
            face: {
                items: ['head', 'nose', 'brow', 'eyes', 'iris', 'skull', 'jaw', 'mouth', 'teeth', 'ear', 'facemark', 'neck'],
                colors: ['skin_color', 'iris_color', 'mouth_color', 'teeth_color']
            },
            hair: {
                items: ['hair', 'tache', 'beard'],
                colors: ['hair_color']
            },
            head: {
                items: ['helmet', 'earring', 'decor'],
                colors: ['helmet_color', 'earring_color', 'decor_color']
            },
            equipment: {
                items: ['body', 'chest', 'dress', 'gloves_enabled', 'item_right', 'item_left'],
                colors: ['dress_color', 'item_right_color', 'item_left_color']
            },
            other: {
                items: ['background', 'shadow_opacity', 'contour_shine', 'titleplate'],
                colors: ['titleplate_color']
            }
        },

        // ---------------------------------------------------------------------
        // ЗАМКИ: какой чекбокс-замок защищает какую часть от кнопки NEW.
        // ---------------------------------------------------------------------
        locks: {
            head: 'lock-head', background: 'lock-background', neck: 'lock-neck', skull: 'lock-skull', ear: 'lock-ear',
            earring: 'lock-earring', jaw: 'lock-jaw', brow: 'lock-brow', iris: 'lock-iris-color',
            eyes: 'lock-eyes', nose: 'lock-nose', mouth: 'lock-mouth', teeth: 'lock-teeth',
            tache: 'lock-tache', beard: 'lock-beard', helmet: 'lock-helmet', hair: 'lock-hair',
            facemark: 'lock-facemark',
            decor: 'lock-decor', decor_color: 'lock-decor',
            body: 'lock-body', chest: 'lock-chest', item_right: 'lock-item_right', item_left: 'lock-item_left',
            dress: 'lock-dress', gloves_enabled: 'lock-dress',
            titleplate: 'lock-titleplate', titleplate_color: 'lock-titleplate', title_color: 'lock-titleplate',
            // цвета
            skin_color: 'lock-skin', iris_color: 'lock-iris-color', mouth_color: 'lock-mouth_color',
            teeth_color: 'lock-teeth', earring_color: 'lock-earring',
            hair_color: 'lock-hair_color', helmet_color: 'lock-helmet_color', dress_color: 'lock-dress_color',
            item_right_color: 'lock-item_right', item_left_color: 'lock-item_left',
            contour_shine: 'lock-contour_shine', shadow_opacity: 'lock-shadow_opacity'
        },

        // ---------------------------------------------------------------------
        // КУБИКИ
        // ---------------------------------------------------------------------
        itemDice: {
            random_head: 'head', random_background: 'background', random_neck: 'neck', random_skull: 'skull',
            random_ear: 'ear', random_earring: 'earring', random_jaw: 'jaw', random_brow: 'brow',
            random_iris: 'iris', random_eyes: 'eyes', random_nose: 'nose', random_mouth: 'mouth',
            random_teeth: 'teeth', random_tache: 'tache', random_beard: 'beard',
            random_helmet: 'helmet', random_hair: 'hair', random_facemark: 'facemark', random_decor: 'decor',
            random_body: 'body', random_chest: 'chest', random_item_right: 'item_right',
            random_item_left: 'item_left', random_dress: 'dress',
            random_shadow_opacity: 'shadow_opacity', random_contour_shine: 'contour_shine', random_titleplate: 'titleplate', random_title_font: 'title_font'
        },
        colorDice: {
            random_skin: 'skin_color', random_iris_color: 'iris_color', random_mouth_color: 'mouth_color',
            random_teethcolor: 'teeth_color', random_earring_color: 'earring_color',
            random_haircolor: 'hair_color', random_helmetcolor: 'helmet_color',
            random_dresscolor: 'dress_color',
            random_item_right_color: 'item_right_color', random_item_left_color: 'item_left_color',
            random_titleplate_color: 'titleplate_color'
        },

        // ---------------------------------------------------------------------
        // ЦВЕТОВЫЕ КАНАЛЫ — всё, что перекрашивается по палитрам.
        //
        // field      — имя в ключе (key_schema в database.json)
        // group      — к какой группе относится (для кубиков и замков)
        // palette    — раздел database.json со списком палитр (items)
        // reference  — поле с «опорными» цветами PNG.
        // triggers   — id кнопок-выпадашек в index.html
        // link       — имя галочки-связки; main:true — главный канал связки
        // optionText — писать названия палитр в выпадающем списке
        // triggerText— писать название выбранной палитры на самой кнопке
        // emptyId    — вариант «без цвета», доступный для NEW и скрытый в списке и кубике
        //
        // ВАЖНО: порядок строк = приоритет при перекраске. Если один и тот же
        // цвет встречается в двух палитрах, побеждает та, что выше в списке.
        // ---------------------------------------------------------------------
        channels: [].concat(
            [
                { field: 'skin_color', group: 'skin_color', palette: 'skin_palettes', reference: 'reference',
                  triggers: ['skin_color_trigger'], optionText: true, triggerText: true },

                { field: 'left_eye_color', group: 'iris_color', palette: 'iris_palettes', reference: 'reference_left',
                  triggers: ['left_eye_trigger'], optionText: true, link: 'link_eyes', main: true },
                { field: 'right_eye_color', group: 'iris_color', palette: 'iris_palettes', reference: 'reference_right',
                  triggers: ['right_eye_trigger'], optionText: true, link: 'link_eyes' },

                { field: 'mouth_color', group: 'mouth_color', palette: 'mouth_palettes', reference: 'reference',
                  triggers: ['mouth_color_trigger'], optionText: true },

                { field: 'teeth_color_a', group: 'teeth_color', palette: 'teeth_palettes', reference: 'reference_a',
                  triggers: ['teeth_a_trigger'], optionText: true, triggerText: true, link: 'link_teeth', main: true },
                { field: 'teeth_color_b', group: 'teeth_color', palette: 'teeth_palettes', reference: 'reference_b',
                  triggers: ['teeth_b_trigger'], optionText: true, triggerText: true, link: 'link_teeth' },

                // Серьги: два цвета (металл a и камень b), кубик random_earring_color бросает оба
                // и каждый раз выдаёт новый цвет (не тот, что уже выбран).
                { field: 'earring_color_a', group: 'earring_color', palette: 'earring_a_palettes', reference: 'reference',
                  triggers: ['earring_a_trigger'] },
                { field: 'earring_color_b', group: 'earring_color', palette: 'earring_b_palettes', reference: 'reference',
                  triggers: ['earring_b_trigger'] }
            ],
            // Волосы, брови, усы, борода: каналы a–f
            LETTERS.map(function (l) {
                return { field: 'hair_color_' + l, group: 'hair_color', palette: 'beard_palettes', reference: 'reference_' + l,
                         triggers: HAIR_TRIGGERS[l], link: 'link_hair', main: l === 'a',
                         optionText: true };
            }),
            // Шлем: a–c — ткань, d–e — шерсть/войлок, f–g — металл, h — кожа.
            // У материала общий список палитр, но каждый канал выбирается независимо.
            // Порядок a–h сохраняет приоритет образцовых цветов при общей перекраске.
            [
                { letters: ['a', 'b', 'c'], palette: 'helmet_palettes' },
                { letters: ['d', 'e'], palette: 'helmet_wool_palettes' },
                { letters: ['f', 'g'], palette: 'helmet_metal_palettes' },
                { letters: ['h'], palette: 'helmet_leather_palettes' }
            ].reduce(function (channels, material) {
                return channels.concat(material.letters.map(function (l) {
                    return { field: 'helmet_color_' + l, group: 'helmet_color',
                             palette: material.palette, reference: 'reference_' + l,
                             triggers: ['helmet_' + l + '_trigger'] };
                }));
            }, []),
            // Предметы: по пять независимых цветов для каждой руки.
            // Каналы a/b обеих рук используют общий items в item_ab_palettes,
            // сохраняя собственные reference_right_a/b и reference_left_a/b.
            // Каналы c–e используют прежние отдельные палитры.
            // Один замок защищает предмет и его цвета от NEW; кубик цветов бросает все пять.
            ['right', 'left'].reduce(function (channels, hand) {
                const item = 'item_' + hand;
                return channels.concat(LETTERS.slice(0, 5).map(function (l) {
                    const shared = l === 'a' || l === 'b';
                    return { field: item + '_color_' + l, group: item + '_color',
                             palette: shared ? 'item_ab_palettes' : item + '_' + l + '_palettes',
                             reference: shared ? 'reference_' + hand + '_' + l : 'reference',
                             triggers: [item + '_' + l + '_trigger'] };
                }));
            }, []),
            // Костюм использует те же items по материалам, что и шапка.
            // reference_dress_* соответствуют цветам на PNG одежды.
            [
                { letters: ['a', 'b', 'c', 'd'], palette: 'helmet_palettes' },
                { letters: ['e', 'f'], palette: 'helmet_wool_palettes' },
                { letters: ['g', 'h', 'i'], palette: 'helmet_metal_palettes' },
                { letters: ['j', 'k'], palette: 'helmet_leather_palettes' }
            ].reduce(function (channels, material) {
                return channels.concat(material.letters.map(function (l) {
                    return { field: 'dress_color_' + l, group: 'dress_color',
                             palette: material.palette, reference: 'reference_dress_' + l,
                             triggers: ['dress_' + l + '_trigger'] };
                }));
            }, []),
            [
                { field: 'decor_color', group: 'decor_color', palette: 'decor_palettes', reference: 'reference',
                  triggers: ['decor_color_trigger'], optionText: true },

                // isolated: меняет только плашку, а не пиксели персонажа.
                { field: 'titleplate_color', group: 'titleplate_color', palette: 'titleplate_palettes',
                  reference: 'reference', triggers: ['titleplate_trigger'], isolated: true, optionText: true },
                { field: 'title_color', group: 'titleplate_color', palette: 'title_palettes',
                  triggers: ['title_trigger'], isolated: true, optionText: true }
            ]
        )
    };
})();
