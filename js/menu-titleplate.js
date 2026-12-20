/* Ручной текст подписи. Число, замок и палитры работают через общее меню. */
const MenuTitleplate = (function () {
    let input = null;
    let onChange = function () {};
    let composing = false;

    function clearError() {
        if (!input) return;
        input.style.backgroundColor = '';
        const length = Config.caption.maxLength;
        input.title = MenuLanguage.text(
            'До ' + length + ' символов: буквы, цифры, пробелы, дефис, подчёркивание и апостроф',
            'Up to ' + length + ' characters: letters, digits, spaces, hyphens, underscores and apostrophes'
        );
        if (input.setCustomValidity) input.setCustomValidity('');
        if (input.removeAttribute) input.removeAttribute('aria-invalid');
    }

    function accept() {
        if (!input || composing) return;
        const result = Key.validateTitle(input.value);
        if (!result.ok) {
            input.value = State.selection.title || '';
            input.title = result.error;
            input.style.backgroundColor = '#a04040';
            if (input.setCustomValidity) input.setCustomValidity(result.error);
            if (input.setAttribute) input.setAttribute('aria-invalid', 'true');
            if (input.reportValidity) input.reportValidity();
            return;
        }
        clearError();
        if (State.selection.title === result.text) return;
        State.selection.title = result.text;
        onChange();
    }

    function syncFromState() {
        if (!input) input = document.getElementById('title');
        if (!input) return;
        input.value = State.selection.title || '';
        clearError();
    }

    function init(callback) {
        input = document.getElementById('title');
        onChange = callback;
        if (!input) return;
        MenuLanguage.onChange(clearError);
        input.maxLength = Config.caption.maxLength;
        input.addEventListener('compositionstart', function () { composing = true; });
        input.addEventListener('compositionend', function () { composing = false; accept(); });
        input.addEventListener('input', accept);
        input.addEventListener('change', function () { accept(); syncFromState(); });
        syncFromState();
    }

    return { init: init, syncFromState: syncFromState };
})();
