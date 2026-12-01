(function (root) {
  "use strict";

  const MOD_ID = "fantasy_liquid_lab";
  const DB_KEY = "infinite_chef_fantasy_liquid_lab_v2";

  // =====================================================
  // 1. DATABASE DEI METODI
  // =====================================================

  const METHODS = [
    ["cold_infuse", "Infusione fredda", 0, 40],
    ["warm_infuse", "Infusione tiepida", 30, 80],
    ["steam_extract", "Estrazione a vapore fantasy", 60, 120],
    ["crystal_filter", "Filtrazione cristallina", 10, 100],
    ["sonic_mix", "Miscelazione sonica", 20, 140],
    ["solar_infuse", "Infusione solare", 20, 90],
    ["moon_filter", "Filtrazione lunare", 0, 60],
    ["vortex_mix", "Vortice rotante", 20, 160],
    ["glacier_press", "Pressatura glaciale", -20, 30],
    ["arcane_separation", "Separazione arcana", 40, 180],
    ["microbubble", "Microbolle", 10, 100],
    ["color_phase", "Trasformazione cromatica", 20, 120],
    ["crystal_resonance", "Risonanza cristallina", 30, 150],
    ["aurora_cycle", "Ciclo aurorale", -10, 80],
    ["thermal_cycle", "Ciclo termico fantasy", 0, 180],
    ["spiral_flow", "Flusso a spirale", 20, 140],
    ["lunar_pulse", "Impulso lunare", -20, 70],
    ["solar_pulse", "Impulso solare", 30, 160],
    ["mist_condense", "Condensazione della nebbia", 0, 100],
    ["prism_filter", "Filtro prismatico", 10, 110],
    ["echo_mix", "Miscelazione a eco", 20, 120],
    ["starlight_bath", "Bagno di luce stellare", -10, 90],
    ["glow_cascade", "Cascata luminosa", 30, 130],
    ["dream_infuse", "Infusione onirica", 0, 80],
    ["rune_circulation", "Circolazione runica", 20, 150],
    ["magnetic_swirl", "Vortice magnetico fantasy", 10, 140],
    ["crystal_pulse", "Impulso cristallino", -10, 100],
    ["rainbow_filter", "Filtrazione arcobaleno", 0, 120],
    ["mist_rotation", "Rotazione della nebbia", -20, 60],
    ["deep_resonance", "Risonanza profonda", 40, 200]
  ].map(([id, name, min, max]) => ({ id, name, min, max }));

  const TEMPERATURES = Array.from(
    { length: 23 },
    (_, i) => -20 + i * 10
  );

  const COLORS = [
    "#73d7ff", "#9d8bff", "#ff8fc7", "#9be28f",
    "#ffd36e", "#7ee7c4", "#ff9d79", "#b8c5ff",
    "#e7a5ff", "#a9e5e5", "#86aaff", "#f0a6ff"
  ];

  const PREFIXES = [
    "Aurora", "Prisma", "Nebulare", "Cobalto", "Opale",
    "Lunare", "Solare", "Vortice", "Smeraldo", "Ametista",
    "Perla", "Zaffiro", "Cosmico", "Iridescente", "Astrale"
  ];

  const NOUNS = [
    "Essenza", "Sorgente", "Rugiada", "Linfa", "Fluido",
    "Nettare fantastico", "Mistura", "Acqua stellare",
    "Fonte arcana", "Flusso luminoso", "Goccia prismatica"
  ];

  // =====================================================
  // 2. UTILITÀ E IDENTIFICAZIONE DELLE RICETTE
  // =====================================================

  function stableStringify(value) {
    if (value === null || typeof value !== "object") {
      return JSON.stringify(value);
    }

    if (Array.isArray(value)) {
      return "[" + value.map(stableStringify).join(",") + "]";
    }

    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + stableStringify(value[key])
    ).join(",") + "}";
  }

  // Due hash indipendenti concatenati per ridurre le collisioni
  // rispetto a un singolo hash a 32 bit.
  function hashString(text) {
    let a = 0x811c9dc5;
    let b = 0x811c9dc5;

    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
      b = Math.imul(b ^ text.charCodeAt(i), 0x01000193);
      b ^= b >>> 13;
    }

    return (a >>> 0).toString(16).padStart(8, "0") +
      (b >>> 0).toString(16).padStart(8, "0");
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeRecipeKey(ids, temperature, method) {
    return stableStringify({
      ingredients: ids.slice().sort(),
      temperature,
      method
    });
  }

  // =====================================================
  // 3. DATABASE PERSISTENTE
  // =====================================================

  function loadDB() {
    try {
      const raw = root.localStorage?.getItem(DB_KEY);
      if (raw) {
        const db = JSON.parse(raw);
        if (db.version === 2 && db.liquids && db.recipes) {
          return db;
        }
      }
    } catch (error) {
      console.warn("[Liquid Lab] Database non leggibile.", error);
    }

    return { version: 2, liquids: {}, recipes: {} };
  }

  let database = loadDB();
  let savePending = false;

  function saveDB() {
    try {
      if (!root.localStorage) return false;

      root.localStorage.setItem(DB_KEY, JSON.stringify(database));
      savePending = false;
      return true;
    } catch (error) {
      console.warn("[Liquid Lab] Salvataggio non disponibile.", error);
      return false;
    }
  }

  // Evita scritture ripetute durante importazioni o registrazioni multiple.
  function scheduleSave() {
    if (savePending) return;

    savePending = true;

    if (typeof root.queueMicrotask === "function") {
      root.queueMicrotask(saveDB);
    } else {
      saveDB();
    }
  }

  // =====================================================
  // 4. REGISTRO DEGLI INGREDIENTI
  // =====================================================

  let ingredientIndex = new Map();
  let ingredientCacheSource = null;

  function readHostIngredients(api) {
    if (api && typeof api.getIngredients === "function") {
      return api.getIngredients() || [];
    }

    if (api && Array.isArray(api.ingredients)) {
      return api.ingredients;
    }

    if (root.InfiniteChef &&
        Array.isArray(root.InfiniteChef.ingredients)) {
      return root.InfiniteChef.ingredients;
    }

    return [];
  }

  function refreshIngredients(api) {
    const source = readHostIngredients(api);
    const next = new Map();

    for (const item of source) {
      if (!item || typeof item !== "object") continue;

      const id = String(item.id ?? item.key ?? item.name ?? "").trim();
      const name = String(item.name ?? item.label ?? id).trim();

      if (!id || !name || next.has(id)) continue;

      next.set(id, {
        id,
        name,
        type: String(item.type ?? "ingredient"),
        source: String(item.modId ?? item.mod ?? item.source ?? "unknown")
      });
    }

    ingredientIndex = next;
    ingredientCacheSource = source;

    return [...next.values()];
  }

  function getIngredients(api) {
    // Rilegge il registro per intercettare ingredienti di altre mod.
    // Per registri enormi, chiamare refreshIngredients solo agli eventi
    // di caricamento delle mod può essere più efficiente.
    if (!ingredientCacheSource || api?.ingredients !== ingredientCacheSource) {
      return refreshIngredients(api);
    }

    return [...ingredientIndex.values()];
  }

  // =====================================================
  // 5. CREAZIONE DEI LIQUIDI
  // =====================================================

  function validate(ids, temperature, methodId, api) {
    if (!Array.isArray(ids) || ids.length !== 4) {
      throw new Error("Seleziona esattamente quattro ingredienti.");
    }

    ids = ids.map(String);

    if (new Set(ids).size !== 4) {
      throw new Error("Gli ingredienti devono essere diversi.");
    }

    if (!Number.isInteger(temperature) ||
        temperature % 10 !== 0 ||
        temperature < -20 ||
        temperature > 200) {
      throw new Error("Temperatura non valida.");
    }

    const method = METHODS.find(m => m.id === methodId);
    if (!method) throw new Error("Metodo sconosciuto.");

    if (temperature < method.min || temperature > method.max) {
      throw new Error(
        `Il metodo ${method.name} richiede una temperatura ` +
        `tra ${method.min}° e ${method.max}°.`
      );
    }

    const ingredients = getIngredients(api);
    const index = new Map(ingredients.map(i => [i.id, i]));
    const selected = ids.map(id => index.get(id));

    if (selected.some(item => !item)) {
      throw new Error("Un ingrediente non è più disponibile.");
    }

    return { ids, selected, method };
  }

  function createLiquid(ids, temperature, methodId, api) {
    const checked = validate(ids, temperature, methodId, api);

    const key = makeRecipeKey(
      checked.ids,
      temperature,
      methodId
    );

    // La chiave completa distingue esattamente gli input della ricetta.
    const existingId = database.recipes[key];

    if (existingId && database.liquids[existingId]) {
      return {
        liquid: clone(database.liquids[existingId]),
        reused: true
      };
    }

    const hash = hashString(key);
    const id = `${MOD_ID}:liquid_${hash}`;

    // Protezione aggiuntiva contro collisioni di identificatore.
    // La ricetta completa resta conservata nel database.
    let finalId = id;
    let suffix = 1;

    while (
      database.liquids[finalId] &&
      database.liquids[finalId].data.recipeKey !== key
    ) {
      finalId = `${id}_${suffix++}`;
    }

    const prefix = PREFIXES[
      parseInt(hash.slice(0, 6), 16) % PREFIXES.length
    ];

    const noun = NOUNS[
      parseInt(hash.slice(6, 12), 16) % NOUNS.length
    ];

    const color = COLORS[
      parseInt(hash.slice(-4), 16) % COLORS.length
    ];

    const liquid = {
      id: finalId,
      name: `${prefix} ${noun} ${temperature}°`,
      type: "liquid",
      color,
      description:
        `Liquido fantasy non alcolico ottenuto con ` +
        `${checked.method.name} a ${temperature}°.`,
      data: {
        modId: MOD_ID,
        recipeKey: key,
        ingredients: checked.selected.map(i => ({
          id: i.id,
          name: i.name,
          source: i.source
        })),
        temperature,
        method: {
          id: checked.method.id,
          name: checked.method.name
        },
        uniqueHash: hash,
        nonAlcoholic: true
      }
    };

    database.liquids[finalId] = liquid;
    database.recipes[key] = finalId;
    scheduleSave();

    // Registrazione nel gioco: adattare al vero formato dell'API.
    if (api && typeof api.registerLiquid === "function") {
      api.registerLiquid(clone(liquid));
    } else if (root.InfiniteChef &&
               typeof root.InfiniteChef.registerIngredient === "function") {
      root.InfiniteChef.registerIngredient(clone(liquid));
    }

    return { liquid: clone(liquid), reused: false };
  }

  // =====================================================
  // 6. ARCHIVIO, IMPORTAZIONE ED ESPORTAZIONE
  // =====================================================

  function listSavedLiquids() {
    return Object.values(database.liquids).map(clone);
  }

  function exportDB() {
    return JSON.stringify(database, null, 2);
  }

  function importDB(json, api) {
    const incoming = JSON.parse(json);

    if (!incoming || !incoming.liquids || !incoming.recipes) {
      throw new Error("File database non valido.");
    }

    for (const liquid of Object.values(incoming.liquids)) {
      if (liquid?.type !== "liquid" ||
          !liquid.data?.recipeKey ||
          !liquid.id) continue;

      database.liquids[liquid.id] = liquid;
      database.recipes[liquid.data.recipeKey] = liquid.id;

      if (api?.registerLiquid) {
        api.registerLiquid(clone(liquid));
      }
    }

    scheduleSave();
    return listSavedLiquids();
  }

  // =====================================================
  // 7. PANNELLO GRAFICO
  // =====================================================

  function mountPanel(container, api) {
    if (!root.document) {
      throw new Error("Il pannello richiede un ambiente browser.");
    }

    const doc = root.document;

    if (typeof container === "string") {
      container = doc.querySelector(container);
    }

    if (!container) {
      container = doc.createElement("div");
      container.id = "fantasy-liquid-lab-root";
      doc.body.appendChild(container);
    }

    container.replaceChildren();

    const style = doc.createElement("style");
    style.textContent = `
      .fll-panel {
        font-family: system-ui, sans-serif;
        max-width: 760px;
        margin: 16px auto;
        padding: 18px;
        border: 1px solid #7776;
        border-radius: 14px;
        background: var(--fll-bg, #171923);
        color: var(--fll-fg, #f3f4f6);
      }
      .fll-panel h2 { margin-top: 0; }
      .fll-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .fll-panel label {
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 14px;
      }
      .fll-panel select, .fll-panel button,
      .fll-panel input {
        box-sizing: border-box;
        width: 100%;
        padding: 10px;
        border: 1px solid #7778;
        border-radius: 8px;
        font: inherit;
      }
      .fll-panel button {
        cursor: pointer;
        margin-top: 10px;
      }
      .fll-primary { font-weight: 700; }
      .fll-status {
        margin: 12px 0;
        padding: 10px;
        border-radius: 8px;
        background: #7772;
        overflow-wrap: anywhere;
      }
      .fll-list { padding-left: 20px; }
      .fll-list li { margin: 8px 0; overflow-wrap: anywhere; }
      .fll-muted { opacity: .75; font-size: 13px; }
      @media (max-width: 520px) {
        .fll-grid { grid-template-columns: 1fr; }
      }
    `;

    const panel = doc.createElement("section");
    panel.className = "fll-panel";

    const heading = doc.createElement("h2");
    heading.textContent = "Laboratorio di liquidi fantasy";

    const intro = doc.createElement("p");
    intro.textContent =
      "Scegli quattro ingredienti, un metodo e una temperatura.";

    const grid = doc.createElement("div");
    grid.className = "fll-grid";

    const status = doc.createElement("div");
    status.className = "fll-status";
    status.setAttribute("role", "status");
    status.textContent = "Caricamento ingredienti…";

    const methodSelect = doc.createElement("select");
    const tempSelect = doc.createElement("select");
    const ingredientSelects = [];

    function makeLabel(text, control) {
      const label = doc.createElement("label");
      label.append(doc.createTextNode(text), control);
      return label;
    }

    function fillSelect(select, items, getValue, getLabel, placeholder) {
      select.replaceChildren();

      const first = doc.createElement("option");
      first.value = "";
      first.textContent = placeholder;
      select.appendChild(first);

      for (const item of items) {
        const option = doc.createElement("option");
        option.value = getValue(item);
        option.textContent = getLabel(item);
        select.appendChild(option);
      }
    }

    for (let i = 0; i < 4; i++) {
      const select = doc.createElement("select");
      select.setAttribute("aria-label", `Ingrediente ${i + 1}`);
      ingredientSelects.push(select);
      grid.appendChild(makeLabel(`Ingrediente ${i + 1}`, select));
    }

    fillSelect(
      methodSelect,
      METHODS,
      m => m.id,
      m => `${m.name} (${m.min}°–${m.max}°)`,
      "Seleziona metodo"
    );

    fillSelect(
      tempSelect,
      TEMPERATURES,
      t => String(t),
      t => `${t}°`,
      "Seleziona temperatura"
    );

    grid.appendChild(makeLabel("Metodo", methodSelect));
    grid.appendChild(makeLabel("Temperatura", tempSelect));

    const createButton = doc.createElement("button");
    createButton.type = "button";
    createButton.className = "fll-primary";
    createButton.textContent = "Crea liquido";

    const refreshButton = doc.createElement("button");
    refreshButton.type = "button";
    refreshButton.textContent = "Aggiorna ingredienti";

    const exportButton = doc.createElement("button");
    exportButton.type = "button";
    exportButton.textContent = "Esporta database JSON";

    const importInput = doc.createElement("input");
    importInput.type = "file";
    importInput.accept = ".json,application/json";
    importInput.setAttribute("aria-label", "Importa database JSON");

    const archiveHeading = doc.createElement("h3");
    archiveHeading.textContent = "Archivio dei liquidi";

    const archive = doc.createElement("ul");
    archive.className = "fll-list";

    const count = doc.createElement("p");
    count.className = "fll-muted";

    function updateArchive() {
      archive.replaceChildren();

      const liquids = listSavedLiquids();

      count.textContent = `${liquids.length} liquidi salvati`;

      for (const liquid of liquids.slice().reverse()) {
        const li = doc.createElement("li");
        const title = doc.createElement("strong");
        title.textContent = liquid.name;

        const details = doc.createElement("div");
        details.textContent =
          `${liquid.data.method.name} · ` +
          `${liquid.data.temperature}° · ` +
          liquid.data.ingredients.map(i => i.name).join(", ");

        li.append(title, details);
        archive.appendChild(li);
      }
    }

    function updateIngredientOptions() {
      const ingredients = refreshIngredients(api);

      for (const select of ingredientSelects) {
        const previous = select.value;

        fillSelect(
          select,
          ingredients,
          item => item.id,
          item => `${item.name} (${item.source})`,
          "Seleziona ingrediente"
        );

        if (ingredients.some(i => i.id === previous)) {
          select.value = previous;
        }
      }

      status.textContent = ingredients.length
        ? `${ingredients.length} ingredienti disponibili.`
        : "Nessun ingrediente esposto dall'API. " +
          "Collega il registro del gioco per continuare.";
    }

    createButton.addEventListener("click", function () {
      try {
        const ids = ingredientSelects.map(s => s.value);

        if (ids.some(id => !id)) {
          throw new Error("Seleziona tutti e quattro gli ingredienti.");
        }

        if (!methodSelect.value || tempSelect.value === "") {
          throw new Error("Seleziona metodo e temperatura.");
        }

        const result = createLiquid(
          ids,
          Number(tempSelect.value),
          methodSelect.value,
          api
        );

        status.textContent = result.reused
          ? `Ricetta già presente: ${result.liquid.name}`
          : `Creato: ${result.liquid.name}`;

        updateArchive();
      } catch (error) {
        status.textContent = error.message || String(error);
      }
    });

    refreshButton.addEventListener(
      "click",
      updateIngredientOptions
    );

    methodSelect.addEventListener("change", function () {
      const method = METHODS.find(m => m.id === methodSelect.value);
      if (!method) return;

      const validTemps = TEMPERATURES.filter(
        t => t >= method.min && t <= method.max
      );

      const current = Number(tempSelect.value);

      fillSelect(
        tempSelect,
        validTemps,
        t => String(t),
        t => `${t}°`,
        "Seleziona temperatura"
      );

      if (validTemps.includes(current)) {
        tempSelect.value = String(current);
      }
    });

    exportButton.addEventListener("click", function () {
      try {
        const blob = new Blob([exportDB()], {
          type: "application/json"
        });

        const url = URL.createObjectURL(blob);
        const link = doc.createElement("a");
        link.href = url;
        link.download = "fantasy-liquid-lab-db.json";
        link.click();
        URL.revokeObjectURL(url);

        status.textContent = "Esportazione avviata.";
      } catch (error) {
        status.textContent = "Esportazione non riuscita.";
      }
    });

    importInput.addEventListener("change", async function () {
      const file = importInput.files?.[0];
      if (!file) return;

      try {
        importDB(await file.text(), api);
        updateArchive();
        status.textContent = "Database importato.";
      } catch (error) {
        status.textContent = error.message || "Importazione fallita.";
      }

      importInput.value = "";
    });

    panel.append(
      heading,
      intro,
      grid,
      createButton,
      refreshButton,
      status,
      archiveHeading,
      count,
      archive,
      exportButton,
      makeLabel("Importa database JSON", importInput)
    );

    container.append(style, panel);

    updateIngredientOptions();
    updateArchive();

    return {
      element: panel,
      refresh: updateIngredientOptions,
      updateArchive
    };
  }

  // =====================================================
  // 8. REGISTRAZIONE E API PUBBLICA
  // =====================================================

  function register(api) {
    if (!api) {
      throw new Error("API di Infinite Chef mancante.");
    }

    const tool = {
      id: `${MOD_ID}:create_liquid`,
      name: "Laboratorio di liquidi fantasy",
      description: "Crea un liquido fantasy con quattro ingredienti.",
      methods: METHODS,
      temperatures: TEMPERATURES,

      run: options => createLiquid(
        options.ingredients,
        Number(options.temperature),
        String(options.method),
        api
      )
    };

    if (typeof api.registerTool === "function") {
      api.registerTool(tool);
    }

    if (typeof api.onIngredientsChanged === "function") {
      api.onIngredientsChanged(() => refreshIngredients(api));
    }

    return tool;
  }

  const API = {
    id: MOD_ID,
    version: "2.0.0",
    methods: METHODS,
    temperatures: TEMPERATURES,
    register,
    mountPanel,
    refreshIngredients,
    getIngredients,
    createLiquid,
    listSavedLiquids,
    exportDB,
    importDB,
    saveDB
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  }

  root.FantasyLiquidLab = API;

})(typeof globalThis !== "undefined" ? globalThis : this);
