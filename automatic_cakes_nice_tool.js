
(() => {
    "use strict";

    const VERSION = 7;
    const TOOL_ID = "automatic_cakes";
    const PANEL_ID = "automatic-cakes-panel";
    const REQUIRED_BASE_INGREDIENTS = 2;

    const W = window;

    if (
        typeof W.addTool !== "function" ||
        typeof W.addIngredient !== "function" ||
        !W.ingredients
    ) {
        console.error("[Automatic Cakes] API di gioco non disponibile.");
        return;
    }

    console.log(`[Automatic Cakes] Avvio versione ${VERSION}`);

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    const state = {
        step: "dough",
        selected: [],
        extraCount: 2,
        extrasSelected: 0,
        busy: false
    };

    // --------------------------------------------------
    // UTILITÀ
    // --------------------------------------------------

    function getId(placed) {
        if (!placed || typeof placed !== "object") return null;

        const candidates = [
            placed.id,
            placed.ingredientId,
            placed.ingredientID,
            placed.key
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                candidate.length > 0
            ) {
                return candidate;
            }
        }

        for (const [id, definition] of Object.entries(W.ingredients)) {
            if (definition === placed) return id;
        }

        return null;
    }

    function getDefinition(placed) {
        const id = getId(placed);
        return (id && W.ingredients[id]) || placed || {};
    }

    function getName(placed) {
        const definition = getDefinition(placed);
        const id = getId(placed);

        return (
            definition.name ||
            placed?.name ||
            id ||
            "ingredient"
        );
    }

    function cleanId(value) {
        return String(value || "ingredient")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    // --------------------------------------------------
    // RICONOSCIMENTO IMPASTO E SALSA
    // --------------------------------------------------

    function hasMetadata(definition, keys) {
        return keys.some(key => {
            const value = definition?.[key];

            if (Array.isArray(value)) return value.length > 0;

            if (typeof value === "string") return value.length > 0;

            return value === true;
        });
    }

    function isDough(placed) {
        const def = getDefinition(placed);

        return hasMetadata(def, [
            "doughMaker",
            "doughIngredients",
            "doughOriginalIngredients",
            "doughCombination"
        ]);
    }

    function isSauce(placed) {
        const def = getDefinition(placed);

        return hasMetadata(def, [
            "sauceMaker",
            "sauceIngredients",
            "sauceOriginalIngredients"
        ]);
    }

    // --------------------------------------------------
    // CONVERSIONE COLORI
    // --------------------------------------------------

    function parseIngredientColor(value) {
        if (Array.isArray(value)) {
            for (const item of value) {
                const parsed = parseIngredientColor(item);
                if (parsed) return parsed;
            }

            return null;
        }

        if (typeof value === "number") {
            if (Number.isInteger(value) && value >= 0 && value <= 0xFFFFFF) {
                return {
                    r: (value >> 16) & 255,
                    g: (value >> 8) & 255,
                    b: value & 255
                };
            }

            return null;
        }

        if (typeof value === "string") {
            const input = value.trim();

            const hex = input.match(
                /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
            );

            if (hex) {
                let digits = hex[1];

                if (digits.length === 3) {
                    digits = digits.split("")
                        .map(character => character + character)
                        .join("");
                }

                return {
                    r: parseInt(digits.slice(0, 2), 16),
                    g: parseInt(digits.slice(2, 4), 16),
                    b: parseInt(digits.slice(4, 6), 16)
                };
            }

            const rgb = input.match(
                /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/
            );

            if (rgb) {
                return {
                    r: Math.max(0, Math.min(255, Number(rgb[1]))),
                    g: Math.max(0, Math.min(255, Number(rgb[2]))),
                    b: Math.max(0, Math.min(255, Number(rgb[3])))
                };
            }

            if (W.CSS && W.document) {
                const canvas = W.document.createElement("canvas");
                const context = canvas.getContext("2d");

                if (context) {
                    context.fillStyle = "#010203";
                    context.fillStyle = input;

                    const normalized = context.fillStyle;

                    if (normalized !== "#010203" || input.toLowerCase() === "#010203") {
                        return parseIngredientColor(normalized);
                    }
                }
            }
        }

        if (value && typeof value === "object") {
            if (
                value.r !== undefined &&
                value.g !== undefined &&
                value.b !== undefined
            ) {
                return {
                    r: Number(value.r),
                    g: Number(value.g),
                    b: Number(value.b)
                };
            }

            if (value.hex !== undefined) {
                return parseIngredientColor(value.hex);
            }

            if (value.color !== undefined) {
                return parseIngredientColor(value.color);
            }
        }

        return null;
    }

    // --------------------------------------------------
    // HSL -> HEX
    // --------------------------------------------------

    function hslToHex(h, s, l) {
        h = Number(h);
        s = Number(s) / 100;
        l = Number(l) / 100;

        if (![h, s, l].every(Number.isFinite)) return null;

        h = ((h % 360) + 360) % 360;

        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs((h / 60) % 2 - 1));
        const m = l - c / 2;

        let r = 0;
        let g = 0;
        let b = 0;

        if (h < 60) {
            [r, g, b] = [c, x, 0];
        } else if (h < 120) {
            [r, g, b] = [x, c, 0];
        } else if (h < 180) {
            [r, g, b] = [0, c, x];
        } else if (h < 240) {
            [r, g, b] = [0, x, c];
        } else if (h < 300) {
            [r, g, b] = [x, 0, c];
        } else {
            [r, g, b] = [c, 0, x];
        }

        const toHex = n =>
            Math.round((n + m) * 255)
                .toString(16)
                .padStart(2, "0");

        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    // --------------------------------------------------
    // RICERCA COLORE
    // --------------------------------------------------

    function getDirectColor(source) {
        if (!source || typeof source !== "object") return null;

        const colorKeys = [
            "color",
            "primaryColor",
            "fillColor",
            "backgroundColor",
            "color1",
            "color2",
            "color3"
        ];

        for (const key of colorKeys) {
            if (source[key] !== undefined) {
                const parsed = parseIngredientColor(source[key]);

                if (parsed) {
                    return {
                        color: parsed,
                        source: key
                    };
                }
            }
        }

        return null;
    }

    function getHSLColor(source) {
        if (!source || typeof source !== "object") return null;

        if (
            source.h === undefined ||
            source.s === undefined ||
            source.l === undefined
        ) {
            return null;
        }

        const hex = hslToHex(source.h, source.s, source.l);
        const parsed = parseIngredientColor(hex);

        if (!parsed) return null;

        return {
            color: parsed,
            source: "HSL"
        };
    }

    function getInheritedColor(definition, visited = new Set(), depth = 0) {
        if (!definition || typeof definition !== "object") return null;
        if (depth > 8) return null;
        if (visited.has(definition)) return null;

        visited.add(definition);

        const direct = getDirectColor(definition);
        if (direct) return direct;

        const hsl = getHSLColor(definition);
        if (hsl) return hsl;

        const parentKeys = [
            "parent",
            "base",
            "extends",
            "ingredientType",
            "parentId",
            "baseId"
        ];

        for (const key of parentKeys) {
            const parent = definition[key];

            if (typeof parent === "string" && W.ingredients[parent]) {
                const result = getInheritedColor(
                    W.ingredients[parent],
                    visited,
                    depth + 1
                );

                if (result) return result;
            }

            if (parent && typeof parent === "object") {
                const result = getInheritedColor(
                    parent,
                    visited,
                    depth + 1
                );

                if (result) return result;
            }
        }

        return null;
    }

    function getIngredientColor(placed) {
        const definition = getDefinition(placed);

        // Prima prova il colore effettivo dell'oggetto.
        const placedColor = getDirectColor(placed);
        if (placedColor) return placedColor;

        // Poi prova il colore HSL dell'oggetto.
        const placedHSL = getHSLColor(placed);
        if (placedHSL) return placedHSL;

        // Poi prova la definizione del catalogo.
        const definitionColor = getInheritedColor(definition);
        if (definitionColor) return definitionColor;

        // Ultimo tentativo: proprietà aggiuntive dell'oggetto.
        if (definition !== placed) {
            const extra = getDirectColor(definition);
            if (extra) return extra;
        }

        return null;
    }

    // --------------------------------------------------
    // MEDIA RGB
    // --------------------------------------------------

    function rgbToHex(r, g, b) {
        const hex = value =>
            Math.round(value)
                .toString(16)
                .padStart(2, "0");

        return `#${hex(r)}${hex(g)}${hex(b)}`;
    }

    function createCakeColor(ingredients) {
        const validColors = [];

        console.group("[Automatic Cakes] Calcolo colore torta");

        ingredients.forEach(ingredient => {
            const id = getId(ingredient) || getName(ingredient);
            const result = getIngredientColor(ingredient);

            if (!result) {
                console.warn(
                    `[Automatic Cakes] Colore non trovato: ${id}`
                );
                return;
            }

            validColors.push(result.color);

            console.log(
                `${id}:`,
                rgbToHex(
                    result.color.r,
                    result.color.g,
                    result.color.b
                ),
                `(${result.source})`
            );
        });

        console.log(
            "Ingredienti selezionati:",
            ingredients.length
        );

        console.log(
            "Ingredienti con colore riconosciuto:",
            validColors.length
        );

        if (validColors.length === 0) {
            console.warn(
                "[Automatic Cakes] Nessun colore riconosciuto. Uso grigio di emergenza."
            );

            console.groupEnd();

            return "#808080";
        }

        const average = validColors.reduce(
            (sum, color) => ({
                r: sum.r + color.r,
                g: sum.g + color.g,
                b: sum.b + color.b
            }),
            { r: 0, g: 0, b: 0 }
        );

        const count = validColors.length;

        const r = average.r / count;
        const g = average.g / count;
        const b = average.b / count;

        const finalColor = rgbToHex(r, g, b);

        console.log("Media RGB:", {
            r: Math.round(r),
            g: Math.round(g),
            b: Math.round(b)
        });

        console.log("Colore finale:", finalColor);

        console.groupEnd();

        return finalColor;
    }

    // --------------------------------------------------
    // GENERAZIONE ID
    // --------------------------------------------------

    function createCakeId(ingredients) {
        const names = ingredients
            .map(ingredient => cleanId(getId(ingredient) || getName(ingredient)))
            .sort();

        return `cake_${names.join("_")}`;
    }

    function makeUniqueId(id) {
        if (!W.ingredients[id]) return id;

        let counter = 2;

        while (W.ingredients[`${id}_${counter}`]) {
            counter++;
        }

        return `${id}_${counter}`;
    }

    // --------------------------------------------------
    // PANNELLO
    // --------------------------------------------------

    function removePanel() {
        const panel = W.document.getElementById(PANEL_ID);

        if (panel) panel.remove();
    }

    function showPanel() {
        removePanel();

        const panel = W.document.createElement("div");
        panel.id = PANEL_ID;

        Object.assign(panel.style, {
            position: "fixed",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            zIndex: "999999",
            background: "#28221e",
            color: "#fff",
            padding: "20px",
            border: "2px solid #bd895b",
            borderRadius: "12px",
            width: "290px",
            fontFamily: "Arial, sans-serif",
            boxShadow: "0 5px 25px rgba(0,0,0,.5)"
        });

        panel.innerHTML = `
            <div style="font-size:21px;font-weight:bold;margin-bottom:12px">
                🎂 Automatic Cakes
            </div>

            <div style="margin-bottom:10px">
                Quanti ingredienti aggiuntivi vuoi usare?
            </div>

            <input
                id="automatic-cakes-count"
                type="number"
                min="0"
                max="20"
                value="${state.extraCount}"
                style="
                    width:100%;
                    box-sizing:border-box;
                    padding:9px;
                    margin-bottom:12px;
                    border-radius:6px;
                    border:1px solid #bd895b;
                "
            >

            <button
                id="automatic-cakes-start"
                style="
                    width:100%;
                    padding:10px;
                    background:#bd895b;
                    color:#fff;
                    border:0;
                    border-radius:6px;
                    cursor:pointer;
                    font-weight:bold;
                "
            >
                Inizia
            </button>

            <button
                id="automatic-cakes-close"
                style="
                    width:100%;
                    padding:8px;
                    margin-top:8px;
                    background:#51463e;
                    color:#fff;
                    border:0;
                    border-radius:6px;
                    cursor:pointer;
                "
            >
                Chiudi
            </button>
        `;

        W.document.body.appendChild(panel);

        panel.querySelector("#automatic-cakes-start").onclick = () => {
            const input = panel.querySelector("#automatic-cakes-count");

            state.extraCount = Math.max(
                0,
                Math.min(20, Number(input.value) || 0)
            );

            state.step = "dough";
            state.selected = [];
            state.extrasSelected = 0;
            state.busy = false;

            removePanel();

            console.log(
                "[Automatic Cakes] Procedura iniziata. Seleziona l'impasto."
            );
        };

        panel.querySelector("#automatic-cakes-close").onclick = removePanel;
    }

    // --------------------------------------------------
    // MESSAGGI
    // --------------------------------------------------

    function getStepMessage() {
        if (state.step === "dough") {
            return "Seleziona l'impasto.";
        }

        if (state.step === "sauce") {
            return "Seleziona la salsa.";
        }

        if (state.step === "extras") {
            return `Seleziona ingredienti aggiuntivi: ${state.extrasSelected}/${state.extraCount}.`;
        }

        return "Creazione torta...";
    }

    function notify(message) {
        console.log(`[Automatic Cakes] ${message}`);

        if (typeof W.addMessage === "function") {
            W.addMessage(message);
        }
    }

    // --------------------------------------------------
    // CREAZIONE TORTA
    // --------------------------------------------------

    function buildCake() {
        if (state.busy) return;

        state.busy = true;

        try {
            const selected = state.selected.slice();

            if (selected.length < REQUIRED_BASE_INGREDIENTS) {
                notify("Ingredienti insufficienti.");
                state.busy = false;
                return;
            }

            const dough = selected[0];

            const parts = selected
                .map(item => getId(item))
                .filter(Boolean);

            if (parts.length !== selected.length) {
                console.error(
                    "[Automatic Cakes] Impossibile identificare tutti gli ingredienti.",
                    selected
                );

                state.busy = false;
                return;
            }

            const cakeId = makeUniqueId(createCakeId(selected));
            const cakeColor = createCakeColor(selected);

            const cakeDefinition = {
                name: cakeId,
                shape: "cylinder",
                size: 2.5,
                scale: 2.5,

                color: cakeColor,
                color2: cakeColor,
                color3: cakeColor,

                cake: true,
                automaticCake: true,

                cakeIngredients: parts.slice(),
                cakeOriginalIngredients: parts.slice()
            };

            // Registra la nuova torta.
            W.addIngredient(cakeId, cakeDefinition);

            // Registra la ricetta, se disponibile.
            if (typeof W.addRecipe === "function") {
                const recipeParts = parts.slice().sort();

                try {
                    W.addRecipe(
                        `&stack:${recipeParts.join("+")}`,
                        cakeId
                    );
                } catch (error) {
                    console.warn(
                        "[Automatic Cakes] Ricetta non registrata:",
                        error
                    );
                }
            }

            // Sostituisce l'impasto con la torta sul piano.
            const view = W.viewData?.[W.currentView];
            const total = view?.total;

            if (!Array.isArray(total)) {
                console.error(
                    "[Automatic Cakes] Piano di gioco non disponibile."
                );

                state.busy = false;
                return;
            }

            const anchor = dough;
            const x = anchor.x;
            const y = anchor.y;
            const r = anchor.r;

            // Rimuove gli ingredienti selezionati.
            for (const ingredient of selected) {
                const index = total.indexOf(ingredient);

                if (index !== -1) {
                    total.splice(index, 1);
                }
            }

            // Riutilizza l'oggetto impasto come torta.
            for (const key of Object.keys(anchor)) {
                delete anchor[key];
            }

            anchor.id = cakeId;
            anchor.x = x;
            anchor.y = y;
            anchor.r = r || 0;
            anchor.shape = "cylinder";
            anchor.color = cakeColor;
            anchor.color2 = cakeColor;
            anchor.color3 = cakeColor;
            anchor.size = 2.5;
            anchor.scale = 2.5;
            anchor.done = true;

            total.push(anchor);

            if (typeof W.updateSize === "function") {
                W.updateSize();
            }

            console.log("--------------------------------");
            console.log("[Automatic Cakes] TORTA CREATA");
            console.log("ID FINALE:", cakeId);
            console.log("Ingredienti:", parts);
            console.log("Colore:", cakeColor);
            console.log("Dimensione: 2.5");
            console.log("--------------------------------");

            notify(`Torta creata: ${cakeId}`);

            state.step = "done";
            state.selected = [];
            state.extrasSelected = 0;
        } catch (error) {
            console.error(
                "[Automatic Cakes] Errore durante la creazione:",
                error
            );
        }

        state.busy = false;
    }

    // --------------------------------------------------
    // SELEZIONE INGREDIENTI
    // --------------------------------------------------

    function onIngredientSelected(placed) {
        if (!placed || state.busy) return;

        const id = getId(placed);

        if (!id) {
            console.warn(
                "[Automatic Cakes] Ingrediente senza ID riconoscibile:",
                placed
            );
            return;
        }

        if (state.selected.includes(placed)) {
            notify("Questo ingrediente è già stato selezionato.");
            return;
        }

        if (state.step === "done") {
            state.selected = [];
            state.step = "dough";
        }

        if (state.step === "dough") {
            if (!isDough(placed)) {
                notify("Devi selezionare prima un impasto creato con Dough Maker.");
                return;
            }

            state.selected.push(placed);
            state.step = "sauce";

            notify("Impasto selezionato. " + getStepMessage());
            return;
        }

        if (state.step === "sauce") {
            if (!isSauce(placed)) {
                notify("Devi selezionare una salsa creata con Sauce Maker.");
                return;
            }

            state.selected.push(placed);

            if (state.extraCount === 0) {
                buildCake();
                return;
            }

            state.step = "extras";

            notify("Salsa selezionata. " + getStepMessage());
            return;
        }

        if (state.step === "extras") {
            state.selected.push(placed);
            state.extrasSelected++;

            if (state.extrasSelected >= state.extraCount) {
                buildCake();
                return;
            }

            notify(getStepMessage());
        }
    }

    // --------------------------------------------------
    // REGISTRAZIONE TOOL
    // --------------------------------------------------

    try {
        W.addTool(TOOL_ID, {
            name: "🎂 Automatic Cakes",
            color: "#bd895b",
            shape: "solid",

            func: onIngredientSelected,

            onSelect: () => {
                showPanel();
            }
        });

        console.log(
            "[Automatic Cakes] Tool registrato:",
            TOOL_ID
        );
    } catch (error) {
        console.error(
            "[Automatic Cakes] Errore registrazione tool:",
            error
        );
    }

    // --------------------------------------------------
    // ESPORTAZIONE DEBUG
    // --------------------------------------------------

    W.AutomaticCakesDebug = {
        version: VERSION,
        getId,
        getDefinition,
        getIngredientColor,
        parseIngredientColor,
        hslToHex,
        createCakeColor
    };

    console.log(`[Automatic Cakes] Versione ${VERSION} caricata.`);
    console.log("[Automatic Cakes] Supporto HEX, array HEX e HSL attivo.");
    console.log("[Automatic Cakes] Media RGB attiva.");
})();
