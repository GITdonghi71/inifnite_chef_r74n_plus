
(function (root) {
  "use strict";

  const MOD = "fantasy_liquid_lab";
  const VERSION = 5;
  const DB_KEY = "infinite_chef_fll_v5";
  const PANEL_ID = "fll-v5-panel";
  const BUTTON_ID = "fll-v5-button";
  const STYLE_ID = "fll-v5-style";

  if (!root || !root.document) return;

  const METHODS = [
    ["cold_infuse", "Infusione fredda", 0, 40],
    ["warm_infuse", "Infusione tiepida", 30, 80],
    ["steam_extract", "Estrazione a vapore fantasy", 60, 120],
    ["crystal_filter", "Filtrazione cristallina", 10, 100],
    ["sonic_mix", "Miscelazione sonica", 20, 140],
    ["solar_infuse", "Infusione solare", 20, 90],
    ["lunar_bath", "Bagno lunare", -20, 30],
    ["aether_flux", "Flusso etereo", 30, 160],
    ["magnetic_mix", "Miscelazione magnetica", 0, 120],
    ["pressure_bloom", "Fioritura pressurizzata", 40, 150],
    ["crystal_resonance", "Risonanza cristallina", 10, 110],
    ["thermal_cycle", "Ciclo termico", 20, 180],
    ["vapor_weave", "Intreccio di vapori", 40, 130],
    ["rain_purify", "Purificazione della pioggia", 0, 70],
    ["glacier_melt", "Fusione glaciale", -20, 40],
    ["starlight_charge", "Carica stellare", -10, 80],
    ["root_filter", "Filtrazione botanica", 10, 90],
    ["mineral_bath", "Bagno minerale", 20, 120],
    ["echo_cascade", "Cascata d'eco", 20, 100],
    ["prism_separation", "Separazione prismatica", 0, 100],
    ["cloud_condense", "Condensazione delle nubi", -10, 60],
    ["ember_warm", "Riscaldamento magico", 40, 160],
    ["aqua_resonance", "Risonanza acquatica", 0, 80],
    ["bio_luminescence", "Attivazione bioluminescente", 10, 90],
    ["gravity_settle", "Decantazione gravitazionale", 0, 100],
    ["mana_pulse", "Impulso di mana", 20, 150],
    ["frost_cycle", "Ciclo di brina", -20, 50],
    ["rainbow_filter", "Filtro arcobaleno", 10, 100],
    ["void_purify", "Purificazione del vuoto", -10, 70],
    ["dream_infuse", "Infusione onirica", 0, 60]
  ];

  const COLORS = [
    "#78d9ff", "#a9f0cf", "#d4b0ff", "#ffda8a",
    "#ffa8c6", "#9eb5ff", "#c5e99b", "#ffb98a",
    "#83e6dc", "#e7b5f5", "#f4e8a4", "#b8c8d8"
  ];

  let mounted = false;
  let noticeTimer = null;

  // ---------------- DATABASE ----------------

  function loadDB() {
    try {
      const data = JSON.parse(root.localStorage.getItem(DB_KEY) || "{}");

      return {
        version: VERSION,
        recipes: Array.isArray(data.recipes) ? data.recipes : []
      };
    } catch (error) {
      console.warn("[FLL] Lettura archivio fallita:", error);
      return { version: VERSION, recipes: [] };
    }
  }

  function saveDB(db) {
    try {
      root.localStorage.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (error) {
      console.error("[FLL] Salvataggio fallito:", error);
      showNotice("Impossibile salvare. Controlla lo spazio disponibile.");
      return false;
    }
  }

  function hash(text) {
    let a = 0x811c9dc5;
    let b = 0x9e3779b9;

    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
      b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b);
    }

    return (a >>> 0).toString(16).padStart(8, "0") +
      (b >>> 0).toString(16).padStart(8, "0");
  }

  function recipeID(ingredients, method, temperature) {
    const normalized = ingredients.map(function (item) {
      return item.trim().toLowerCase();
    }).sort();

    return hash(JSON.stringify({
      ingredients: normalized,
      method: method,
      temperature: temperature
    }));
  }

  // ---------------- INGREDIENTI ----------------

  function readIngredients() {
    const names = new Set();

    function add(item) {
      if (typeof item === "string" && item.trim()) {
        names.add(item.trim());
      } else if (item && typeof item === "object") {
        const name = item.name || item.title || item.id;
        if (typeof name === "string" && name.trim()) {
          names.add(name.trim());
        }
      }
    }

    function inspect(source) {
      if (!source) return;

      if (Array.isArray(source)) {
        source.forEach(add);
      } else if (source instanceof Map) {
        source.forEach(function (value, key) {
          add(value);
          add(key);
        });
      } else if (typeof source === "object") {
        Object.keys(source).forEach(function (key) {
          add(source[key]);
        });
      }
    }

    try {
      inspect(root.ingredients);
      inspect(root.ingredientList);
      inspect(root.InfiniteChef && root.InfiniteChef.ingredients);
      inspect(root.api && root.api.ingredients);
    } catch (error) {
      console.warn("[FLL] Lettura ingredienti non riuscita:", error);
    }

    return Array.from(names).sort(function (a, b) {
      return a.localeCompare(b);
    });
  }

  // ---------------- INTERFACCIA ----------------

  function node(tag, attrs, text) {
    const element = root.document.createElement(tag);

    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "className") {
        element.className = attrs[key];
      } else if (key === "value") {
        element.value = attrs[key];
      } else {
        element.setAttribute(key, attrs[key]);
      }
    });

    if (text !== undefined) element.textContent = text;
    return element;
  }

  function showNotice(message) {
    const box = root.document.getElementById("fll-v5-notice");

    if (box) {
      box.textContent = message;
      box.hidden = false;
    }

    if (noticeTimer) root.clearTimeout(noticeTimer);

    noticeTimer = root.setTimeout(function () {
      const current = root.document.getElementById("fll-v5-notice");
      if (current) current.hidden = true;
    }, 3500);
  }

  function addStyles() {
    if (root.document.getElementById(STYLE_ID)) return;

    const style = node("style", { id: STYLE_ID });

    style.textContent = `
      #${BUTTON_ID} {
        position: fixed !important;
        right: 12px !important;
        bottom: 18px !important;
        z-index: 2147483647 !important;
        border: 2px solid #78d9ff !important;
        border-radius: 999px !important;
        padding: 12px 16px !important;
        background: #d7edff !important;
        color: #10233d !important;
        font: 700 14px system-ui,sans-serif !important;
        box-shadow: 0 3px 14px #0005 !important;
      }

      #${PANEL_ID} {
        position: fixed !important;
        inset: 3vh 3vw !important;
        z-index: 2147483646 !important;
        box-sizing: border-box !important;
        overflow: auto !important;
        padding: 16px !important;
        border: 2px solid #78d9ff !important;
        border-radius: 16px !important;
        background: #f5f9ff !important;
        color: #17283b !important;
        font: 14px/1.45 system-ui,sans-serif !important;
        box-shadow: 0 8px 36px #0007 !important;
      }

      #${PANEL_ID} * { box-sizing: border-box; }

      #${PANEL_ID} .fll-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        margin: 10px 0;
      }

      #${PANEL_ID} .fll-grid {
        display: grid;
        grid-template-columns: repeat(2,minmax(0,1fr));
        gap: 10px;
      }

      #${PANEL_ID} label {
        display: block;
        margin: 8px 0;
        font-weight: 650;
      }

      #${PANEL_ID} input,
      #${PANEL_ID} select {
        display: block;
        width: 100%;
        min-width: 0;
        padding: 10px;
        border: 1px solid #9aafc4;
        border-radius: 8px;
        background: white;
        color: #17283b;
        font: inherit;
      }

      #${PANEL_ID} button {
        padding: 9px 12px;
        border: 1px solid #8ca5bd;
        border-radius: 9px;
        background: #e4effa;
        color: #17283b;
        font: inherit;
      }

      #${PANEL_ID} .fll-primary {
        background: #215da8;
        color: white;
        font-weight: 700;
      }

      #${PANEL_ID} .fll-card {
        border: 1px solid #cfdae6;
        border-radius: 10px;
        padding: 10px;
        margin: 8px 0;
        overflow-wrap: anywhere;
      }

      #${PANEL_ID} .fll-muted {
        color: #53677d;
        font-size: 12px;
      }

      #${PANEL_ID} #fll-v5-notice {
        padding: 9px;
        margin: 8px 0;
        border-radius: 8px;
        background: #e1f4e8;
      }

      #${PANEL_ID} #fll-v5-notice[hidden] {
        display: none;
      }

      @media(max-width:520px) {
        #${PANEL_ID} {
          inset: 2vh 2vw !important;
          padding: 12px !important;
        }

        #${PANEL_ID} .fll-grid {
          grid-template-columns: 1fr;
        }
      }
    `;

    root.document.head.appendChild(style);
  }

  // ---------------- ARCHIVIO ----------------

  function renderArchive(archive, query) {
    archive.replaceChildren();

    const recipes = loadDB().recipes.filter(function (recipe) {
      return JSON.stringify(recipe).toLowerCase().includes(query.toLowerCase());
    });

    if (!recipes.length) {
      archive.appendChild(node(
        "p",
        { className: "fll-muted" },
        "Nessuna ricetta trovata."
      ));
      return;
    }

    recipes.slice().reverse().forEach(function (recipe) {
      const card = node("article", { className: "fll-card" });
      const heading = node("strong", {}, recipe.name);
      const ingredients = node("p", {}, recipe.ingredients.join(" + "));
      const details = node(
        "p",
        { className: "fll-muted" },
        recipe.methodName + " · " + recipe.temperature + " °C"
      );

      const idText = node(
        "p",
        { className: "fll-muted" },
        "ID: " + recipe.id
      );

      const actions = node("div", { className: "fll-row" });

      const copy = node("button", {}, "Copia JSON");
      copy.addEventListener("click", async function () {
        try {
          if (!root.navigator.clipboard) throw new Error("Clipboard non disponibile");

          await root.navigator.clipboard.writeText(JSON.stringify(recipe, null, 2));
          showNotice("Ricetta copiata.");
        } catch (error) {
          showNotice("Copia non disponibile su questo browser.");
        }
      });

      const remove = node("button", {}, "Elimina");
      remove.addEventListener("click", function () {
        if (!root.confirm("Eliminare questa ricetta?")) return;

        const db = loadDB();
        db.recipes = db.recipes.filter(function (item) {
          return item.id !== recipe.id;
        });

        if (saveDB(db)) {
          renderArchive(archive, query);
          showNotice("Ricetta eliminata.");
        }
      });

      actions.append(copy, remove);
      card.append(heading, ingredients, details, idText, actions);
      archive.appendChild(card);
    });
  }

  // ---------------- PANNELLO ----------------

  function mountPanel() {
    let panel = root.document.getElementById(PANEL_ID);

    if (panel) {
      panel.hidden = false;
      panel.style.display = "block";
      return panel;
    }

    addStyles();

    panel = node("section", {
      id: PANEL_ID,
      role: "dialog",
      "aria-label": "Laboratorio di liquidi fantasy"
    });

    const header = node("div", { className: "fll-row" });
    const title = node("h2", {}, "🧪 Laboratorio Fantasy");
    title.style.flex = "1";

    const close = node("button", {}, "Chiudi ✕");
    close.addEventListener("click", function () {
      panel.hidden = true;
      panel.style.display = "none";
    });

    header.append(title, close);
    panel.appendChild(header);

    panel.appendChild(node(
      "p",
      { className: "fll-muted" },
      "Crea liquidi fantasy non alcolici usando quattro ingredienti."
    ));

    panel.appendChild(node("div", { id: "fll-v5-notice", hidden: "" }));

    const datalist = node("datalist", { id: "fll-v5-ingredient-list" });

    readIngredients().forEach(function (name) {
      datalist.appendChild(node("option", { value: name }));
    });

    panel.appendChild(datalist);

    panel.appendChild(node("h3", {}, "Ingredienti"));

    const grid = node("div", { className: "fll-grid" });
    const inputs = [];

    for (let i = 0; i < 4; i++) {
      const label = node("label", {}, "Ingrediente " + (i + 1));
      const input = node("input", {
        type: "text",
        list: "fll-v5-ingredient-list",
        placeholder: "Nome ingrediente",
        autocomplete: "off"
      });

      label.appendChild(input);
      grid.appendChild(label);
      inputs.push(input);
    }

    panel.appendChild(grid);

    const methodLabel = node("label", {}, "Metodo");
    const methodSelect = node("select", {});

    METHODS.forEach(function (method) {
      methodSelect.appendChild(node(
        "option",
        { value: method[0] },
        method[1] + " (" + method[2] + "–" + method[3] + " °C)"
      ));
    });

    methodLabel.appendChild(methodSelect);
    panel.appendChild(methodLabel);

    const tempLabel = node("label", {}, "Temperatura (°C)");
    const tempInput = node("input", {
      type: "number",
      value: "20",
      min: "-20",
      max: "200",
      step: "10"
    });

    tempLabel.appendChild(tempInput);
    panel.appendChild(tempLabel);

    const controls = node("div", { className: "fll-row" });
    const create = node("button", { class: "fll-primary" }, "Crea liquido");
    const refresh = node("button", {}, "Aggiorna ingredienti");
    const exportButton = node("button", {}, "Esporta JSON");
    const importButton = node("button", {}, "Importa JSON");
    const file = node("input", { type: "file", accept: ".json,application/json" });
    file.hidden = true;

    controls.append(create, refresh, exportButton, importButton, file);
    panel.appendChild(controls);

    panel.appendChild(node("hr", {}));
    panel.appendChild(node("h3", {}, "Archivio"));

    const search = node("input", {
      type: "search",
      placeholder: "Cerca ricette..."
    });

    const archive = node("div", {});
    panel.append(search, archive);

    panel.appendChild(node(
      "p",
      { className: "fll-muted" },
      "Archivio locale del browser · Versione " + VERSION
    ));

    root.document.body.appendChild(panel);

    function refreshIngredients() {
      datalist.replaceChildren();

      readIngredients().forEach(function (name) {
        datalist.appendChild(node("option", { value: name }));
      });

      showNotice("Elenco ingredienti aggiornato. Puoi anche scrivere i nomi manualmente.");
    }

    function updateArchive() {
      renderArchive(archive, search.value);
    }

    create.addEventListener("click", function () {
      const ingredients = inputs.map(function (input) {
        return input.value.trim();
      });

      if (ingredients.some(function (item) { return !item; })) {
        showNotice("Compila tutti e quattro i campi.");
        return;
      }

      if (new Set(ingredients.map(function (item) {
        return item.toLowerCase();
      })).size !== 4) {
        showNotice("Inserisci quattro ingredienti distinti.");
        return;
      }

      const temperature = Number(tempInput.value);

      if (!Number.isFinite(temperature) ||
          temperature < -20 ||
          temperature > 200 ||
          temperature % 10 !== 0) {
        showNotice("Temperatura non valida: usa valori da -20 a 200, a passi di 10.");
        return;
      }

      const method = METHODS.find(function (item) {
        return item[0] === methodSelect.value;
      });

      if (!method ||
          temperature < method[2] ||
          temperature > method[3]) {
        showNotice("La temperatura è fuori dall'intervallo del metodo scelto.");
        return;
      }

      const id = recipeID(ingredients, method[0], temperature);
      const db = loadDB();

      if (db.recipes.some(function (recipe) {
        return recipe.id === id;
      })) {
        showNotice("Questa ricetta esiste già.");
        return;
      }

      const sorted = ingredients.slice().sort();
      const color = COLORS[parseInt(id.slice(0, 8), 16) % COLORS.length];

      const recipe = {
        id: id,
        mod: MOD,
        version: VERSION,
        name: sorted[0] + " " + sorted[1] + " fantasy",
        type: "liquid",
        ingredients: ingredients,
        method: method[0],
        methodName: method[1],
        temperature: temperature,
        color: color,
        createdAt: new Date().toISOString()
      };

      db.recipes.push(recipe);

      if (saveDB(db)) {
        updateArchive();
        showNotice("Ricetta salvata nell'archivio!");
      }
    });

    refresh.addEventListener("click", refreshIngredients);
    search.addEventListener("input", updateArchive);

    exportButton.addEventListener("click", function () {
      const blob = new Blob(
        [JSON.stringify(loadDB(), null, 2)],
        { type: "application/json" }
      );

      const url = root.URL.createObjectURL(blob);
      const link = node("a", {
        href: url,
        download: "fantasy-liquid-lab-recipes.json"
      });

      root.document.body.appendChild(link);
      link.click();
      link.remove();

      root.setTimeout(function () {
        root.URL.revokeObjectURL(url);
      }, 1000);

      showNotice("Esportazione avviata.");
    });

    importButton.addEventListener("click", function () {
      file.click();
    });

    file.addEventListener("change", async function () {
      const selected = file.files && file.files[0];
      if (!selected) return;

      try {
        const imported = JSON.parse(await selected.text());

        if (!imported || !Array.isArray(imported.recipes)) {
          throw new Error("Formato non valido");
        }

        const db = loadDB();
        const known = new Set(db.recipes.map(function (item) {
          return item.id;
        }));

        let added = 0;

        imported.recipes.forEach(function (recipe) {
          if (!recipe || !Array.isArray(recipe.ingredients) ||
              recipe.ingredients.length !== 4 ||
              typeof recipe.id !== "string" ||
              known.has(recipe.id)) return;

          db.recipes.push(recipe);
          known.add(recipe.id);
          added++;
        });

        if (saveDB(db)) {
          updateArchive();
          showNotice("Importate " + added + " ricette.");
        }
      } catch (error) {
        showNotice("File JSON non valido.");
      }

      file.value = "";
    });

    updateArchive();
    mounted = true;

    return panel;
  }

  // ---------------- PULSANTE DI RISERVA ----------------

  function mountButton() {
    if (root.document.getElementById(BUTTON_ID)) return;

    addStyles();

    const button = node(
      "button",
      { id: BUTTON_ID, type: "button" },
      "🧪 Laboratorio"
    );

    button.addEventListener("click", function () {
      const panel = mountPanel();
      panel.hidden = false;
      panel.style.display = "block";
    });

    root.document.body.appendChild(button);
  }

  // ---------------- REGISTRAZIONE TOOL NATIVO ----------------

  function registerNativeTool() {
    if (typeof addTool !== "function") {
      console.warn(
        "[FLL] addTool non disponibile. Mantengo il pulsante flottante."
      );
      return false;
    }

    try {
      addTool("fantasy_liquid_lab", {
        name: "Laboratorio Fantasy",
        color: "#78d9ff",
        shape: "liquid",
        func: function () {
          const panel = mountPanel();
          panel.hidden = false;
          panel.style.display = "block";
        }
      });

      console.info("[FLL] Registrazione del tool richiesta.");
      return true;
    } catch (error) {
      console.error("[FLL] Registrazione tool fallita:", error);
      return false;
    }
  }

  function start() {
    if (!root.document.body) return;

    addStyles();
    registerNativeTool();
    mountButton();

    console.info("[FLL] Laboratorio avviato. Versione " + VERSION);
  }

  // API pubblica per test e integrazioni future.
  root.FantasyLiquidLab = {
    version: VERSION,

    open: function () {
      const panel = mountPanel();
      panel.hidden = false;
      panel.style.display = "block";
      return panel;
    },

    refresh: function () {
      const list = root.document.getElementById("fll-v5-ingredient-list");
      if (!list) return;

      list.replaceChildren();

      readIngredients().forEach(function (name) {
        list.appendChild(node("option", { value: name }));
      });
    },

    getRecipes: function () {
      return loadDB().recipes;
    },

    methods: METHODS.map(function (method) {
      return {
        id: method[0],
        name: method[1],
        minTemperature: method[2],
        maxTemperature: method[3]
      };
    })
  };

  if (root.document.readyState === "loading") {
    root.document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

})(typeof globalThis !== "undefined" ? globalThis : this);
