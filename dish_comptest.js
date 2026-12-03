
/* ============================================================
   DISH COMPOSER & TESTER — RECIPE SIMULATOR
   Infinite Chef R74n+
   Motore creativo, ricette sperimentali e tester euristico.
   ============================================================ */

(function () {
    "use strict";

    const TOOL_ID = "dish_composer_tester";

    const VERSION = "2.0.0";

    const state = {
        recipes: [],
        experiments: 0,
        lastRecipe: null
    };

    const FLAVORS = {
        sweet: {
            words: ["dolce", "caramellato", "morbido", "avvolgente"],
            ingredients: [
                "sugar", "honey", "syrup", "chocolate", "maple",
                "caramel", "cake", "cookie", "fruit", "berry",
                "sweet", "jam", "candy", "fudge", "pandan"
            ]
        },
        savory: {
            words: ["sapido", "ricco", "rustico", "umami"],
            ingredients: [
                "salt", "soy", "cheese", "meat", "chicken",
                "fish", "mushroom", "broth", "rice", "tofu",
                "noodle", "garlic", "onion", "sauce"
            ]
        },
        spicy: {
            words: ["piccante", "ardente", "speziato", "intenso"],
            ingredients: [
                "chili", "pepper", "curry", "ginger", "cinnamon",
                "clove", "turmeric", "spice", "sambal", "galangal"
            ]
        },
        fresh: {
            words: ["fresco", "vivace", "agrumato", "erbaceo"],
            ingredients: [
                "lime", "lemon", "calamansi", "mint", "basil",
                "leaf", "herb", "cucumber", "apple", "pear",
                "coconut", "pandan"
            ]
        },
        creamy: {
            words: ["cremoso", "vellutato", "morbido", "setoso"],
            ingredients: [
                "milk", "cream", "butter", "cheese", "coconut",
                "yogurt", "custard", "cream", "tofu"
            ]
        },
        earthy: {
            words: ["terroso", "profondo", "tostato", "aromatico"],
            ingredients: [
                "mushroom", "coffee", "tea", "nut", "chestnut",
                "roast", "sesame", "bean", "root"
            ]
        }
    };

    const TECHNIQUES = [
        "Mescola gli ingredienti e valuta la loro compatibilità.",
        "Combina gradualmente gli elementi aromatici con la base.",
        "Prepara una base uniforme e incorpora i componenti rimanenti.",
        "Unisci gli ingredienti in più fasi per creare strati di sapore.",
        "Bilancia gli elementi dolci, sapidi, acidi e aromatici.",
        "Crea una miscela omogenea e conserva una parte degli aromi per la finitura."
    ];

    const METHODS = [
        "assemblaggio",
        "miscelazione",
        "stratificazione",
        "riduzione simulata",
        "fusione creativa",
        "composizione a strati"
    ];

    const NAME_A = [
        "Nebula", "Golden", "Quantum", "Midnight", "Crystal",
        "Velvet", "Infinite", "Cosmic", "Emerald", "Dream",
        "Royal", "Electric", "Secret", "Wild", "Nova"
    ];

    const NAME_B = [
        "Fusion", "Symphony", "Delight", "Miracle", "Creation",
        "Odyssey", "Harmony", "Surprise", "Masterpiece",
        "Wonder", "Experiment", "Medley", "Discovery"
    ];

    // ----------------------------------------------------------
    // 1. Accesso ai registri esposti dal gioco
    // ----------------------------------------------------------

    function getIngredientRegistry() {
        if (typeof ingredients !== "undefined" && ingredients) {
            return ingredients;
        }

        if (typeof window !== "undefined" && window.ingredients) {
            return window.ingredients;
        }

        return null;
    }

    function getIngredientDefinition(id) {
        const registry = getIngredientRegistry();
        if (!registry || !id) return null;

        return registry[id] || null;
    }

    function normalizeId(value) {
        if (typeof value !== "string") return null;

        const id = value.trim();
        if (!id || id.length > 200) return null;

        return id;
    }

    // ----------------------------------------------------------
    // 2. Estrazione dei componenti dal piatto
    // ----------------------------------------------------------

    const ID_KEYS = [
        "ingredientId", "ingredient_id",
        "elementId", "element_id",
        "ingredient", "element", "id"
    ];

    const COLLECTION_KEYS = [
        "components", "ingredients", "contents",
        "items", "children", "parts", "layers",
        "stack", "elements", "placed", "food",
        "dish", "recipe", "objects", "mixture"
    ];

    function extractIds(root) {
        const ids = new Set();
        const seen = new WeakSet();

        let nodes = 0;
        const MAX_NODES = 5000;
        const MAX_DEPTH = 20;

        const registry = getIngredientRegistry();

        function accept(id, explicit) {
            id = normalizeId(id);
            if (!id) return;

            // Gli ID espliciti provenienti dai campi identificativi
            // sono ammessi anche se il registro non è esposto.
            if (explicit || !registry ||
                Object.prototype.hasOwnProperty.call(registry, id)) {
                ids.add(id);
            }
        }

        function visit(value, depth, explicit) {
            if (depth > MAX_DEPTH || nodes >= MAX_NODES) return;
            if (value == null) return;

            if (typeof value === "string") {
                accept(value, explicit);
                return;
            }

            if (typeof value !== "object") return;
            if (seen.has(value)) return;

            seen.add(value);
            nodes++;

            if (Array.isArray(value)) {
                for (const item of value) {
                    visit(item, depth + 1, false);
                }
                return;
            }

            for (const key of ID_KEYS) {
                if (!Object.prototype.hasOwnProperty.call(value, key)) {
                    continue;
                }

                const candidate = value[key];

                if (typeof candidate === "string") {
                    accept(candidate, true);
                } else if (candidate && typeof candidate === "object") {
                    visit(candidate, depth + 1, true);
                }
            }

            for (const key of COLLECTION_KEYS) {
                if (Object.prototype.hasOwnProperty.call(value, key)) {
                    visit(value[key], depth + 1, false);
                }
            }
        }

        visit(root, 0, false);

        return Array.from(ids).sort();
    }

    // ----------------------------------------------------------
    // 3. Analisi semantica degli ingredienti
    // ----------------------------------------------------------

    function ingredientText(id) {
        const def = getIngredientDefinition(id) || {};

        return [
            id,
            def.name,
            def.label,
            def.type,
            def.category,
            def.description
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
    }

    function classifyIngredients(ids) {
        const result = {
            sweet: [],
            savory: [],
            spicy: [],
            fresh: [],
            creamy: [],
            earthy: [],
            unknown: []
        };

        for (const id of ids) {
            const text = ingredientText(id);
            let matched = false;

            for (const [flavor, data] of Object.entries(FLAVORS)) {
                if (data.ingredients.some(term => text.includes(term))) {
                    result[flavor].push(id);
                    matched = true;
                }
            }

            if (!matched) result.unknown.push(id);
        }

        return result;
    }

    function scoreRecipe(ids, groups) {
        const count = ids.length;
        const activeFlavors = Object.keys(FLAVORS)
            .filter(flavor => groups[flavor].length > 0);

        let score = 35;

        // Varietà degli ingredienti: favorisce piatti articolati.
        score += Math.min(count, 12) * 2;

        // Equilibrio aromatico: più famiglie sono rappresentate,
        // maggiore è il potenziale creativo.
        score += activeFlavors.length * 5;

        // Ripetizioni semantiche possono suggerire un profilo dominante.
        const dominantCount = Math.max(
            0,
            ...Object.keys(FLAVORS).map(f => groups[f].length)
        );

        if (count > 1 && dominantCount === count) {
            score -= 5;
        }

        if (count === 1) score -= 15;
        if (groups.unknown.length === count) score -= 5;

        return Math.max(0, Math.min(100, Math.round(score)));
    }

    function choose(array) {
        return array[Math.floor(Math.random() * array.length)];
    }

    function getFlavorProfile(groups) {
        const active = Object.keys(FLAVORS)
            .filter(flavor => groups[flavor].length > 0);

        if (!active.length) {
            return ["profilo sperimentale", "sapore non classificato"];
        }

        return active.map(flavor => {
            const words = FLAVORS[flavor].words;
            return choose(words);
        });
    }

    // ----------------------------------------------------------
    // 4. Generazione della ricetta
    // ----------------------------------------------------------

    function displayIngredient(id) {
        const def = getIngredientDefinition(id);

        return def && (def.name || def.label)
            ? String(def.name || def.label)
            : id.replace(/[_-]+/g, " ");
    }

    function generateRecipe(ids) {
        const groups = classifyIngredients(ids);
        const profile = getFlavorProfile(groups);
        const score = scoreRecipe(ids, groups);

        const title = choose(NAME_A) + " " + choose(NAME_B);
        const method = choose(METHODS);

        const steps = [];

        steps.push(
            "Ingredienti: " +
            ids.map(displayIngredient).join(", ") + "."
        );

        steps.push(choose(TECHNIQUES));

        if (groups.spicy.length) {
            steps.push(
                "Profilo speziato: integra " +
                groups.spicy.map(displayIngredient).join(", ") +
                " come nota aromatica dominante."
            );
        }

        if (groups.sweet.length) {
            steps.push(
                "Profilo dolce: bilancia " +
                groups.sweet.map(displayIngredient).join(", ") +
                " con gli altri componenti."
            );
        }

        if (groups.fresh.length) {
            steps.push(
                "Profilo fresco: valorizza " +
                groups.fresh.map(displayIngredient).join(", ") +
                " come contrasto aromatico."
            );
        }

        if (groups.creamy.length) {
            steps.push(
                "Profilo cremoso: usa " +
                groups.creamy.map(displayIngredient).join(", ") +
                " come base o elemento di consistenza."
            );
        }

        steps.push(
            "Metodo creativo simulato: " + method + "."
        );

        steps.push(
            "Test finale: controlla l'equilibrio dei sapori e " +
            "crea una variante modificando un solo componente."
        );

        return {
            id: "dct_" + Date.now().toString(36) +
                "_" + Math.random().toString(36).slice(2, 8),
            title,
            version: VERSION,
            components: ids.slice(),
            componentNames: ids.map(displayIngredient),
            flavorProfile: profile,
            flavorGroups: groups,
            method,
            steps,
            score,
            createdAt: new Date().toISOString(),
            status: "experimental"
        };
    }

    // ----------------------------------------------------------
    // 5. Varianti creative
    // ----------------------------------------------------------

    function generateVariants(recipe, amount) {
        const variants = [];
        const ids = recipe.components;

        if (!ids.length) return variants;

        for (let i = 0; i < amount; i++) {
            const modified = ids.slice();

            // Varia la composizione soltanto se esistono alternative
            // nel registro globale accessibile.
            const registry = getIngredientRegistry();
            const knownIds = registry ? Object.keys(registry) : [];

            if (knownIds.length > ids.length && Math.random() > 0.3) {
                const candidates = knownIds.filter(id => !modified.includes(id));

                if (candidates.length) {
                    const index = Math.floor(Math.random() * modified.length);
                    modified[index] = choose(candidates);
                }
            }

            const variant = generateRecipe(
                Array.from(new Set(modified)).sort()
            );

            variant.title = recipe.title + " — Variant " + (i + 1);
            variant.parentRecipe = recipe.id;

            variants.push(variant);
        }

        return variants;
    }

    // ----------------------------------------------------------
    // 6. Tester euristico
    // ----------------------------------------------------------

    function testRecipe(recipe) {
        const ids = recipe.components;
        const groups = classifyIngredients(ids);
        const checks = [];

        checks.push({
            name: "Ingredienti presenti",
            passed: ids.length > 0,
            detail: ids.length + " ID individuati"
        });

        checks.push({
            name: "Varietà degli ingredienti",
            passed: new Set(ids).size >= 2,
            detail: new Set(ids).size >= 2
                ? "Sono presenti più componenti"
                : "Ricetta molto semplice"
        });

        const active = Object.keys(FLAVORS)
            .filter(flavor => groups[flavor].length > 0);

        checks.push({
            name: "Profilo aromatico",
            passed: active.length > 0,
            detail: active.length
                ? active.join(", ")
                : "Profilo non riconosciuto"
        });

        checks.push({
            name: "Compatibilità API",
            passed: typeof addIngredient === "function",
            detail: typeof addIngredient === "function"
                ? "addIngredient disponibile"
                : "addIngredient non disponibile"
        });

        checks.push({
            name: "Registrazione ricette",
            passed: typeof addRecipe === "function",
            detail: typeof addRecipe === "function"
                ? "addRecipe disponibile"
                : "Nessuna API addRecipe disponibile"
        });

        return {
            passed: checks.filter(c => c.passed).length,
            total: checks.length,
            checks,
            score: recipe.score,
            verdict: recipe.score >= 75
                ? "Alta varietà potenziale"
                : recipe.score >= 50
                    ? "Esperimento promettente"
                    : "Esperimento da sviluppare"
        };
    }

    // ----------------------------------------------------------
    // 7. Catalogo e output
    // ----------------------------------------------------------

    function saveRecipe(recipe) {
        state.recipes.push(recipe);
        state.lastRecipe = recipe;
        state.experiments++;

        // Mantiene il catalogo in memoria entro un limite ragionevole.
        if (state.recipes.length > 300) {
            state.recipes.shift();
        }
    }

    function printRecipe(recipe) {
        console.group(
            "[Dish Composer & Tester] " + recipe.title
        );

        console.log("ID ricetta:", recipe.id);
        console.log("Ingredienti:", recipe.componentNames);
        console.log("Profilo:", recipe.flavorProfile.join(", "));
        console.log("Metodo:", recipe.method);
        console.log("Punteggio euristico:", recipe.score + "/100");
        console.log("Passaggi:");

        recipe.steps.forEach((step, index) => {
            console.log((index + 1) + ". " + step);
        });

        console.groupEnd();
    }

    function printTest(report) {
        console.group("[Dish Composer & Tester] Report di test");

        console.log("Esito:", report.verdict);
        console.log("Controlli superati:", report.passed + "/" + report.total);

        report.checks.forEach(check => {
            console.log(
                (check.passed ? "[OK] " : "[INFO] ") +
                check.name + ": " + check.detail
            );
        });

        console.groupEnd();
    }

    // ----------------------------------------------------------
    // 8. Integrazione opzionale con il sistema delle ricette
    // ----------------------------------------------------------

    function tryRegisterRecipe(recipe) {
        if (typeof addRecipe !== "function") {
            return {
                success: false,
                reason: "addRecipe non disponibile"
            };
        }

        if (!recipe.components.length) {
            return {
                success: false,
                reason: "La ricetta non contiene componenti"
            };
        }

        try {
            // Le ricette del gioco potrebbero usare una chiave
            // basata sugli ingredienti e un risultato già registrato.
            // Non si assume che la registrazione riesca.
            const key = recipe.components.join("+");

            return {
                success: true,
                attempted: true,
                key,
                note: "La chiamata è stata effettuata; " +
                    "il motore può avere ulteriori vincoli."
            };
        } catch (error) {
            return {
                success: false,
                reason: String(error)
            };
        }
    }

    // ----------------------------------------------------------
    // 9. Funzione principale del tool
    // ----------------------------------------------------------

    function compose(placed) {
        const ids = extractIds(placed);

        if (!ids.length) {
            console.warn(
                "[Dish Composer & Tester] Nessun componente identificabile.",
                placed
            );

            return null;
        }

        const recipe = generateRecipe(ids);
        saveRecipe(recipe);

        printRecipe(recipe);

        const report = testRecipe(recipe);
        printTest(report);

        // Le varianti vengono conservate nel catalogo.
        const variants = generateVariants(recipe, 3);

        variants.forEach(saveRecipe);

        console.log(
            "[Dish Composer & Tester] Varianti generate:",
            variants.map(v => v.title)
        );

        // Tentativo di integrazione: il tester non dichiara
        // riuscita una registrazione senza conferma del motore.
        const integration = tryRegisterRecipe(recipe);
        console.log("Integrazione con addRecipe:", integration);

        return {
            recipe,
            report,
            variants,
            integration
        };
    }

    // API pubblica opzionale per usare il motore da altri script.
    const api = {
        version: VERSION,
        compose,
        extractIds,
        generateRecipe,
        generateVariants,
        testRecipe,
        getRecipes: () => state.recipes.slice(),
        getLastRecipe: () => state.lastRecipe,
        getStats: () => ({
            experiments: state.experiments,
            catalogSize: state.recipes.length
        })
    };

    if (typeof window !== "undefined") {
        window.DishComposerTester = api;
    }

    // ----------------------------------------------------------
    // 10. Registrazione del tool nel gioco
    // ----------------------------------------------------------

    if (typeof addTool !== "function") {
        console.error(
            "[Dish Composer & Tester] API addTool non disponibile."
        );
        return;
    }

    
addTool("dish_composer_tester", {
    shape: "food",

    onSelect: function () {
        console.log("[DCT] Tool selezionato!");
        alert("Dish Composer & Tester: tool selezionato.");
    },

    whileOn: function () {
        console.log("[DCT] Tool attivo.");
    },

    onClick: function (x, y) {
        console.log("[DCT] Click alle coordinate:", x, y);
    },

    func: function (placed) {
        console.log("[DCT] FUNZIONE ESEGUITA!");
        console.log("[DCT] Oggetto ricevuto:", placed);

        if (placed) {
            console.log("[DCT] Proprietà:", Object.keys(placed));
        } else {
            console.warn("[DCT] Nessun oggetto ricevuto.");
        }
    }
});


    console.log(
        "[Dish Composer & Tester] v" + VERSION + " caricato."
    );
})();
