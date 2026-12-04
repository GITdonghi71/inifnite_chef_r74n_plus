
(() => {
  "use strict";

  // ============================================================
  // CHEF JUDGE - Infinite Chef R74n
  // Versione 8
  // ============================================================

  if (window.ChefJudge?.version === 8) {
    console.info("[Chef Judge] Versione 8 già caricata.");
    return;
  }

  const VERSION = 8;
  const TOOL_ID = "chef_judge";
  const PANEL_ID = "chef-judge-panel";
  const STYLE_ID = "chef-judge-style";

  const state = {
    history: [],
    lastSnapshot: null,
    registered: false,
    panel: null
  };

  // ------------------------------------------------------------
  // ACCESSO AI DATI DEL GIOCO
  // ------------------------------------------------------------

  function getIngredients() {
    try {
      if (typeof ingredients !== "undefined" && ingredients) {
        return ingredients;
      }
    } catch (e) {}

    return window.ingredients || {};
  }

  function getCurrentView() {
    try {
      if (typeof currentView !== "undefined") {
        return currentView;
      }
    } catch (e) {}

    return window.currentView || "stack";
  }

  function getViewData() {
    try {
      if (typeof viewData !== "undefined" && viewData) {
        return viewData;
      }
    } catch (e) {}

    return window.viewData || {};
  }

  function getPlacedObjects() {
    const views = getViewData();
    const view = getCurrentView();
    const data = views?.[view];

    if (!data || !Array.isArray(data.total)) {
      return [];
    }

    return data.total;
  }

  function getDefinition(id) {
    if (!id) return null;
    return getIngredients()[id] || null;
  }

  function safeNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function cloneData(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (e) {
      return null;
    }
  }

  // ------------------------------------------------------------
  // RICONOSCIMENTO DEI DERIVATI
  // ------------------------------------------------------------

  function getDerivation(id) {
    const definition = getDefinition(id);

    if (!definition) {
      return {
        id,
        known: false,
        type: "unknown",
        parts: []
      };
    }

    // I metadati parts sono la fonte primaria.
    if (Array.isArray(definition.parts)) {
      return {
        id,
        known: true,
        type: "parts",
        parts: definition.parts.map(part => {
          if (typeof part === "string") return part;
          if (part && typeof part.id === "string") return part.id;
          return null;
        }).filter(Boolean)
      };
    }

    // Metadato usato da alcune mod di caramellizzazione.
    if (definition.caramelizedFrom) {
      return {
        id,
        known: true,
        type: "caramelized",
        parts: [definition.caramelizedFrom]
      };
    }

    // Metadati delle salse.
    if (Array.isArray(definition.sauceIngredients)) {
      return {
        id,
        known: true,
        type: "sauce",
        parts: definition.sauceIngredients.filter(
          item => typeof item === "string"
        )
      };
    }

    // Struttura formale degli innesti:
    // innesto_ID1_con_ID2_livLIVELLO
    const match = id.match(
      /^innesto_(.+)_con_(.+)_liv(\d+)$/
    );

    if (match) {
      const first = match[1];
      const second = match[2];
      const level = Number(match[3]);

      const ingredients = getIngredients();

      if (ingredients[first] && ingredients[second]) {
        return {
          id,
          known: true,
          type: "graft",
          level,
          parts: [first, second]
        };
      }
    }

    return {
      id,
      known: true,
      type: "ingredient",
      parts: []
    };
  }

  function expandComponents(id, depth = 0, visited = []) {
    if (!id || depth > 12 || visited.includes(id)) {
      return [];
    }

    const definition = getDefinition(id);
    if (!definition) return [];

    const derivation = getDerivation(id);

    if (!derivation.parts.length) {
      return [id];
    }

    const nextVisited = [...visited, id];
    const result = [];

    for (const part of derivation.parts) {
      if (!getDefinition(part)) continue;

      result.push(
        ...expandComponents(
          part,
          depth + 1,
          nextVisited
        )
      );
    }

    return result;
  }

  // ------------------------------------------------------------
  // FOTOGRAFIA STRUTTURALE DEL PIATTO
  // ------------------------------------------------------------

  function capture() {
    const view = getCurrentView();
    const placed = getPlacedObjects();
    const ingredients = getIngredients();

    const objects = placed
      .filter(item => item && item.id && !item.hide)
      .map((item, index) => {
        const id = String(item.id);
        const definition = ingredients[id] || null;
        const derivation = getDerivation(id);

        return {
          index,
          id,
          name: definition?.name || id,
          known: !!definition,

          position: {
            x: safeNumber(item.x),
            y: safeNumber(item.y)
          },

          rotation: safeNumber(item.r),
          shape: item.shape || definition?.shape || null,

          dimensions: {
            width: safeNumber(item.width),
            height: safeNumber(item.height)
          },

          color: {
            h: safeNumber(item.h),
            s: safeNumber(item.s),
            l: safeNumber(item.l),
            a: safeNumber(item.a, 1)
          },

          derivation,
          components: expandComponents(id),

          metadata: definition ? {
            type: definition.type || null,
            group: definition.group || null,
            parts: cloneData(definition.parts) || null,
            caramelizedFrom:
              definition.caramelizedFrom || null,
            sauceIngredients:
              cloneData(definition.sauceIngredients) || null,
            cost: definition.cost ?? null,
            price: definition.price ?? null,
            keywords: definition.keywords || null
          } : null
        };
      });

    const snapshot = {
      version: VERSION,
      capturedAt: new Date().toISOString(),
      view,
      count: objects.length,
      objects
    };

    state.lastSnapshot = snapshot;
    return snapshot;
  }

  // ------------------------------------------------------------
  // ANALISI E VALUTAZIONE
  // ------------------------------------------------------------

  function clamp(value, min = 0, max = 100) {
    return Math.max(min, Math.min(max, value));
  }

  function average(values) {
    if (!values.length) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  function evaluate(snapshot = capture()) {
    const objects = snapshot.objects;
    const count = objects.length;

    if (!count) {
      return {
        overall: 0,
        quality: 0,
        complexity: 0,
        creativity: 0,
        presentation: 0,
        gourmet: 0,
        cost: null,
        notes: ["Non ci sono ingredienti nella vista attiva."]
      };
    }

    const knownCount = objects.filter(o => o.known).length;
    const knownRatio = knownCount / count;

    const uniqueIds = new Set(objects.map(o => o.id));
    const uniqueCount = uniqueIds.size;

    const derivedCount = objects.filter(
      o => o.derivation.type !== "ingredient" &&
           o.derivation.type !== "unknown"
    ).length;

    const componentCount = objects.reduce(
      (sum, o) => sum + o.components.length,
      0
    );

    const groups = new Set(
      objects
        .map(o => getDefinition(o.id)?.group)
        .filter(Boolean)
    );

    const shapes = new Set(
      objects.map(o => o.shape).filter(Boolean)
    );

    const positions = objects.map(o => o.position);
    const centerX = average(positions.map(p => p.x));
    const centerY = average(positions.map(p => p.y));

    const distances = positions.map(p =>
      Math.sqrt(
        Math.pow(p.x - centerX, 2) +
        Math.pow(p.y - centerY, 2)
      )
    );

    const spread = average(distances);

    const quality = clamp(
      45 +
      knownRatio * 25 +
      Math.min(count, 5) * 4 +
      Math.min(derivedCount, 3) * 4
    );

    const complexity = clamp(
      20 +
      Math.min(componentCount, 10) * 5 +
      Math.min(derivedCount, 5) * 8 +
      Math.min(groups.size, 5) * 4
    );

    const creativity = clamp(
      25 +
      Math.min(uniqueCount, 8) * 6 +
      Math.min(derivedCount, 4) * 8 +
      Math.min(groups.size, 5) * 3
    );

    const presentation = clamp(
      45 +
      Math.min(shapes.size, 5) * 7 +
      Math.min(spread / 20, 5) * 4
    );

    const gourmet = clamp(
      30 +
      Math.min(groups.size, 5) * 8 +
      Math.min(derivedCount, 4) * 7 +
      knownRatio * 15
    );

    // Il costo viene calcolato solo se tutti gli ingredienti
    // hanno un costo numerico esplicito.
    const costs = objects.map(o => {
      const def = getDefinition(o.id);
      const value = def?.cost ?? def?.price;

      return typeof value === "number" &&
        Number.isFinite(value)
        ? value
        : null;
    });

    const cost = costs.every(v => v !== null)
      ? costs.reduce((a, b) => a + b, 0)
      : null;

    const overall = Math.round(
      quality * 0.25 +
      complexity * 0.20 +
      creativity * 0.20 +
      presentation * 0.20 +
      gourmet * 0.15
    );

    const notes = [];

    if (knownRatio < 1) {
      notes.push(
        `${count - knownCount} ingrediente/i non riconosciuto/i nel catalogo.`
      );
    }

    if (derivedCount > 0) {
      notes.push(
        `${derivedCount} ingrediente/i derivato/i riconosciuto/i.`
      );
    }

    if (groups.size > 1) {
      notes.push(
        `Sono presenti ${groups.size} gruppi di ingredienti differenti.`
      );
    }

    if (count === 1) {
      notes.push("Il piatto contiene un solo elemento.");
    }

    return {
      overall,
      quality: Math.round(quality),
      complexity: Math.round(complexity),
      creativity: Math.round(creativity),
      presentation: Math.round(presentation),
      gourmet: Math.round(gourmet),
      cost,
      notes
    };
  }

  // ------------------------------------------------------------
  // PANNELLO
  // ------------------------------------------------------------

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;

    style.textContent = `
      #${PANEL_ID} {
        position: fixed;
        z-index: 999999;
        top: 70px;
        right: 20px;
        width: min(390px, calc(100vw - 30px));
        max-height: calc(100vh - 100px);
        overflow-y: auto;
        background: #20202b;
        color: #f5f2ff;
        border: 2px solid #9b79d5;
        border-radius: 12px;
        box-shadow: 0 8px 35px #0009;
        padding: 14px;
        font-family: Arial, sans-serif;
        font-size: 13px;
      }

      #${PANEL_ID} * {
        box-sizing: border-box;
      }

      #${PANEL_ID} .cj-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        margin-bottom: 12px;
      }

      #${PANEL_ID} h2 {
        font-size: 19px;
        margin: 0;
        color: #d7bdff;
      }

      #${PANEL_ID} button {
        border: 1px solid #9b79d5;
        background: #393047;
        color: white;
        border-radius: 7px;
        padding: 8px 10px;
        cursor: pointer;
        font-weight: bold;
      }

      #${PANEL_ID} button:hover {
        background: #55416e;
      }

      #${PANEL_ID} .cj-main {
        width: 100%;
        background: #7652a9;
        margin: 8px 0;
        padding: 11px;
      }

      #${PANEL_ID} .cj-score {
        text-align: center;
        background: #30283e;
        border-radius: 9px;
        padding: 13px;
        margin-bottom: 10px;
      }

      #${PANEL_ID} .cj-score strong {
        display: block;
        font-size: 36px;
        color: #d7bdff;
      }

      #${PANEL_ID} .cj-stat {
        display: flex;
        justify-content: space-between;
        padding: 6px 2px;
        border-bottom: 1px solid #ffffff20;
      }

      #${PANEL_ID} .cj-muted {
        color: #bdb5ca;
      }

      #${PANEL_ID} .cj-section {
        margin-top: 13px;
        padding-top: 9px;
        border-top: 1px solid #ffffff30;
      }

      #${PANEL_ID} .cj-section h3 {
        color: #d7bdff;
        font-size: 14px;
        margin: 0 0 8px;
      }

      #${PANEL_ID} .cj-item {
        background: #302b3b;
        border-radius: 6px;
        padding: 8px;
        margin: 5px 0;
        overflow-wrap: anywhere;
      }

      #${PANEL_ID} .cj-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 10px;
      }

      #${PANEL_ID} .cj-notes {
        padding-left: 18px;
        line-height: 1.5;
      }

      #${PANEL_ID} .cj-hidden {
        display: none;
      }
    `;

    document.head.appendChild(style);
  }

  function makeElement(tag, className, text) {
    const el = document.createElement(tag);

    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;

    return el;
  }

  function addStat(container, label, value) {
    const row = makeElement("div", "cj-stat");
    row.appendChild(makeElement("span", "", label));
    row.appendChild(makeElement("strong", "", value));
    container.appendChild(row);
  }

  function renderPanel(snapshot, scores) {
    const panel = state.panel;
    if (!panel) return;

    panel.replaceChildren();

    const header = makeElement("div", "cj-header");
    header.appendChild(makeElement("h2", "", "★ Chef Judge"));

    const close = makeElement("button", "", "✕");
    close.title = "Chiudi";
    close.addEventListener("click", closePanel);
    header.appendChild(close);

    panel.appendChild(header);

    const scoreBox = makeElement("div", "cj-score");
    scoreBox.appendChild(
      makeElement("span", "cj-muted", "VALUTAZIONE COMPLESSIVA")
    );
    scoreBox.appendChild(
      makeElement("strong", "", `${scores.overall}/100`)
    );
    scoreBox.appendChild(
      makeElement("span", "cj-muted",
        `${snapshot.count} elementi · Vista: ${snapshot.view}`)
    );
    panel.appendChild(scoreBox);

    const stats = makeElement("div");
    addStat(stats, "Qualità", `${scores.quality}/100`);
    addStat(stats, "Complessità", `${scores.complexity}/100`);
    addStat(stats, "Creatività", `${scores.creativity}/100`);
    addStat(stats, "Presentazione", `${scores.presentation}/100`);
    addStat(stats, "Gourmet", `${scores.gourmet}/100`);
    addStat(
      stats,
      "Costo",
      scores.cost === null ? "Non disponibile" : scores.cost
    );
    panel.appendChild(stats);

    const actions = makeElement("div", "cj-actions");

    const captureButton = makeElement(
      "button", "cj-main", "FOTOGRAFA E VALUTA"
    );
    captureButton.addEventListener("click", refreshPanel);
    actions.appendChild(captureButton);

    const copyButton = makeElement(
      "button", "", "COPIA JSON"
    );
    copyButton.addEventListener("click", copySnapshot);
    actions.appendChild(copyButton);

    panel.appendChild(actions);

    const ingredientsSection = makeElement("div", "cj-section");
    ingredientsSection.appendChild(
      makeElement("h3", "", "Ingredienti rilevati")
    );

    if (!snapshot.objects.length) {
      ingredientsSection.appendChild(
        makeElement("p", "cj-muted",
          "Nessun ingrediente trovato nella vista attiva.")
      );
    }

    for (const object of snapshot.objects) {
      const item = makeElement("div", "cj-item");

      const title = makeElement(
        "strong",
        "",
        object.name
      );

      item.appendChild(title);

      item.appendChild(
        makeElement("div", "cj-muted", `ID: ${object.id}`)
      );

      if (!object.known) {
        item.appendChild(
          makeElement("div", "cj-muted", "Definizione non trovata")
        );
      }

      if (object.derivation.parts.length) {
        item.appendChild(
          makeElement(
            "div",
            "cj-muted",
            `Derivazione: ${object.derivation.type} · ` +
            object.derivation.parts.join(" + ")
          )
        );
      }

      ingredientsSection.appendChild(item);
    }

    panel.appendChild(ingredientsSection);

    const notesSection = makeElement("div", "cj-section");
    notesSection.appendChild(
      makeElement("h3", "", "Osservazioni")
    );

    if (!scores.notes.length) {
      notesSection.appendChild(
        makeElement("p", "cj-muted", "Nessuna osservazione.")
      );
    } else {
      const list = makeElement("ul", "cj-notes");

      for (const note of scores.notes) {
        list.appendChild(makeElement("li", "", note));
      }

      notesSection.appendChild(list);
    }

    panel.appendChild(notesSection);

    const footer = makeElement(
      "div",
      "cj-section cj-muted",
      `Chef Judge v${VERSION} · Fotografia strutturale`
    );

    panel.appendChild(footer);
  }

  function createPanel() {
    addStyles();

    let panel = document.getElementById(PANEL_ID);

    if (!panel) {
      panel = document.createElement("div");
      panel.id = PANEL_ID;
      panel.className = "cj-hidden";
      document.body.appendChild(panel);
    }

    state.panel = panel;
    return panel;
  }

  function openPanel() {
    createPanel();
    state.panel.classList.remove("cj-hidden");
    refreshPanel();
  }

  function closePanel() {
    if (state.panel) {
      state.panel.classList.add("cj-hidden");
    }
  }

  function refreshPanel() {
    const snapshot = capture();
    const scores = evaluate(snapshot);

    state.history.push({
      snapshot,
      scores
    });

    state.lastSnapshot = snapshot;
    renderPanel(snapshot, scores);

    return {
      snapshot,
      scores
    };
  }

  async function copySnapshot() {
    const snapshot = state.lastSnapshot || capture();
    const scores = evaluate(snapshot);

    const output = {
      snapshot,
      evaluation: scores
    };

    const text = JSON.stringify(output, null, 2);

    try {
      await navigator.clipboard.writeText(text);
      console.info("[Chef Judge] JSON copiato.");
    } catch (error) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";

      document.body.appendChild(textarea);
      textarea.select();

      try {
        document.execCommand("copy");
        console.info("[Chef Judge] JSON copiato.");
      } catch (e) {
        console.error("[Chef Judge] Impossibile copiare:", e);
      }

      textarea.remove();
    }
  }

  // ------------------------------------------------------------
  // REGISTRAZIONE TOOL NELLA TOOLBAR DEL GIOCO
  // ------------------------------------------------------------

  function registerGameTool() {
    const addToolFunction =
      typeof addTool === "function"
        ? addTool
        : window.addTool;

    if (typeof addToolFunction !== "function") {
      console.warn("[Chef Judge] addTool non ancora disponibile.");
      return false;
    }

    if (!document.getElementById("prepControls")) {
      console.warn("[Chef Judge] prepControls non ancora disponibile.");
      return false;
    }

    try {
      addToolFunction(TOOL_ID, {
        name: "Chef Judge",
        shape: "rhombus",
        color: "#b28cff",
        spin: false,

        onSelect() {
          openPanel();
        },

        func() {
          openPanel();
        }
      });

      const button = document.getElementById(
        "button-" + TOOL_ID
      );

      if (!button) {
        console.error(
          "[Chef Judge] addTool non ha creato il pulsante."
        );
        return false;
      }

      button.title = "Chef Judge - Valuta il piatto";

      // Il click sull'icona apre il pannello.
      // Il gioco continua comunque a gestire la selezione del tool.
      button.addEventListener("click", () => {
        openPanel();
      });

      state.registered = true;

      console.info("[Chef Judge] Tool registrato correttamente.");
      return true;

    } catch (error) {
      console.error(
        "[Chef Judge] Errore durante la registrazione:",
        error
      );
      return false;
    }
  }

  // ------------------------------------------------------------
  // API PUBBLICA
  // ------------------------------------------------------------

  const api = {
    version: VERSION,

    open: openPanel,
    close: closePanel,

    capture,
    evaluate,

    refresh: refreshPanel,

    getSnapshot() {
      return state.lastSnapshot;
    },

    getHistory() {
      return state.history.slice();
    },

    getIngredientIds() {
      return state.lastSnapshot
        ? state.lastSnapshot.objects.map(o => o.id)
        : [];
    },

    getDerivation,

    expandComponents,

    getCurrentView,

    registerGameTool,

    getStatus() {
      return {
        version: VERSION,
        registered: state.registered,
        buttonExists: !!document.getElementById(
          "button-" + TOOL_ID
        ),
        panelExists: !!document.getElementById(PANEL_ID),
        currentView: getCurrentView(),
        ingredientCount: getPlacedObjects().length
      };
    }
  };

  window.ChefJudge = api;

  // ------------------------------------------------------------
  // AVVIO
  // ------------------------------------------------------------

  function initialize() {
    createPanel();

    if (registerGameTool()) {
      return;
    }

    // Se il gioco non ha ancora creato la toolbar,
    // riprova finché il contenitore non è disponibile.
    let attempts = 0;

    const retry = setInterval(() => {
      attempts++;

      if (registerGameTool() || attempts >= 40) {
        clearInterval(retry);
      }
    }, 250);
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize,
      { once: true }
    );
  } else {
    initialize();
  }

  console.info(
    `[Chef Judge] Versione ${VERSION} caricata.`
  );

})();
