
/*
 * IMPASTO UNIVERSALE
 * Infinite Chef R74n+
 *
 * - Seleziona 3 ingredienti cliccandoli uno alla volta.
 * - Registra l'impasto con addIngredient(), rendendolo ricercabile.
 * - ID deterministico: la stessa combinazione genera sempre lo stesso ID.
 * - Colore: media RGB dei colori reali dei 3 ingredienti.
 * - Supporta ingredienti creati da altre mod e impasti dentro altri impasti.
 * - Nessun localStorage/sessionStorage: Ctrl + R azzera gli impasti creati.
 */

(function () {
    "use strict";

    const TOOL_ID = "universal_dough_maker";
    const DOUGH_PREFIX = "impasto_";

    // Stato temporaneo: viene azzerato quando la pagina viene ricaricata.
    let selectedIngredients = [];
    let createdDoughCount = 0;

    // ---------------------------------------------------------
    // UTILITÀ
    // ---------------------------------------------------------

    function getRegistry() {
        if (typeof ingredients === "undefined" || !ingredients) {
            return null;
        }
        return ingredients;
    }

    function getIngredientId(placed) {
        if (!placed) return null;

        if (typeof placed === "string") {
            return placed;
        }

        const possibleIds = [
            placed.id,
            placed.ingredientId,
            placed.ingredient_id,
            placed.elementId,
            placed.element_id,
            placed.ingredient,
            placed.data && placed.data.id,
            placed.definition && placed.definition.id
        ];

        for (const value of possibleIds) {
            if (typeof value === "string" && value.length > 0) {
                return value;
            }
        }

        const registry = getRegistry();

        if (registry) {
            for (const id of Object.keys(registry)) {
                if (registry[id] === placed) {
                    return id;
                }
            }
        }

        return null;
    }

    function getDefinition(id) {
        const registry = getRegistry();
        if (!registry || !id) return null;

        return registry[id] || null;
    }

    // ---------------------------------------------------------
    // CONVERSIONE DEI COLORI
    // ---------------------------------------------------------

    function parseColor(value) {
        if (value === null || value === undefined) return null;

        if (typeof value === "number" && Number.isFinite(value)) {
            const n = Math.round(value);

            if (n >= 0 && n <= 0xFFFFFF) {
                return {
                    r: (n >> 16) & 255,
                    g: (n >> 8) & 255,
                    b: n & 255
                };
            }

            return null;
        }

        if (typeof value !== "string") return null;

        const s = value.trim();

        // #RGB oppure #RRGGBB
        let match = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);

        if (match) {
            let hex = match[1];

            if (hex.length === 3) {
                hex = hex.split("").map(c => c + c).join("");
            }

            const n = parseInt(hex, 16);

            return {
                r: (n >> 16) & 255,
                g: (n >> 8) & 255,
                b: n & 255
            };
        }

        // 0xRRGGBB
        match = s.match(/^0x([0-9a-f]{6})$/i);

        if (match) {
            const n = parseInt(match[1], 16);

            return {
                r: (n >> 16) & 255,
                g: (n >> 8) & 255,
                b: n & 255
            };
        }

        // rgb() oppure rgba()
        match = s.match(
            /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i
        );

        if (match) {
            return {
                r: Math.max(0, Math.min(255, Math.round(Number(match[1])))),
                g: Math.max(0, Math.min(255, Math.round(Number(match[2])))),
                b: Math.max(0, Math.min(255, Math.round(Number(match[3])))
            };
        }

        // Valore esadecimale senza cancelletto.
        match = s.match(/^([0-9a-f]{6})$/i);

        if (match) {
            const n = parseInt(match[1], 16);

            return {
                r: (n >> 16) & 255,
                g: (n >> 8) & 255,
                b: n & 255
            };
        }

        return null;
    }

    function findColorInObject(obj, depth = 0) {
        if (!obj || typeof obj !== "object" || depth > 5) {
            return null;
        }

        const keys = [
            "color",
            "colour",
            "hex",
            "fill",
            "background"
        ];

        for (const key of keys) {
            if (obj[key] !== undefined) {
                const parsed = parseColor(obj[key]);
                if (parsed) return parsed;
            }
        }

        // Cerca anche in proprietà annidate.
        for (const key of Object.keys(obj)) {
            const value = obj[key];

            if (value && typeof value === "object") {
                const found = findColorInObject(value, depth + 1);
                if (found) return found;
            }
        }

        return null;
    }

    function findInnerColorInObject(obj, depth = 0) {
        if (!obj || typeof obj !== "object" || depth > 5) {
            return null;
        }

        const keys = [
            "innerColor",
            "innerColour",
            "inner_color",
            "insideColor",
            "insideColour"
        ];

        for (const key of keys) {
            if (obj[key] !== undefined) {
                const parsed = parseColor(obj[key]);
                if (parsed) return parsed;
            }
        }

        for (const key of Object.keys(obj)) {
            const value = obj[key];

            if (value && typeof value === "object") {
                const found = findInnerColorInObject(value, depth + 1);
                if (found) return found;
            }
        }

        return null;
    }

    function getIngredientColor(id, property = "color") {
        const definition = getDefinition(id);
        if (!definition) return null;

        let result = property === "innerColor"
            ? findInnerColorInObject(definition)
            : findColorInObject(definition);

        if (result) return result;

        // Cerca nel tipo, se l'ingrediente eredita il colore da un altro.
        if (definition.type) {
            const parent = getDefinition(definition.type);

            if (parent && parent !== definition) {
                result = property === "innerColor"
                    ? findInnerColorInObject(parent)
                    : findColorInObject(parent);

                if (result) return result;
            }
        }

        return null;
    }

    function averageColors(colors) {
        if (!Array.isArray(colors) || colors.length === 0) {
            return null;
        }

        const total = colors.reduce(
            (sum, color) => ({
                r: sum.r + color.r,
                g: sum.g + color.g,
                b: sum.b + color.b
            }),
            { r: 0, g: 0, b: 0 }
        );

        return {
            r: Math.round(total.r / colors.length),
            g: Math.round(total.g / colors.length),
            b: Math.round(total.b / colors.length)
        };
    }

    function colorToHex(color) {
        if (!color) return null;

        const toHex = n =>
            Math.max(0, Math.min(255, n))
                .toString(16)
                .padStart(2, "0");

        return "#" +
            toHex(color.r) +
            toHex(color.g) +
            toHex(color.b);
    }

    // ---------------------------------------------------------
    // ID E NOME DELL'IMPASTO
    // ---------------------------------------------------------

    function cleanId(id) {
        return String(id)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    function createDoughId(ids) {
        const sorted = ids
            .map(cleanId)
            .sort();

        return DOUGH_PREFIX + sorted.join("_con_");
    }

    function createDoughName(ids) {
        const sorted = ids.slice().sort();

        return "Impasto (" + sorted.join(" + ") + ")";
    }

    // ---------------------------------------------------------
    // CREAZIONE E REGISTRAZIONE NEL DATABASE DEL GIOCO
    // ---------------------------------------------------------

    function registerDough(ids) {
        const registry = getRegistry();

        if (!registry) {
            console.error(
                "[Impasto Universale] Registro ingredients non disponibile."
            );
            return null;
        }

        if (ids.length !== 3) {
            console.error(
                "[Impasto Universale] Servono esattamente 3 ingredienti."
            );
            return null;
        }

        const definitions = ids.map(getDefinition);

        if (definitions.some(def => !def)) {
            console.error(
                "[Impasto Universale] Uno o più ingredienti non esistono nel registro."
            );
            return null;
        }

        // Colore esterno: tutti e tre gli ingredienti devono avere un colore reale.
        const colors = ids.map(id => getIngredientColor(id, "color"));

        if (colors.some(color => !color)) {
            console.warn(
                "[Impasto Universale] Impossibile creare l'impasto: " +
                "almeno un ingrediente non ha un colore riconoscibile.",
                ids
            );
            return null;
        }

        const averageColor = averageColors(colors);
        const mainHex = colorToHex(averageColor);

        if (!mainHex) return null;

        // Inner color: se tutti e tre hanno un colore interno, ne calcola la media.
        // Altrimenti usa la media dei colori esterni, senza inventare colori.
        const innerColors = ids.map(
            id => getIngredientColor(id, "innerColor")
        );

        const allHaveInnerColors = innerColors.every(Boolean);

        const averageInnerColor = allHaveInnerColors
            ? averageColors(innerColors)
            : averageColor;

        const innerHex = colorToHex(averageInnerColor);

        const doughId = createDoughId(ids);
        const doughName = createDoughName(ids);

        // Se esiste già, non registra un doppione.
        if (registry[doughId]) {
            console.info(
                "[Impasto Universale] Questo impasto esiste già:",
                doughId
            );
            return doughId;
        }

        const doughData = {
            name: doughName,
            color: mainHex,
            innerColor: innerHex,
            type: "solid",
            shape: "loaf",
            description:
                "Impasto creato da: " + ids.join(", "),
            ingredients: ids.slice(),
            isUniversalDough: true
        };

        try {
            // REGISTRAZIONE NEL REGISTRO UFFICIALE DEL GIOCO.
            // addIngredient è il metodo usato dalle altre mod del repository.
            addIngredient(doughId, doughData);

            // Alcune versioni di addIngredient registrano solo una parte
            // delle proprietà: Object.assign completa la definizione.
            if (registry[doughId]) {
                Object.assign(registry[doughId], doughData);
            } else {
                // Fallback per implementazioni che non aggiornano
                // direttamente l'oggetto ingredients.
                registry[doughId] = doughData;
            }

            createdDoughCount++;

            console.log(
                "[Impasto Universale] Impasto registrato:",
                doughId,
                {
                    ingredients: ids,
                    color: mainHex,
                    innerColor: innerHex
                }
            );

            return doughId;

        } catch (error) {
            console.error(
                "[Impasto Universale] Errore durante la registrazione:",
                error
            );
            return null;
        }
    }

    // ---------------------------------------------------------
    // SELEZIONE DEI TRE INGREDIENTI
    // ---------------------------------------------------------

    function resetSelection() {
        selectedIngredients = [];
    }

    function handleIngredientClick(placed) {
        const id = getIngredientId(placed);

        if (!id) {
            console.warn(
                "[Impasto Universale] Non riesco a identificare l'ingrediente cliccato.",
                placed
            );
            return;
        }

        if (!getDefinition(id)) {
            console.warn(
                "[Impasto Universale] Ingrediente non trovato nel registro:",
                id
            );
            return;
        }

        selectedIngredients.push(id);

        console.log(
            "[Impasto Universale] Ingrediente selezionato (" +
            selectedIngredients.length +
            "/3):",
            id
        );

        if (selectedIngredients.length < 3) {
            return;
        }

        const chosen = selectedIngredients.slice(0, 3);

        // Resetta prima di creare: evita selezioni accidentali successive.
        resetSelection();

        const result = registerDough(chosen);

        if (result) {
            console.info(
                "[Impasto Universale] Creato e aggiunto alla ricerca:",
                result
            );
        } else {
            console.warn(
                "[Impasto Universale] Creazione non riuscita.",
                chosen
            );
        }
    }

    // ---------------------------------------------------------
    // TOOL DI GIOCO
    // ---------------------------------------------------------

    if (typeof addTool !== "function") {
        console.error(
            "[Impasto Universale] addTool non è disponibile."
        );
        return;
    }

    addTool(TOOL_ID, {
        name: "Impasto Universale",
        description:
            "Clicca tre ingredienti per creare un impasto riutilizzabile.",
        icon: "🥣",
        color: "#d8b477",
        shape: "solid",
        spin: false,

        func: function (placed) {
            handleIngredientClick(placed);
        },

        onSelect: function () {
            resetSelection();

            console.info(
                "[Impasto Universale] Seleziona tre ingredienti, uno alla volta."
            );
        }
    });

    console.info(
        "[Impasto Universale] Mod caricata. " +
        "Seleziona il tool e clicca tre ingredienti."
    );

})();
