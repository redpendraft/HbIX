/* =============================================================================
   menu-keyline.js — СТРОКА КЛЮЧА: NEW, ↶ ↷, поле и копирование ключа, SAVE
   -----------------------------------------------------------------------------
   MenuKeyline.init(actions)  — подключить кнопки. actions — две функции из app.js:
        commit()   — «пользователь что-то изменил» (обновить ключ, историю, портрет)
        restore()  — «персонаж заменён целиком» (отмена/повтор: обновить поле ключа
                     и портрет, но не писать новый шаг в историю)
   MenuKeyline.showKey(ключ)  — вписать ключ в поле
   ============================================================================= */

const MenuKeyline = (function () {

    let actions = { commit: function () {}, restore: function () {} };

    function el(id) {
        return document.getElementById(id);
    }

    function updateHint() {
        const input = el('key');
        if (input) {
            const length = Key.totalLength();
            input.title = MenuLanguage.text(
                'Ключ персонажа: подпись=' + length + ' цифр. Можно вставить имя PNG целиком.',
                'Portrait key: caption=' + length + ' digits. You can paste the full PNG filename.'
            );
        }
    }

    function showKey(key) {
        const input = el('key');
        if (input) input.value = key;
        updateHint();
    }

    async function writeClipboard(key) {
        if (navigator.clipboard) {
            try {
                await navigator.clipboard.writeText(key);
                return true;
            } catch {
                // Запасной способ пригодится без разрешения на Clipboard API.
            }
        }

        const focused = document.activeElement;
        const field = document.createElement('textarea');
        field.value = key;
        field.readOnly = true;
        field.tabIndex = -1;
        field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
        document.body.appendChild(field);
        try {
            field.select();
            return document.execCommand('copy');
        } catch {
            return false;
        } finally {
            field.remove();
            if (focused) focused.focus({ preventScroll: true });
        }
    }

    function bindCopy(input, button) {
        const status = el('key-copy-status');
        const icon = button.textContent;
        let copying = false;
        let resetTimer;

        button.addEventListener('click', async function () {
            if (copying || !input.value) return;
            copying = true;
            const copied = await writeClipboard(input.value);
            copying = false;

            clearTimeout(resetTimer);
            button.textContent = copied ? '✓' : '!';
            status.textContent = copied
                ? MenuLanguage.text('Ключ скопирован', 'Key copied')
                : MenuLanguage.text('Не удалось скопировать ключ', 'Could not copy the key');
            resetTimer = setTimeout(function () {
                button.textContent = icon;
                status.textContent = '';
            }, 1600);
        });
    }

    // ---- Ввод ключа вручную ----------------------------------------------------------
    function flashInvalid(message) {
        const input = el('key');
        input.title = message;
        input.style.backgroundColor = '#a04040';
        setTimeout(function () { input.style.backgroundColor = ''; }, 800);
    }

    function applyTypedKey() {
        const input = el('key');
        const result = Key.apply(input.value, { detectLinks: true });

        if (!result.ok) {
            // Ключ не подошёл — возвращаем в поле прежний, рабочий
            input.value = Key.encode();
            flashInvalid(result.error);
            return;
        }
        Menu.syncFromState({ fromKey: true, links: true });
        actions.commit();
    }

    // ---- Отмена / повтор ---------------------------------------------------------------
    function applyHistoryKey(key) {
        if (!key) return false;
        const result = Key.apply(key);
        if (!result.ok) { flashInvalid(result.error); return false; }                              // связки при отмене не трогаем
        Menu.syncFromState({ fromKey: true });
        actions.restore();
        return true;
    }

    function undo() {
        const key = KeyHistory.undo();
        if (key && !applyHistoryKey(key)) KeyHistory.redo();
    }
    function redo() {
        const key = KeyHistory.redo();
        if (key && !applyHistoryKey(key)) KeyHistory.undo();
    }

    // ---- Сохранение картинки ---------------------------------------------------------------
    async function downloadPortrait() {
        // Пока грузятся слои, пользователь может запросить новую отрисовку.
        let render;
        do {
            render = Portrait.ready();
            await render;
        } while (render !== Portrait.ready());

        const link = document.createElement('a');
        link.download = Key.encode() + '.png';
        link.href = Portrait.canvas.toDataURL('image/png');

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    // ---- Запуск ------------------------------------------------------------------------------
    function init(callbacks) {
        actions = callbacks;

        const newButton = el('generatekey');
        if (newButton) {
            newButton.addEventListener('click', function () {
                Random.everything(Menu.isLocked, MenuGeneration.pools);
                Menu.syncFromState();
                actions.commit();
            });
        }

        const keyInput = el('key');
        if (keyInput) {
            MenuLanguage.onChange(updateHint);
            const copyButton = el('btn-copy');
            if (copyButton) bindCopy(keyInput, copyButton);
            keyInput.addEventListener('change', applyTypedKey);
            keyInput.addEventListener('keyup', function (e) {
                if (e.key === 'Enter') applyTypedKey();
            });
        }

        const undoButton = el('btn-undo');
        const redoButton = el('btn-redo');
        if (undoButton) undoButton.addEventListener('click', undo);
        if (redoButton) redoButton.addEventListener('click', redo);

        // Кнопки ↶ ↷ активны, только если есть куда возвращаться
        KeyHistory.onChange(function (state) {
            if (undoButton) undoButton.disabled = !state.canUndo;
            if (redoButton) redoButton.disabled = !state.canRedo;
        });

        const saveButton = el('download-btn');
        if (saveButton) saveButton.addEventListener('click', downloadPortrait);

        // Горячие клавиши: Ctrl+Z — назад, Ctrl+Y или Ctrl+Shift+Z — вперёд.
        // В полях ввода не работают, чтобы не мешать обычной отмене текста.
        document.addEventListener('keydown', function (e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

            const withCtrl = e.ctrlKey || e.metaKey;
            const letter = e.key.toLowerCase();

            if (withCtrl && letter === 'z') {
                if (e.shiftKey) redo(); else undo();
                e.preventDefault();
            } else if (withCtrl && letter === 'y') {
                redo();
                e.preventDefault();
            }
        });
    }

    return {
        init: init,
        showKey: showKey
    };
})();
