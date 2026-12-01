
(function () {
  "use strict";

  const MOD = "crafter";
  const TOOL_ID = "crafter";

  const MAX_INGREDIENTS = 3;
  const COLOR_PALETTE = [
    "#ef476f", "#f8961e", "#f9c74f", "#90be6d",
    "#43aa8b", "#4895ef", "#7209b7", "#f15bb5",
    "#00bbf9", "#00f5d4", "#bc6c25", "#9b5de5",
    "#a8dadc", "#e76f51", "#bdb2ff", "#caffbf"
  ];

  const SHAPES = [
    "cube",
    "cube_simple",
    "crystal",
    "jewel",
    "gear",
    "star",
    "hexagon",
    "diamond",
    "circle",
    "square",
    "triangle",
    "pyramid",
    "octagon",
    "heart",
    "flower",
    "fruit",
    "liquid",
    "powder"
  ];

  if (typeof addTool !== "function" ||
      typeof addIngredient !== "function") {
    console.error("[Crafter] API di Infinite Chef non disponibili.");
    return;
  }

  if (typeof addRecipe !== "function") {
    console.error(
      "[Crafter] addRecipe non disponibile: " +
      "impossibile registrare ricette di crafting."
    );
    return;
  }

  const registry = function () {
    return typeof ingredients !== "undefined" ? ingredients : {};
  };

  let selected = [];
  let lastId = null;
  let lastTime = 0;
  let crafting = false;

  function cleanId(value) {
    return String(value)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  function hashString(text) {
    let hash = 2166136261;

    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    return (hash >>> 0).toString(16);
  }

  function choose(array, key) {
    const number = parseInt(hashString(key), 16) || 0;
    return array[number % array.length];
  }

  // Ricava l'ID dall'elemento passato dal gioco al tool.
  function getIngredientId(placed) {
    const all = registry();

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
      "ingredientName",
      "name"
    ];

    for (const key of keys) {
      const value = placed[key];

      if (typeof value === "string") {
        if (all && all[value]) return value;

        if (key === "id" || key === "ingredientId" ||
            key === "ingredient_id") {
          return value;
        }
      }

      if (value && typeof value === "object") {
        if (typeof value.id === "string") {
          return value.id;
        }
      }
    }

    if (typeof placed.type === "string" &&
        all && all[placed.type]) {
      return placed.type;
    }

    if (all && typeof all === "object") {
      for (const id of Object.keys(all)) {
        if (all[id] === placed) return id;
      }
    }

    return null;
  }

  function ingredientName(id) {
    const item = registry()[id];

    if (item && typeof item === "object") {
      return item.name || id;
    }

    return id;
  }

  function showSelection() {
    console.info(
      "[Crafter] Ingredienti (" + selected.length +
      "/" + MAX_INGREDIENTS + "):",
      selected.map(ingredientName)
    );
  }

  function reset() {
    selected = [];
    crafting = false;
    console.info("[Crafter] Griglia pronta per una nuova ricetta.");
  }

  function createCraftedItem(ids) {
    const sorted = ids.slice().sort();
    const recipeKey = sorted.join("+");
    const hash = hashString(recipeKey);

    const resultId = MOD + "_" +
      sorted.map(cleanId).join("_and_");

    const resultName = "Crafter " + hash.slice(0, 6);
    const color = choose(COLOR_PALETTE, recipeKey + "|color");
    const shape = choose(SHAPES, recipeKey + "|shape");

    // Evita di creare nuovamente lo stesso ingrediente.
    const all = registry();

    if (all && all[resultId]) {
      console.info(
        "[Crafter] Il risultato esiste già:",
        resultId
      );
      reset();
      return;
    }

    const data = {
      name: resultName,
      color: color,
      innerColor: "#ffffff",
      type: "solid",
      shape: shape
    };

    try {
      // Registra il nuovo ingrediente nel gioco.
      addIngredient(resultId, data);

      // Registra la ricetta usando la sintassi del repository.
      addRecipe(recipeKey, resultId);

      console.info("[Crafter] Ricetta registrata:", {
        ingredients: sorted,
        recipe: recipeKey,
        result: resultId,
        name: resultName,
        shape: shape,
        color: color
      });

      window.alert(
        "CRAFTING COMPLETATO!\n\n" +
        "Ingredienti:\n" +
        sorted.map(function (id) {
          return "• " + ingredientName(id);
        }).join("\n") +
        "\n\nRisultato: " + resultName +
        "\nID: " + resultId +
        "\nForma: " + shape
      );
    } catch (error) {
      console.error("[Crafter] Errore nel crafting:", error);

      window.alert(
        "Errore durante il crafting.\n" +
        "Controlla la console del browser."
      );
    }

    reset();
  }

  function crafter(placed) {
    if (crafting) return;

    const id = getIngredientId(placed);

    if (!id) {
      console.warn(
        "[Crafter] Impossibile identificare l'ingrediente:",
        placed
      );
      return;
    }

    // Evita doppie chiamate ravvicinate sullo stesso elemento.
    const now = Date.now();

    if (id === lastId && now - lastTime < 180) {
      return;
    }

    lastId = id;
    lastTime = now;

    if (selected.includes(id)) {
      console.info(
        "[Crafter] Ingrediente già selezionato:",
        ingredientName(id)
      );
      return;
    }

    selected.push(id);
    showSelection();

    if (selected.length < MAX_INGREDIENTS) {
      console.info(
        "[Crafter] Clicca altri " +
        (MAX_INGREDIENTS - selected.length) +
        " ingredienti."
      );
      return;
    }

    crafting = true;
    createCraftedItem(selected.slice());
  }

  addTool(TOOL_ID, {
    name: "Crafter",
    color: "#4caf50",
    shape: "cube",
    func: crafter
  });

  console.info(
    "[Crafter] Caricato! Seleziona 3 ingredienti distinti."
  );
})();
