/* Страница всегда открывается на русском. В HTML переводы отмечены
   атрибутами data-en, в базе — полем name_en рядом с name. */
const MenuLanguage = (function () {
    const translatedAttributes = ['title', 'aria-label', 'placeholder', 'alt', 'src'];
    const listeners = [];
    let language = 'ru';

    function text(russian, english) {
        return language === 'en' ? english : russian;
    }

    function name(item) {
        const russian = String(item?.name ?? '').trim();
        const english = String(item?.name_en ?? '').trim();
        return text(russian, english || russian);
    }

    function init() {
        const button = document.getElementById('language-switch');
        const labels = Array.from(document.querySelectorAll('[data-en]'), function (element) {
            return { element, russian: element.textContent.trim(), english: element.dataset.en };
        });
        const attributes = translatedAttributes.flatMap(function (attribute) {
            const source = 'data-en-' + attribute;
            return Array.from(document.querySelectorAll('[' + source + ']'), function (element) {
                return { element, attribute, russian: element.getAttribute(attribute), english: element.getAttribute(source) };
            });
        });

        function apply(nextLanguage) {
            language = nextLanguage;
            document.documentElement.lang = language;
            labels.forEach(function (label) {
                label.element.textContent = text(label.russian, label.english);
            });
            attributes.forEach(function (label) {
                label.element.setAttribute(label.attribute, text(label.russian, label.english));
            });
            if (button) button.setAttribute('aria-pressed', String(language === 'en'));
            listeners.forEach(function (listener) { listener(); });
        }

        apply('ru');
        if (button) button.addEventListener('click', function () {
            apply(text('en', 'ru'));
        });
    }

    function onChange(listener) {
        listeners.push(listener);
    }

    return { init, onChange, text, name };
})();
