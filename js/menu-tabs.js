/* Вкладки показывают нужные строки без пересоздания элементов меню. */
const MenuTabs = (function () {
    function init() {
        const nav = document.getElementById('menu-tabs');
        if (!nav) return;

        const tabs = Array.from(nav.querySelectorAll('button[role="tab"]'));
        const panels = tabs.map(function (tab) {
            return document.getElementById(tab.getAttribute('aria-controls'));
        });

        function select(index) {
            if (tabs[index].getAttribute('aria-selected') === 'true') return;

            Dropdown.closeAll(null);
            tabs.forEach(function (tab, position) {
                const active = position === index;
                tab.setAttribute('aria-selected', String(active));
                tab.tabIndex = active ? 0 : -1;
                panels[position].hidden = !active;
            });
            if (window.scrollY > 0) window.scrollTo({ top: 0 });
        }

        tabs.forEach(function (tab, index) {
            tab.addEventListener('click', function () { select(index); });
            tab.addEventListener('keydown', function (event) {
                let next;
                switch (event.key) {
                    case 'ArrowRight': next = (index + 1) % tabs.length; break;
                    case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
                    case 'Home': next = 0; break;
                    case 'End': next = tabs.length - 1; break;
                    default: return;
                }
                event.preventDefault();
                select(next);
                tabs[next].focus({ preventScroll: true });
            });
        });
    }

    return { init: init };
})();
