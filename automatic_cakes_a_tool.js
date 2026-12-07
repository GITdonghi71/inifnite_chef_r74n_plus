console.log("[Automatic Cakes] FILE LETTO");
(function () {
    "use strict";

    const W = window;
    const VERSION = 2;
    const TOOL_ID = "automatic_cakes";
    const PANEL_ID = "automatic-cakes-panel";

    if (!W.addTool || !W.addIngredient || !W.ingredients) {
        console.error("[Automatic Cakes] API del gioco non disponibili.");
        return;
    }

    if (W.AutomaticCakes && W.AutomaticCakes.version >= VERSION) {
        console.warn("[Automatic Cakes] Questa versione è già caricata.");
        return;
    }

    const state = {
        phase: "configure",
        requiredExtras: 2,
        dough: null,
        sauce: null,
        extras: [],
        busy: false
    };

    const registered = new Set();

    // --------------------------------------------------
    // DATI DEGLI INGREDIENTI
    // --------------------------------------------------

    function getId(object) {
        if (!object) return null;

        if (typeof object.id === "string") return object.id;
        if (typeof object.ingredientId === "string") return object.ingredientId;
        if (typeof object.ingredient === "string") return object.ingredient;

        return null;
    }

    function getDefinition(id) {
        return id && W.ingredients ? W.ingredients[id] || null : null;
    }

    function getName(id) {
        const definition = getDefinition(id);

        return String(
            definition?.name ||
            definition?.displayName ||
            id ||
            "Ingrediente"
        );
    }

    function getColor(id) {
        const definition = getDefinition(id);
        let color = definition?.color;

        if (Array.isArray(color)) {
            color = color[0];
        }

        if (typeof color === "string" && color.trim()) {
            return color;
        }

        return "#bd8060";
    }

    function isDough(id) {
        return getDefinition(id)?.doughMaker === true;
    }

    function isSauce(id) {
        return getDefinition(id)?.sauceMaker === true;
    }

    function getPlacedObjects() {
        const view = W.currentView;
        const data = W.viewData;

        if (!data || !view || !data[view]) return null;

        return data[view].total;
    }

    // --------------------------------------------------
    // PANNELLO E STATO
    // --------------------------------------------------

    function status(message) {
        const element = document.getElementById(
            "automatic-cakes-status"
        );

        if (element) element.textContent = message;

        console.log("[Automatic Cakes]", message);
    }

    function resetSelection() {
        state.phase = "configure";
        state.dough = null;
        state.sauce = null;
        state.extras = [];
        state.busy = false;

        const input = document.getElementById(
            "automatic-cakes-count"
        );

        if (input) input.disabled = false;

        const confirm = document.getElementById(
            "automatic-cakes-confirm"
        );

        if (confirm) confirm.disabled = false;

        status("Scegli il numero di ingredienti aggiuntivi.");
    }

    function confirmQuantity() {
        if (state.phase !== "configure") return;

        const input = document.getElementById(
            "automatic-cakes-count"
        );

        const value = Number.parseInt(input?.value, 10);

        if (!Number.isInteger(value) || value < 0 || value > 30) {
            status("Inserisci un numero da 0 a 30.");
            return;
        }

        state.requiredExtras = value;
        state.phase = "dough";

        if (input) input.disabled = true;

        const confirm = document.getElementById(
            "automatic-cakes-confirm"
        );

        if (confirm) confirm.disabled = true;

        status(
            "Quantità confermata: " + value +
            ". Ora clicca una sola volta sull'impasto."
        );
    }

    function createPanel() {
        if (document.getElementById(PANEL_ID)) return;

        const panel = document.createElement("div");
        panel.id = PANEL_ID;

        panel.style.cssText = [
            "position:fixed",
            "top:90px",
            "right:15px",
            "z-index:99999",
            "width:260px",
            "padding:13px",
            "background:#292929",
            "color:white",
            "border:2px solid #bd895b",
            "border-radius:11px",
            "font-family:Arial,sans-serif",
            "font-size:13px",
            "box-shadow:0 4px 14px #0008"
        ].join(";");

        panel.innerHTML = `
            <div style="
                font-size:18px;
                font-weight:bold;
                margin-bottom:12px;
            ">
                🎂 Automatic Cakes
            </div>

            <label for="automatic-cakes-count">
                Ingredienti aggiuntivi
            </label>

            <input
                id="automatic-cakes-count"
                type="number"
                min="0"
                max="30"
                step="1"
                value="2"
                style="
                    width:65px;
                    margin-left:8px;
                    padding:5px;
                    border-radius:5px;
                    border:1px solid #aaa;
                "
            >

            <button
                id="automatic-cakes-confirm"
                style="
                    display:block;
                    width:100%;
                    padding:8px;
                    margin-top:9px;
                    border:0;
                    border-radius:5px;
                    background:#bd895b;
                    color:white;
                    font-weight:bold;
                    cursor:pointer;
                "
            >
                Conferma quantità
            </button>

            <div
                id="automatic-cakes-status"
                style="
                    margin-top:12px;
                    margin-bottom:12px;
                    min-height:42px;
                    line-height:1.5;
                    color:#ffe0ae;
                "
            >
                Scegli il numero di ingredienti aggiuntivi.
            </div>

            <button
                id="automatic-cakes-reset"
                style="
                    width:100%;
                    padding:8px;
                    border:1px solid #aaa;
                    border-radius:5px;
                    background:#444;
                    color:white;
                    cursor:pointer;
                "
            >
                Nuova torta / Azzera
            </button>

            <div style="
                margin-top:10px;
                color:#ccc;
                font-size:11px;
                line-height:1.5;
            ">
                1. Scegli la quantità.<br>
                2. Clicca l'impasto.<br>
                3. Clicca la salsa.<br>
                4. Clicca gli ingredienti richiesti.<br>
                5. La torta finita sostituirà gli ingredienti.
            </div>
        `;

        document.body.appendChild(panel);

        document.getElementById("automatic-cakes-confirm")
            .addEventListener("click", confirmQuantity);

        document.getElementById("automatic-cakes-reset")
            .addEventListener("click", resetSelection);
    }

    // --------------------------------------------------
    // IDENTITÀ UNICA DELLA RICETTA
    // --------------------------------------------------

    function slug(value) {
        return String(value)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 30) || "ingredient";
    }

    function hashString(text) {
        let hash = 2166136261;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return (hash >>> 0).toString(36);
    }

    function getSelectedObjects() {
        return [
            state.dough,
            state.sauce,
            ...state.extras
        ].filter(Boolean);
    }

    function getIngredientIds() {
        return getSelectedObjects().map(getId);
    }

    function getCombinationKey(ids) {
        // Ordinamento per rendere la ricetta indipendente
        // dall'ordine in cui vengono cliccati gli ingredienti.
        // Le ripetizioni vengono conservate.
        return ids.slice().sort().join("+");
    }

    function createCakeId(ids) {
        const sorted = ids.slice().sort();

        const readable = sorted
            .map(slug)
            .join("_")
            .slice(0, 120);

        return "automatic_cake_" +
            readable + "_" +
            hashString(getCombinationKey(ids));
    }

    // --------------------------------------------------
    // COLORI PROCEDURALI
    // --------------------------------------------------

    function hexToRgb(hex) {
        let value = String(hex || "").replace("#", "");

        if (value.length === 3) {
            value = value.split("").map(c => c + c).join("");
        }

        if (!/^[0-9a-f]{6}$/i.test(value)) {
            return [189, 128, 96];
        }

        return [
            parseInt(value.slice(0, 2), 16),
            parseInt(value.slice(2, 4), 16),
            parseInt(value.slice(4, 6), 16)
        ];
    }

    function rgbToHex(rgb) {
        return "#" + rgb.map(value =>
            Math.round(Math.max(0, Math.min(255, value)))
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function mixColors(colors) {
        const rgb = colors.map(hexToRgb);

        if (!rgb.length) return "#bd8060";

        const average = [0, 1, 2].map(channel =>
            rgb.reduce((sum, color) => sum + color[channel], 0) /
            rgb.length
        );

        // Effetto doratura da forno.
        const baked = average.map(value =>
            value * 0.84 + 255 * 0.16
        );

        return rgbToHex(baked);
    }

    function hslToHex(h, s, l) {
        s /= 100;
        l /= 100;

        const k = n => (n + h / 30) % 12;
        const a = s * Math.min(l, 1 - l);

        const f = n => {
            const color = l - a * Math.max(
                -1,
                Math.min(k(n) - 3, Math.min(9 - k(n), 1))
            );

            return Math.round(255 * color);
        };

        return rgbToHex([f(0), f(8), f(4)]);
    }

    function createGraphics(ids) {
        const key = getCombinationKey(ids);
        const hash = parseInt(hashString(key), 36) || 1;

        const ingredientColors = ids.map(getColor);
        const mixed = mixColors(ingredientColors);

        // Ogni ricetta ottiene una tonalità stabile e distinta.
        const hue = hash % 360;
        const saturation = 42 + (hash % 25);
        const lightness = 43 + (hash % 13);

        const mainColor = hslToHex(
            hue,
            saturation,
            lightness
        );

        const frostingColor = hslToHex(
            (hue + 24 + hash % 45) % 360,
            Math.min(85, saturation + 12),
            Math.min(78, lightness + 24)
        );

        const detailColor = hslToHex(
            (hue + 155) % 360,
            48 + hash % 30,
            35 + hash % 20
        );

        // Elementi grafici descrittivi e deterministici.
        const decorationTypes = [
            "glassa lucida",
            "copertura vellutata",
            "decorazione a spirale",
            "finitura marmorizzata",
            "copertura artigianale",
            "decorazione bicolore",
            "finitura dorata",
            "glassa alla frutta"
        ];

        const decoration =
            decorationTypes[hash % decorationTypes.length];

        return {
            shape: "cylinder_short",
            color: mainColor,

            // Proprietà grafiche aggiuntive per renderer compatibili.
            color2: frostingColor,
            color3: detailColor,
            cakeColor: mainColor,
            cakeBaseColor: mixed,
            frostingColor: frostingColor,
            decorationColor: detailColor,

            decoration: decoration,
            cakeDecoration: decoration,

            cakePattern: hash % 6,
            cakeVariant: hash % 12,

            cakeBaked: true,
            cakeFinished: true,
            cakeDecorated: true
        };
    }

    // --------------------------------------------------
    // NOMI DA PASTICCERIA
    // --------------------------------------------------

    function createProfessionalName(ids) {
        const names = ids.map(getName);
        const text = names.join(" ").toLowerCase();

        const extras = names.slice(2);

        const signatures = extras
            .slice(0, 2)
            .join(" e ");

        let title = "Torta artigianale";

        if (/chocolate|cioccolat|cocoa|cacao/.test(text)) {
            title = "Torta al cioccolato";
        } else if (/strawberry|fragol|raspberr|lampone|berry/.test(text)) {
            title = "Torta ai frutti rossi";
        } else if (/lemon|limone|orange|arancia|citrus/.test(text)) {
            title = "Torta agli agrumi";
        } else if (/apple|mela|pear|pera/.test(text)) {
            title = "Torta rustica alla frutta";
        } else if (/coffee|caffe|caffè/.test(text)) {
            title = "Torta al caffè";
        } else if (/vanilla|vaniglia|cream|crema/.test(text)) {
            title = "Torta alla crema";
        } else if (/hazelnut|nocciola|almond|mandorla|walnut|noce/.test(text)) {
            title = "Torta alle frutta secca";
        } else if (/caramel|caramell/.test(text)) {
            title = "Torta al caramello";
        } else if (/smoked|affumicat/.test(text)) {
            title = "Torta affumicata";
        } else if (/cheese|formaggio/.test(text)) {
            title = "Torta salata gourmet";
        }

        if (signatures) {
            return title + " con " + signatures;
        }

        return title;
    }

    // --------------------------------------------------
    // CREAZIONE E REGISTRAZIONE DELLA TORTA
    // --------------------------------------------------

    function registerCake(ids) {
        const cakeId = createCakeId(ids);

        if (registered.has(cakeId)) return cakeId;

        const graphics = createGraphics(ids);
        const name = createProfessionalName(ids);

        const definition = {
            id: cakeId,

            name: name,
            displayName: name,

            description:
                "Preparazione di pasticceria completa, cotta e decorata. " +
                "Realizzata con: " +
                ids.map(getName).join(", ") + ".",

            type: "solid",

            // Forma richiesta.
            shape: "cylinder_short",

            // Aspetto procedurale.
            color: graphics.color,
            color2: graphics.color2,
            color3: graphics.color3,

            cakeColor: graphics.cakeColor,
            cakeBaseColor: graphics.cakeBaseColor,
            frostingColor: graphics.frostingColor,
            decorationColor: graphics.decorationColor,

            decoration: graphics.decoration,
            cakeDecoration: graphics.cakeDecoration,
            cakePattern: graphics.cakePattern,
            cakeVariant: graphics.cakeVariant,

            automaticCake: true,
            cakeFinished: true,
            cakeBaked: true,
            cakeDecorated: true,

            cakeIngredients: ids.slice(),
            cakeIngredientNames: ids.map(getName),
            cakeCombination: getCombinationKey(ids),

            cakeRecipe: {
                dough: ids[0],
                sauce: ids[1],
                extras: ids.slice(2)
            },

            keywords: [
                "cake",
                "torta",
                "baked",
                "dessert",
                "finished",
                "decorated",
                "automatic_cake"
            ]
        };

        // Registra l'ingrediente nel database del gioco.
        W.addIngredient(cakeId, definition);

        // Registra la ricetta nativa, se disponibile.
        if (typeof W.addRecipe === "function") {
            try {
                const recipeIngredients = ids.slice().sort();
                W.addRecipe(
                    "&stack:" + recipeIngredients.join("+"),
                    cakeId
                );
            } catch (error) {
                console.warn(
                    "[Automatic Cakes] Ricetta nativa non registrata:",
                    error
                );
            }
        }

        registered.add(cakeId);

        return cakeId;
    }

    // --------------------------------------------------
    // SOSTITUZIONE DEGLI INGREDIENTI
    // --------------------------------------------------

    function replaceWithCake(cakeId) {
        const list = getPlacedObjects();

        if (!Array.isArray(list)) {
            throw new Error("Piano di lavoro non disponibile.");
        }

        const selected = getSelectedObjects();
        const anchor = state.dough;

        if (!list.includes(anchor)) {
            throw new Error("L'impasto non è più sul piano.");
        }

        for (const object of selected) {
            if (object === anchor) continue;

            const index = list.indexOf(object);

            if (index !== -1) {
                list.splice(index, 1);
            }
        }

        // L'impasto diventa la torta.
        // Mantiene posizione e rotazione originali.
        const x = anchor.x;
        const y = anchor.y;
        const r = anchor.r;

        const definition = getDefinition(cakeId);

        anchor.id = cakeId;
        anchor.ingredientId = cakeId;

        if (definition) {
            Object.assign(anchor, definition);
        }

        anchor.id = cakeId;
        anchor.ingredientId = cakeId;
        anchor.x = x;
        anchor.y = y;

        if (r !== undefined) anchor.r = r;

        if (typeof W.updateSize === "function") {
            try {
                W.updateSize();
            } catch (error) {
                console.warn("[Automatic Cakes] updateSize:", error);
            }
        }

        return anchor;
    }

    // --------------------------------------------------
    // COMPLETAMENTO
    // --------------------------------------------------

    function finishCake() {
        if (state.busy) return;

        state.busy = true;

        try {
            const ids = getIngredientIds();

            if (ids.length !== state.requiredExtras + 2) {
                throw new Error("La selezione non è completa.");
            }

            const cakeId = registerCake(ids);
            const cake = getDefinition(cakeId);

            replaceWithCake(cakeId);

            status("Torta completata: " + cake.name);

            console.log("[Automatic Cakes] Torta creata:", {
                id: cakeId,
                name: cake.name,
                shape: cake.shape,
                color: cake.color,
                frostingColor: cake.frostingColor,
                decoration: cake.decoration,
                ingredients: ids
            });

            state.phase = "completed";

        } catch (error) {
            console.error("[Automatic Cakes] Errore:", error);
            status("Errore: " + error.message);
            state.busy = false;
        }
    }

    // --------------------------------------------------
    // CLICK SINGOLO
    // --------------------------------------------------

    function selectIngredient(placed) {
        if (!placed || state.busy) return;

        if (state.phase === "configure") {
            status("Prima conferma il numero di ingredienti aggiuntivi.");
            return;
        }

        if (state.phase === "completed") {
            status("Premi Nuova torta / Azzera per iniziare.");
            return;
        }

        const id = getId(placed);

        // Il registro viene controllato a ogni click:
        // non esiste una lista fissa di ingredienti.
        if (!id || !getDefinition(id)) {
            status("Questo oggetto non risulta nel registro degli ingredienti.");
            return;
        }

        if (getSelectedObjects().includes(placed)) {
            status("Hai già selezionato questo oggetto.");
            return;
        }

        // 1. Impasto.
        if (state.phase === "dough") {
            if (!isDough(id)) {
                status("Clicca un impasto creato da Dough Maker.");
                return;
            }

            state.dough = placed;
            state.phase = "sauce";

            status("Impasto selezionato. Ora clicca una salsa.");
            return;
        }

        // 2. Salsa.
        if (state.phase === "sauce") {
            if (!isSauce(id)) {
                status("Clicca una salsa creata da Sauce Maker.");
                return;
            }

            state.sauce = placed;
            state.phase = "extras";

            if (state.requiredExtras === 0) {
                finishCake();
            } else {
                status(
                    "Salsa selezionata. Clicca " +
                    state.requiredExtras +
                    " ingredienti aggiuntivi."
                );
            }

            return;
        }

        // 3. Ingredienti aggiuntivi.
        if (state.phase === "extras") {
            state.extras.push(placed);

            const remaining =
                state.requiredExtras - state.extras.length;

            if (remaining > 0) {
                status(
                    "Ingrediente selezionato. Ne mancano " +
                    remaining + "."
                );
                return;
            }

            // L'ultimo click completa automaticamente la torta.
            finishCake();
        }
    }

    // --------------------------------------------------
    // REGISTRAZIONE DEL TOOL
    // --------------------------------------------------

    createPanel();

    W.addTool(TOOL_ID, {
        name: "🎂 Automatic Cakes",

        // Icona emoji del tool.
        icon: "🎂",
        emoji: "🎂",

        color: "#bd895b",
        shape: "solid",

        onSelect: function () {
            createPanel();

            const panel = document.getElementById(PANEL_ID);

            if (panel) panel.style.display = "block";

            if (state.phase === "configure") {
                status("Scegli e conferma il numero di ingredienti.");
            } else if (state.phase === "completed") {
                status("Premi Nuova torta / Azzera per iniziare.");
            }
        },

        func: function (placed) {
            selectIngredient(placed);
        }
    });

    // --------------------------------------------------
    // API PUBBLICA
    // --------------------------------------------------

    W.AutomaticCakes = {
        version: VERSION,

        reset: resetSelection,

        confirmQuantity: confirmQuantity,

        getStatus: function () {
            return {
                phase: state.phase,
                requiredExtras: state.requiredExtras,
                selectedExtras: state.extras.length,
                dough: state.dough ? getId(state.dough) : null,
                sauce: state.sauce ? getId(state.sauce) : null,
                extras: state.extras.map(getId)
            };
        },

        getRegisteredCakes: function () {
            return Array.from(registered);
        }
    };

    console.log("[Automatic Cakes] Versione " + VERSION + " caricata.");
    console.log("[Automatic Cakes] Tool registrato:", TOOL_ID);

})();
