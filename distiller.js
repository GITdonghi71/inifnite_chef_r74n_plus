
// distiller.js — Infinite Chef r74n
// Mod fantasy compatibile con le ricette condivise del gioco.
// Usa ricette esplicite e risultati di tipo liquid.

(() => {
  "use strict";

  const MOD = "FantasyDistiller";

  // Liquidi fantasy: possono essere ingredienti di altre ricette.
  const liquids = [
    ["Moonlit Essence", "🌙"],
    ["Cloudberry Elixir", "🫐"],
    ["Prismatic Dew", "💎"],
    ["Aurora Nectar", "🌈"],
    ["Frostflower Extract", "❄️"],
    ["Stardust Tonic", "🌟"],
    ["Dreammist", "🌫️"],
    ["Sunpetal Hydrosol", "🌼"]
  ];

  const methods = [
    "Lunar Distillation",
    "Crystal Filtration",
    "Cloud Separation",
    "Astral Refinement"
  ];

  // Evita di interrompere il caricamento se un elemento esiste già.
  function addLiquid(name, emoji) {
    if (typeof addIngredient !== "function") return;

    try {
      addIngredient(name, {
        emoji,
        type: "liquid",
        mod: MOD
      });
    } catch (error) {
      console.warn(`[${MOD}] Registrazione di ${name} non riuscita`, error);
    }
  }

  liquids.forEach(([name, emoji]) => addLiquid(name, emoji));

  // Gli strumenti sono etichette fantasy per ricette specifiche.
  if (typeof addIngredient === "function") {
    methods.forEach((name, i) => {
      try {
        addIngredient(name, {
          emoji: ["🌙", "🔷", "☁️", "✨"][i],
          type: "tool",
          mod: MOD
        });
      } catch (error) {
        console.warn(`[${MOD}] Strumento non registrato: ${name}`);
      }
    });
  }

  // Ogni ricetta usa quattro ingredienti e un metodo fantasy.
  // I risultati possono essere riutilizzati nelle ricette successive.
  const recipes = [
    ["Moonpetal+Cloudberry+Starwater+Glowmoss+Lunar Distillation",
      "Moonlit Essence"],

    ["Cloudberry+Frost Nectar+Sunstone Dust+Crystal Dew+Crystal Filtration",
      "Cloudberry Elixir"],

    ["Starwater+Glowmoss+Dream Orchid+Crystal Dew+Cloud Separation",
      "Prismatic Dew"],

    ["Moonpetal+Frost Nectar+Sunstone Dust+Dream Orchid+Astral Refinement",
      "Aurora Nectar"],

    ["Cloudberry+Starwater+Glowmoss+Crystal Dew+Lunar Distillation",
      "Frostflower Extract"],

    ["Moonpetal+Cloudberry+Sunstone Dust+Dream Orchid+Crystal Filtration",
      "Stardust Tonic"],

    ["Starwater+Frost Nectar+Glowmoss+Dream Orchid+Cloud Separation",
      "Dreammist"],

    ["Moonpetal+Crystal Dew+Sunstone Dust+Cloudberry+Astral Refinement",
      "Sunpetal Hydrosol"],

    // Esempio di catena: liquidi prodotti usati come ingredienti.
    ["Moonlit Essence+Cloudberry Elixir+Prismatic Dew+Starwater+Astral Refinement",
      "Aurora Nectar"],

    ["Aurora Nectar+Frostflower Extract+Dreammist+Crystal Dew+Crystal Filtration",
      "Moonlit Essence"]
  ];

  if (typeof addRecipe === "function") {
    recipes.forEach(([inputs, output]) => {
      try {
        addRecipe(inputs, output);
      } catch (error) {
        console.warn(`[${MOD}] Ricetta non registrata: ${output}`, error);
      }
    });
  }

  console.info(`[${MOD}] Caricata.`);
})();
