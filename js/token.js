window.TokenEditor = (function () {
  // Холст портрета находится в родительской странице генератора.
  let editorDocument = document;
  try { editorDocument = window.parent.document; } catch {}
  const source = editorDocument.getElementById('portrait');
  const preview = document.getElementById('preview');
  const ctx = preview.getContext('2d');
  const size = preview.width;
  const portraitLayer = document.createElement('canvas');
  portraitLayer.width = portraitLayer.height = size;
  const portraitCtx = portraitLayer.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  portraitCtx.imageSmoothingEnabled = false;
  const baseNumber = document.getElementById('token_base');
  const baseSelect = document.getElementById('token_base_select');
  const baseDice = document.getElementById('random_token_base');
  const palettes = ['token_color', 'token_text_color'].map(function (field) {
    return {
      field: field,
      trigger: document.getElementById(field),
      dropdown: document.getElementById(field + '_dropdown'),
      dice: document.getElementById('random_' + field),
      choices: new Map()
    };
  });
  const [frameColor, textColor] = palettes;
  const controls = ['token_zoom', 'token_hor', 'token_ver'].map(function (field) {
    return {
      field: field,
      number: document.getElementById(field),
      slider: document.getElementById(field + '_range'),
      reset: document.getElementById('reset_' + field)
    };
  });
  const [zoom, horizontal, vertical] = controls.map(function (control) { return control.slider; });
  const save = document.getElementById('save-token');
  const status = document.getElementById('status');
  const labels = Array.from(document.querySelectorAll('[data-en]'), function (element) {
    return { element, russian: element.textContent };
  });
  const buttonDescriptions = Array.from(document.querySelectorAll('button[data-en-title]'), function (element) {
    return { element, russian: element.title };
  });
  const baseFolder = 'elements/token/';
  const baseListFile = 'bases.json';
  const bases = new Map();
  let frameReferences = null;
  let bindings = null;
  let selectedBase = null;
  let assets = null;
  let lettering = null;
  let selectionVersion = 0;
  let listState = 'loading';

  function text(russian, english) {
    return document.documentElement.lang === 'en' ? english : russian;
  }

  function addLabel(element, entry) {
    const russian = entry.name || String(entry.id);
    element.dataset.en = entry.name_en || russian;
    labels.push({ element, russian });
  }

  function appendOption(select, entry) {
    const option = document.createElement('option');
    option.value = entry.id;
    select.appendChild(option);
    addLabel(option, entry);
  }

  function readBase(entry, index) {
    if (!entry || typeof entry !== 'object') throw new Error();
    // В старом каталоге путь назывался frame, а ID задавался порядком.
    const legacy = entry.id === undefined && entry.path === undefined;
    const id = legacy ? index + 1 : entry.id;
    const path = legacy ? entry.frame : entry.path;
    if (!Number.isSafeInteger(id) ||
        ![entry.name, path, entry.mask].every(function (value) {
          return typeof value === 'string' && value.trim();
        })) throw new Error();
    const hasText = Array.isArray(entry.tags) && entry.tags.includes('text');
    return { ...entry, id, path, hasText };
  }

  function loadPalette({ field, trigger, dropdown, dice, choices }, section) {
    const items = section?.items;
    if (!Array.isArray(items)) return;
    const references = Array.isArray(section.reference) ? section.reference : [];
    items.forEach(function (entry) {
      if (!Number.isSafeInteger(entry?.id) || !bindings.allows(field, entry.id) || choices.has(entry.id)) return;
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'custom-select-option';
      option.dataset.value = entry.id;
      const colors = Array.isArray(entry.colors) && entry.colors.length ? entry.colors : references;
      const label = Dropdown.addPalettePreview(option, colors);
      addLabel(label, entry);
      option.addEventListener('click', function () {
        commitValue(field, entry.id);
        Dropdown.close(dropdown);
        trigger.focus();
      });
      dropdown.appendChild(option);
      choices.set(entry.id, entry);
    });
    trigger.disabled = choices.size === 0;
    dice.disabled = choices.size < 2;
  }

  async function loadBases() {
    try {
      const response = await fetch(baseListFile);
      if (!response.ok) throw new Error();
      const catalog = await response.json();
      const baseList = Array.isArray(catalog) ? catalog : catalog?.bases;
      if (!Array.isArray(baseList)) throw new Error();
      const entries = baseList.map(readBase);
      if (new Set(entries.map(function (entry) { return entry.id; })).size !== entries.length) {
        throw new Error();
      }

      entries.forEach(function (entry) {
        if (!bindings.allows('token_base', entry.id)) return;
        appendOption(baseSelect, entry);
        bases.set(entry.id, entry);
      });
      baseNumber.disabled = baseSelect.disabled = bases.size === 0;
      baseDice.disabled = bases.size < 2;
      const framePalette = catalog.token_palettes ?? bindings.legacyFramePalette;
      frameReferences = framePalette?.reference;
      loadPalette(frameColor, framePalette);
      loadPalette(textColor, catalog.token_text_palettes);
      listState = 'ready';
    } catch {
      listState = 'invalid';
    }
    syncLanguage();
    syncFromState();
  }

  async function loadImage(file) {
    const image = new Image();
    image.src = baseFolder + encodeURIComponent(file);
    try {
      await image.decode();
    } catch {
      throw new Error(file);
    }
    return image;
  }

  async function selectBase(id) {
    const request = ++selectionVersion;
    selectedBase = id;
    const entry = bases.get(id);
    assets = null;
    lettering = null;
    render();
    if (!entry) return;

    const result = await Promise.all([loadImage(entry.path), loadImage(entry.mask)])
      .then(function ([frame, mask]) {
        return { frame, mask };
      }, function (error) {
        return { errorFile: error.message };
      });
    if (request !== selectionVersion) return;
    assets = result;
    loadLettering();
    render();
  }

  async function loadLettering() {
    const entry = bases.get(selectedBase);
    const frame = assets?.frame;
    const { title, title_color, titleplate, token_text_color } = bindings.values;
    if (!entry?.hasText || !frame || !title) {
      lettering = null;
      return;
    }

    const ink = textColor.choices.get(token_text_color)?.colors?.[0];
    const signature = JSON.stringify([title, title_color, titleplate, ink]);
    if (lettering?.signature === signature) return;
    const request = { signature: signature, pending: true, layer: null };
    lettering = request;
    try {
      request.layer = await bindings.prepareText(entry, frame.naturalWidth, frame.naturalHeight, ink);
    } catch (error) {
      console.warn('Подпись токена:', error);
    }
    if (lettering !== request) return;
    request.pending = false;
    render();
  }

  function baseStatus() {
    if (!source) return text('Открой эту панель из генератора.', 'Open this panel from the generator.');
    if (listState === 'loading') return text('Загружается список основ…', 'Loading base list…');
    if (listState === 'invalid') {
      return text('Проверь список основ в ', 'Check the base list in ') + baseListFile + '.';
    }
    if (listState === 'noSchema') {
      return text('Проверь поля токена в database.json.', 'Check the token fields in database.json.');
    }
    if (!bases.size) {
      return text('Добавь основы в ', 'Add bases to ') + baseListFile + '.';
    }
    if (!bases.has(selectedBase)) return text('Выбери основу из списка.', 'Choose a base from the list.');
    if (!assets) return text('Загружается основа…', 'Loading base…');
    if (assets.errorFile) {
      return text('Не удалось загрузить ', 'Could not load ') + baseFolder + assets.errorFile;
    }
    if (assets.frame.naturalWidth !== assets.mask.naturalWidth ||
        assets.frame.naturalHeight !== assets.mask.naturalHeight) {
      return text('Размеры рамки и маски должны совпадать.', 'The frame and mask must have the same dimensions.');
    }
    return '';
  }

  function coloredFrame(base) {
    const frame = assets.frame;
    const color = frameColor.choices.get(bindings.values.token_color);
    if (!color?.colors?.length) return frame;
    // Цвет рамки меняется независимо от кадрирования портрета.
    if (!assets.coloredFrame) {
      assets.coloredFrame = document.createElement('canvas');
      assets.coloredFrame.width = frame.naturalWidth;
      assets.coloredFrame.height = frame.naturalHeight;
    }
    if (assets.colorId !== color.id) {
      const frameCtx = assets.coloredFrame.getContext('2d', { willReadFrequently: true });
      frameCtx.clearRect(0, 0, assets.coloredFrame.width, assets.coloredFrame.height);
      frameCtx.drawImage(frame, 0, 0);
      bindings.recolorFrame(frameCtx, base.reference ?? frameReferences, color.colors);
      assets.colorId = color.id;
    }
    return assets.coloredFrame;
  }

  function render() {
    const portraitReady = source?.hasAttribute('data-rendered');
    const baseMessage = baseStatus();
    save.disabled = !portraitReady || Boolean(baseMessage) || lettering?.pending === true;
    if (baseMessage) {
      ctx.clearRect(0, 0, size, size);
      status.textContent = baseMessage;
      return;
    }
    if (!portraitReady) {
      status.textContent = text('Обновляется портрет…', 'Updating portrait…');
      return;
    }

    const base = bases.get(selectedBase);
    const portrait = base.hasText ? bindings.portraitWithoutCaption() : source;
    const scale = zoom.valueAsNumber / 100;
    const width = portrait.width * scale;
    const height = portrait.height * scale;
    const x = (size - width) / 2 + horizontal.valueAsNumber;
    const y = vertical.valueAsNumber;

    const fit = Math.min(size / assets.frame.naturalWidth, size / assets.frame.naturalHeight);
    const frameWidth = assets.frame.naturalWidth * fit;
    const frameHeight = assets.frame.naturalHeight * fit;
    const left = (size - frameWidth) / 2;
    const top = (size - frameHeight) / 2;

    // Кадрируем портрет на отдельном холсте, чтобы маска не затрагивала основу.
    portraitCtx.clearRect(0, 0, size, size);
    portraitCtx.drawImage(portrait, x, y, width, height);
    portraitCtx.globalCompositeOperation = 'destination-in';
    portraitCtx.drawImage(assets.mask, left, top, frameWidth, frameHeight);
    portraitCtx.globalCompositeOperation = 'source-over';

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(coloredFrame(base), left, top, frameWidth, frameHeight);
    ctx.drawImage(portraitLayer, 0, 0);
    if (lettering?.layer) ctx.drawImage(lettering.layer, left, top, frameWidth, frameHeight);
    status.textContent = lettering?.pending
      ? text('Готовится подпись…', 'Rendering the caption…')
      : '';
  }

  function syncPalettes() {
    if (!bindings) return;
    palettes.forEach(function ({ field, trigger, dropdown, choices }) {
      const id = bindings.values[field];
      const entry = choices.get(id);
      const russian = entry ? entry.name || String(id) : '';
      trigger.textContent = text(russian, entry?.name_en || russian);
      trigger.title = trigger.textContent;
      const fallback = field === 'token_color' && entry ? frameReferences?.[0] : '';
      trigger.style.backgroundColor = entry?.colors?.[0] || fallback || '';
      Array.from(dropdown.children).forEach(function (option) {
        const selected = Number(option.dataset.value) === id;
        option.classList.toggle('is-selected', selected);
        option.setAttribute('aria-pressed', String(selected));
      });
    });
  }

  function syncFromState() {
    if (!bindings) return;
    syncPalettes();
    controls.forEach(function ({ field, number, slider }) {
      number.value = slider.value = bindings.values[field];
    });

    const id = bindings.values.token_base;
    baseNumber.value = id;
    if (listState === 'ready') {
      baseSelect.value = String(id);
      if (id !== selectedBase) {
        selectBase(id);
        return;
      }
    }
    loadLettering();
    render();
  }

  function commitValue(field, value) {
    bindings.change(field, value);
    syncFromState();
  }

  function rollChoice(field, choices) {
    const options = Array.from(choices.keys()).filter(function (id) { return id !== bindings.values[field]; });
    if (options.length) commitValue(field, options[Math.floor(Math.random() * options.length)]);
  }

  function bindControl({ field, number, slider, reset }, { min, max }) {
    number.min = slider.min = min;
    number.max = slider.max = max;
    number.disabled = slider.disabled = reset.disabled = false;

    function commit(value) {
      commitValue(field, Number.isFinite(value)
        ? Math.min(max, Math.max(min, Math.round(value)))
        : bindings.values[field]);
    }

    slider.addEventListener('input', function () {
      number.value = slider.value;
      render();
    });
    slider.addEventListener('change', function () { commit(slider.valueAsNumber); });
    number.addEventListener('input', function () {
      if (!number.validity.valid || !Number.isFinite(number.valueAsNumber)) return;
      slider.value = number.value;
      render();
    });
    number.addEventListener('change', function () { commit(number.valueAsNumber); });
    number.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') commit(number.valueAsNumber);
    });
    reset.addEventListener('click', function () { commit(bindings.defaults[field]); });
  }

  function init(settings) {
    if (!source || bindings) return;
    bindings = settings;
    const baseRange = bindings.range('token_base');
    const ranges = controls.map(function ({ field }) { return bindings.range(field); });
    if (!baseRange || ranges.includes(null)) {
      listState = 'noSchema';
      render();
      return;
    }
    baseNumber.min = baseRange.min;
    baseNumber.max = baseRange.max;
    controls.forEach(function (control, index) { bindControl(control, ranges[index]); });
    syncLanguage();
    syncFromState();
    loadBases();
  }

  function syncLanguage() {
    document.documentElement.lang = editorDocument.documentElement.lang === 'en' ? 'en' : 'ru';
    labels.forEach(function (label) {
      label.element.textContent = text(label.russian, label.element.dataset.en);
    });
    buttonDescriptions.forEach(function ({ element, russian }) {
      element.title = text(russian, element.dataset.enTitle);
      element.setAttribute('aria-label', element.title);
    });
    syncPalettes();
    render();
  }

  function exportError() {
    status.textContent = text('Не удалось сохранить токен.', 'Could not save the token.');
  }

  function acceptBaseNumber() {
    const id = baseNumber.valueAsNumber;
    if (bases.has(id)) commitValue('token_base', id);
    else baseNumber.value = bindings.values.token_base;
  }

  baseNumber.addEventListener('change', acceptBaseNumber);
  baseNumber.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') acceptBaseNumber();
  });
  baseSelect.addEventListener('change', function () {
    const id = Number(baseSelect.value);
    if (baseSelect.value !== '' && bases.has(id)) commitValue('token_base', id);
  });
  baseDice.addEventListener('click', function () {
    rollChoice('token_base', bases);
  });
  palettes.forEach(function ({ field, trigger, dropdown, dice, choices }) {
    Dropdown.bind(trigger, dropdown, {
      onOpen: function () {
        (dropdown.querySelector('.is-selected') || dropdown.firstElementChild)?.focus();
      }
    });
    dropdown.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        trigger.focus();
        return;
      }
      const option = event.target;
      const next = {
        ArrowUp: option.previousElementSibling,
        ArrowDown: option.nextElementSibling,
        Home: dropdown.firstElementChild,
        End: dropdown.lastElementChild
      }[event.key];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });
    dropdown.addEventListener('focusout', function (event) {
      const next = event.relatedTarget;
      if (next && next !== trigger && !dropdown.contains(next)) Dropdown.close(dropdown);
    });
    dice.addEventListener('click', function () { rollChoice(field, choices); });
  });
  save.addEventListener('click', function () {
    try {
      const filename = bindings.filename();
      preview.toBlob(function (blob) {
        if (!blob) {
          exportError();
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }, 'image/png');
    } catch {
      exportError();
    }
  });

  if (source) {
    const languageObserver = new MutationObserver(syncLanguage);
    languageObserver.observe(editorDocument.documentElement, { attributes: true, attributeFilter: ['lang'] });
    editorDocument.addEventListener('portrait:draw', render);
    source.addEventListener('portrait:rendered', render);
    window.addEventListener('pagehide', function (event) {
      if (event.persisted) return;
      languageObserver.disconnect();
      editorDocument.removeEventListener('portrait:draw', render);
      source.removeEventListener('portrait:rendered', render);
    });
  }
  syncLanguage();
  return { init, syncFromState };
})();
