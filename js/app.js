/* =============================================================================
   app.js — ЗАПУСК И СВЯЗКА ЧАСТЕЙ
   -----------------------------------------------------------------------------
   Порядок работы страницы:
     1. загрузить database.json (State)
     2. подключить меню (Menu, MenuPalettes, MenuNames, MenuKeyline)
     3. взять сохранённый ключ или сгенерировать нового персонажа
     4. нарисовать портрет (Portrait)

   После любого изменения пользователем вызывается App.commit():
     выбор → ключ (Key) → поле ключа + история (KeyHistory) → портрет (Portrait)
   ============================================================================= */

const App = (function () {
    let tokenFrame = null;

    // ---- Запомнить ключ в браузере (если включено в config.js) ---------------------
    function remember(key) {
        if (!Config.rememberLastKey) return;
        try { localStorage.setItem(Config.storageKey, key); } catch (e) { /* нет доступа к памяти браузера — не страшно */ }
    }

    function readRemembered() {
        if (!Config.rememberLastKey) return null;
        try { return localStorage.getItem(Config.storageKey); } catch (e) { return null; }
    }

    function showCurrentKey() {
        // В том числе после ввода старого ключа и отмены/повтора.
        Assembly.syncItemPoses();
        const key = Key.encode();
        MenuKeyline.showKey(key);
        remember(key);
        return key;
    }

    function redraw() {
        Portrait.draw();
        tokenFrame?.contentWindow?.TokenEditor?.syncFromState();
    }

    // ---- Пользователь изменил персонажа ----------------------------------------------
    function commit(options) {
        // Пока движется ползунок, показываем ключ и портрет. В историю попадает только итог.
        const key = showCurrentKey();
        if (!options?.preview) KeyHistory.push(key);
        if (!options?.alreadyDrawn) redraw();
    }

    // ---- Персонаж заменён целиком (отмена / повтор) --------------------------------------
    function restore() {
        showCurrentKey();
        redraw();
    }

    function bindToken() {
        tokenFrame = document.querySelector('.token-workspace');
        if (!tokenFrame) return;
        const bindings = {
            values: State.selection,
            defaults: Config.defaults,
            range: State.range,
            allows: State.allows,
            legacyFramePalette: State.section('token_palettes'),
            recolorFrame: Recolor.applyPalette,
            loadImage: Portrait.loadImage,
            change: function (field, value) {
                if (!Config.tokenFields.includes(field) || !Number.isInteger(value) ||
                    !State.allows(field, value) || State.selection[field] === value) return;
                State.selection[field] = value;
                KeyHistory.push(showCurrentKey());
            },
            prepareText: Titleplate.prepareTokenText,
            portraitWithoutCaption: function () { return Portrait.canvasWithoutCaption; },
            filename: function () { return Key.encode() + '.png'; }
        };
        function connect() {
            tokenFrame.contentWindow?.TokenEditor?.init(bindings);
        }
        tokenFrame.addEventListener('load', connect);
        connect();
    }

    // ---- Сообщение об ошибке на странице ---------------------------------------------------
    function showError(message, error) {
        console.error(message, error || '');
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:10px;top:10px;max-width:600px;padding:10px 14px;' +
            'background:#5a1d1d;color:#fff;font:14px Montserrat,sans-serif;z-index:10000;';
        box.textContent = message;
        document.body.appendChild(box);
    }

    // ---- Предупреждения: сходятся ли база и key_schema --------------------------------------------
    // Те же расхождения красным видны в панели справа, вкладка [PROGRESS].
    function reportProblems() {
        const fieldsByText = {};   // одинаковые замечания к разным полям (helmet_color_a … f) — одной строкой
        State.problems().forEach(function (problem) {
            (fieldsByText[problem.text] = fieldsByText[problem.text] || []).push(problem.field);
        });
        Object.keys(fieldsByText).forEach(function (text) {
            console.warn('key_schema → ' + fieldsByText[text].join(', ') + ': ' + text);
        });
    }

    // ---- Подключение меню и первый портрет (когда база уже загружена) --------------------------
    function setup() {
        reportProblems();

        Menu.init(commit);
        MenuPalettes.init(commit);
        MenuNames.init(commit);
        MenuTitleplate.init(commit);
        MenuKeyline.init({ commit: commit, restore: restore });

        // Сохранённый ключ (если включено и подходит) или новый случайный персонаж
        const saved = readRemembered();
        const restored = Boolean(saved && Key.apply(saved, { detectLinks: true }).ok);
        Object.assign(State.selection, Config.startup);

        if (!restored) {
            // Цвета пригодятся, если пользователь включит подпись вручную.
            State.selection.titleplate_color = State.choices('titleplate_color')[0]?.id;
            State.selection.title_color = State.choices('title_color')[0]?.id;
            Random.everything(Menu.isLocked, MenuGeneration.pools);
        }
        Menu.syncFromState({ fromKey: restored, links: restored });
        bindToken();
        commit();
    }

    // ---- Переход к разделам внутри прокручиваемого меню ------------------------------------------
    function bindMenuNavigation() {
        const scroll = document.getElementById('menu-scroll');
        const buttons = document.querySelectorAll('#menu-navigation button');
        buttons.forEach(function (button) {
            const section = document.getElementById(button.getAttribute('aria-controls'));
            button.addEventListener('click', function () {
                Dropdown.closeAll(null);
                scroll.scrollTop = section.offsetTop;
            });
        });
    }

    // ---- Старт --------------------------------------------------------------------------------
    function start() {
        MenuLanguage.init();
        const languageStorageKey = 'grob:language';
        let savedLanguage = null;

        try {
            savedLanguage = localStorage.getItem(languageStorageKey);
        } catch {
            // Если хранилище недоступно, используем язык по умолчанию.
        }

        const startupLanguage = savedLanguage === 'ru' ? 'ru' : 'en';

        if (startupLanguage !== document.documentElement.lang) {
            document.getElementById('language-switch')?.click();
        }

        MenuLanguage.onChange(function () {
            Dropdown.closeAll(null);
            try {
                localStorage.setItem(languageStorageKey, document.documentElement.lang);
            } catch {
                // Переключатель работает и при недоступном хранилище.
            }
        });
        bindMenuNavigation();
        Portrait.init(document.getElementById('portrait'));
        Censorship.init(document.getElementById('censorship_enabled'), redraw);

        State.load().then(async function () {
            try {
                await MenuGeneration.init();
                setup();
            } catch (error) {
                showError('Ошибка при запуске страницы: ' + error.message, error);
            }
        }, function (error) {
            showError(error.message, error);   // State.load() уже написал понятную причину
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    return { commit: commit, restore: restore };
})();
