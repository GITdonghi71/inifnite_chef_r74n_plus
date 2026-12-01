/*
 * Infinite Chef r74n
 * Fantasy Liquid Lab v1.0.0
 *
 * Laboratorio di crafting per liquidi fantasy non alcolici.
 *
 * Caratteristiche:
 * - 4 ingredienti distinti per ricetta
 * - Temperature multiple di 10
 * - 12 metodi di lavorazione
 * - Risultati deterministici per ogni combinazione
 * - Database persistente, se supportato dall'ambiente
 * - Importazione ed esportazione del database
 * - Compatibilità con ingredienti registrati da altre mod,
 *   se esposti dall'API del gioco
 *
 * ATTENZIONE:
 * I metodi registerTool, registerLiquid e getIngredients
 * sono un adattatore generico. Collegarli all'API reale
 * di Infinite Chef prima di caricare la mod.
 */

(function (root) {
    "use strict";

    const MOD_ID = "fantasy_liquid_lab";
    const DB_KEY = "infinite_chef_fantasy_liquid_lab_v1";

    // =====================================================
    // 1. METODI DI LAVORAZIONE
    // =====================================================

    const METHODS = [
        {
            id: "cold_infuse",
            name: "Infusione fredda",
            min: 0,
            max: 40
        },
        {
            id: "warm_infuse",
            name: "Infusione tiepida",
            min: 30,
            max: 80
        },
        {
            id: "steam_extract",
            name: "Estrazione a vapore fantasy",
            min: 60,
            max: 120
        },
        {
            id: "crystal_filter",
            name: "Filtrazione cristallina",
            min: 10,
            max: 100
        },
        {
            id: "sonic_mix",
            name: "Miscelazione sonica",
            min: 20,
            max: 140
        },
        {
            id: "solar_brew",
            name: "Infusione solare",
            min: 20,
            max: 90
        },
        {
            id: "moon_filter",
            name: "Filtrazione lunare",
            min: 0,
            max: 60
        },
        {
            id: "vortex_mix",
            name: "Vortice rotante",
            min: 20,
            max: 160
        },
        {
            id: "glacier_press",
            name: "Pressatura glaciale",
            min: -20,
            max: 30
        },
        {
            id: "arcane_separation",
            name: "Separazione arcana",
            min: 40,
            max: 180
        },
        {
            id: "microbubble",
            name: "Microbolle",
            min: 10,
            max: 100
        },
        {
            id: "color_phase",
            name: "Trasformazione cromatica",
            min: 20,
            max: 120
        }
    ];

    // =====================================================
    // 2. TEMPERATURE DISPONIBILI
    // =====================================================

    const TEMPERATURES = [];

    for (let temperature = -20;
         temperature <= 200;
         temperature += 10) {

        TEMPERATURES.push(temperature);
    }

    // =====================================================
    // 3. PALETTE DEI LIQUIDI
    // =====================================================

    const COLORS = [
        "#73d7ff",
        "#9d8bff",
        "#ff8fc7",
        "#9be28f",
        "#ffd36e",
        "#7ee7c4",
        "#ff9d79",
        "#b8c5ff",
        "#e7a5ff",
        "#a9e5e5"
    ];

    const PREFIXES = [
        "Aurora",
        "Prisma",
        "Nebulare",
        "Cobalto",
        "Opale",
        "Lunare",
        "Solare",
        "Vortice",
        "Smeraldo",
        "Ametista",
        "Perla",
        "Zaffiro"
    ];

    const NOUNS = [
        "Essenza",
        "Sorgente",
        "Rugiada",
        "Linfa",
        "Fluido",
        "Nettare fantastico",
        "Mistura",
        "Acqua stellare",
        "Sfera liquida",
        "Fonte arcana"
    ];

    // =====================================================
    // 4. UTILITÀ
    // =====================================================

    function stableStringify(value) {
        if (value === null || typeof value !== "object") {
            return JSON.stringify(value);
        }

        if (Array.isArray(value)) {
            return "[" +
                value.map(stableStringify).join(",") +
                "]";
        }

        const keys = Object.keys(value).sort();

        return "{" + keys.map(function (key) {
            return JSON.stringify(key) +
                ":" +
                stableStringify(value[key]);
        }).join(",") + "}";
    }

    function hashString(text) {
        // Hash deterministico per identificare le ricette.
        let hash = 0x811c9dc5;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }

        return (hash >>> 0)
            .toString(16)
            .padStart(8, "0");
    }

    function cloneJSON(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // =====================================================
    // 5. DATABASE
    // =====================================================

    function loadDatabase() {
        try {
            if (typeof root.localStorage !== "undefined") {
                const saved = root.localStorage.getItem(DB_KEY);

                if (saved) {
                    const parsed = JSON.parse(saved);

                    if (
                        parsed &&
                        parsed.version === 1 &&
                        parsed.liquids &&
                        parsed.recipes
                    ) {
                        return parsed;
                    }
                }
            }
        } catch (error) {
            console.warn(
                "[Fantasy Liquid Lab] Lettura database fallita:",
                error
            );
        }

        return {
            version: 1,
            liquids: {},
            recipes: {}
        };
    }

    let database = loadDatabase();

    function saveDatabase() {
        try {
            if (typeof root.localStorage !== "undefined") {
                root.localStorage.setItem(
                    DB_KEY,
                    JSON.stringify(database)
                );

                return true;
            }
        } catch (error) {
            console.warn(
                "[Fantasy Liquid Lab] Salvataggio fallito:",
                error
            );
        }

        return false;
    }

    // =====================================================
    // 6. LETTURA INGREDIENTI
    // =====================================================

    function normalizeIngredient(item) {
        if (!item || typeof item !== "object") {
            return null;
        }

        const id = String(
            item.id ??
            item.key ??
            item.name ??
            ""
        ).trim();

        const name = String(
            item.name ??
            item.label ??
            id
        ).trim();

        if (!id || !name) {
            return null;
        }

        return {
            id: id,
            name: name,
            type: String(item.type ?? "ingredient"),
            source: String(
                item.modId ??
                item.mod ??
                item.source ??
                "unknown"
            )
        };
    }

    function getIngredients(api) {
        let source = [];

        try {
            if (api && typeof api.getIngredients === "function") {
                source = api.getIngredients() || [];
            } else if (api && Array.isArray(api.ingredients)) {
                source = api.ingredients;
            } else if (
                root.InfiniteChef &&
                Array.isArray(root.InfiniteChef.ingredients)
            ) {
                source = root.InfiniteChef.ingredients;
            }
        } catch (error) {
            console.warn(
                "[Fantasy Liquid Lab] Lettura ingredienti fallita:",
                error
            );
        }

        const seen = new Set();

        return source.map(normalizeIngredient).filter(function (item) {
            if (!item || seen.has(item.id)) {
                return false;
            }

            seen.add(item.id);
            return true;
        });
    }

    // =====================================================
    // 7. CHIAVE UNIVOCA DELLA RICETTA
    // =====================================================

    function makeRecipeKey(ingredientIds, temperature, methodId) {
        return stableStringify({
            ingredients: ingredientIds.slice().sort(),
            temperature: temperature,
            method: methodId
        });
    }

    // L'ordine degli ingredienti non cambia la ricetta.
    // Ingredienti, temperatura o metodo diversi producono
    // chiavi di ricetta diverse.

    // =====================================================
    // 8. GENERAZIONE DEL NOME
    // =====================================================

    function makeLiquidName(temperature, hash) {
        const number = parseInt(hash.slice(0, 6), 16);

        const prefix =
            PREFIXES[number % PREFIXES.length];

        const noun =
            NOUNS[(number >>> 3) % NOUNS.length];

        return prefix + " " + noun + " " +
            temperature + "°";
    }

    // =====================================================
    // 9. VALIDAZIONE DELLA RICETTA
    // =====================================================

    function validateRecipe(
        ingredientIds,
        temperature,
        methodId,
        api
    ) {
        if (
            !Array.isArray(ingredientIds) ||
            ingredientIds.length !== 4
        ) {
            throw new Error(
                "Devi selezionare esattamente 4 ingredienti."
            );
        }

        const ids = ingredientIds.map(String);

        if (new Set(ids).size !== 4) {
            throw new Error(
                "Gli ingredienti devono essere tutti diversi."
            );
        }

        if (
            !Number.isInteger(temperature) ||
            temperature % 10 !== 0 ||
            temperature < -20 ||
            temperature > 200
        ) {
            throw new Error(
                "Temperatura non valida: usa multipli di 10 " +
                "tra -20 e 200."
            );
        }

        const method = METHODS.find(function (item) {
            return item.id === methodId;
        });

        if (!method) {
            throw new Error("Metodo di lavorazione sconosciuto.");
        }

        if (
            temperature < method.min ||
            temperature > method.max
        ) {
            throw new Error(
                "Temperatura non compatibile con il metodo " +
                method.name + ". Intervallo: " +
                method.min + "°–" + method.max + "°."
            );
        }

        const available = new Map(
            getIngredients(api).map(function (item) {
                return [item.id, item];
            })
        );

        const ingredients = ids.map(function (id) {
            return available.get(id);
        });

        if (ingredients.some(function (item) {
            return !item;
        })) {
            throw new Error(
                "Un ingrediente non è presente nel registro " +
                "delle mod caricate."
            );
        }

        return {
            ids: ids,
            ingredients: ingredients,
            method: method
        };
    }

    // =====================================================
    // 10. CREAZIONE DEL LIQUIDO
    // =====================================================

    function createLiquid(
        ingredientIds,
        temperature,
        methodId,
        api
    ) {
        const valid = validateRecipe(
            ingredientIds,
            temperature,
            methodId,
            api
        );

        const recipeKey = makeRecipeKey(
            valid.ids,
            temperature,
            methodId
        );

        const hash = hashString(recipeKey);

        const liquidId =
            MOD_ID + ":liquid_" + hash;

        // Se la ricetta esiste, restituisce lo stesso elemento.
        if (database.liquids[liquidId]) {
            return {
                liquid: cloneJSON(database.liquids[liquidId]),
                reused: true
            };
        }

        const colorIndex =
            parseInt(hash.slice(-2), 16) % COLORS.length;

        const liquid = {
            id: liquidId,

            name: makeLiquidName(
                temperature,
                hash
            ),

            type: "liquid",

            color: COLORS[colorIndex],

            description:
                "Liquido fantasy non alcolico. Creato con " +
                valid.method.name +
                " a " + temperature + "°.",

            data: {
                modId: MOD_ID,
                recipeKey: recipeKey,

                ingredients: valid.ingredients.map(function (item) {
                    return {
                        id: item.id,
                        name: item.name,
                        source: item.source
                    };
                }),

                temperature: temperature,

                method: {
                    id: valid.method.id,
                    name: valid.method.name
                },

                uniqueHash: hash,

                nonAlcoholic: true
            }
        };

        // Memorizza il risultato prima della registrazione.
        database.liquids[liquidId] = liquid;
        database.recipes[recipeKey] = liquidId;

        saveDatabase();

        // Prova a registrare il liquido nell'host.
        try {
            if (api && typeof api.registerLiquid === "function") {
                api.registerLiquid(cloneJSON(liquid));
            } else if (
                root.InfiniteChef &&
                typeof root.InfiniteChef.registerIngredient === "function"
            ) {
                root.InfiniteChef.registerIngredient(
                    cloneJSON(liquid)
                );
            }
        } catch (error) {
            console.warn(
                "[Fantasy Liquid Lab] Registrazione nel gioco fallita:",
                error
            );
        }

        return {
            liquid: cloneJSON(liquid),
            reused: false
        };
    }

    // =====================================================
    // 11. ELENCO DEI LIQUIDI SALVATI
    // =====================================================

    function listSavedLiquids() {
        return Object.values(database.liquids).map(function (item) {
            return cloneJSON(item);
        });
    }

    function getSavedLiquid(id) {
        const liquid = database.liquids[id];

        return liquid ? cloneJSON(liquid) : null;
    }

    // =====================================================
    // 12. ESPORTAZIONE DATABASE
    // =====================================================

    function exportDatabase() {
        return JSON.stringify(database, null, 2);
    }

    // =====================================================
    // 13. IMPORTAZIONE DATABASE
    // =====================================================

    function importDatabase(json, api) {
        const incoming = JSON.parse(json);

        if (
            !incoming ||
            incoming.version !== 1 ||
            !incoming.liquids ||
            !incoming.recipes
        ) {
            throw new Error("Formato database non valido.");
        }

        Object.entries(incoming.liquids).forEach(function (entry) {
            const id = entry[0];
            const liquid = entry[1];

            if (
                !liquid ||
                liquid.type !== "liquid" ||
                !liquid.data ||
                !liquid.data.recipeKey
            ) {
                return;
            }

            database.liquids[id] = liquid;

            database.recipes[liquid.data.recipeKey] = id;

            try {
                if (api && typeof api.registerLiquid === "function") {
                    api.registerLiquid(cloneJSON(liquid));
                }
            } catch (error) {
                console.warn(
                    "[Fantasy Liquid Lab] Importazione locale riuscita; " +
                    "registrazione host fallita:",
                    error
                );
            }
        });

        saveDatabase();

        return listSavedLiquids();
    }

    // =====================================================
    // 14. REGISTRAZIONE DEL TOOL NEL GIOCO
    // =====================================================

    function register(api) {
        if (!api) {
            throw new Error(
                "Devi fornire l'API di Infinite Chef."
            );
        }

        const tool = {
            id: MOD_ID + ":create_liquid",

            name: "Laboratorio di liquidi fantasy",

            description:
                "Crea liquidi fantasy con 4 ingredienti, " +
                "un metodo e una temperatura.",

            methods: METHODS,

            temperatures: TEMPERATURES,

            run: function (options) {
                options = options || {};

                return createLiquid(
                    options.ingredients,
                    Number(options.temperature),
                    String(options.method),
                    api
                );
            }
        };

        if (typeof api.registerTool === "function") {
            api.registerTool(tool);
        } else {
            console.warn(
                "[Fantasy Liquid Lab] registerTool non disponibile. " +
                "Adatta la registrazione all'API reale del gioco."
            );
        }

        return tool;
    }

    // =====================================================
    // 15. API PUBBLICA DELLA MOD
    // =====================================================

    const FantasyLiquidLab = {
        id: MOD_ID,

        version: "1.0.0",

        methods: METHODS,

        temperatures: TEMPERATURES,

        register: register,

        createLiquid: createLiquid,

        getIngredients: getIngredients,

        listSavedLiquids: listSavedLiquids,

        getSavedLiquid: getSavedLiquid,

        exportDatabase: exportDatabase,

        importDatabase: importDatabase,

        getDatabase: function () {
            return cloneJSON(database);
        },

        saveDatabase: saveDatabase
    };

    // Supporto CommonJS.
    if (
        typeof module !== "undefined" &&
        module.exports
    ) {
        module.exports = FantasyLiquidLab;
    }

    // Supporto ambienti browser.
    root.FantasyLiquidLab = FantasyLiquidLab;

})(typeof globalThis !== "undefined" ? globalThis : this);
