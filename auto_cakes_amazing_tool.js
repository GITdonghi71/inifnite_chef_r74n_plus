
(function () {
    "use strict";

    const W = window;
    const VERSION = 4;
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

        // Cerca anche eventuali definizioni registrate
        // che corrispondono direttamente all'oggetto.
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

        // Evita di sovrascrivere un ingrediente di un'altra mod.
        let index = 2;
        let candidate = baseId + "_" + index;

        while (W.ingredients[candidate]) {
            index++;
            candidate = baseId + "_" + index;
        }

        return candidate;
    }

    // --------------------------------------------------
    // COLORE PROCEDURALE
    // --------------------------------------------------

    function hashString(text) {
        let hash = 2166136261;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return hash >>> 0;
    }

    function createCakeColor(parts) {
        const hashes = parts.map(id => hashString(id));

        let hueX = 0;
        let hueY = 0;
        let saturation = 0;
        let lightness = 0;

        hashes.forEach(hash => {
            const hue = (hash % 360) * Math.PI / 180;

            hueX += Math.cos(hue);
            hueY += Math.sin(hue);

            saturation += 45 + ((hash >>> 8) % 31);
            lightness += 40 + ((hash >>> 16) % 21);
        });

        const count = hashes.length || 1;

        let hue = Math.atan2(hueY, hueX) * 180 / Math.PI;
        if (hue < 0) hue += 360;

        saturation = Math.round(saturation / count);
        lightness = Math.round(lightness / count);
        hue = Math.round(hue);

        return {
            color: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
            color2: `hsl(${(hue + 18) % 360}, ${saturation}%, ${Math.min(85, lightness + 12)}%)`,
            color3: `hsl(${(hue + 340) % 360}, ${Math.max(25, saturation - 10)}%, ${Math.max(25, lightness - 12)}%)`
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
        const colors = createCakeColor(parts);

        const cakeDefinition = {
            name: cakeId,
            id: cakeId,

            // Forma e dimensioni
            shape: "cylinder",
            size: 1.5,
            scale: 1.5,

            // Colori derivati da tutti i componenti
            color: colors.color,
            color2: colors.color2,
            color3: colors.color3,

            // Componenti originali e derivati
            parts: parts.slice(),
            cakeIngredients: parts.slice(),

            // Stato della preparazione
            type: "solid",
            cake: true,
            baked: true,
            decorated: true,
            automaticCake: true
        };

        // Registra l'ingrediente nel gioco.
        try {
            W.addIngredient(cakeId, cakeDefinition);

            // Alcune implementazioni dell'API non aggiornano
            // immediatamente l'oggetto globale.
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

        // Rimuove tutti gli oggetti selezionati.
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
        console.log("[Automatic Cakes] Parts:", parts);
        console.log("[Automatic Cakes] Numero componenti:", parts.length);
        console.log("[Automatic Cakes] Colori:", colors);
        console.log("------------------------------------");

        state.phase = "done";
        updatePanel();

        const panel = createPanel();

        panel.querySelector("#ac-instructions").textContent =
            "Torta pronta! ID: " + cakeId;

        panel.querySelector("#ac-progress").textContent =
            "Tutti gli ingredienti selezionati sono stati sostituiti dalla torta.";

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
            // NESSUNA lista di ingredienti consentiti.
            // Accetta ingredienti base, mod, derivati,
            // trasformati e creati da strumenti esterni.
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
    console.log("[Automatic Cakes] Riconoscimento ingredienti universale attivo.");
    console.log("[Automatic Cakes] Tool registrato:", TOOL_ID);

})();
