/* =============================================================================
   dev-inspector.js — ТЕХНИЧЕСКАЯ ПАНЕЛЬ РАЗРАБОТЧИКА
   -----------------------------------------------------------------------------
   [LAYERS]   — какие файлы сейчас лежат в слоях; клик по строке выключает слой.
                Первая строка — фон целиком: клик включает/выключает его (без фона холст прозрачный;
                фона нет и при выбранном в меню номере 0 — «без фона»)
   [PROGRESS] — сколько элементов готово по каждой части (key_schema → max)
   [RESET]    — включить все слои обратно

   Панель получает данные из State (база и выбор) и Portrait (слои).
   Перерисовывается сама при каждом обновлении портрета.
   ============================================================================= */

(function () {
   let activeTab = 'layers'; // 'layers' или 'progress'
   let inspectorCollapsed = false; // Свёрнута ли техническая панель

    function drawAsciiProgressBar(current, total, width = 20) {
        if (total <= 0) return '[--------------------] _0%';
        const percent = Math.round((current / total) * 100);
        const filledLength = Math.round((width * current) / total);
        const emptyLength = width - filledLength;

        const filledBar = '/'.repeat(filledLength);
        const emptyBar = '-'.repeat(emptyLength);

        // Выравниваем процент через '_' (3% -> "__3%", 20% -> "_20%", 100% -> "100%")
        const formattedPercent = String(percent).padStart(3, '_');

        return `[${filledBar}${emptyBar} ${formattedPercent}%]`;
    }

    function initInspectorUI() {
        if (document.getElementById('dev-inspector-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'dev-inspector-panel';
        panel.style.cssText = `
            position: fixed;
            top: 20px;
            left: 20px;
            width: 595px;
            max-height: 93vh;
            overflow-y: auto;
            background: rgba(15, 15, 15, 0.5);
            color: #91877a;
            border: 1px solid #333;
            border-radius: 4px;
            padding: 2px;
            font-family: 'Courier New', Courier, monospace;
            font-size: 11px;
            z-index: 9999;
            box-shadow: 0 4px 15px rgba(0,0,0,0.8);
        `;

        panel.innerHTML = `
            <div id="dev-inspector-header" style="font-weight: bold; margin-bottom: 8px; border-bottom: 1px dashed #333; padding-bottom: 6px; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                <span id="dev-inspector-mini-label" style="display: none; color: #c9baa8;">[INSPECTOR]</span>
                <div id="dev-inspector-tabs" style="display: flex; gap: 8px;">
                    <span id="dev-tab-layers" style="cursor: pointer; color: #fff;">[LAYERS]</span>
                    <span id="dev-tab-progress" style="cursor: pointer; color: #555;">[PROGRESS]</span>
                </div>
                <div style="display: flex; gap: 6px; align-items: center;">
                    <button id="dev-reset-btn" style="cursor:pointer; font-family: 'Courier New', Courier, monospace; font-size: 10px; padding: 2px 6px; background: #222; color: #91877a; border: 1px solid #444; border-radius: 2px;">[RESET]</button>
                    <button id="dev-collapse-btn" type="button" aria-label="Свернуть панель" aria-expanded="true" title="Свернуть панель" style="cursor:pointer; font-family: 'Courier New', Courier, monospace; font-size: 10px; padding: 2px 6px; background: #222; color: #c9baa8; border: 1px solid #444; border-radius: 2px;">[-]</button>
                </div>
            </div>
            <div id="dev-inspector-content">> loading...</div>
        `;

        document.body.appendChild(panel);

        const tabLayers = document.getElementById('dev-tab-layers');
        const tabProgress = document.getElementById('dev-tab-progress');

        const header = document.getElementById('dev-inspector-header');
        const tabs = document.getElementById('dev-inspector-tabs');
        const miniLabel = document.getElementById('dev-inspector-mini-label');
        const resetBtn = document.getElementById('dev-reset-btn');
        const collapseBtn = document.getElementById('dev-collapse-btn');
        const content = document.getElementById('dev-inspector-content');

        collapseBtn.addEventListener('click', () => {
            inspectorCollapsed = !inspectorCollapsed;

            content.style.display = inspectorCollapsed ? 'none' : '';
            tabs.style.display = inspectorCollapsed ? 'none' : 'flex';
            resetBtn.style.display = inspectorCollapsed ? 'none' : '';
            miniLabel.style.display = inspectorCollapsed ? '' : 'none';

            panel.style.width = inspectorCollapsed ? 'auto' : '595px';

            header.style.marginBottom = inspectorCollapsed ? '0' : '8px';
            header.style.borderBottom = inspectorCollapsed ? 'none' : '1px dashed #333';
            header.style.paddingBottom = inspectorCollapsed ? '0' : '6px';

            collapseBtn.textContent = inspectorCollapsed ? '[+]' : '[-]';
            collapseBtn.title = inspectorCollapsed ? 'Развернуть панель' : 'Свернуть панель';
            collapseBtn.setAttribute('aria-label', collapseBtn.title);
            collapseBtn.setAttribute('aria-expanded', String(!inspectorCollapsed));
        });

        tabLayers.addEventListener('click', () => {
            activeTab = 'layers';
            tabLayers.style.color = '#fff';
            tabProgress.style.color = '#555';
            renderInspectorContent();
        });

        tabProgress.addEventListener('click', () => {
            activeTab = 'progress';
            tabProgress.style.color = '#fff';
            tabLayers.style.color = '#555';
            renderInspectorContent();
        });

        document.getElementById('dev-reset-btn').addEventListener('click', () => {
            Object.keys(Portrait.hiddenLayers).forEach(key => delete Portrait.hiddenLayers[key]);
            Portrait.draw();
        });

        collapseBtn.click();
    }

    function renderProgressList(container) {
        const database = State.database;
        if (!database || !database.key_schema) {
            container.innerHTML = '> database scheme error';
            return;
        }

        // Расхождения между базой и key_schema, по полям (красным в панели)
        const problemsByField = {};
        State.problems().forEach(problem => {
            (problemsByField[problem.field] = problemsByField[problem.field] || []).push(problem.text);
        });
        const problemCount = Object.keys(problemsByField).length;

        const summary = document.createElement('div');
        summary.style.cssText = `margin-bottom: 6px; font-size: 10px; color: ${problemCount ? '#e06c6c' : '#6f8f6f'};`;
        summary.textContent = problemCount
            ? `! база и key_schema не сходятся в полях: ${problemCount} (красным)`
            : 'база и key_schema сходятся';
        container.appendChild(summary);

        // Одна запись панели: имя поля, (необязательно) полоска прогресса и красные пояснения
        function addEntry(name, statText, problemTexts) {
            const hasProblems = Boolean(problemTexts && problemTexts.length);

            const entry = document.createElement('div');
            entry.style.cssText = `
                margin-bottom: 4px;
                padding: 2px 0;
                font-size: 10px;
                border-bottom: 1px dotted #222;
            `;

            const row = document.createElement('div');
            row.style.cssText = 'display: flex; justify-content: space-between; align-items: center;';

            const nameEl = document.createElement('span');
            nameEl.style.cssText = `color: ${hasProblems ? '#e06c6c' : '#c9baa8'}; font-weight: bold;`;
            nameEl.textContent = name.padEnd(14, ' ');

            const statEl = document.createElement('span');
            statEl.style.cssText = 'color: #888; font-family: monospace; white-space: pre;';
            statEl.textContent = statText;

            row.appendChild(nameEl);
            row.appendChild(statEl);
            entry.appendChild(row);

            if (hasProblems) {
                problemTexts.forEach(text => {
                    const line = document.createElement('div');
                    line.style.cssText = 'color: #e06c6c; padding: 2px 0 0 4px;';
                    line.textContent = '! ' + text;
                    entry.appendChild(line);
                });
            }
            container.appendChild(entry);
        }

        const shown = {};
        database.key_schema.forEach(schema => {
            const readyCount = schema.max || 0;
            const length = schema.length || 1;
            const totalCount = Math.pow(10, length) - 1;

            // Передаем ширину полоски = 20 символов
            const progressBar = drawAsciiProgressBar(readyCount, totalCount, 20);
            const statText = `${String(readyCount).padStart(2, ' ')}/${String(totalCount).padStart(2, ' ')} ${progressBar}`;

            shown[schema.name] = true;
            addEntry(schema.name, statText, problemsByField[schema.name]);
        });

        // Поля, которых нет в key_schema, но о которых что-то известно (например, подключены в config.js)
        Object.keys(problemsByField).forEach(name => {
            if (!shown[name]) addEntry(name, '', problemsByField[name]);
        });
    }

    function renderLayersList(container) {
        if (!State.database) return;

        // Первая строка — фон целиком (подложка и картинка). Он существует отдельно от портрета:
        // выключенный фон даёт прозрачный холст. По умолчанию — Config.background.enabled.
        // Фона нет и тогда, когда в меню выбран «нулевой» фон (номер 0, галочка «без фона»).
        const backgroundOn = Portrait.backgroundEnabled;
        const backgroundShown = Portrait.backgroundVisible;
        const backgroundNote = !backgroundOn ? ' (выключен — холст прозрачный)'
            : (!backgroundShown ? ' (выбран номер 0 — фона нет, холст прозрачный)' : '');
        const backgroundRow = document.createElement('div');
        backgroundRow.id = 'dev-background-toggle';
        backgroundRow.style.cssText = `
            display: flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 6px;
            padding: 3px 4px;
            border-bottom: 1px dashed #333;
            color: ${backgroundShown ? '#c9baa8' : '#666'};
            cursor: pointer;
            user-select: none;
        `;
        backgroundRow.innerHTML = `<span style="font-weight: bold; color: ${backgroundOn ? '#91877a' : '#ff4d4d'};">${backgroundOn ? '[+]' : '[-]'}</span>` +
            `<span>фон целиком${backgroundNote}</span>`;
        backgroundRow.addEventListener('click', () => {
            Portrait.setBackground(!Portrait.backgroundEnabled);
        });
        container.appendChild(backgroundRow);

        Config.renderOrder.forEach(layerKey => {
            const isDisabled = Boolean(Portrait.hiddenLayers[layerKey]);
            // Слои фона не рисуются, пока фона нет (выключен целиком или выбран номер 0)
            const isOffWithBackground = !backgroundShown && Config.background.layers.includes(layerKey);

            // Имя файла, который сейчас используется в слое (с учётом суффиксов _j3, _m2 …)
            const fileName = Portrait.layerFile(layerKey) || '—';

            const row = document.createElement('div');
            row.style.cssText = `
                display: flex;
                align-items: center;
                gap: 6px;
                margin-bottom: 3px;
                padding: 2px 4px;
                background: ${isDisabled ? 'rgba(255, 0, 0, 0.08)' : 'transparent'};
                color: ${isDisabled ? '#666' : '#91877a'};
                opacity: ${isOffWithBackground ? '0.4' : '1'};
                cursor: pointer;
                user-select: none;
            `;

            const toggleBox = document.createElement('span');
            toggleBox.style.cssText = `
                font-weight: bold;
                color: ${isDisabled ? '#ff4d4d' : '#91877a'};
            `;
            toggleBox.textContent = isDisabled ? '[-]' : '[+]';

            const fileTitle = document.createElement('span');
            fileTitle.style.cssText = `
                word-break: break-all;
                text-decoration: ${isDisabled ? 'line-through' : 'none'};
            `;
            fileTitle.textContent = fileName;

            row.appendChild(toggleBox);
            row.appendChild(fileTitle);

            row.addEventListener('click', () => {
                if (isDisabled) {
                    delete Portrait.hiddenLayers[layerKey];
                } else {
                    Portrait.hiddenLayers[layerKey] = true;
                }
                Portrait.draw();
            });

            container.appendChild(row);
        });
    }

    function renderInspectorContent() {
        const container = document.getElementById('dev-inspector-content');
        if (!container) return;

        container.innerHTML = '';

        if (activeTab === 'layers') {
            renderLayersList(container);
        } else if (activeTab === 'progress') {
            renderProgressList(container);
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initInspectorUI();
        // Portrait сообщает об обновлении портрета событием 'portrait:draw'
        document.addEventListener('portrait:draw', renderInspectorContent);
    });
})();
