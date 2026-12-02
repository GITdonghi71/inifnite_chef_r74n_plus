
(function () {
  "use strict";

  const MOD = "new_cooking_engineering";
  const TOOL_ID = "new_cooking_engineering";

  const MACHINES = [
    { id: "oven", name: "Forno", min: 40, max: 200, shape: "cube" },
    { id: "mixer", name: "Miscelatore", min: 0, max: 100, shape: "gear" },
    { id: "cooler", name: "Refrigeratore", min: -20, max: 30, shape: "crystal" },
    { id: "press", name: "Pressa", min: 0, max: 120, shape: "square" },
    { id: "steam", name: "Camera a vapore", min: 50, max: 150, shape: "liquid" },
    { id: "crystalizer", name: "Cristallizzatore", min: 0, max: 100, shape: "jewel" },
    { id: "separator", name: "Separatore", min: 0, max: 180, shape: "hexagon" },
    { id: "assembler", name: "Assemblatore", min: -20, max: 200, shape: "gear" }
  ];

  const COLORS = [
    "#ff9f1c", "#2ec4b6", "#e71d36", "#a663cc",
    "#4ea8de", "#80b918", "#ff70a6", "#ffd166",
    "#8ecae6", "#b8c0ff", "#caffbf", "#f4a261"
  ];

  if (typeof addTool !== "function" ||
      typeof addIngredient !== "function" ||
      typeof addRecipe !== "function") {
    console.error(
      "[NCE] API richieste non disponibili: " +
      "servono addTool, addIngredient e addRecipe."
    );
    return;
  }

  let selected = [];
  let lastId = null;
  let lastTime = 0;
  let busy = false;

  function getRegistry() {
    return typeof ingredients !== "undefined" ? ingredients : {};
  }

  function getIngredientId(placed) {
    const all = getRegistry();

    if (typeof placed === "string") {
      return placed;
    }

    if (!placed || typeof placed !== "object") {
      return null;
    }

    const keys = [
      "ingredientId",
      "ingredient_id",
      "ingredient",
      "id",
      "element",
      "item",
      "name",
      "type"
    ];

    for (const key of keys) {
      const value = placed[key];

      if (typeof value === "string") {
        if (all && all[value]) return value;

        if (key === "ingredientId" ||
            key === "ingredient_id" ||
            key === "id") {
          return value;
        }
      }

      if (value && typeof value === "object" &&
          typeof value.id === "string") {
        return value.id;
      }
    }

    if (all && typeof all === "object") {
      for (const id of Object.keys(all)) {
        if (all[id] === placed) return id;
      }
    }

    return null;
  }

  function getName(id) {
    const item = getRegistry()[id];
    return item && item.name ? item.name : id;
  }

  function hash(text) {
    let h = 2166136261;

    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }

    return (h >>> 0).toString(16);
  }

  function cleanId(text) {
    return String(text)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  function choose(list, key) {
    return list[(parseInt(hash(key), 16) || 0) % list.length];
  }

  function reset() {
    selected = [];
    busy = false;

    console.info("[NCE] Pronto per una nuova lavorazione.");
  }

  function selectMachine() {
    const menu = MACHINES.map(function (machine, i) {
      return (i + 1) + ". " + machine.name +
        " (" + machine.min + "–" + machine.max + " °C)";
    }).join("\n");

    const answer = window.prompt(
      "NEW COOKING ENGINEERING\n\n" +
      "Scegli una macchina:\n\n" + menu
    );

    if (answer === null) return null;

    const index = Number(answer) - 1;

    if (!Number.isInteger(index) ||
        index < 0 ||
        index >= MACHINES.length) {
      window.alert("Macchina non valida.");
      return null;
    }

    return MACHINES[index];
  }

  function selectTemperature(machine) {
    const answer = window.prompt(
      "Macchina: " + machine.name + "\n" +
      "Imposta la temperatura in °C.\n" +
      "Intervallo: " + machine.min + "–" +
      machine.max + " °C."
    );

    if (answer === null || answer.trim() === "") return null;

    const temperature = Number(answer);

    if (!Number.isFinite(temperature) ||
        temperature < machine.min ||
        temperature > machine.max) {
      window.alert("Temperatura fuori dall'intervallo consentito.");
      return null;
    }

    return temperature;
  }

  function createProduct(ids, machine, temperature) {
    const sorted = ids.slice().sort();
    const recipeKey = sorted.join("+") +
      "|" + machine.id + "|" + temperature;

    const signature = hash(recipeKey);
    const resultId = MOD + "_" + machine.id + "_" + signature;
    const all = getRegistry();

    if (all && all[resultId]) {
      window.alert("Questa lavorazione esiste già.");
      reset();
      return;
    }

    const resultName = machine.name + " " + signature.slice(0, 5);
    const color = choose(COLORS, recipeKey);
    const data = {
      name: resultName,
      color: color,
      innerColor: "#ffffff",
      type: machine.id === "cooler" ||
            machine.id === "steam" ? "liquid" : "solid",
      shape: machine.shape
    };

    try {
      addIngredient(resultId, data);
      addRecipe(recipeKey, resultId);

      console.info("[NCE] Prodotto registrato:", {
        ingredients: sorted,
        machine: machine.name,
        temperature: temperature,
        result: resultId
      });

      window.alert(
        "LAVORAZIONE COMPLETATA!\n\n" +
        "Ingredienti:\n" +
        sorted.map(function (id) {
          return "• " + getName(id);
        }).join("\n") +
        "\n\nMacchina: " + machine.name +
        "\nTemperatura: " + temperature + " °C" +
        "\nRisultato: " + resultName +
        "\nID: " + resultId
      );
    } catch (error) {
      console.error("[NCE] Errore nella lavorazione:", error);
      window.alert(
        "Errore durante la lavorazione. " +
        "Controlla la console del browser."
      );
    }

    reset();
  }

  function processSelection() {
    const summary = selected.map(function (id, index) {
      return (index + 1) + ". " + getName(id);
    }).join("\n");

    const confirmed = window.confirm(
      "INGREDIENTI SELEZIONATI\n\n" +
      summary + "\n\nAvviare la lavorazione?"
    );

    if (!confirmed) {
      reset();
      return;
    }

    const machine = selectMachine();

    if (!machine) {
      reset();
      return;
    }

    const temperature = selectTemperature(machine);

    if (temperature === null) {
      reset();
      return;
    }

    createProduct(selected.slice(), machine, temperature);
  }

  function cookingEngineering(placed) {
    if (busy) return;

    const id = getIngredientId(placed);

    if (!id) {
      console.warn("[NCE] Ingrediente non riconosciuto:", placed);
      return;
    }

    const now = Date.now();

    if (id === lastId && now - lastTime < 200) return;

    lastId = id;
    lastTime = now;

    if (selected.includes(id)) {
      console.info("[NCE] Ingrediente già selezionato:", getName(id));
      return;
    }

    selected.push(id);

    console.info(
      "[NCE] Ingrediente " + selected.length + "/3:",
      getName(id)
    );

    if (selected.length < 3) {
      console.info("[NCE] Clicca ancora " +
        (3 - selected.length) + " ingredienti.");
      return;
    }

    busy = true;
    processSelection();
  }

  addTool(TOOL_ID, {
    name: "Cooking Engineering",
    color: "#ff9f1c",
    shape: "gear",
    func: cookingEngineering
  });

  console.info(
    "[NCE] Mod caricata: seleziona 3 ingredienti, " +
    "scegli macchina e temperatura."
  );
})();
