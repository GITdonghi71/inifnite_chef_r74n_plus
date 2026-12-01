
(function () {
  "use strict";

  const MOD = "fantasy_liquid_lab";
  const TOOL_ID = "fantasy_liquid_lab_tool";
  const MAX_INGREDIENTS = 4;

  if (typeof addTool !== "function" ||
      typeof addIngredient !== "function") {
    console.error("[FLL] API di Infinite Chef non disponibili.");
    return;
  }

  const METHODS = [
    { name: "Infusione fredda", min: 0, max: 40 },
    { name: "Infusione tiepida", min: 30, max: 80 },
    { name: "Estrazione a vapore fantasy", min: 60, max: 120 },
    { name: "Filtrazione cristallina", min: 10, max: 100 },
    { name: "Miscelazione sonica", min: 20, max: 140 },
    { name: "Infusione solare", min: 20, max: 90 },
    { name: "Bagno lunare", min: -20, max: 30 },
    { name: "Flusso etereo", min: 30, max: 160 },
    { name: "Risonanza cristallina", min: 10, max: 110 },
    { name: "Condensazione delle nubi", min: -10, max: 60 }
  ];

  const COLORS = [
    "#78d9ff", "#a9f0cf", "#d4b0ff", "#ffda8a",
    "#ffa8c6", "#9eb5ff", "#c5e99b", "#ffb98a",
    "#83e6dc", "#e7b5f5"
  ];

  let selected = [];
  let lastClickId = "";
  let lastClickTime = 0;

  function getRegistry() {
    return window.ingredients || {};
  }

  function getIngredientId(placed) {
    const registry = getRegistry();

    if (typeof placed === "string") {
      if (registry[placed]) return placed;
      return null;
    }

    if (!placed || typeof placed !== "object") return null;

    const keys = [
      "ingredientId",
      "ingredient_id",
      "ingredient",
      "id",
      "element",
      "item",
      "ingredientName",
      "name",
      "type"
    ];

    for (const key of keys) {
      const value = placed[key];

      if (typeof value === "string" && registry[value]) {
        return value;
      }

      if (value && typeof value === "object") {
        if (typeof value.id === "string" &&
            registry[value.id]) {
          return value.id;
        }

        if (typeof value.name === "string") {
          for (const id of Object.keys(registry)) {
            if (registry[id] === value) return id;
          }
        }
      }
    }

    for (const id of Object.keys(registry)) {
      if (registry[id] === placed) return id;
    }

    return null;
  }

  function getIngredientName(id) {
    const item = getRegistry()[id];

    if (!item) return id;
    return item.name || item.label || id;
  }

  function makeId(text) {
    let hash = 2166136261;

    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    return (hash >>> 0).toString(16);
  }

  function reset() {
    selected = [];
    console.info("[FLL] Selezione azzerata.");
  }

  function chooseMethod() {
    const menu = METHODS.map(function (method, index) {
      return (index + 1) + ". " + method.name +
        " (" + method.min + "°–" + method.max + "°)";
    }).join("\n");

    const answer = window.prompt(
      "LABORATORIO FANTASY\n\n" +
      "Scegli il metodo inserendo il numero:\n\n" + menu
    );

    if (answer === null) return null;

    const index = Number(answer) - 1;

    if (!Number.isInteger(index) ||
        index < 0 ||
        index >= METHODS.length) {
      window.alert("Numero del metodo non valido.");
      return null;
    }

    return METHODS[index];
  }

  function chooseTemperature(method) {
    const answer = window.prompt(
      "Metodo: " + method.name + "\n" +
      "Inserisci la temperatura in °C.\n" +
      "Intervallo consentito: " +
      method.min + "–" + method.max + " °C.\n" +
      "Usa multipli di 10."
    );

    if (answer === null) return null;

    const temperature = Number(answer);

    if (!Number.isInteger(temperature) ||
        temperature % 10 !== 0 ||
        temperature < method.min ||
        temperature > method.max) {
      window.alert(
        "Temperatura non valida per questo metodo."
      );
      return null;
    }

    return temperature;
  }

  function createLiquid(ids, method, temperature) {
    const sortedIds = ids.slice().sort();
    const key = sortedIds.join("|") + "|" +
      method.name + "|" + temperature;

    const hash = makeId(key);
    const id = MOD + ":liquid_" + hash;

    if (getRegistry()[id]) {
      window.alert(
        "Questa ricetta esiste già nel registro del gioco:\n" + id
      );
      return;
    }

    const names = ids.map(getIngredientName);
    const name = "Essenza Fantasy " + hash.slice(0, 5);
    const color = COLORS[parseInt(hash.slice(0, 6), 16) %
      COLORS.length];

    try {
      addIngredient(id, {
        name: name,
        color: color,
        innerColor: "#ffffff",
        type: "liquid",
        shape: "liquid"
      });

      console.info("[FLL] Liquido fantasy creato:", {
        id: id,
        name: name,
        ingredients: names,
        method: method.name,
        temperature: temperature
      });

      window.alert(
        "Liquido fantasy registrato!\n\n" +
        "Nome: " + name + "\n" +
        "Ingredienti: " + names.join(", ") + "\n" +
        "Metodo: " + method.name + "\n" +
        "Temperatura: " + temperature + " °C"
      );
    } catch (error) {
      console.error("[FLL] Errore durante la creazione:", error);
      window.alert("Il gioco non ha potuto registrare il liquido.");
    }
  }

  function finishSelection() {
    const names = selected.map(getIngredientName);

    const confirmed = window.confirm(
      "INGREDIENTI SELEZIONATI\n\n" +
      names.map(function (name, index) {
        return (index + 1) + ". " + name;
      }).join("\n") +
      "\n\nProcedere alla lavorazione?"
    );

    if (!confirmed) {
      reset();
      return;
    }

    const method = chooseMethod();

    if (!method) {
      reset();
      return;
    }

    const temperature = chooseTemperature(method);

    if (temperature === null) {
      reset();
      return;
    }

    createLiquid(selected, method, temperature);
    reset();
  }

  function onToolClick(placed) {
    const id = getIngredientId(placed);

    if (!id) {
      console.warn(
        "[FLL] Elemento non riconosciuto come ingrediente.",
        placed
      );

      window.alert(
        "Non riesco a riconoscere questo ingrediente. " +
        "Prova a cliccare direttamente su un elemento del gioco."
      );
      return;
    }

    const now = Date.now();

    if (id === lastClickId && now - lastClickTime < 250) {
      return;
    }

    lastClickId = id;
    lastClickTime = now;

    if (selected.includes(id)) {
      window.alert(
        "Hai già selezionato " + getIngredientName(id) + "."
      );
      return;
    }

    selected.push(id);

    console.info(
      "[FLL] Ingrediente " + selected.length + "/" +
      MAX_INGREDIENTS + ": " + getIngredientName(id)
    );

    if (selected.length < MAX_INGREDIENTS) {
      window.alert(
        "Ingrediente " + selected.length + "/" +
        MAX_INGREDIENTS + " selezionato:\n" +
        getIngredientName(id) + "\n\n" +
        "Clicca sul prossimo ingrediente."
      );
      return;
    }

    finishSelection();
  }

  addTool(TOOL_ID, {
    name: "Laboratorio Fantasy",
    color: "#78d9ff",
    shape: "liquid",
    func: onToolClick
  });

  console.info("[FLL] Tool registrato. Seleziona quattro ingredienti.");
})();
