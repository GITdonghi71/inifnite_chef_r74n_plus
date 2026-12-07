
(function () {
    "use strict";

    const W = window;
    const VERSION = 5;
    const TOOL_ID = "automatic_cakes";
    const PANEL_ID = "automatic-cakes-panel";

    console.log("[Automatic Cakes] Avvio versione " + VERSION);

    // --------------------------------------------------
    // CONTROLLI INIZIALI
    // --------------------------------------------------

    if (
        typeof W.addTool !== "function" ||
        typeof W.addIngredient !== "function" ||
        !W.ingredients
    ) {
        console.error("[Automatic Cakes] API del gioco non disponibili.");
        return;
    }

    if (W.AutomaticCakes && W.AutomaticCakes.version >= VERSION) {
        console.log("[Automatic Cakes] Questa versione è già caricata.");
        return;
    }

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    const state = {
        active: false,
        phase: "configure",
        extraCount: 2,
        selected: [],
        dough: null,
        sauce: null
    };

    // --------------------------------------------------
    // PANNELLO
    // --------------------------------------------------

    function createPanel() {
        let panel = document.getElementById(PANEL_ID);
        if (panel) return panel;

        panel = document.createElement("div");
        panel.id = PANEL_ID;

        panel.style.cssText = `
            position: fixed;
            top: 90px;
            right: 20px;
            z-index: 99999;
            width: 270px;
            padding: 14px;
            border: 2px solid #bd895b;
            border-radius: 12px;
            background: #fff3e5;
            color: #382519;
            font-family: Arial, sans-serif;
            box-shadow: 0 4px 14px #0005;
            display: none;
        `;

        panel.innerHTML = `
            <div style="font-size:18px;font-weight:bold;margin-bottom:10px">
                🎂 Automatic Cakes
            </div>

            <div id="ac-instructions" style="margin-bottom:10px">
                Quanti ingredienti aggiuntivi vuoi usare?
            </div>

            <div id="ac-configuration">
                <input id="ac-quantity" type="number"
                    min="0" max="20" value="2"
                    style="width:65px;padding:5px">

                <button id="ac-confirm"
                    style="padding:6px 10px;margin-left:6px">
                    Conferma
                </button>
            </div>

            <div id="ac-progress"
                style="margin-top:10px;font-size:13px">
            </div>

            <button id="ac-cancel"
                style="margin-top:12px;padding:6px 10px">
                Annulla
            </button>
        `;

        document.body.appendChild(panel);

        panel.querySelector("#ac-confirm").addEventListener(
            "click",
            confirmQuantity
        );

        panel.querySelector("#ac-cancel").addEventListener(
            "click",
            reset
        );

        return panel;
    }

    function showPanel() {
        const panel = createPanel();
        panel.style.display = "block";
        updatePanel();
    }

    function hidePanel() {
        const panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = "none";
    }

    function updatePanel() {
        const panel = createPanel();
        const instructions = panel.querySelector("#ac-instructions");
        const configuration = panel.querySelector("#ac-configuration");
        const progress = panel.querySelector("#ac-progress");

        configuration.style.display =
            state.phase === "configure" ? "block" : "none";

        if (state.phase === "configure") {
            instructions.textContent =
                "Scegli quanti ingredienti aggiuntivi vuoi mettere nella torta.";
            progress.textContent = "";
        } else if (state.phase === "dough") {
            instructions.textContent =
                "Clicca sull'impasto prodotto da Dough Maker.";
            progress.textContent = "Passaggio 1: impasto";
        } else if (state.phase === "sauce") {
            instructions.textContent =
                "Clicca sulla salsa prodotta da Sauce Maker.";
            progress.textContent = "Passaggio 2: salsa";
        } else if (state.phase === "extras") {
            instructions.textContent =
                "Seleziona gli ingredienti aggiuntivi: qualsiasi tipo è accettato.";
            progress.textContent =
                "Ingredienti aggiuntivi: " +
                (state.selected.length - 2) + " / " + state.extraCount;
        } else {
            instructions.textContent = "Preparazione della torta...";
        }
    }

    // --------------------------------------------------
    // CONFIGURAZIONE
    // --------------------------------------------------

    function confirmQuantity() {
        const panel = createPanel();
        const input = panel.querySelector("#ac-quantity");

        let quantity = Number(input.value);

        if (!Number.isFinite(quantity)) quantity = 2;

        quantity = Math.floor(quantity);
        quantity = Math.max(0, Math.min(20, quantity));

        state.extraCount = quantity;
        state.phase = "dough";
        state.selected = [];
        state.dough = null;
        state.sauce = null;

        updatePanel();

        console.log(
            "[Automatic Cakes] Ingredienti aggiuntivi richiesti:",
            quantity
        );
    }

    function reset() {
        state.active = false;
        state.phase = "configure";
        state.selected = [];
        state.dough = null;
        state.sauce = null;

        hidePanel();

        console.log("[Automatic Cakes] Selezione annullata.");
    }

    // --------------------------------------------------
    // IDENTIFICAZIONE UNIVERSALE DEGLI INGREDIENTI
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
                candidate.trim().length > 0
            ) {
                return candidate.trim();
            }
        }

        // Cerca l'oggetto direttamente nel catalogo.
        for (const id of Object.keys(W.ingredients)) {
            if (W.ingredients[id] === placed) {
                return id;
            }
        }

        return null;
    }

    function getDefinition(placed) {
        const id = getId(placed);

        if (id && W.ingredients[id]) {
            return W.ingredients[id];
        }

        return placed || null;
    }

    function hasMetadata(definition, placed, keys) {
        for (const key of keys) {
            if (
                definition &&
                definition[key] !== undefined &&
                definition[key] !== null &&
                definition[key] !== false
            ) {
                return true;
            }

            if (
                placed &&
                placed[key] !== undefined &&
                placed[key] !== null &&
                placed[key] !== false
            ) {
                return true;
            }
        }

        return false;
    }

    function isDough(placed) {
        const definition = getDefinition(placed);

        return hasMetadata(definition, placed, [
            "doughMaker",
            "doughIngredients",
            "doughOriginalIngredients",
            "doughCombination"
        ]);
    }

    function isSauce(placed) {
        const definition = getDefinition(placed);

        return hasMetadata(definition, placed, [
            "sauceMaker",
            "sauceIngredients",
            "sauceOriginalIngredients"
        ]);
    }

    // --------------------------------------------------
    // ID DELLA TORTA
    // --------------------------------------------------

    function cleanId(value) {
        return String(value)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    function createCakeId(parts) {
        const ids = parts
            .map(part => cleanId(part))
            .filter(Boolean)
            .sort();

        return "cake_" + ids.join("_");
    }

    function createUniqueCakeId(parts) {
        const baseId = createCakeId(parts);
        const existing = W.ingredients[baseId];

        if (!existing || existing.automaticCake === true) {
            return baseId;
        }

        let index = 2;
        let candidate = baseId + "_" + index;

        while (W.ingredients[candidate]) {
            index++;
            candidate = baseId + "_" + index;
        }

        return candidate;
    }

    // --------------------------------------------------
    // LETTURA DEI COLORI DEGLI INGREDIENTI
    // --------------------------------------------------

    function parseIngredientColor(value) {
        if (typeof value !== "string") return null;

        let color = value.trim();

        // Formato esadecimale breve: #ABC
        if (/^#[0-9a-f]{3}$/i.test(color)) {
            color = "#" +
                color[1] + color[1] +
                color[2] + color[2] +
                color[3] + color[3];
        }

        // Formato esadecimale completo: #AABBCC
        if (/^#[0-9a-f]{6}$/i.test(color)) {
            return {
                r: parseInt(color.slice(1, 3), 16),
                g: parseInt(color.slice(3, 5), 16),
                b: parseInt(color.slice(5, 7), 16)
            };
        }

        // Supporto per colori CSS come rgb(), hsl()
        // e nomi di colori riconosciuti dal browser.
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        if (!context) return null;

        context.fillStyle = "#000000";
        context.fillStyle = color;

        const normalized = context.fillStyle;

        if (/^#[0-9a-f]{6}$/i.test(normalized)) {
            return {
                r: parseInt(normalized.slice(1, 3), 16),
                g: parseInt(normalized.slice(3, 5), 16),
                b: parseInt(normalized.slice(5, 7), 16)
            };
        }

        return null;
    }

    function getIngredientColor(placed) {
        const definition = getDefinition(placed);

        if (!definition) return null;

        const candidates = [
            definition.color,
            placed.color,
            definition.color2,
            placed.color2,
            definition.color3,
            placed.color3
        ];

        for (const candidate of candidates) {
            const parsed = parseIngredientColor(candidate);

            if (parsed) {
                return parsed;
            }
        }

        return null;
    }

    // --------------------------------------------------
    // MEDIA ESACDECIMALE DEI COLORI
    // --------------------------------------------------

    function createCakeColor(ingredients) {
        let totalR = 0;
        let totalG = 0;
        let totalB = 0;
        let count = 0;

        ingredients.forEach(ingredient => {
            const color = getIngredientColor(ingredient);

            if (!color) {
                console.warn(
                    "[Automatic Cakes] Colore non trovato:",
                    getId(ingredient),
                    "- uso grigio neutro."
                );

                totalR += 128;
                totalG += 128;
                totalB += 128;
            } else {
                totalR += color.r;
                totalG += color.g;
                totalB += color.b;
            }

            count++;
        });

        count = Math.max(1, count);

        const r = Math.round(totalR / count);
        const g = Math.round(totalG / count);
        const b = Math.round(totalB / count);

        function toHex(value) {
            return value.toString(16).padStart(2, "0");
        }

        const averageColor =
            "#" + toHex(r) + toHex(g) + toHex(b);

        console.log("[Automatic Cakes] Media RGB:", {
            r: r,
            g: g,
            b: b
        });

        console.log(
            "[Automatic Cakes] Colore esadecimale:",
            averageColor
        );

        return {
            color: averageColor,
            color2: averageColor,
            color3: averageColor
        };
    }

    // --------------------------------------------------
    // PIANO DI LAVORO
    // --------------------------------------------------

    function getCurrentObjects() {
        if (
            !W.viewData ||
            !W.currentView ||
            !W.viewData[W.currentView]
        ) {
            return null;
        }

        return W.viewData[W.currentView].total;
    }

    // --------------------------------------------------
    // CREAZIONE DELLA TORTA
    // --------------------------------------------------

    function buildCake() {
        const parts = state.selected.map(item => getId(item));

        if (parts.length < 2 || parts.some(id => !id)) {
            console.error(
                "[Automatic Cakes] Componenti non identificabili."
            );
            return;
        }

        const objects = getCurrentObjects();
        const dough = state.dough;

        if (!objects || !dough || !objects.includes(dough)) {
            console.error(
                "[Automatic Cakes] Impasto o piano di lavoro non trovato."
            );
            return;
        }

        const cakeId = createUniqueCakeId(parts);

        // Il colore deriva dai colori reali di tutti gli oggetti.
        // Non viene calcolato tramite parts[].
        const colors = createCakeColor(state.selected);

        const cakeDefinition = {
            name: cakeId,
            id: cakeId,

            // Forma e dimensioni maggiorate.
            shape: "cylinder",
            size: 2.5,
            scale: 2.5,

            // Media dei colori di tutti gli ingredienti.
            color: colors.color,
            color2: colors.color2,
            color3: colors.color3,

            // Conserva l'identità dei componenti.
            cakeIngredients: parts.slice(),

            // Stato della preparazione.
            type: "solid",
            cake: true,
            baked: true,
            decorated: true,
            automaticCake: true
        };

        // Registra l'ingrediente nel gioco.
        try {
            W.addIngredient(cakeId, cakeDefinition);

            if (!W.ingredients[cakeId]) {
                W.ingredients[cakeId] = cakeDefinition;
            }
        } catch (error) {
            console.error(
                "[Automatic Cakes] Errore registrazione torta:",
                error
            );
            return;
        }

        // Registra la ricetta quando disponibile.
        if (typeof W.addRecipe === "function") {
            try {
                const recipeParts = parts.slice().sort();

                W.addRecipe(
                    "&stack:" + recipeParts.join("+"),
                    cakeId
                );
            } catch (error) {
                console.warn(
                    "[Automatic Cakes] Ricetta non registrata:",
                    error
                );
            }
        }

        const anchorX = dough.x;
        const anchorY = dough.y;
        const anchorR = dough.r;

        // Rimuove tutti gli ingredienti selezionati.
        for (let i = objects.length - 1; i >= 0; i--) {
            if (state.selected.includes(objects[i])) {
                objects.splice(i, 1);
            }
        }

        // Trasforma l'impasto nella torta finita.
        Object.assign(dough, cakeDefinition);

        dough.id = cakeId;
        dough.x = anchorX;
        dough.y = anchorY;
        dough.r = anchorR;

        objects.push(dough);

        if (typeof W.updateSize === "function") {
            try {
                W.updateSize(dough);
            } catch (error) {
                console.warn(
                    "[Automatic Cakes] updateSize:",
                    error
                );
            }
        }

        console.log("------------------------------------");
        console.log("[Automatic Cakes] TORTA CREATA");
        console.log("[Automatic Cakes] ID finale:", cakeId);
        console.log("[Automatic Cakes] Ingredienti:", parts);
        console.log("[Automatic Cakes] Numero componenti:", parts.length);
        console.log("[Automatic Cakes] Colore medio:", colors.color);
        console.log("[Automatic Cakes] Dimensione:", 2.5);
        console.log("------------------------------------");

        state.phase = "done";
        updatePanel();

        const panel = createPanel();

        panel.querySelector("#ac-instructions").textContent =
            "Torta pronta! ID: " + cakeId;

        panel.querySelector("#ac-progress").textContent =
            "Tutti gli ingredienti sono stati sostituiti dalla torta.";

        setTimeout(function () {
            reset();
        }, 3500);
    }

    // --------------------------------------------------
    // SELEZIONE DEGLI INGREDIENTI
    // --------------------------------------------------

    function selectIngredient(placed) {
        if (!state.active || !placed) return;

        const id = getId(placed);

        if (!id) {
            console.warn(
                "[Automatic Cakes] Oggetto senza identificativo recuperabile:",
                placed
            );
            return;
        }

        if (state.selected.includes(placed)) {
            console.warn(
                "[Automatic Cakes] Oggetto già selezionato:",
                id
            );
            return;
        }

        if (state.phase === "dough") {
            if (!isDough(placed)) {
                console.warn(
                    "[Automatic Cakes] Seleziona un impasto di Dough Maker."
                );
                return;
            }

            state.dough = placed;
            state.selected.push(placed);
            state.phase = "sauce";

            console.log("[Automatic Cakes] Impasto selezionato:", id);
            updatePanel();
            return;
        }

        if (state.phase === "sauce") {
            if (!isSauce(placed)) {
                console.warn(
                    "[Automatic Cakes] Seleziona una salsa di Sauce Maker."
                );
                return;
            }

            state.sauce = placed;
            state.selected.push(placed);

            console.log("[Automatic Cakes] Salsa selezionata:", id);

            if (state.extraCount === 0) {
                buildCake();
            } else {
                state.phase = "extras";
                updatePanel();
            }

            return;
        }

        if (state.phase === "extras") {
            // Accetta qualsiasi ingrediente con un ID recuperabile.
            state.selected.push(placed);

            console.log(
                "[Automatic Cakes] Ingrediente accettato:",
                id
            );

            if (
                state.selected.length ===
                2 + state.extraCount
            ) {
                buildCake();
            } else {
                updatePanel();
            }
        }
    }

    // --------------------------------------------------
    // REGISTRAZIONE DEL TOOL
    // --------------------------------------------------

    W.addTool(TOOL_ID, {
        name: "🎂 Automatic Cakes",
        color: "#bd895b",
        shape: "solid",

        onSelect: function () {
            state.active = true;
            state.phase = "configure";
            state.selected = [];
            state.dough = null;
            state.sauce = null;

            showPanel();
        },

        func: function (placed) {
            selectIngredient(placed);
        }
    });

    // --------------------------------------------------
    // ESPORTAZIONE
    // --------------------------------------------------

    W.AutomaticCakes = {
        version: VERSION,
        reset: reset,
        createCakeId: createCakeId,
        createCakeColor: createCakeColor,
        getId: getId,
        getDefinition: getDefinition
    };

    console.log("[Automatic Cakes] Versione " + VERSION + " caricata.");
    console.log("[Automatic Cakes] Riconoscimento universale attivo.");
    console.log("[Automatic Cakes] Media RGB esadecimale attiva.");
    console.log("[Automatic Cakes] Tool registrato:", TOOL_ID);

})();
