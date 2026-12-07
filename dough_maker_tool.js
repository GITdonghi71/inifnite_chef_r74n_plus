
/*
 * Dough Maker - Infinite Chef R74n+
 *
 * - Selezione di 3 ingredienti distinti tramite click.
 * - Creazione automatica dell'impasto al terzo ingrediente.
 * - ID univoco e deterministico per ogni combinazione.
 * - Dimensione, larghezza, altezza e tempo di cottura automatici.
 * - Impasti registrati nel catalogo globale ingredients.
 * - Click su un impasto già creato per avviare la cottura.
 * - Database locale delle ricette.
 */

(function () {
    "use strict";

    // =========================================================
    // CONFIGURAZIONE
    // =========================================================

    const PREFIX = "doughmaker";
    const TOOL_ID = "dough_maker";
    const DB_KEY = "infinite_chef_doughmaker_db_v1";
    const INGREDIENT_COUNT = 3;

    if (
        typeof addTool !== "function" ||
        typeof addIngredient !== "function" ||
        typeof ingredients !== "object" ||
        ingredients === null
    ) {
        console.error("[Dough Maker] API del gioco non disponibili.");
        return;
    }

    const INGREDIENTS = ingredients;

    let selected = [];
    let database = [];
    let panel = null;
    let list = null;
    let status = null;
    let launcher = null;

    // =========================================================
    // DATABASE
    // =========================================================

    try {
        const saved = localStorage.getItem(DB_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        database = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn("[Dough Maker] Database non leggibile:", error);
        database = [];
    }

    function saveDatabase() {
        try {
            localStorage.setItem(DB_KEY, JSON.stringify(database));
        } catch (error) {
            console.warn("[Dough Maker] Salvataggio fallito:", error);
        }
    }

    // =========================================================
    // UTILITÀ
    // =========================================================

    function hash(text) {
        let h = 2166136261;

        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }

        return (h >>> 0).toString(36);
    }

    function cleanId(value) {
        return String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 55);
    }

    function definitionOf(id) {
        return INGREDIENTS[id] || {};
    }

    function ingredientName(id) {
        return String(definitionOf(id).name || id);
    }

    function describeIngredients(ids) {
        return ids.map(ingredientName).join(" + ");
    }

    function showStatus(message) {
        console.log("[Dough Maker]", message);
        if (status) status.textContent = message;
    }

    function getId(placed) {
        if (typeof placed === "string") {
            return INGREDIENTS[placed] ? placed : null;
        }

        if (!placed || typeof placed !== "object") return null;

        const candidates = [
            placed.id,
            placed.ingredientId,
            placed.ingredient_id,
            placed.elementId,
            placed.element_id,
            placed.data && placed.data.id,
            placed.ingredient
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                INGREDIENTS[candidate]
            ) {
                return candidate;
            }
        }

        for (const [id, definition] of Object.entries(INGREDIENTS)) {
            if (definition === placed) return id;
        }

        return null;
    }

    function makeButton(text, callback, color) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = text;
        button.style.cssText =
            "padding:8px 11px;margin:4px;border:0;" +
            "border-radius:7px;background:" + (color || "#a8794e") +
            ";color:white;cursor:pointer;font-weight:bold;";

        button.addEventListener("click", callback);
        return button;
    }

    // =========================================================
    // IDENTITÀ DELLA COMBINAZIONE
    // =========================================================

    function combinationKey(ids) {
        return ids.slice().sort().join("+");
    }

    function createDoughId(ids) {
        const sorted = ids.slice().sort();
        const slug = sorted.map(cleanId).join("_");
        const signature = hash(combinationKey(sorted));

        return "dough_" + slug.slice(0, 85) + "_" + signature;
    }

    // =========================================================
    // COLORI
    // =========================================================

    function parseColor(value) {
        if (typeof value !== "string") return null;

        let hex = value.trim();

        if (/^#[0-9a-f]{3}$/i.test(hex)) {
            hex = "#" + hex.slice(1)
                .split("")
                .map(char => char + char)
                .join("");
        }

        if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;

        return [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16)
        ];
    }

    function rgbToHex(rgb) {
        return "#" + rgb.map(value =>
            Math.round(Math.max(0, Math.min(255, value)))
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function createDoughColor(ids) {
        const colors = ids.map(id => {
            const color = definitionOf(id).color;

            return parseColor(
                Array.isArray(color) ? color[0] : color
            );
        }).filter(Boolean);

        if (!colors.length) {
            const hue = parseInt(hash(combinationKey(ids)), 36) % 360;
            return "hsl(" + hue + ", 38%, 68%)";
        }

        const average = [0, 1, 2].map(channel =>
            colors.reduce((sum, rgb) => sum + rgb[channel], 0) /
            colors.length
        );

        // Schiarisce il colore medio per ottenere un aspetto da impasto.
        return rgbToHex(
            average.map(value => value * 0.78 + 255 * 0.22)
        );
    }

    // =========================================================
    // DIMENSIONI E TEMPO DI COTTURA
    // =========================================================

    function calculateProperties(ids) {
        let liquid = 0;
        let solid = 0;
        let flour = 0;
        let sugar = 0;
        let fat = 0;
        let protein = 0;

        for (const id of ids) {
            const def = definitionOf(id);

            const type = String(def.type || "").toLowerCase();
            const group = String(def.group || "").toLowerCase();

            const text = [
                id,
                def.name,
                def.keywords,
                type,
                group
            ].filter(Boolean).join(" ").toLowerCase();

            if (
                type.includes("liquid") ||
                type.includes("fluid") ||
                type.includes("water")
            ) {
                liquid++;
            } else {
                solid++;
            }

            if (/flour|farina|wheat|starch/.test(text)) flour++;
            if (/sugar|honey|syrup/.test(text)) sugar++;
            if (/butter|oil|fat|lard/.test(text)) fat++;
            if (/egg|milk|protein|cheese/.test(text)) protein++;
        }

        const count = ids.length;

        // Dimensione deterministica basata sulla composizione.
        const size = Math.round(Math.min(
            100,
            Math.max(
                25,
                28 +
                count * 7 +
                flour * 4 +
                liquid * 2 -
                fat
            )
        ));

        const width = Math.round(
            size * (1.10 + liquid * 0.025)
        );

        const height = Math.round(
            size * (0.78 + solid * 0.025)
        );

        // Tempo in secondi: più ingredienti solidi e ricchi
        // richiedono un tempo maggiore.
        const cookTime = Math.round(
            15 +
            count * 5 +
            solid * 2 +
            liquid * 1.5 +
            flour * 2 +
            sugar * 2 +
            fat * 2 +
            protein
        );

        return {
            size,
            width,
            height,
            cookTime,
            ingredientCount: count,
            liquidCount: liquid,
            solidCount: solid,
            flourCount: flour,
            sugarCount: sugar,
            fatCount: fat,
            proteinCount: protein
        };
    }

    // =========================================================
    // SELEZIONE
    // =========================================================

    function renderSelection() {
        if (!list) return;

        list.replaceChildren();

        if (!selected.length) {
            const empty = document.createElement("div");
            empty.textContent =
                "Clicca 3 ingredienti distinti sul piano di lavoro.";
            empty.style.cssText =
                "padding:8px;color:#d9c4ac;font-size:12px;";
            list.appendChild(empty);
            return;
        }

        selected.forEach((id, index) => {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:7px;margin:4px 0;background:#392c22;" +
                "border-radius:6px;";

            row.textContent =
                (index + 1) + "/" + INGREDIENT_COUNT +
                " - " + ingredientName(id);

            list.appendChild(row);
        });
    }

    function resetSelection() {
        selected = [];
        renderSelection();
        showStatus("Selezione azzerata.");
    }

    // =========================================================
    // CREAZIONE IMPASTO
    // =========================================================

    function createDough(ids, placed) {
        const sorted = ids.slice().sort();
        const id = createDoughId(sorted);
        const color = createDoughColor(sorted);
        const properties = calculateProperties(sorted);

        const data = {
            id,
            name: id,
            description: describeIngredients(sorted),

            color,
            innerColor: "#e9d1ad",

            type: "solid",
            shape: "rhombus",
            group: "dough",

            keywords:
                "dough dough_maker impasto bakery baking " +
                sorted.join(" ") + " " + id,

            doughMaker: true,
            doughIngredients: sorted.slice(),
            doughCombination: combinationKey(sorted),

            doughSize: properties.size,
            doughWidth: properties.width,
            doughHeight: properties.height,

            doughCookTime: properties.cookTime,
            doughCooked: false,
            doughCooking: false,

            doughProperties: properties
        };

        // Registrazione nel catalogo globale.
        if (!INGREDIENTS[id]) {
            addIngredient(id, data);
        }

        if (!INGREDIENTS[id]) {
            throw new Error(
                "Impossibile registrare l'impasto " + id
            );
        }

        Object.assign(INGREDIENTS[id], data);

        // L'oggetto dell'ultimo ingrediente cliccato diventa
        // il nuovo impasto, mantenendo posizione e rotazione.
        if (placed && typeof placed === "object") {
            Object.assign(placed, data);

            placed.id = id;
            placed.width = properties.width;
            placed.height = properties.height;
            placed.size = properties.size;
        }

        const record = {
            id,
            name: id,
            ingredients: sorted.slice(),
            description: data.description,
            color,
            size: properties.size,
            width: properties.width,
            height: properties.height,
            cookTime: properties.cookTime,
            cooked: false,
            date: new Date().toLocaleString()
        };

        const oldIndex = database.findIndex(item => item.id === id);

        if (oldIndex >= 0) {
            database[oldIndex] = record;
        } else {
            database.unshift(record);
        }

        saveDatabase();
        renderDatabase();

        showStatus(
            "Impasto creato: " + id +
            " | Dimensione: " + properties.size +
            " | Cottura: " + properties.cookTime + " secondi."
        );

        console.log("[Dough Maker] Impasto creato:", record);
        console.log("[Dough Maker] Definizione:", INGREDIENTS[id]);

        return record;
    }

    // =========================================================
    // COTTURA
    // =========================================================

    function startCooking(placed) {
        const id = getId(placed);
        const def = id ? INGREDIENTS[id] : null;

        if (
            !placed ||
            !(placed.doughMaker || def?.doughMaker)
        ) {
            showStatus("Questo oggetto non è un impasto Dough Maker.");
            return;
        }

        if (placed.doughCooked || def?.doughCooked) {
            showStatus("Questo impasto è già cotto.");
            return;
        }

        if (placed.doughCooking) {
            showStatus("La cottura è già in corso.");
            return;
        }

        const seconds = Math.max(
            1,
            Number(placed.doughCookTime || def.doughCookTime || 15)
        );

        const startedAt = Date.now();

        placed.doughCooking = true;
        def.doughCooking = true;

        showStatus("Cottura avviata: " + seconds + " secondi.");

        const timer = setInterval(() => {
            const elapsed = Math.floor(
                (Date.now() - startedAt) / 1000
            );

            const remaining = Math.max(0, seconds - elapsed);

            if (remaining > 0) {
                showStatus("Cottura: " + remaining + " secondi rimanenti.");
                return;
            }

            clearInterval(timer);

            placed.doughCooking = false;
            placed.doughCooked = true;
            placed.doughBaked = true;

            def.doughCooking = false;
            def.doughCooked = true;
            def.doughBaked = true;

            const record = database.find(item => item.id === id);

            if (record) {
                record.cooked = true;
                record.cookedDate = new Date().toLocaleString();
                saveDatabase();
                renderDatabase();
            }

            showStatus("Impasto cotto: " + id);
            console.log("[Dough Maker] Cottura completata:", id);
        }, 500);
    }

    // =========================================================
    // CLICK SUGLI INGREDIENTI
    // =========================================================

    function selectIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            showStatus("Ingrediente non riconosciuto.");
            return;
        }

        // Se è già un impasto, il click avvia la cottura.
        if (INGREDIENTS[id]?.doughMaker || placed.doughMaker) {
            startCooking(placed);
            return;
        }

        if (selected.includes(id)) {
            showStatus(ingredientName(id) + " è già selezionato.");
            return;
        }

        selected.push(id);

        renderSelection();

        showStatus(
            "Ingrediente " + selected.length +
            "/" + INGREDIENT_COUNT + ": " + ingredientName(id)
        );

        if (selected.length < INGREDIENT_COUNT) return;

        const chosen = selected.slice();
        selected = [];

        renderSelection();

        try {
            createDough(chosen, placed);
        } catch (error) {
            console.error("[Dough Maker] Errore di creazione:", error);
            showStatus("Errore durante la creazione dell'impasto.");
        }
    }

    // =========================================================
    // DATABASE VISIVO
    // =========================================================

    function renderDatabase() {
        if (!panel) return;

        const databaseList = panel.querySelector(
            "[data-dough-database]"
        );

        const search = panel.querySelector(
            "[data-dough-search]"
        );

        if (!databaseList) return;

        databaseList.replaceChildren();

        const query = String(search?.value || "").toLowerCase().trim();

        const results = database.filter(item => {
            const text = [
                item.id,
                item.description,
                ...(item.ingredients || [])
            ].join(" ").toLowerCase();

            return text.includes(query);
        });

        if (!results.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessun impasto salvato.";
            empty.style.cssText = "padding:8px;color:#d9c4ac;";
            databaseList.appendChild(empty);
            return;
        }

        for (const item of results) {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:9px;margin:6px 0;background:#392c22;" +
                "border-radius:7px;overflow-wrap:anywhere;";

            const title = document.createElement("strong");
            title.textContent = "🥣 " + item.id;

            const details = document.createElement("div");
            details.style.cssText =
                "font-size:12px;color:#d9c4ac;margin-top:5px;";

            details.textContent =
                "Ingredienti: " + item.ingredients.join(", ") +
                " | Dimensione: " + item.size +
                " | Cottura: " + item.cookTime + " s";

            const cooked = document.createElement("div");
            cooked.style.cssText =
                "font-size:12px;margin-top:5px;color:" +
                (item.cooked ? "#8de0a2" : "#f1c47b");

            cooked.textContent = item.cooked
                ? "✓ Cotto"
                : "○ Da cuocere";

            row.append(title, details, cooked);
            databaseList.appendChild(row);
        }
    }

    // =========================================================
    // PANNELLO
    // =========================================================

    function createPanel() {
        if (panel && panel.isConnected) return;

        panel = document.getElementById(PREFIX + "-panel");

        if (panel) {
            list = panel.querySelector("[data-dough-selection]");
            status = panel.querySelector("[data-dough-status]");
            return;
        }

        panel = document.createElement("div");
        panel.id = PREFIX + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:75px;" +
            "width:360px;max-width:calc(100vw - 28px);" +
            "max-height:75vh;overflow:auto;z-index:999999;" +
            "background:#251d17;color:#fff4e5;" +
            "border:2px solid #b98a5c;border-radius:12px;" +
            "padding:12px;font:14px Arial,sans-serif;" +
            "display:none;box-shadow:0 5px 25px #0009;";

        const title = document.createElement("h3");
        title.textContent = "🥣 Dough Maker";
        title.style.cssText = "margin:0 0 8px;color:#e8c49b;";

        const instructions = document.createElement("p");
        instructions.textContent =
            "Seleziona il tool e clicca 3 ingredienti distinti. " +
            "Al terzo click l'impasto viene creato automaticamente.";
        instructions.style.cssText =
            "font-size:12px;color:#d9c4ac;line-height:1.5;";

        list = document.createElement("div");
        list.setAttribute("data-dough-selection", "");

        status = document.createElement("div");
        status.setAttribute("data-dough-status", "");
        status.style.cssText =
            "margin:9px 0;color:#e8c49b;font-size:12px;";

        const separator = document.createElement("hr");
        separator.style.cssText =
            "border:0;border-top:1px solid #6c5542;margin:13px 0;";

        const databaseTitle = document.createElement("h4");
        databaseTitle.textContent = "Database impasti";
        databaseTitle.style.cssText =
            "margin:8px 0;color:#e8c49b;";

        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Cerca un impasto...";
        search.setAttribute("data-dough-search", "");
        search.style.cssText =
            "box-sizing:border-box;width:100%;padding:8px;" +
            "border-radius:6px;border:1px solid #8a705b;margin:5px 0 8px;";

        search.addEventListener("input", renderDatabase);

        const databaseList = document.createElement("div");
        databaseList.setAttribute("data-dough-database", "");

        const close = makeButton("Chiudi", () => {
            panel.style.display = "none";
        }, "#59463a");

        const reset = makeButton("Azzera selezione", resetSelection, "#67483b");

        panel.append(
            title,
            instructions,
            list,
            status,
            reset,
            separator,
            databaseTitle,
            search,
            databaseList,
            close
        );

        document.body.appendChild(panel);

        renderSelection();
        renderDatabase();
    }

    function openPanel() {
        createPanel();
        panel.style.display = "block";
        renderSelection();
        renderDatabase();
    }

    // =========================================================
    // TOOL NATIVO
    // =========================================================

    function registerTool() {
        if (typeof addTool !== "function") {
            console.error("[Dough Maker] addTool non disponibile.");
            return false;
        }

        if (!document.getElementById("prepControls")) {
            console.warn("[Dough Maker] prepControls non disponibile.");
            return false;
        }

        try {
            addTool(TOOL_ID, {
                name: "Dough Maker",
                shape: "rhombus",
                color: "#bd956b",
                spin: false,

                onSelect: function () {
                    openPanel();
                    showStatus(
                        "Clicca 3 ingredienti distinti per creare un impasto."
                    );
                },

                func: function (placed) {
                    if (!placed || typeof placed !== "object") {
                        showStatus("Oggetto non valido.");
                        return;
                    }

                    openPanel();
                    selectIngredient(placed);
                }
            });

            const button = document.getElementById(
                "button-" + TOOL_ID
            );

            if (!button) {
                console.error("[Dough Maker] Pulsante non creato.");
                return false;
            }

            button.title = "Dough Maker - Crea impasti";

            console.info("[Dough Maker] Tool registrato nella toolbar.");
            return true;

        } catch (error) {
            console.error("[Dough Maker] Errore registrazione:", error);
            return false;
        }
    }

    // =========================================================
    // AVVIO
    // =========================================================

    function initialize() {
        createPanel();

        if (registerTool()) return;

        let attempts = 0;

        const retry = setInterval(() => {
            attempts++;

            if (registerTool() || attempts >= 40) {
                clearInterval(retry);
            }
        }, 250);

        if (!document.getElementById(PREFIX + "-launcher")) {
            launcher = makeButton(
                "🥣 Dough Maker",
                openPanel,
                "#98704a"
            );

            launcher.id = PREFIX + "-launcher";
            launcher.style.cssText +=
                "position:fixed;right:14px;bottom:14px;" +
                "z-index:999999;border:2px solid #c7a1ed;";

            document.body.appendChild(launcher);
        }
    }

    // =========================================================
    // API PER LE ALTRE MOD
    // =========================================================

    window.DoughMaker = {
        version: 2,

        open: openPanel,

        close: function () {
            if (panel) panel.style.display = "none";
        },

        reset: resetSelection,

        getSelection: function () {
            return selected.slice();
        },

        getDatabase: function () {
            return database.slice();
        },

        getIngredientIds: function () {
            return Object.keys(INGREDIENTS).filter(
                id => INGREDIENTS[id]?.doughMaker
            );
        },

        getDefinition: function (id) {
            return INGREDIENTS[id] || null;
        },

        getProperties: calculateProperties
    };

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initialize,
            { once: true }
        );
    } else {
        initialize();
    }

    console.info("[Dough Maker] Versione 2 caricata.");

})();
