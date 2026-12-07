
/*
 * AUTOMATIC CAKES
 * Infinite Chef R74n+
 *
 * Procedura:
 * 1. Seleziona un impasto creato da Dough Maker.
 * 2. Seleziona una salsa creata da Sauce Maker.
 * 3. Seleziona il numero di ingredienti aggiuntivi.
 * 4. Clicca gli ingredienti sul piano.
 * 5. Il mod crea la torta e lascia sul piano SOLO il prodotto finito.
 *
 * Compatibilità:
 * - Ingredienti originali di Infinite Chef
 * - Ingredienti aggiunti da altri mod
 * - Ingredienti derivati da tool
 * - Ingredienti affumicati, caramellati, innestati, ecc.
 */

(function () {
    "use strict";

    const TOOL_ID = "automatic_cakes";
    const PANEL_ID = "automatic-cakes-panel";
    const VERSION = 1;

    const W = window;

    if (!W.addTool || !W.addIngredient || !W.ingredients) {
        console.error("[Automatic Cakes] API di Infinite Chef non disponibili.");
        return;
    }

    // Evita doppie registrazioni.
    if (W.AutomaticCakes && W.AutomaticCakes.version === VERSION) {
        console.warn("[Automatic Cakes] Mod già caricato.");
        return;
    }

    const state = {
        phase: "dough",
        dough: null,
        sauce: null,
        extras: [],
        requiredExtras: 2,
        busy: false
    };

    const registeredCakes = new Set();

    // --------------------------------------------------
    // UTILITÀ
    // --------------------------------------------------

    function getId(placed) {
        if (!placed) return null;

        if (typeof placed.id === "string") return placed.id;
        if (typeof placed.ingredientId === "string") return placed.ingredientId;
        if (typeof placed.ingredient === "string") return placed.ingredient;

        return null;
    }

    function getDefinition(id) {
        return id && W.ingredients ? W.ingredients[id] || null : null;
    }

    function getName(id) {
        const definition = getDefinition(id);

        return (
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
        const definition = getDefinition(id);
        return !!(definition && definition.doughMaker === true);
    }

    function isSauce(id) {
        const definition = getDefinition(id);
        return !!(definition && definition.sauceMaker === true);
    }

    function getObjectList() {
        const view = W.currentView;
        const data = W.viewData;

        if (!data || !view || !data[view]) return null;

        return data[view].total;
    }

    function updateStatus(message) {
        const status = document.getElementById("automatic-cakes-status");

        if (status) status.textContent = message;

        console.log("[Automatic Cakes]", message);
    }

    function resetSelection() {
        state.phase = "dough";
        state.dough = null;
        state.sauce = null;
        state.extras = [];
        state.busy = false;

        updateStatus("Seleziona un impasto.");
    }

    function getSelectedObjects() {
        return [
            state.dough,
            state.sauce,
            ...state.extras
        ].filter(Boolean);
    }

    // --------------------------------------------------
    // IDENTITÀ DELLA COMBINAZIONE
    // --------------------------------------------------

    function hashString(text) {
        let hash = 2166136261;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return (hash >>> 0).toString(36);
    }

    function slug(text) {
        return String(text)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 35) || "ingrediente";
    }

    function getCombinationIds() {
        return [
            getId(state.dough),
            getId(state.sauce),
            ...state.extras.map(getId)
        ].filter(Boolean);
    }

    function getCombinationKey(ids) {
        // Mantiene anche le ripetizioni:
        // due oggetti "egg" contano come due ingredienti.
        return ids.slice().sort().join("+");
    }

    function createCakeId(ids) {
        const key = getCombinationKey(ids);
        const readable = ids
            .slice()
            .sort()
            .map(slug)
            .join("_")
            .slice(0, 110);

        return "automatic_cake_" + readable + "_" + hashString(key);
    }

    // --------------------------------------------------
    // NOME PROFESSIONALE DELLA TORTA
    // --------------------------------------------------

    function createCakeName(ids) {
        const names = ids.map(id => getName(id));

        const doughName = getName(ids[0]);
        const sauceName = getName(ids[1]);

        const extraNames = names.slice(2);

        const sauceLower = sauceName.toLowerCase();
        const allText = names.join(" ").toLowerCase();

        let style = "Torta artigianale";

        if (/chocolate|cioccolat|cocoa|cacao/.test(allText)) {
            style = "Torta al cioccolato";
        } else if (/strawberry|fragol|raspberr|lampone|berry|frutt/.test(allText)) {
            style = "Torta ai frutti";
        } else if (/lemon|limone|orange|arancia|citrus/.test(allText)) {
            style = "Torta agli agrumi";
        } else if (/apple|mela|pear|pera/.test(allText)) {
            style = "Torta alla frutta";
        } else if (/coffee|caffe|caffè/.test(allText)) {
            style = "Torta al caffè";
        } else if (/vanilla|vaniglia|cream|crema/.test(allText)) {
            style = "Torta cremosa";
        } else if (/cheese|formaggio/.test(allText)) {
            style = "Torta cremosa";
        } else if (/nut|noce|almond|mandorla|hazelnut|nocciola/.test(allText)) {
            style = "Torta alle noci";
        } else if (/smoked|affumicat/.test(allText)) {
            style = "Torta affumicata";
        } else if (/caramel|caramell/.test(allText)) {
            style = "Torta al caramello";
        }

        if (extraNames.length > 0) {
            const signature = extraNames
                .slice(0, 2)
                .join(" e ");

            return style + " " + signature;
        }

        return style + " " + sauceLower;
    }

    // --------------------------------------------------
    // ASPETTO DELLA TORTA
    // --------------------------------------------------

    function hexToRgb(hex) {
        const clean = String(hex).replace("#", "");

        if (!/^[0-9a-f]{6}$/i.test(clean)) {
            return [189, 128, 96];
        }

        return [
            parseInt(clean.slice(0, 2), 16),
            parseInt(clean.slice(2, 4), 16),
            parseInt(clean.slice(4, 6), 16)
        ];
    }

    function rgbToHex(rgb) {
        return "#" + rgb.map(value =>
            Math.max(0, Math.min(255, Math.round(value)))
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function mixColors(colors) {
        if (!colors.length) return "#bd8060";

        const rgbColors = colors.map(hexToRgb);

        const average = [0, 1, 2].map(channel => {
            return rgbColors.reduce(
                (sum, color) => sum + color[channel],
                0
            ) / rgbColors.length;
        });

        // Schiarisce leggermente il risultato per un aspetto cotto.
        const baked = average.map(value => value * 0.88 + 255 * 0.12);

        return rgbToHex(baked);
    }

    function createCakeAppearance(ids) {
        const colors = ids.map(getColor);
        const allText = ids.map(getName).join(" ").toLowerCase();

        let frosting = mixColors(colors);
        let decoration = "decorazione artigianale";
        let keywords = ["cake", "baked", "finished", "dessert"];

        if (/chocolate|cioccolat|cocoa|cacao/.test(allText)) {
            decoration = "glassa al cioccolato";
            keywords.push("chocolate", "frosting");
        }

        if (/strawberry|fragol|berry|frutt|apple|mela/.test(allText)) {
            decoration = "decorazione alla frutta";
            keywords.push("fruit", "fruit topping");
        }

        if (/cream|crema|vanilla|vaniglia/.test(allText)) {
            decoration = "crema decorativa";
            keywords.push("cream", "vanilla");
        }

        if (/caramel|caramell/.test(allText)) {
            decoration = "copertura al caramello";
            keywords.push("caramel");
        }

        if (/smoked|affumicat/.test(allText)) {
            keywords.push("smoked");
        }

        if (/grafted|innestat/.test(allText)) {
            keywords.push("grafted");
        }

        if (/candied|candit|caramelized|caramell/.test(allText)) {
            keywords.push("candied");
        }

        return {
            color: frosting,
            cakeColor: frosting,
            frostingColor: frosting,
            decoration: decoration,
            cakeDecoration: decoration,
            cakeIngredients: ids.slice(),
            keywords: keywords
        };
    }

    // --------------------------------------------------
    // REGISTRAZIONE DELLA RICETTA E DELLA TORTA
    // --------------------------------------------------

    function registerCake(ids) {
        const cakeId = createCakeId(ids);

        if (registeredCakes.has(cakeId)) {
            return cakeId;
        }

        const name = createCakeName(ids);
        const appearance = createCakeAppearance(ids);

        const definition = {
            id: cakeId,
            name: name,
            displayName: name,
            description:
                "Torta completa, cotta e decorata. " +
                "Ricetta realizzata con: " +
                ids.map(getName).join(", ") + ".",

            type: "solid",
            color: appearance.color,
            cakeColor: appearance.cakeColor,
            frostingColor: appearance.frostingColor,
            decoration: appearance.decoration,
            cakeDecoration: appearance.cakeDecoration,

            keywords: appearance.keywords,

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
            }
        };

        // Registra la torta come ingrediente del gioco.
        W.addIngredient(cakeId, definition);

        // Registra anche la ricetta nativa, se disponibile.
        // Il prefisso stack indica la modalità piano di lavoro.
        if (typeof W.addRecipe === "function") {
            const recipeIngredients = ids.slice().sort();
            const recipe = "&stack:" + recipeIngredients.join("+");

            try {
                W.addRecipe(recipe, cakeId);
            } catch (error) {
                console.warn(
                    "[Automatic Cakes] Ricetta nativa non registrata:",
                    error
                );
            }
        }

        registeredCakes.add(cakeId);

        return cakeId;
    }

    // --------------------------------------------------
    // SOSTITUZIONE DEGLI INGREDIENTI CON LA TORTA
    // --------------------------------------------------

    function placeFinishedCake(cakeId) {
        const list = getObjectList();

        if (!Array.isArray(list)) {
            throw new Error("Non è stato possibile trovare il piano di lavoro.");
        }

        const selected = getSelectedObjects();

        if (selected.length !== state.requiredExtras + 2) {
            throw new Error("La selezione degli ingredienti non è completa.");
        }

        // Il primo ingrediente selezionato (impasto) diventa la torta.
        const anchor = state.dough;

        const anchorIndex = list.indexOf(anchor);

        if (anchorIndex === -1) {
            throw new Error("L'impasto non è più presente sul piano.");
        }

        // Elimina dal piano tutti gli altri ingredienti selezionati.
        for (const object of selected) {
            if (object === anchor) continue;

            const index = list.indexOf(object);

            if (index !== -1) {
                list.splice(index, 1);
            }
        }

        // Trasforma l'impasto nella torta finita.
        // Mantiene posizione e rotazione sul piano.
        anchor.id = cakeId;
        anchor.name = getName(cakeId);
        anchor.ingredientId = cakeId;

        const definition = getDefinition(cakeId);

        if (definition) {
            Object.assign(anchor, definition);
        }

        anchor.id = cakeId;
        anchor.x = anchor.x;
        anchor.y = anchor.y;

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
            const ids = getCombinationIds();

            if (ids.length !== state.requiredExtras + 2) {
                throw new Error("Numero di ingredienti non corretto.");
            }

            const cakeId = registerCake(ids);
            const cakeName = getName(cakeId);

            placeFinishedCake(cakeId);

            updateStatus("Torta pronta: " + cakeName);

            console.log("[Automatic Cakes] Torta creata:", {
                id: cakeId,
                name: cakeName,
                ingredients: ids,
                ingredientNames: ids.map(getName)
            });

            state.phase = "completed";

            // Dopo la creazione, prepara una nuova selezione.
            setTimeoutReset();

        } catch (error) {
            console.error("[Automatic Cakes] Errore:", error);
            updateStatus("Errore: " + error.message);
            state.busy = false;
        }
    }

    function setTimeoutReset() {
        // Nessun timer necessario: la nuova selezione parte
        // quando l'utente preme il pulsante di reset.
        state.phase = "completed";
    }

    // --------------------------------------------------
    // SELEZIONE DEGLI INGREDIENTI
    // --------------------------------------------------

    function selectIngredient(placed) {
        if (!placed || state.busy) return;

        if (state.phase === "completed") {
            updateStatus("Premi Nuova torta per iniziare.");
            return;
        }

        const id = getId(placed);

        if (!id || !getDefinition(id)) {
            updateStatus("Ingrediente non riconosciuto dal registro del gioco.");
            return;
        }

        // Impasto obbligatorio come primo elemento.
        if (state.phase === "dough") {
            if (!isDough(id)) {
                updateStatus("Seleziona prima un impasto di Dough Maker.");
                return;
            }

            state.dough = placed;
            state.phase = "sauce";

            updateStatus("Impasto selezionato. Ora scegli una salsa.");
            return;
        }

        // Salsa obbligatoria come secondo elemento.
        if (state.phase === "sauce") {
            if (!isSauce(id)) {
                updateStatus("Seleziona una salsa creata da Sauce Maker.");
                return;
            }

            state.sauce = placed;
            state.phase = "extras";

            if (state.requiredExtras === 0) {
                finishCake();
            } else {
                updateStatus(
                    "Salsa selezionata. Scegli " +
                    state.requiredExtras +
                    " ingredienti aggiuntivi."
                );
            }

            return;
        }

        // Tutti gli altri ingredienti sono accettati.
        // Non esiste una whitelist: si usa il registro dinamico.
        if (state.phase === "extras") {
            if (getSelectedObjects().includes(placed)) {
                updateStatus("Questo oggetto è già stato selezionato.");
                return;
            }

            state.extras.push(placed);

            const remaining =
                state.requiredExtras - state.extras.length;

            if (remaining > 0) {
                updateStatus(
                    "Ingrediente selezionato. Ne mancano " +
                    remaining + "."
                );
                return;
            }

            finishCake();
        }
    }

    // --------------------------------------------------
    // PANNELLO
    // --------------------------------------------------

    function createPanel() {
        if (document.getElementById(PANEL_ID)) return;

        const panel = document.createElement("div");
        panel.id = PANEL_ID;

        panel.style.cssText = [
            "position:fixed",
            "top:90px",
            "right:15px",
            "z-index:99999",
            "width:245px",
            "padding:12px",
            "background:#292929",
            "color:white",
            "border:2px solid #a77a4e",
            "border-radius:10px",
            "font-family:Arial,sans-serif",
            "font-size:13px",
            "box-shadow:0 4px 14px #0008"
        ].join(";");

        panel.innerHTML = `
            <div style="font-size:17px;font-weight:bold;margin-bottom:10px">
                Automatic Cakes
            </div>

            <label for="automatic-cakes-count">
                Ingredienti aggiuntivi:
            </label>

            <input
                id="automatic-cakes-count"
                type="number"
                min="0"
                max="30"
                value="2"
                style="
                    width:55px;
                    margin-left:8px;
                    padding:4px;
                    border-radius:4px;
                    border:1px solid #aaa;
                "
            >

            <div
                id="automatic-cakes-status"
                style="
                    margin-top:12px;
                    margin-bottom:12px;
                    min-height:36px;
                    line-height:1.4;
                    color:#ffe0ae;
                "
            >
                Seleziona un impasto.
            </div>

            <button
                id="automatic-cakes-new"
                style="
                    width:100%;
                    padding:8px;
                    margin-bottom:6px;
                    border:0;
                    border-radius:5px;
                    background:#a77a4e;
                    color:white;
                    font-weight:bold;
                    cursor:pointer;
                "
            >
                Nuova torta / Azzera
            </button>

            <div style="font-size:11px;color:#ccc;line-height:1.4">
                Seleziona impasto, salsa e ingredienti.
                Al termine resterà sul piano soltanto la torta.
            </div>
        `;

        document.body.appendChild(panel);

        const countInput = document.getElementById("automatic-cakes-count");

        countInput.addEventListener("change", function () {
            const value = Number.parseInt(countInput.value, 10);

            if (!Number.isFinite(value)) {
                countInput.value = state.requiredExtras;
                return;
            }

            state.requiredExtras = Math.max(0, Math.min(30, value));
            countInput.value = state.requiredExtras;

            resetSelection();

            updateStatus(
                "Numero impostato: " +
                state.requiredExtras +
                ". Seleziona un impasto."
            );
        });

        document.getElementById("automatic-cakes-new")
            .addEventListener("click", function () {
                resetSelection();
            });
    }

    // --------------------------------------------------
    // REGISTRAZIONE TOOL
    // --------------------------------------------------

    createPanel();

    W.addTool(TOOL_ID, {
        name: "Automatic Cakes",
        color: "#c58a55",
        shape: "solid",

        onSelect: function () {
            createPanel();

            const panel = document.getElementById(PANEL_ID);

            if (panel) {
                panel.style.display = "block";
            }

            updateStatus(
                state.phase === "completed"
                    ? "Premi Nuova torta per iniziare."
                    : "Seleziona un impasto."
            );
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
            return Array.from(registeredCakes);
        }
    };

    console.log("[Automatic Cakes] Versione " + VERSION + " caricata.");
    console.log("[Automatic Cakes] Tool registrato:", TOOL_ID);

})();
