
(function (root) {
  "use strict";

  const MOD = "fantasy_liquid_lab";
  const VERSION = 3;
  const DB_KEY = "infinite_chef_fll_v3";
  const PANEL_ID = "fll-integrated-panel";

  // -----------------------------------------------------
  // METODI: [id, nome, temperatura minima, massima]
  // -----------------------------------------------------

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
    { length: 23 }, (_, i) => -20 + i * 10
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

  // -----------------------------------------------------
  // UTILITÀ
  // -----------------------------------------------------

  const clone = value => JSON.parse(JSON.stringify(value));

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

  // Due hash a 32 bit. La chiave integrale viene comunque
  // conservata e controllata per gestire eventuali collisioni.
  function hashString(text) {
    let a = 0x811c9dc5;
    let b = 0x811c9dc5;

    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x01000193);
      b ^= b >>> 13;
    }

    return (a >>> 0).toString(16).padStart(8, "0") +
      (b >>> 0).toString(16).padStart(8, "0");
  }

  function recipeKey(ids, temperature, method) {
    return stableStringify({
      ingredients: [...ids].sort(),
      temperature,
      method
    });
  }

  // -----------------------------------------------------
  // DATABASE
  // -----------------------------------------------------

  function loadDB() {
    try {
      const raw = root.localStorage?.getItem(DB_KEY);
      if (raw) {
        const db = JSON.parse(raw);
        if (db.version === VERSION &&
            db.liquids && db.recipes) return db;
      }
    } catch (error) {
      console.warn("[FLL] Lettura DB non riuscita:", error);
    }

    return {
      version: VERSION,
      liquids: {},
      recipes: {}
    };
  }

  let db = loadDB();
  let saveTimer = null;

  function saveDB() {
    try {
      if (!root.localStorage) return false;

      root.localStorage.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (error) {
      console.warn("[FLL] Salvataggio DB non riuscito:", error);
      return false;
    }
  }

  function scheduleSave() {
    if (saveTimer !== null) root.clearTimeout(saveTimer);

    saveTimer = root.setTimeout(() => {
      saveTimer = null;
      saveDB();
    }, 200);
  }

  // -----------------------------------------------------
  // ADATTATORE PER IL REGISTRO DEL GIOCO
  // -----------------------------------------------------

  let hostAPI = null;
  let ingredientMap = new Map();
  let ingredientList = [];
  let ingredientsDirty = true;

  function readHostIngredients() {
    if (hostAPI && typeof hostAPI.getIngredients === "function") {
      return hostAPI.getIngredients() || [];
    }

    if (hostAPI && Array.isArray(hostAPI.ingredients)) {
      return hostAPI.ingredients;
    }

    if (root.InfiniteChef &&
        Array.isArray(root.InfiniteChef.ingredients)) {
      return root.InfiniteChef.ingredients;
    }

    return [];
  }

  function refreshIngredients() {
    const nextMap = new Map();

    for (const raw of readHostIngredients()) {
      if (!raw || typeof raw !== "object") continue;

      const id = String(raw.id ?? raw.key ?? raw.name ?? "").trim();
      const name = String(raw.name ?? raw.label ?? id).trim();

      if (!id || !name || nextMap.has(id)) continue;

      nextMap.set(id, {
        id,
        name,
        type: String(raw.type ?? "ingredient"),
        source: String(raw.modId ?? raw.mod ?? raw.source ?? "unknown")
      });
    }

    ingredientMap = nextMap;
    ingredientList = [...nextMap.values()];
    ingredientsDirty = false;

    return ingredientList;
  }

  function getIngredients() {
    return ingredientsDirty
      ? refreshIngredients()
      : ingredientList.slice();
  }

  // Chiamare questa funzione quando altre mod aggiungono ingredienti.
  function invalidateIngredients() {
    ingredientsDirty = true;
  }

  // -----------------------------------------------------
  // VALIDAZIONE E CREAZIONE
  // -----------------------------------------------------

  function validate(ids, temperature, methodId) {
    if (!Array.isArray(ids) || ids.length !== 4) {
      throw Error("Seleziona esattamente quattro ingredienti.");
    }

    ids = ids.map(String);

    if (new Set(ids).size !== 4) {
      throw Error("Scegli quattro ingredienti distinti.");
    }

    if (!Number.isInteger(temperature) ||
        temperature % 10 !== 0 ||
        temperature < -20 || temperature > 200) {
      throw Error("Temperatura non valida: usa multipli di 10.");
    }

    const method = METHODS.find(m => m.id === methodId);
    if (!method) throw Error("Metodo sconosciuto.");

    if (temperature < method.min || temperature > method.max) {
      throw Error(
        `${method.name}: temperatura consentita ` +
        `${method.min}°–${method.max}°.`
      );
    }

    if (ingredientsDirty) refreshIngredients();

    const ingredients = ids.map(id => ingredientMap.get(id));
    if (ingredients.some(item => !item)) {
      throw Error(
        "Ingrediente non trovato nel registro delle mod. " +
        "Aggiorna l'elenco e riprova."
      );
    }

    return { ids, ingredients, method };
  }

  function createLiquid(ids, temperature, methodId) {
    const checked = validate(ids, temperature, methodId);
    const key = recipeKey(ids, temperature, methodId);

    // Deduplicazione tramite chiave completa.
    const existingId = db.recipes[key];

    if (existingId && db.liquids[existingId]) {
      return {
        liquid: clone(db.liquids[existingId]),
        reused: true
      };
    }

    const hash = hashString(key);
    const baseId = `${MOD}:liquid_${hash}`;
    let id = baseId;
    let suffix = 1;

    while (db.liquids[id] &&
           db.liquids[id].data.recipeKey !== key) {
      id = `${baseId}_${suffix++}`;
    }

    const n1 = parseInt(hash.slice(0, 6), 16);
    const n2 = parseInt(hash.slice(6, 12), 16);

    const liquid = {
      id,
      name:
        `${PREFIXES[n1 % PREFIXES.length]} ` +
        `${NOUNS[n2 % NOUNS.length]} ${temperature}°`,
      type: "liquid",
      color: COLORS[n2 % COLORS.length],
      description:
        `Liquido fantasy non alcolico ottenuto con ` +
        `${checked.method.name} a ${temperature}°.`,
      data: {
        modId: MOD,
        recipeKey: key,
        ingredients: checked.ingredients.map(i => ({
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

    db.liquids[id] = liquid;
    db.recipes[key] = id;
    scheduleSave();

    // Collegamento al registro reale, se l'API lo supporta.
    try {
      if (hostAPI && typeof hostAPI.registerLiquid === "function") {
        hostAPI.registerLiquid(clone(liquid));
      } else if (root.InfiniteChef &&
                 typeof root.InfiniteChef.registerIngredient === "function") {
        root.InfiniteChef.registerIngredient(clone(liquid));
      }
    } catch (error) {
      console.warn("[FLL] Registrazione nel gioco fallita:", error);
    }

    return { liquid: clone(liquid), reused: false };
  }

  // -----------------------------------------------------
  // ARCHIVIO E TRASFERIMENTO
  // -----------------------------------------------------

  function listSavedLiquids() {
    return Object.values(db.liquids).map(clone);
  }

  function exportDB() {
    return JSON.stringify(db, null, 2);
  }

  function importDB(json) {
    const incoming = JSON.parse(json);

    if (!incoming || !incoming.liquids ||
        typeof incoming.liquids !== "object") {
      throw Error("Database JSON non valido.");
    }

    let imported = 0;

    for (const liquid of Object.values(incoming.liquids)) {
      if (!liquid || liquid.type !== "liquid" ||
          !liquid.data?.recipeKey || !liquid.id) continue;

      db.liquids[liquid.id] = liquid;
      db.recipes[liquid.data.recipeKey] = liquid.id;
      imported++;

      try {
        if (hostAPI?.registerLiquid) {
          hostAPI.registerLiquid(clone(liquid));
        }
      } catch (error) {
        console.warn("[FLL] Registrazione importata fallita:", error);
      }
    }

    scheduleSave();
    return imported;
  }

  // -----------------------------------------------------
  // PANNELLO INTEGRATO: HTML CREATO DALLO STESSO JS
  // -----------------------------------------------------

  function mountPanel(target) {
    if (!root.document) {
      throw Error("Il pannello richiede un ambiente browser.");
    }

    const doc = root.document;
    let container = typeof target === "string"
      ? doc.querySelector(target)
      : target;

    if (!container) {
      container = doc.createElement("div");
      container.id = PANEL_ID;
      (doc.body || doc.documentElement).appendChild(container);
    }

    container.replaceChildren();

    const style = doc.createElement("style");
    style.textContent = `
      #${PANEL_ID} .fll {
        font: 14px/1.45 system-ui, sans-serif;
        max-width: 820px; margin: 16px auto; padding: 18px;
        border: 1px solid #8886; border-radius: 14px;
        background: var(--fll-bg, #191c26);
        color: var(--fll-fg, #f3f4f6);
      }
      #${PANEL_ID} .fll * { box-sizing: border-box; }
      #${PANEL_ID} .fll-grid {
        display: grid; grid-template-columns: repeat(2,minmax(0,1fr));
        gap: 12px;
      }
      #${PANEL_ID} .fll label {
        display: flex; flex-direction: column; gap: 5px;
      }
      #${PANEL_ID} .fll input,
      #${PANEL_ID} .fll select,
      #${PANEL_ID} .fll button {
        width: 100%; padding: 10px; border-radius: 8px;
        border: 1px solid #8888; font: inherit;
      }
      #${PANEL_ID} .fll button { cursor: pointer; margin-top: 8px; }
      #${PANEL_ID} .fll .fll-status {
        margin: 12px 0; padding: 10px;
        background: #8882; border-radius: 8px; overflow-wrap: anywhere;
      }
      #${PANEL_ID} .fll .fll-item {
        padding: 10px 0; border-bottom: 1px solid #8884;
        overflow-wrap: anywhere;
      }
      #${PANEL_ID} .fll .fll-small { opacity: .75; font-size: 12px; }
      @media(max-width:520px) {
        #${PANEL_ID} .fll-grid { grid-template-columns: 1fr; }
      }
    `;

    const panel = doc.createElement("section");
    panel.className = "fll";

    const title = doc.createElement("h2");
    title.textContent = "Laboratorio di liquidi fantasy";

    const intro = doc.createElement("p");
    intro.textContent =
      "Scegli quattro ingredienti, un metodo e una temperatura.";

    const grid = doc.createElement("div");
    grid.className = "fll-grid";

    const selects = [];

    function label(text, control) {
      const el = doc.createElement("label");
      el.append(doc.createTextNode(text), control);
      return el;
    }

    function fillSelect(select, items, value, text, placeholder) {
      const previous = select.value;
      select.replaceChildren();

      const first = doc.createElement("option");
      first.value = "";
      first.textContent = placeholder;
      select.appendChild(first);

      for (const item of items) {
        const option = doc.createElement("option");
        option.value = value(item);
        option.textContent = text(item);
        select.appendChild(option);
      }

      if ([...select.options].some(o => o.value === previous)) {
        select.value = previous;
      }
    }

    for (let i = 0; i < 4; i++) {
      const select = doc.createElement("select");
      select.setAttribute("aria-label", `Ingrediente ${i + 1}`);
      selects.push(select);
      grid.appendChild(label(`Ingrediente ${i + 1}`, select));
    }

    const methodSelect = doc.createElement("select");
    fillSelect(
      methodSelect, METHODS,
      m => m.id,
      m => `${m.name} (${m.min}°–${m.max}°)`,
      "Scegli metodo"
    );

    const temperatureSelect = doc.createElement("select");
    fillSelect(
      temperatureSelect, TEMPERATURES,
      t => String(t), t => `${t}°`,
      "Scegli temperatura"
    );

    grid.append(
      label("Metodo di lavorazione", methodSelect),
      label("Temperatura", temperatureSelect)
    );

    const createButton = doc.createElement("button");
    createButton.textContent = "Crea liquido";

    const refreshButton = doc.createElement("button");
    refreshButton.textContent = "Aggiorna ingredienti";

    const exportButton = doc.createElement("button");
    exportButton.textContent = "Esporta database JSON";

    const importInput = doc.createElement("input");
    importInput.type = "file";
    importInput.accept = ".json,application/json";

    const search = doc.createElement("input");
    search.type = "search";
    search.placeholder = "Cerca un liquido salvato…";

    const status = doc.createElement("div");
    status.className = "fll-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    const archiveTitle = doc.createElement("h3");
    archiveTitle.textContent = "Archivio";

    const count = doc.createElement("p");
    count.className = "fll-small";

    const archive = doc.createElement("div");

    function refreshIngredientMenus() {
      invalidateIngredients();
      const ingredients = refreshIngredients();

      for (const select of selects) {
        fillSelect(
          select, ingredients,
          i => i.id,
          i => `${i.name} (${i.source})`,
          "Scegli ingrediente"
        );
      }

      status.textContent = ingredients.length
        ? `${ingredients.length} ingredienti disponibili.`
        : "Il gioco non espone ancora il registro degli ingredienti. " +
          "Collega l'adattatore API.";
    }

    function renderArchive() {
      archive.replaceChildren();

      const query = search.value.trim().toLocaleLowerCase();
      const liquids = listSavedLiquids().reverse().filter(liquid => {
        const text = [
          liquid.name,
          liquid.data.method.name,
          ...liquid.data.ingredients.map(i => i.name)
        ].join(" ").toLocaleLowerCase();

        return text.includes(query);
      });

      count.textContent =
        `${liquids.length} risultati · ${Object.keys(db.liquids).length} liquidi salvati`;

      for (const liquid of liquids) {
        const item = doc.createElement("article");
        item.className = "fll-item";

        const heading = doc.createElement("strong");
        heading.textContent = liquid.name;

        const detail = doc.createElement("p");
        detail.textContent =
          `${liquid.data.method.name} · ${liquid.data.temperature}°`;

        const ingredients = doc.createElement("p");
        ingredients.className = "fll-small";
        ingredients.textContent = liquid.data.ingredients
          .map(i => i.name).join(" + ");

        const copyButton = doc.createElement("button");
        copyButton.textContent = "Copia ID";

        copyButton.addEventListener("click", async () => {
          try {
            await root.navigator.clipboard.writeText(liquid.id);
            status.textContent = `ID copiato: ${liquid.id}`;
          } catch (_) {
            status.textContent = `ID: ${liquid.id}`;
          }
        });

        item.append(heading, detail, ingredients, copyButton);
        archive.appendChild(item);
      }
    }

    methodSelect.addEventListener("change", () => {
      const method = METHODS.find(m => m.id === methodSelect.value);

      const valid = method
        ? TEMPERATURES.filter(t => t >= method.min && t <= method.max)
        : TEMPERATURES;

      fillSelect(
        temperatureSelect, valid,
        t => String(t), t => `${t}°`,
        "Scegli temperatura"
      );
    });

    createButton.addEventListener("click", () => {
      try {
        const result = createLiquid(
          selects.map(s => s.value),
          Number(temperatureSelect.value),
          methodSelect.value
        );

        status.textContent = result.reused
          ? `Ricetta già salvata: ${result.liquid.name}`
          : `Creato: ${result.liquid.name}`;

        renderArchive();
      } catch (error) {
        status.textContent = error.message || String(error);
      }
    });

    refreshButton.addEventListener("click", refreshIngredientMenus);
    search.addEventListener("input", renderArchive);

    exportButton.addEventListener("click", () => {
      try {
        const blob = new Blob([exportDB()], {
          type: "application/json"
        });

        const url = root.URL.createObjectURL(blob);
        const link = doc.createElement("a");
        link.href = url;
        link.download = "fantasy-liquid-lab-db.json";
        link.click();

        root.setTimeout(() => root.URL.revokeObjectURL(url), 1000);
        status.textContent = "Esportazione avviata.";
      } catch (error) {
        status.textContent = "Esportazione non riuscita.";
      }
    });

    importInput.addEventListener("change", async () => {
      const file = importInput.files && importInput.files[0];
      if (!file) return;

      try {
        const imported = importDB(await file.text());
        renderArchive();
        status.textContent = `Importazione completata: ${imported} liquidi.`;
      } catch (error) {
        status.textContent = error.message || "Importazione fallita.";
      }

      importInput.value = "";
    });

    panel.append(
      title, intro, grid, createButton, refreshButton,
      status, archiveTitle, search, count, archive,
      exportButton,
      label("Importa database JSON", importInput)
    );

    container.append(style, panel);

    refreshIngredientMenus();
    renderArchive();

    return {
      element: panel,
      refresh: refreshIngredientMenus,
      renderArchive
    };
  }

  // -----------------------------------------------------
  // REGISTRAZIONE NEL GIOCO
  // -----------------------------------------------------

  function register(api) {
    if (!api) throw Error("API del gioco mancante.");

    hostAPI = api;
    invalidateIngredients();

    const tool = {
      id: `${MOD}:create_liquid`,
      name: "Laboratorio di liquidi fantasy",
      description: "Crea liquidi fantasy usando quattro ingredienti.",
      methods: METHODS,
      temperatures: TEMPERATURES,

      run(options) {
        return createLiquid(
          options.ingredients,
          Number(options.temperature),
          String(options.method)
        );
      }
    };

    if (typeof api.registerTool === "function") {
      api.registerTool(tool);
    }

    if (typeof api.onIngredientsChanged === "function") {
      api.onIngredientsChanged(invalidateIngredients);
    }

    return tool;
  }

  // -----------------------------------------------------
  // API PUBBLICA E AVVIO AUTOMATICO DEL PANNELLO
  // -----------------------------------------------------

  const API = {
    id: MOD,
    version: "3.0.0",
    methods: METHODS,
    temperatures: TEMPERATURES,
    register,
    mountPanel,
    refreshIngredients,
    invalidateIngredients,
    getIngredients,
    createLiquid,
    listSavedLiquids,
    exportDB,
    importDB,
    saveDB
  };

  root.FantasyLiquidLab = API;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  }

  function autoMount() {
    if (!root.document || !root.document.body) return;
    if (root.document.getElementById(PANEL_ID)) return;

    // Monta il pannello autonomamente solo se non è già presente.
    // La registrazione nel gioco richiede comunque l'API host.
    mountPanel();
  }

  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", autoMount, {
        once: true
      });
    } else {
      autoMount();
    }
  }

})(typeof globalThis !== "undefined" ? globalThis : this);
