
(() => {
  "use strict";

  // ============================================================
  // CHEF JUDGE TOOL v7 - Infinite Chef
  // Lettura reale: viewData[currentView].total
  // ============================================================

  if (window.ChefJudge?.version === 7) {
    console.warn("[Chef Judge] v7 già caricata.");
    return;
  }

  const VERSION = 7;
  const PANEL_ID = "chef-judge-v7-panel";
  const STYLE_ID = "chef-judge-v7-style";

  const state = {
    snapshot: null,
    history: [],
    panel: null
  };

  // ------------------------------------------------------------
  // ACCESSO AI DATI REALI DEL GIOCO
  // ------------------------------------------------------------

  function getIngredients() {
    try {
      return typeof ingredients !== "undefined" ? ingredients : {};
    } catch {
      return window.ingredients || {};
    }
  }

  function getCurrentView() {
    try {
      if (
        typeof viewData !== "undefined" &&
        typeof currentView !== "undefined" &&
        viewData[currentView]
      ) {
        return {
          name: currentView,
          data: viewData[currentView]
        };
      }
    } catch (e) {
      console.error("[Chef Judge] Errore lettura vista:", e);
    }

    return null;
  }

  function getPlacedObjects() {
    const view = getCurrentView();

    if (!view || !Array.isArray(view.data.total)) {
      throw new Error(
        "Non riesco a leggere viewData[currentView].total."
      );
    }

    return {
      viewName: view.name,
      objects: view.data.total
    };
  }

  // ------------------------------------------------------------
  // IDENTIFICAZIONE DEI COMPONENTI
  // ------------------------------------------------------------

  function getDefinition(id) {
    const catalog = getIngredients();
    return catalog[id] || null;
  }

  function parseInnesto(id) {
    if (typeof id !== "string" || !id.startsWith("innesto_")) {
      return null;
    }

    const match = id.match(
      /^innesto_(.+)_con_(.+)_liv(\d+)$/
    );

    if (!match) return null;

    const catalog = getIngredients();

    // Verifica che entrambi gli ID esistano.
    if (!catalog[match[1]] || !catalog[match[2]]) {
      return null;
    }

    return {
      first: match[1],
      second: match[2],
      level: Number(match[3])
    };
  }

  function getParts(id, definition) {
    if (
      definition &&
      Array.isArray(definition.parts) &&
      definition.parts.length
    ) {
      return definition.parts.filter(
        part => typeof part === "string"
      );
    }

    const graft = parseInnesto(id);

    if (graft) {
      return [graft.first, graft.second];
    }

    return [];
  }

  // Espande i componenti senza creare cicli infiniti.
  function expandComponents(id, visited = new Set(), depth = 0) {
    if (depth > 12 || visited.has(id)) {
      return [];
    }

    visited.add(id);

    const definition = getDefinition(id);
    const parts = getParts(id, definition);

    if (!parts.length) {
      return [id];
    }

    let result = [];

    for (const part of parts) {
      if (getDefinition(part)) {
        result.push(
          ...expandComponents(part, visited, depth + 1)
        );
      } else {
        result.push(part);
      }
    }

    return result;
  }

  // ------------------------------------------------------------
  // LETTURA DI OGNI OGGETTO POSIZIONATO
  // ------------------------------------------------------------

  function readPlacedObject(placed, index) {
    const id = String(placed.id || "");
    const definition = getDefinition(id);
    const parts = getParts(id, definition);
    const graft = parseInnesto(id);

    return {
      index,
      id,
      known: !!definition,

      definition,
      parts,

      components: expandComponents(id),

      graft,

      position: {
        x: Number(placed.x) || 0,
        y: Number(placed.y) || 0
      },

      rotation: Number(placed.r) || 0,

      dimensions: {
        width: Number(placed.width) || 0,
        height: Number(placed.height) || 0
      },

      shape: placed.shape || definition?.shape || null,

      hidden: !!placed.hide,

      group: definition?.group || null,
      type: definition?.type || null,

      // Metadati economici soltanto se esistono davvero.
      explicitCost:
        typeof definition?.cost === "number"
          ? definition.cost
          : typeof definition?.price === "number"
            ? definition.price
            : null
    };
  }

  function capture() {
    const source = getPlacedObjects();

    const visible = source.objects.filter(
      placed => placed && !placed.hide && placed.id
    );

    const objects = visible.map(readPlacedObject);

    const snapshot = {
      timestamp: new Date().toISOString(),
      view: source.viewName,
      count: objects.length,
      objects
    };

    state.snapshot = snapshot;
    state.history.push(snapshot);

    if (state.history.length > 30) {
      state.history.shift();
    }

    return snapshot;
  }

  // ------------------------------------------------------------
  // ANALISI DEL PIATTO
  // ------------------------------------------------------------

  function calculateVariety(objects) {
    return new Set(objects.map(o => o.id)).size;
  }

  function calculateComponents(objects) {
    return objects.reduce(
      (total, object) => total + object.components.length,
      0
    );
  }

  function calculateProcessing(objects) {
    return objects.reduce((total, object) => {
      const definition = object.definition;

      let amount = 0;

      if (object.parts.length > 0) {
        amount++;
      }

      if (object.graft) {
        amount++;
      }

      // Solo indicatori strutturali espliciti.
      if (
        definition &&
        Array.isArray(definition.parts) &&
        definition.parts.includes("smoke")
      ) {
        amount++;
      }

      if (
        definition &&
        definition.caramelizedFrom
      ) {
        amount++;
      }

      return total + amount;
    }, 0);
  }

  function calculateLayout(objects) {
    if (objects.length === 0) {
      return {
        score: 0,
        overlapPairs: 0,
        spread: 0,
        alignment: 0
      };
    }

    const xs = objects.map(o => o.position.x);
    const ys = objects.map(o => o.position.y);

    const spreadX = Math.max(...xs) - Math.min(...xs);
    const spreadY = Math.max(...ys) - Math.min(...ys);

    let overlapPairs = 0;

    for (let i = 0; i < objects.length; i++) {
      for (let j = i + 1; j < objects.length; j++) {
        const a = objects[i];
        const b = objects[j];

        const dx = Math.abs(
          a.position.x - b.position.x
        );

        const dy = Math.abs(
          a.position.y - b.position.y
        );

        const minX =
          (a.dimensions.width + b.dimensions.width) / 2;

        const minY =
          (a.dimensions.height + b.dimensions.height) / 2;

        if (dx < minX * 0.35 && dy < minY * 0.35) {
          overlapPairs++;
        }
      }
    }

    const shapes = new Set(
      objects.map(o => o.shape).filter(Boolean)
    ).size;

    const alignment =
      spreadX + spreadY === 0
        ? 0
        : Math.min(1, spreadY / (spreadX + spreadY));

    let score = 55;

    score += Math.min(20, shapes * 4);
    score += Math.min(15, objects.length * 2);
    score -= overlapPairs * 8;

    score = Math.max(0, Math.min(100, score));

    return {
      score: Math.round(score),
      overlapPairs,
      spread: Math.round(spreadX + spreadY),
      alignment: Math.round(alignment * 100)
    };
  }

  function calculateCost(objects) {
    const knownCosts = objects
      .map(o => o.explicitCost)
      .filter(value => value !== null);

    if (knownCosts.length !== objects.length || !objects.length) {
      return {
        known: false,
        value: null,
        message: "Prezzi non disponibili per tutti gli ingredienti."
      };
    }

    return {
      known: true,
      value: knownCosts.reduce((a, b) => a + b, 0)
    };
  }

  function scoreComplexity(objects) {
    const components = calculateComponents(objects);
    const processing = calculateProcessing(objects);
    const variety = calculateVariety(objects);

    return Math.min(
      100,
      Math.round(
        Math.min(40, components * 8) +
        Math.min(35, processing * 12) +
        Math.min(25, variety * 5)
      )
    );
  }

  function scoreCreativity(objects) {
    if (!objects.length) return 0;

    const unique = calculateVariety(objects);
    const components = calculateComponents(objects);
    const shapes = new Set(
      objects.map(o => o.shape).filter(Boolean)
    ).size;

    return Math.min(
      100,
      Math.round(
        unique * 9 +
        Math.max(0, components - objects.length) * 7 +
        shapes * 4
      )
    );
  }

  function scoreGourmet(objects) {
    if (!objects.length) return 0;

    const componentCount = calculateComponents(objects);
    const processing = calculateProcessing(objects);
    const groups = new Set(
      objects.map(o => o.group).filter(Boolean)
    ).size;

    return Math.min(
      100,
      Math.round(
        componentCount * 5 +
        processing * 12 +
        groups * 8
      )
    );
  }

  function evaluate(snapshot) {
    const objects = snapshot.objects;

    if (!objects.length) {
      return {
        quality: 0,
        complexity: 0,
        creativity: 0,
        presentation: 0,
        gourmet: 0,
        overall: 0,
        cost: calculateCost(objects),
        warnings: ["Nessun ingrediente visibile nella vista attiva."]
      };
    }

    const complexity = scoreComplexity(objects);
    const creativity = scoreCreativity(objects);
    const presentation = calculateLayout(objects);
    const gourmet = scoreGourmet(objects);

    // Qualità strutturale: varietà e componenti verificati.
    const quality = Math.min(
      100,
      Math.round(
        calculateVariety(objects) * 12 +
        calculateComponents(objects) * 5
      )
    );

    // Voto complessivo euristico, non giudizio gastronomico reale.
    const overall = Math.round(
      quality * 0.25 +
      complexity * 0.20 +
      creativity * 0.20 +
      presentation.score * 0.20 +
      gourmet * 0.15
    );

    const warnings = [];

    const unknown = objects.filter(o => !o.known);

    if (unknown.length) {
      warnings.push(
        unknown.length + " ingredienti senza definizione nel catalogo."
      );
    }

    if (presentation.overlapPairs > 0) {
      warnings.push(
        "Possibili sovrapposizioni tra ingredienti."
      );
    }

    if (!calculateCost(objects).known) {
      warnings.push(
        "Costo non calcolabile: mancano metadati economici."
      );
    }

    return {
      quality,
      complexity,
      creativity,
      presentation: presentation.score,
      gourmet,
      overall,
      cost: calculateCost(objects),
      layout: presentation,
      warnings
    };
  }

  // ------------------------------------------------------------
  // INTERFACCIA
  // ------------------------------------------------------------

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;

    style.textContent = `
      #${PANEL_ID} {
        position: fixed;
        z-index: 999999;
        top: 65px;
        right: 15px;
        width: min(390px, calc(100vw - 30px));
        max-height: calc(100vh - 90px);
        overflow-y: auto;
        background: #171923;
        color: #f7f7fa;
        border: 1px solid #44475a;
        border-radius: 14px;
        padding: 15px;
        box-shadow: 0 8px 35px #0009;
        font-family: Arial, sans-serif;
        display: none;
      }

      #${PANEL_ID} * {
        box-sizing: border-box;
      }

      #${PANEL_ID} .cj-title {
        font-size: 19px;
        font-weight: bold;
        margin-bottom: 10px;
      }

      #${PANEL_ID} button {
        cursor: pointer;
        border: 0;
        border-radius: 8px;
        padding: 11px;
        font-weight: bold;
        color: white;
        background: #525cdb;
      }

      #${PANEL_ID} button:hover {
        filter: brightness(1.15);
      }

      #${PANEL_ID} .cj-main {
        width: 100%;
        background: #16a36a;
        margin-bottom: 10px;
      }

      #${PANEL_ID} .cj-close {
        float: right;
        background: #424657;
        padding: 5px 10px;
      }

      #${PANEL_ID} .cj-card {
        background: #252938;
        padding: 10px;
        border-radius: 9px;
        margin: 8px 0;
      }

      #${PANEL_ID} .cj-row {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        margin: 6px 0;
        font-size: 13px;
      }

      #${PANEL_ID} .cj-score {
        font-size: 25px;
        font-weight: bold;
        color: #75e0a1;
      }

      #${PANEL_ID} .cj-muted {
        color: #adb3c7;
        font-size: 12px;
      }

      #${PANEL_ID} .cj-ingredient {
        border-bottom: 1px solid #3c4152;
        padding: 8px 0;
        font-size: 12px;
        overflow-wrap: anywhere;
      }

      #${PANEL_ID} .cj-warning {
        color: #ffd27b;
        font-size: 12px;
        margin: 5px 0;
      }
    `;

    document.head.appendChild(style);
  }

  function createPanel() {
    installStyle();

    let panel = document.getElementById(PANEL_ID);

    if (panel) {
      state.panel = panel;
      return panel;
    }

    panel = document.createElement("div");
    panel.id = PANEL_ID;

    panel.innerHTML = `
      <button class="cj-close" id="cj-close">✕</button>
      <div class="cj-title">👨‍🍳 CHEF JUDGE v7</div>

      <div class="cj-muted" id="cj-status">
        Pronto per analizzare il piatto.
      </div>

      <button class="cj-main" id="cj-capture">
        📸 FOTOGRAFA IL PIATTO
      </button>

      <div id="cj-results">
        <div class="cj-card">
          Premi il pulsante per acquisire gli ingredienti
          presenti nella vista attiva.
        </div>
      </div>
    `;

    document.body.appendChild(panel);

    panel.querySelector("#cj-close").onclick = () => {
      panel.style.display = "none";
    };

    panel.querySelector("#cj-capture").onclick = () => {
      try {
        const snapshot = capture();
        const result = evaluate(snapshot);

        renderResults(snapshot, result);

      } catch (error) {
        showError(error.message);
      }
    };

    state.panel = panel;

    return panel;
  }

  function openPanel() {
    const panel = createPanel();
    panel.style.display = "block";
  }

  function showError(message) {
    const panel = createPanel();

    panel.style.display = "block";

    panel.querySelector("#cj-status").textContent =
      "Errore durante l'acquisizione.";

    panel.querySelector("#cj-results").innerHTML =
      `<div class="cj-warning">${escapeHTML(message)}</div>`;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function renderResults(snapshot, result) {
    const panel = createPanel();

    panel.style.display = "block";

    panel.querySelector("#cj-status").textContent =
      "Vista: " + snapshot.view +
      " | Ingredienti: " + snapshot.count;

    const metrics = [
      ["Qualità", result.quality],
      ["Complessità", result.complexity],
      ["Creatività", result.creativity],
      ["Impiattamento", result.presentation],
      ["Livello gourmet", result.gourmet]
    ];

    let html = `
      <div class="cj-card">
        <div class="cj-muted">VOTO COMPLESSIVO</div>
        <div class="cj-score">${result.overall}/100</div>
        <div class="cj-muted">
          Valutazione strutturale euristica
        </div>
      </div>

      <div class="cj-card">
        <b>📊 Valutazione</b>
    `;

    for (const [name, value] of metrics) {
      html += `
        <div class="cj-row">
          <span>${name}</span>
          <b>${value}/100</b>
        </div>
      `;
    }

    html += `</div>`;

    html += `
      <div class="cj-card">
        <b>💰 Costo</b>
        <div class="cj-row">
          <span>Stima</span>
          <b>${
            result.cost.known
              ? result.cost.value
              : "Non disponibile"
          }</b>
        </div>
        <div class="cj-muted">
          ${
            result.cost.known
              ? "Somma dei costi espliciti nel catalogo."
              : escapeHTML(result.cost.message)
          }
        </div>
      </div>
    `;

    html += `
      <div class="cj-card">
        <b>🥗 Ingredienti acquisiti</b>
        <div class="cj-muted">
          ${snapshot.count} oggetti visibili
        </div>
    `;

    for (const object of snapshot.objects) {
      html += `
        <div class="cj-ingredient">
          <b>${escapeHTML(object.id)}</b>
          <div class="cj-muted">
            ${
              object.known
                ? "Definizione trovata"
                : "Definizione non trovata"
            }
          </div>
          ${
            object.parts.length
              ? `<div>Componenti: ${object.parts.map(escapeHTML).join(", ")}</div>`
              : ""
          }
          ${
            object.graft
              ? `<div>Innesto livello ${object.graft.level}</div>`
              : ""
          }
          <div class="cj-muted">
            Posizione: ${object.position.x}, ${object.position.y}
            | Rotazione: ${object.rotation}°
          </div>
          <div class="cj-muted">
            Forma: ${escapeHTML(object.shape || "non specificata")}
          </div>
        </div>
      `;
    }

    html += `</div>`;

    if (result.warnings.length) {
      html += `
        <div class="cj-card">
          <b>⚠️ Avvisi</b>
          ${result.warnings.map(w =>
            `<div class="cj-warning">${escapeHTML(w)}</div>`
          ).join("")}
        </div>
      `;
    }

    html += `
      <div class="cj-card cj-muted">
        Acquisizione: ${escapeHTML(snapshot.timestamp)}
        <br>
        Vista utilizzata: ${escapeHTML(snapshot.view)}
      </div>

      <button id="cj-copy" style="width:100%">
        📋 COPIA ANALISI JSON
      </button>
    `;

    panel.querySelector("#cj-results").innerHTML = html;

    panel.querySelector("#cj-copy").onclick = async () => {
      try {
        const data = {
          snapshot,
          evaluation: result
        };

        await navigator.clipboard.writeText(
          JSON.stringify(data, null, 2)
        );

        panel.querySelector("#cj-copy").textContent =
          "✓ COPIATO";

      } catch (error) {
        showError(
          "Impossibile copiare. Verifica i permessi degli appunti."
        );
      }
    };
  }

  // ------------------------------------------------------------
  // REGISTRAZIONE DEL TOOL NEL GIOCO
  // ------------------------------------------------------------

  function registerGameTool() {
  try {
    addTool("chef_judge", {
      name: "Chef Judge",
      shape: "star",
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
      "button-chef_judge"
    );

    if (!button) {
      console.error(
        "[Chef Judge] Pulsante non creato nella toolbar."
      );
      return false;
    }

    console.log("[Chef Judge] Icona installata nella toolbar.");
    return true;

  } catch (error) {
    console.error("[Chef Judge] Errore:", error);
    return false;
  }
}

  // ------------------------------------------------------------
  // API PUBBLICA
  // ------------------------------------------------------------

  window.ChefJudge = {
    version: VERSION,

    open: openPanel,

    capture,

    evaluate,

    getSnapshot() {
      return state.snapshot;
    },

    getHistory() {
      return [...state.history];
    },

    getIngredientIds() {
      return Object.keys(getIngredients());
    },

    getDerivation(id) {
      const definition = getDefinition(id);

      return {
        id,
        known: !!definition,
        parts: getParts(id, definition),
        components: expandComponents(id),
        graft: parseInnesto(id),
        definition
      };
    },

    getCurrentView() {
      const view = getCurrentView();

      return view
        ? {
            name: view.name,
            count: view.data.total?.length || 0
          }
        : null;
    }
  };

  // ------------------------------------------------------------
  // AVVIO
  // ------------------------------------------------------------

  createPanel();
  registerGameTool();

  console.log(
    "[Chef Judge] v7 caricata correttamente.",
    window.ChefJudge
  );

})();
