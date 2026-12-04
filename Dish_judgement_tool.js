
/* ============================================================
   DISH COMPOSER & TESTER v3.0
   Infinite Chef R74+
   - Estrazione degli ID dei componenti
   - Generazione creativa di ricette
   - Stima del costo
   - Valutazione professionale e severa
   - Varianti e catalogo delle ricette
   - Registrazione tramite API disponibili
   ============================================================ */

(function () {
    "use strict";

    const TOOL_ID = "dish_composer_tester";
    const VERSION = "3.0.0";

    const state = {
        recipes: [],
        experiments: 0,
        lastRecipe: null
    };

    const FLAVORS = {
        sweet: {
            terms: [
                "sugar", "honey", "syrup", "chocolate", "maple",
                "caramel", "cake", "cookie", "fruit", "berry",
                "sweet", "jam", "candy", "fudge", "pandan",
                "pear", "apple", "lychee", "mango", "pineapple"
            ],
            labels: ["dolce", "caramellato", "avvolgente"]
        },
        savory: {
            terms: [
                "salt", "soy", "cheese", "meat", "chicken", "fish",
                "mushroom", "broth", "rice", "tofu", "noodle",
                "garlic", "onion", "sauce", "egg", "bread", "beef"
            ],
            labels: ["sapido", "ricco", "umami"]
        },
        spicy: {
            terms: [
                "chili", "pepper", "curry", "ginger", "cinnamon",
                "clove", "turmeric", "spice", "sambal", "galangal",
                "mustard", "wasabi"
            ],
            labels: ["piccante", "speziato", "intenso"]
        },
        fresh: {
            terms: [
                "lime", "lemon", "calamansi", "mint", "basil",
                "leaf", "herb", "cucumber", "apple", "pear",
                "coconut", "pandan", "orange", "lime"
            ],
            labels: ["fresco", "agrumato", "erbaceo"]
        },
        creamy: {
            terms: [
                "milk", "cream", "butter", "cheese", "coconut",
                "yogurt", "custard", "tofu", "cream cheese"
            ],
            labels: ["cremoso", "vellutato", "morbido"]
        },
        earthy: {
            terms: [
                "mushroom", "coffee", "tea", "nut", "chestnut",
                "roast", "sesame", "bean", "root", "beet",
                "earth", "lentil"
            ],
            labels: ["terroso", "tostato", "profondo"]
        },
        sour: {
            terms: [
                "lemon", "lime", "vinegar", "tamarind", "yogurt",
                "sour", "cranberry", "calamansi", "pickled"
            ],
            labels: ["acidulo", "vivace", "agrumato"]
        }
    };

    const NAME_A = [
        "Nebula", "Golden", "Quantum", "Midnight", "Crystal",
        "Velvet", "Infinite", "Cosmic", "Emerald", "Dream",
        "Royal", "Electric", "Secret", "Wild", "Nova",
        "Sapphire", "Obsidian", "Aurora", "Celestial", "Prismatic"
    ];

    const NAME_B = [
        "Fusion", "Symphony", "Delight", "Miracle", "Creation",
        "Odyssey", "Harmony", "Surprise", "Masterpiece",
        "Wonder", "Experiment", "Medley", "Discovery", "Alchemy"
    ];

    const METHODS = [
        "Assemblaggio creativo",
        "Miscelazione progressiva",
        "Stratificazione aromatica",
        "Fusione sperimentale",
        "Composizione a strati",
        "Bilanciamento delle componenti"
    ];

    const COLORS = [
        "#F08A5D", "#6A8CAF", "#A1C181", "#C38DCC",
        "#F4C95D", "#E76F8A", "#68C3D4", "#B8A1D9"
    ];

    const TECHNIQUES = [
        "Definire una base, aggiungere gli elementi dominanti e rifinire il profilo.",
        "Bilanciare le componenti principali prima di aggiungere gli aromi secondari.",
        "Combinare gradualmente gli ingredienti e confrontare il risultato con una variante.",
        "Separare gli elementi dominanti dagli accenti aromatici e valutare il contrasto.",
        "Creare una struttura coerente e verificare se ogni ingrediente ha una funzione."
    ];

    // ----------------------------------------------------------
    // 1. Accesso alle API del gioco
    // ----------------------------------------------------------

    function getRegistry() {
        if (typeof ingredients !== "undefined" && ingredients) {
            return ingredients;
        }

        if (typeof window !== "undefined" && window.ingredients) {
            return window.ingredients;
        }

        return null;
    }

    function getDefinition(id) {
        const registry = getRegistry();
        if (!registry || !id) return null;
        return registry[id] || null;
    }

    function hasAddIngredient() {
        return typeof addIngredient === "function" ||
            (typeof window !== "undefined" &&
             typeof window.addIngredient === "function");
    }

    function hasAddRecipe() {
        return typeof addRecipe === "function" ||
            (typeof window !== "undefined" &&
             typeof window.addRecipe === "function");
    }

    function callAddIngredient(id, definition) {
        if (typeof addIngredient === "function") {
            return addIngredient(id, definition);
        }

        if (typeof window !== "undefined" &&
            typeof window.addIngredient === "function") {
            return window.addIngredient(id, definition);
        }

        throw new Error("API addIngredient non disponibile");
    }

    function callAddRecipe(key, result) {
        if (typeof addRecipe === "function") {
            return addRecipe(key, result);
        }

        if (typeof window !== "undefined" &&
            typeof window.addRecipe === "function") {
            return window.addRecipe(key, result);
        }

        throw new Error("API addRecipe non disponibile");
    }

    function choose(list) {
        return list[Math.floor(Math.random() * list.length)];
    }

    function normalizeId(value) {
        if (typeof value !== "string") return null;

        const id = value.trim();
        if (!id || id.length > 200) return null;

        return id;
    }

    // ----------------------------------------------------------
    // 2. Estrazione degli ID dei componenti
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
        const found = new Set();
        const visited = new WeakSet();
        const registry = getRegistry();

        let nodesVisited = 0;
        const MAX_NODES = 5000;
        const MAX_DEPTH = 20;

        function addCandidate(value, explicit) {
            const id = normalizeId(value);
            if (!id) return;

            if (
                explicit ||
                !registry ||
                Object.prototype.hasOwnProperty.call(registry, id)
            ) {
                found.add(id);
            }
        }

        function walk(value, depth) {
            if (value == null) return;
            if (depth > MAX_DEPTH || nodesVisited >= MAX_NODES) return;

            if (typeof value === "string") {
                addCandidate(value, false);
                return;
            }

            if (typeof value !== "object") return;
            if (visited.has(value)) return;

            visited.add(value);
            nodesVisited++;

            if (Array.isArray(value)) {
                value.forEach(item => walk(item, depth + 1));
                return;
            }

            for (const key of ID_KEYS) {
                if (!Object.prototype.hasOwnProperty.call(value, key)) {
                    continue;
                }

                const candidate = value[key];

                if (typeof candidate === "string") {
                    addCandidate(candidate, true);
                } else if (candidate && typeof candidate === "object") {
                    walk(candidate, depth + 1);
                }
            }

            for (const key of COLLECTION_KEYS) {
                if (Object.prototype.hasOwnProperty.call(value, key)) {
                    walk(value[key], depth + 1);
                }
            }
        }

        walk(root, 0);

        return {
            ids: Array.from(found).sort(),
            nodesVisited
        };
    }

    // ----------------------------------------------------------
    // 3. Analisi delle definizioni
    // ----------------------------------------------------------

    function getIngredientText(id) {
        const def = getDefinition(id) || {};

        return [
            id,
            def.name,
            def.label,
            def.type,
            def.category,
            def.description
        ].filter(Boolean).join(" ").toLowerCase();
    }

    function classify(ids) {
        const groups = {};

        Object.keys(FLAVORS).forEach(key => {
            groups[key] = [];
        });

        groups.unknown = [];

        for (const id of ids) {
            const text = getIngredientText(id);
            let matched = false;

            for (const [flavor, data] of Object.entries(FLAVORS)) {
                if (data.terms.some(term => text.includes(term))) {
                    groups[flavor].push(id);
                    matched = true;
                }
            }

            if (!matched) groups.unknown.push(id);
        }

        return groups;
    }

    function displayName(id) {
        const def = getDefinition(id);

        if (def && (def.name || def.label)) {
            return String(def.name || def.label);
        }

        return id.replace(/[_-]+/g, " ");
    }

    // ----------------------------------------------------------
    // 4. Stima del costo
    // ----------------------------------------------------------

    function estimateCost(ids) {
        const registry = getRegistry();

        let actualTotal = 0;
        let knownCount = 0;
        let estimatedCount = 0;

        for (const id of ids) {
            const def = getDefinition(id);

            // Non assume che tutti i campi siano equivalenti:
            // usa un valore numerico solo se è esplicitamente presente.
            const candidates = def
                ? [def.cost, def.price, def.value]
                : [];

            const numeric = candidates.find(value =>
                typeof value === "number" &&
                Number.isFinite(value) &&
                value >= 0
            );

            if (numeric !== undefined) {
                actualTotal += numeric;
                knownCount++;
            } else {
                estimatedCount++;
            }
        }

        // Stima interna trasparente: non è il prezzo ufficiale del gioco.
        // Ogni componente ignoto vale 1 unità stimata; si aggiunge
        // un piccolo costo di composizione per le ricette più lunghe.
        const estimatedTotal =
            actualTotal + estimatedCount +
            Math.max(0, ids.length - 1) * 0.5;

        return {
            value: Math.round(estimatedTotal * 100) / 100,
            unit: "unità stimate",
            confidence: estimatedCount === 0 && ids.length > 0
                ? "Basata sui valori numerici degli ingredienti"
                : "Stima euristica; alcuni costi reali non sono disponibili",
            knownIngredients: knownCount,
            estimatedIngredients: estimatedCount,
            registryAvailable: !!registry
        };
    }

    // ----------------------------------------------------------
    // 5. Valutazione professionale
    // ----------------------------------------------------------

    function evaluateRecipe(ids, groups, cost) {
        const count = ids.length;
        const flavors = Object.keys(FLAVORS)
            .filter(key => groups[key].length > 0);

        const recognizedCount = count - groups.unknown.length;
        const recognizedRatio = count
            ? recognizedCount / count
            : 0;

        const dominantCount = Math.max(
            0,
            ...Object.keys(FLAVORS).map(key => groups[key].length)
        );

        const dominance = count ? dominantCount / count : 1;

        const criteria = [
            {
                name: "Struttura della ricetta",
                weight: 20,
                score: count >= 3 && count <= 8 ? 100
                    : count === 2 || count === 9 ? 65
                    : count > 0 ? 30 : 0,
                reason: count >= 3 && count <= 8
                    ? "Numero di ingredienti adeguato per una ricetta sperimentale"
                    : "Composizione troppo semplice o eccessivamente complessa"
            },
            {
                name: "Identificazione degli ingredienti",
                weight: 20,
                score: Math.round(recognizedRatio * 100),
                reason: recognizedCount + " di " + count +
                    " ingredienti classificati"
            },
            {
                name: "Diversità aromatica",
                weight: 20,
                score: Math.min(100, flavors.length * 25),
                reason: flavors.length
                    ? flavors.length + " famiglie aromatiche individuate"
                    : "Nessuna famiglia aromatica riconosciuta"
            },
            {
                name: "Equilibrio potenziale",
                weight: 20,
                score: count <= 1 ? 10
                    : dominance > 0.8 ? 25
                    : dominance > 0.6 ? 55
                    : 85,
                reason: "Dominanza massima di una famiglia: " +
                    Math.round(dominance * 100) + "%"
            },
            {
                name: "Affidabilità dei dati",
                weight: 10,
                score: cost.estimatedIngredients === 0 &&
                    count > 0 ? 100
                    : cost.knownIngredients > 0 ? 55
                    : 25,
                reason: cost.knownIngredients + " costi noti, " +
                    cost.estimatedIngredients + " stimati"
            },
            {
                name: "Riproducibilità",
                weight: 10,
                score: count > 0 &&
                    new Set(ids).size === count ? 100 : 30,
                reason: "Valutazione strutturale, non una prova di cottura"
            }
        ];

        const weightTotal = criteria.reduce(
            (sum, item) => sum + item.weight, 0
        );

        const score = Math.round(
            criteria.reduce(
                (sum, item) => sum + item.score * item.weight,
                0
            ) / weightTotal
        );

        const issues = [];

        if (count < 2) {
            issues.push("Numero di ingredienti insufficiente");
        }

        if (groups.unknown.length) {
            issues.push(
                "Ingredienti non classificati: " +
                groups.unknown.map(displayName).join(", ")
            );
        }

        if (flavors.length < 2) {
            issues.push("Diversità aromatica limitata");
        }

        if (dominance > 0.8 && count > 1) {
            issues.push("Possibile squilibrio del profilo aromatico");
        }

        if (cost.estimatedIngredients > 0) {
            issues.push("Costo parzialmente o interamente stimato");
        }

        return {
            score,
            grade: score >= 90 ? "A"
                : score >= 80 ? "B"
                : score >= 70 ? "C"
                : score >= 60 ? "D"
                : "F",
            verdict: score >= 90 ? "Eccellente sul piano strutturale"
                : score >= 80 ? "Promettente"
                : score >= 70 ? "Accettabile, da perfezionare"
                : score >= 60 ? "Debole"
                : "Non approvato",
            criteria,
            issues,
            flavorFamilies: flavors
        };
    }

    // ----------------------------------------------------------
    // 6. Generazione creativa
    // ----------------------------------------------------------

    function makeRecipeId() {
        return "dct_" + Date.now().toString(36) + "_" +
            Math.random().toString(36).slice(2, 8);
    }

    function generateRecipe(ids) {
        const groups = classify(ids);
        const cost = estimateCost(ids);
        const evaluation = evaluateRecipe(ids, groups, cost);

        const flavorProfile = Object.keys(FLAVORS)
            .filter(key => groups[key].length > 0)
            .map(key => choose(FLAVORS[key].labels));

        const steps = [
            "Componenti: " + ids.map(displayName).join(", ") + ".",
            choose(TECHNIQUES)
        ];

        for (const [flavor, label] of Object.entries(FLAVORS)) {
            if (groups[flavor].length > 0) {
                steps.push(
                    "Valutare il contributo " +
                    label.labels[0] + " di " +
                    groups[flavor].map(displayName).join(", ") + "."
                );
            }
        }

        steps.push(
            "Metodo sperimentale: " + choose(METHODS) + "."
        );

        steps.push(
            "Verificare separatamente gusto, consistenza, " +
            "compatibilità degli ingredienti e risultato finale."
        );

        return {
            id: makeRecipeId(),
            title: choose(NAME_A) + " " + choose(NAME_B),
            version: VERSION,
            components: ids.slice(),
            componentNames: ids.map(displayName),
            flavorProfile,
            method: choose(METHODS),
            steps,
            estimatedCost: cost,
            evaluation,
            createdAt: new Date().toISOString(),
            status: "experimental"
        };
    }

    function generateVariants(recipe, amount) {
        const variants = [];
        const registry = getRegistry();
        const knownIds = registry ? Object.keys(registry) : [];

        for (let i = 0; i < amount; i++) {
            const ids = recipe.components.slice();

            if (ids.length > 0 && knownIds.length > ids.length) {
                const candidates = knownIds.filter(
                    id => !ids.includes(id)
                );

                if (candidates.length) {
                    const index = Math.floor(Math.random() * ids.length);
                    ids[index] = choose(candidates);
                }
            }

            const variant = generateRecipe(
                Array.from(new Set(ids)).sort()
            );

            variant.title = recipe.title + " - Variante " + (i + 1);
            variant.parentRecipe = recipe.id;

            variants.push(variant);
        }

        return variants;
    }

    // ----------------------------------------------------------
    // 7. Catalogo e diagnostica
    // ----------------------------------------------------------

    function saveRecipe(recipe) {
        state.recipes.push(recipe);
        state.lastRecipe = recipe;
        state.experiments++;

        if (state.recipes.length > 300) {
            state.recipes.shift();
        }
    }

    function printRecipe(recipe) {
        console.group("[DCT] " + recipe.title);

        console.log("ID:", recipe.id);
        console.log("Componenti:", recipe.componentNames);
        console.log(
            "Costo:",
            recipe.estimatedCost.value,
            recipe.estimatedCost.unit
        );
        console.log("Affidabilità costo:", recipe.estimatedCost.confidence);
        console.log(
            "Valutazione:",
            recipe.evaluation.score + "/100",
            "(" + recipe.evaluation.grade + ")"
        );
        console.log("Giudizio:", recipe.evaluation.verdict);
        console.log("Profilo:", recipe.flavorProfile.join(", "));
        console.log("Metodo:", recipe.method);

        console.group("Criteri di valutazione");
        recipe.evaluation.criteria.forEach(item => {
            console.log(
                item.name + ": " + item.score + "/100",
                "| Peso: " + item.weight + "%",
                "| " + item.reason
            );
        });
        console.groupEnd();

        if (recipe.evaluation.issues.length) {
            console.warn("Criticità:", recipe.evaluation.issues);
        }

        console.group("Passaggi suggeriti");
        recipe.steps.forEach((step, index) => {
            console.log((index + 1) + ". " + step);
        });
        console.groupEnd();

        console.groupEnd();
    }

    // ----------------------------------------------------------
    // 8. Registrazione nel gioco
    // ----------------------------------------------------------

    function registerRecipe(recipe) {
        if (!hasAddIngredient()) {
            return {
                success: false,
                reason: "API addIngredient non disponibile"
            };
        }

        const registry = getRegistry();
        let outputId = recipe.id.replace(/[^a-z0-9_]/gi, "_");

        if (registry && Object.prototype.hasOwnProperty.call(
            registry, outputId
        )) {
            outputId += "_" + Math.random().toString(36).slice(2, 6);
        }

        const definition = {
            name: recipe.title,
            type: recipe.components[0],
            color: choose(COLORS)
        };

        // Non assegna un campo cost arbitrario: il motore potrebbe
        // non riconoscerlo. Il costo stimato resta nel catalogo DCT.
        try {
            callAddIngredient(outputId, definition);
        } catch (error) {
            return {
                success: false,
                reason: "Registrazione ingrediente fallita: " +
                    String(error)
            };
        }

        if (!hasAddRecipe()) {
            return {
                success: false,
                ingredientRegistered: true,
                outputId,
                reason: "Ingrediente registrato; addRecipe non disponibile"
            };
        }

        try {
            callAddRecipe(recipe.components.join("+"), outputId);

            return {
                success: true,
                outputId,
                note: "Chiamata addRecipe effettuata; " +
                    "la comparsa effettiva dipende dal motore"
            };
        } catch (error) {
            return {
                success: false,
                ingredientRegistered: true,
                outputId,
                reason: "Registrazione ricetta fallita: " + String(error)
            };
        }
    }

    // ----------------------------------------------------------
    // 9. Esecuzione principale
    // ----------------------------------------------------------

    function compose(placed) {
        console.log("[DCT] Attivazione del simulatore.");

        const extraction = extractIds(placed);
        const ids = extraction.ids;

        console.log(
            "[DCT] Nodi analizzati:",
            extraction.nodesVisited
        );
        console.log("[DCT] ID trovati:", ids);

        if (!ids.length) {
            console.warn(
                "[DCT] Nessun ID riconosciuto nell'oggetto ricevuto.",
                placed
            );

            return {
                success: false,
                reason: "Nessun ID componente identificabile"
            };
        }

        const recipe = generateRecipe(ids);
        saveRecipe(recipe);
        printRecipe(recipe);

        const variants = generateVariants(recipe, 3);

        variants.forEach(saveRecipe);

        console.log(
            "[DCT] Varianti generate:",
            variants.map(item => item.title)
        );

        const registration = registerRecipe(recipe);
        console.log("[DCT] Esito registrazione:", registration);

        return {
            success: true,
            recipe,
            variants,
            registration
        };
    }

    // ----------------------------------------------------------
    // 10. API pubblica per altri script
    // ----------------------------------------------------------

    const api = {
        version: VERSION,
        compose,
        extractIds,
        generateRecipe,
        generateVariants,
        evaluateRecipe,
        estimateCost,
        registerRecipe,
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
    // 11. Registrazione dello strumento
    // ----------------------------------------------------------

    if (typeof addTool !== "function") {
        console.error("[DCT] addTool non disponibile.");
        return;
    }

    addTool(TOOL_ID, {
        func: function (placed) {
            return compose(placed);
        }
    });

    console.log("[DCT] v" + VERSION + " caricato correttamente.");
})();
