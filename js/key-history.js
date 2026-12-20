/* =============================================================================
   key-history.js — ИСТОРИЯ ИЗМЕНЕНИЙ (отмена / повтор)
   -----------------------------------------------------------------------------
   История хранит не картинки, а ключи: каждый шаг — это строка-ключ.
   Чтобы вернуться на шаг назад, достаточно снова применить старый ключ.

   KeyHistory.push(ключ)   — запомнить новый шаг
   KeyHistory.undo()       — шаг назад (возвращает ключ, который надо применить)
   KeyHistory.redo()       — шаг вперёд (то же самое)
   KeyHistory.onChange(fn) — позвать fn, когда изменилась доступность кнопок

   Здесь нет ни меню, ни рисования — только список ключей.
   ============================================================================= */

const KeyHistory = (function () {

    let stack = [];   // сохранённые ключи
    let index = -1;   // на каком шаге сейчас стоим
    const listeners = [];

    function canUndo() { return index > 0; }
    function canRedo() { return index < stack.length - 1; }

    function notify() {
        listeners.forEach(function (fn) { fn({ canUndo: canUndo(), canRedo: canRedo() }); });
    }

    function onChange(fn) {
        listeners.push(fn);
        fn({ canUndo: canUndo(), canRedo: canRedo() });
    }

    function push(key) {
        if (!key) return;

        // Тот же ключ, что и последний, — не записываем
        if (stack[index] === key) return;

        // Если до этого отменяли шаги, а потом сделали новое — «будущее» стирается
        if (index < stack.length - 1) stack = stack.slice(0, index + 1);

        stack.push(key);

        if (stack.length > Config.historyLimit) {
            stack.shift();
        } else {
            index++;
        }
        notify();
    }

    function undo() {
        if (!canUndo()) return null;
        index--;
        notify();
        return stack[index];
    }

    function redo() {
        if (!canRedo()) return null;
        index++;
        notify();
        return stack[index];
    }

    return {
        push: push,
        undo: undo,
        redo: redo,
        canUndo: canUndo,
        canRedo: canRedo,
        onChange: onChange
    };
})();
