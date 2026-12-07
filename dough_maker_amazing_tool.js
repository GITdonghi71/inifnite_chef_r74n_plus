
(function () {
    "use strict";

    // =========================================================
    // DOUGH MAKER - INFINITE CHEF R74N+
    // =========================================================

    const TOOL_ID = "dough_maker";
    const PANEL_ID = "doughmaker-panel";
    const DB_KEY = "infinite_chef_doughmaker_db_v2";
    const REQUIRED_INGREDIENTS = 3;

    if (
        typeof window.addTool !== "function" ||
        typeof window.addIngredient !== "function" ||
        !window.ingredients
    ) {
        console.error("[Dough Maker] API del gioco non disponibili.");
        return;
    }

    const INGREDIENTS = window.ingredients;

    let selectedIngredients = [];
    let database = [];
    let panel = null;
    let selectionElement = null;
    let statusElement = null;
    let databaseElement = null;

    // =========================================================
    // DATABASE
    // =========================================================

    try {
        const saved = localStorage.getItem(DB_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        database = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn("[Dough Maker] Database non leggibile.", error);
        database = [];
    }

    function saveDatabase() {
        try {
            localStorage.setItem(DB_KEY, JSON.stringify(database));
        } catch (error) {
            console.warn("[Dough Maker] Salvataggio fallito.", error);
        }
    }

    // =========================================================
    // UTILITÀ
    // =========================================================

    function showStatus(message) {
        console.log("[Dough Maker]", message);

        if (statusElement) {
            statusElement.textContent = message;
        }
    }

    function getDefinition(id) {
        return INGREDIENTS[id] || null;
    }

    function getIngredientName(id) {
        const def = getDefinition(id);
        return def ? String(def.name || id) : id;
    }

    /*
     * Riconoscimento universale degli ingredienti.
     *
     * Non importa se un ingrediente proviene da:
     * - gioco base
     * - Sauce Maker
     * - Innestatore
     * - Affumicatore
     * - Caramellizzatore
     * - altre mod
     *
     * È sufficiente che il suo ID esista in ingredients.
     */

    function getId(placed) {
        if (typeof placed === "string") {
            return Object.prototype.hasOwnProperty.call(
                INGREDIENTS,
                placed
            ) ? placed : null;
        }

        if (!placed || typeof placed !== "object") {
            return null;
        }

        const candidates = [
            placed.id,
            placed.ingredientId,
            placed.ingredient_id,
            placed.elementId,
            placed.element_id,
            placed.data?.id,
            placed.ingredient
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                Object.prototype.hasOwnProperty.call(
                    INGREDIENTS,
                    candidate
                )
            ) {
                return candidate;
            }
        }

        return null;
    }

    function cleanId(value) {
        return String(value)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 60);
    }

    // =========================================================
    // ID UNIVOCO DELL'IMPASTO
    // =========================================================

    function createDoughId(ids) {
        const sorted = ids.slice().sort();
        const signature = JSON.stringify(sorted);

        let h1 = 2166136261;
        let h2 = 5381;

        for (let i = 0; i < signature.length; i++) {
            h1 ^= signature.charCodeAt(i);
            h1 = Math.imul(h1, 16777619);
        }

        for (let i = signature.length - 1; i >= 0; i--) {
            h2 = Math.imul(h2, 33) ^ signature.charCodeAt(i);
        }

        return "dough_" +
            (h1 >>> 0).toString(36) +
            "_" +
            (h2 >>> 0).toString(36);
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

        if (!/^#[0-9a-f]{6}$/i.test(hex)) {
            return null;
        }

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
        const colors = [];

        for (const id of ids) {
            const def = getDefinition(id);
            if (!def) continue;

            const value = Array.isArray(def.color)
                ? def.color[0]
                : def.color;

            const rgb = parseColor(value);

            if (rgb) colors.push(rgb);
        }

        if (!colors.length) {
            return "#d9bd91";
        }

        const average = [0, 1, 2].map(channel =>
            colors.reduce((sum, rgb) => sum + rgb[channel], 0) /
            colors.length
        );

        return rgbToHex(
            average.map(value => value * 0.78 + 255 * 0.22)
        );
    }

    // =========================================================
    // CALCOLO DIMENSIONI E COTTURA
    // =========================================================

    function calculateProperties(ids) {
        let liquid = 0;
        let solid = 0;
        let flour = 0;
        let sugar = 0;
        let fat = 0;
        let protein = 0;

        for (const id of ids) {
            const def = getDefinition(id) || {};

            const type = String(def.type || "").toLowerCase();
            const group = String(def.group || "").toLowerCase();

            const searchable = [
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

            if (/flour|farina|wheat|starch/.test(searchable)) flour++;
            if (/sugar|honey|syrup/.test(searchable)) sugar++;
            if (/butter|oil|fat|lard/.test(searchable)) fat++;
            if (/egg|milk|protein|cheese/.test(searchable)) protein++;
        }

        const size = Math.round(Math.max(
            25,
            Math.min(
                100,
                28 + ids.length * 7 +
                flour * 4 + liquid * 2 - fat
            )
        ));

        const width = Math.round(size * (1.10 + liquid * 0.025));
        const height = Math.round(size * (0.78 + solid * 0.025));

        const cookTime = Math.round(
            15 +
            ids.length * 5 +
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
            ingredientCount: ids.length,
            liquidCount: liquid,
            solidCount: solid,
            flourCount: flour,
            sugarCount: sugar,
            fatCount: fat,
            proteinCount: protein
        };
    }

    // =========================================================
    // INTERFACCIA
    // =========================================================

    function makeButton(label, callback, color) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.cssText =
            "padding:8px 11px;margin:4px;" +
            "border:0;border-radius:7px;" +
            "background:" + (color || "#98704a") + ";" +
            "color:white;cursor:pointer;font-weight:bold;";

        button.addEventListener("click", callback);

        return button;
    }

    function renderSelection() {
        if (!selectionElement) return;

        selectionElement.replaceChildren();

        if (!selectedIngredients.length) {
            const empty = document.createElement("div");
            empty.textContent =
                "Clicca 3 ingredienti distinti sul piano.";
            empty.style.cssText =
                "padding:8px;color:#d9c4ac;font-size:12px;";

            selectionElement.appendChild(empty);
            return;
        }

        selectedIngredients.forEach((id, index) => {
            const item = document.createElement("div");

            item.textContent =
                (index + 1) + "/" +
                REQUIRED_INGREDIENTS + " - " +
                getIngredientName(id);

            item.style.cssText =
                "padding:7px;margin:4px 0;" +
                "background:#392c22;border-radius:6px;";

            selectionElement.appendChild(item);
        });
    }

    function resetSelection() {
        selectedIngredients = [];
        renderSelection();
        showStatus("Selezione azzerata.");
    }

    function createPanel() {
        if (panel && panel.isConnected) return;

        panel = document.getElementById(PANEL_ID);

        if (panel) {
            selectionElement = panel.querySelector(
                "[data-dough-selection]"
            );

            statusElement = panel.querySelector(
                "[data-dough-status]"
            );

            databaseElement = panel.querySelector(
                "[data-dough-database]"
            );

            return;
        }

        panel = document.createElement("div");
        panel.id = PANEL_ID;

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

        const instructions = document.createElement("p");
        instructions.textContent =
            "Seleziona il tool e clicca tre ingredienti distinti. " +
            "Sono supportati anche gli ingredienti derivati dalle altre mod.";

        instructions.style.cssText =
            "font-size:12px;color:#d9c4ac;line-height:1.5;";

        selectionElement = document.createElement("div");
        selectionElement.dataset.doughSelection = "";

        statusElement = document.createElement("div");
        statusElement.dataset.doughStatus = "";
        statusElement.style.cssText =
            "margin:9px 0;color:#e8c49b;font-size:12px;";

        const reset = makeButton(
            "Azzera selezione",
            resetSelection,
            "#67483b"
        );

        const separator = document.createElement("hr");
        separator.style.cssText =
            "border:0;border-top:1px solid #6c5542;margin:13px 0;";

        const databaseTitle = document.createElement("h4");
        databaseTitle.textContent = "Database impasti";

        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Cerca un impasto...";
        search.style.cssText =
            "box-sizing:border-box;width:100%;padding:8px;" +
            "border-radius:6px;border:1px solid #8a705b;margin:5px 0 8px;";

        search.addEventListener("input", renderDatabase);

        databaseElement = document.createElement("div");
        databaseElement.dataset.doughDatabase = "";

        const close = makeButton(
            "Chiudi",
            () => panel.style.display = "none",
            "#59463a"
        );

        panel.append(
            title,
            instructions,
            selectionElement,
            statusElement,
            reset,
            separator,
            databaseTitle,
            search,
            databaseElement,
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
    // DATABASE VISIVO
    // =========================================================

    function renderDatabase() {
        if (!databaseElement) return;

        databaseElement.replaceChildren();

        const search = panel.querySelector("input[type=search]");
        const query = String(search?.value || "").toLowerCase().trim();

        const results = database.filter(item => {
            const text = [
                item.id,
                item.name,
                ...(item.ingredients || [])
            ].join(" ").toLowerCase();

            return text.includes(query);
        });

        if (!results.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessun impasto salvato.";
            empty.style.cssText = "padding:8px;color:#d9c4ac;";

            databaseElement.appendChild(empty);
            return;
        }

        for (const item of results) {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:9px;margin:6px 0;" +
                "background:#392c22;border-radius:7px;" +
                "overflow-wrap:anywhere;";

            const title = document.createElement("strong");
            title.textContent = "🥣 " + item.name;

            const details = document.createElement("div");
            details.style.cssText =
                "font-size:12px;color:#d9c4ac;margin-top:5px;";

            details.textContent =
                "ID: " + item.id +
                " | Ingredienti: " + item.ingredients.join(", ") +
                " | Dimensione: " + item.size +
                " | Cottura: " + item.cookTime + " s";

            const cooked = document.createElement("div");
            cooked.style.cssText =
                "font-size:12px;margin-top:5px;";

            cooked.style.color = item.cooked
                ? "#8de0a2"
                : "#f1c47b";

            cooked.textContent = item.cooked
                ? "✓ Cotto"
                : "○ Da cuocere";

            row.append(title, details, cooked);
            databaseElement.appendChild(row);
        }
    }

    // =========================================================
    // CREAZIONE E REGISTRAZIONE IMPASTO
    // =========================================================

    function createDough(ids, placed) {
        const sorted = [...new Set(ids)].sort();

        if (sorted.length !== REQUIRED_INGREDIENTS) {
            throw new Error("Numero di ingredienti non valido.");
        }

        for (const id of sorted) {
            if (!Object.prototype.hasOwnProperty.call(INGREDIENTS, id)) {
                throw new Error("Ingrediente non registrato: " + id);
            }
        }

        const id = createDoughId(sorted);
        const combination = JSON.stringify(sorted);

        const existing = INGREDIENTS[id];

        if (
            existing?.doughMaker &&
            existing.doughCombination !== combination
        ) {
            throw new Error("Collisione ID impasto.");
        }

        const color = createDoughColor(sorted);
        const properties = calculateProperties(sorted);

        const readableName =
            "Impasto di " + sorted.map(getIngredientName).join(", ");

        const definition = {
            name: readableName,

            color: [color],
            innerColor: "#e9d1ad",

            type: "solid",
            shape: "rhombus",
            group: "other",

            keywords:
                "dough impasto bakery baking " + sorted.join(" "),

            doughMaker: true,

            doughIngredients: sorted.slice(),
            doughIngredientIds: sorted.slice(),
            doughCombination: combination,

            doughSize: properties.size,
            doughWidth: properties.width,
            doughHeight: properties.height,

            doughCookTime: properties.cookTime,
            doughCooked: false,
            doughCooking: false,
            doughBaked: false,

            doughProperties: properties,

            createdBy: "dough_maker",
            derivationType: "dough",
            originalIngredients: sorted.slice()
        };

        // Registra l'ingrediente con l'ID definitivo.
        if (!INGREDIENTS[id]) {
            window.addIngredient(id, definition);
        }

        // Verifica e completa la definizione globale.
        if (!INGREDIENTS[id]) {
            INGREDIENTS[id] = {};
        }

        Object.assign(INGREDIENTS[id], definition);

        if (
            !INGREDIENTS[id].doughMaker ||
            INGREDIENTS[id].doughCombination !== combination
        ) {
            throw new Error("Registrazione dell'impasto fallita.");
        }

        // Trasforma l'oggetto cliccato.
        if (placed && typeof placed === "object") {
            const x = placed.x;
            const y = placed.y;
            const r = placed.r;

            Object.assign(placed, definition);

            placed.id = id;
            placed.x = x;
            placed.y = y;
            placed.r = r;

            if (typeof window.updateSize === "function") {
                try {
                    window.updateSize(placed);
                } catch (error) {
                    console.warn("[Dough Maker] updateSize:", error);
                }
            }

            // Mantiene le dimensioni calcolate dalla mod.
            placed.id = id;
            placed.width = properties.width;
            placed.height = properties.height;
            placed.size = properties.size;
        }

        // Salva la ricetta.
        const record = {
            id,
            name: readableName,
            ingredients: sorted.slice(),
            combination,
            color,
            size: properties.size,
            width: properties.width,
            height: properties.height,
            cookTime: properties.cookTime,
            cooked: false,
            createdBy: "dough_maker",
            date: new Date().toISOString()
        };

        const index = database.findIndex(item => item.id === id);

        if (index >= 0) {
            database[index] = record;
        } else {
            database.unshift(record);
        }

        saveDatabase();
        renderDatabase();

        showStatus(
            "Impasto creato! ID: " + id +
            " | Cottura: " + properties.cookTime + " secondi."
        );

        console.log("[Dough Maker] ID:", id);
        console.log("[Dough Maker] Ingredienti:", sorted);
        console.log("[Dough Maker] Definizione:", INGREDIENTS[id]);
        console.log("[Dough Maker] Oggetto:", placed);

        return record;
    }

    // =========================================================
    // COTTURA
    // =========================================================

    function startCooking(placed) {
        const id = getId(placed);
        const def = id ? INGREDIENTS[id] : null;

        if (!def?.doughMaker && !placed?.doughMaker) {
            showStatus("Questo oggetto non è un impasto.");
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
                showStatus(
                    "Cottura: " + remaining + " secondi rimanenti."
                );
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
                record.cookedDate = new Date().toISOString();
            }

            saveDatabase();
            renderDatabase();

            showStatus("Impasto cotto: " + id);

            console.log("[Dough Maker] Cottura completata:", id);
        }, 500);
    }

    // =========================================================
    // SELEZIONE INGREDIENTI
    // =========================================================

    function selectIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            showStatus("Ingrediente non riconosciuto nel catalogo.");
            return;
        }

        const def = INGREDIENTS[id];

        // Gli impasti esistenti avviano la cottura.
        if (def?.doughMaker || placed.doughMaker) {
            startCooking(placed);
            return;
        }

        if (selectedIngredients.includes(id)) {
            showStatus("Ingrediente già selezionato: " + id);
            return;
        }

        selectedIngredients.push(id);

        renderSelection();

        showStatus(
            "Ingrediente " + selectedIngredients.length +
            "/" + REQUIRED_INGREDIENTS + ": " + id
        );

        if (selectedIngredients.length !== REQUIRED_INGREDIENTS) {
            return;
        }

        const chosen = selectedIngredients.slice();
        selectedIngredients = [];

        renderSelection();

        try {
            createDough(chosen, placed);
        } catch (error) {
            console.error("[Dough Maker] Errore:", error);
            showStatus("Errore nella creazione dell'impasto.");
        }
    }

    // =========================================================
    // REGISTRAZIONE TOOL NATIVO
    // =========================================================

    function registerTool() {
        const controls = document.getElementById("prepControls");

        if (!controls) return false;

        try {
            window.addTool(TOOL_ID, {
                name: "Dough Maker",
                shape: "rhombus",
                color: "#bd956b",
                spin: false,

                onSelect: function () {
                    openPanel();

                    showStatus(
                        "Clicca tre ingredienti distinti sul piano."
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

            if (!button) return false;

            button.title = "Dough Maker - Crea impasti";

            console.info("[Dough Maker] Tool registrato correttamente.");

            return true;

        } catch (error) {
            console.error(
                "[Dough Maker] Errore registrazione tool:",
                error
            );

            return false;
        }
    }

    // =========================================================
    // API PUBBLICA PER LE ALTRE MOD
    // =========================================================

    window.DoughMaker = {
        version: 3,

        open: openPanel,

        close: function () {
            if (panel) panel.style.display = "none";
        },

        reset: resetSelection,

        getSelection: function () {
            return selectedIngredients.slice();
        },

        getDatabase: function () {
            return database.slice();
        },

        getIngredientIds: function () {
            return Object.keys(INGREDIENTS).filter(
                id => INGREDIENTS[id]?.doughMaker === true
            );
        },

        getDefinition: function (id) {
            return INGREDIENTS[id] || null;
        },

        getProperties: calculateProperties,

        getDoughId: createDoughId,

        isDough: function (id) {
            return !!INGREDIENTS[id]?.doughMaker;
        }
    };

    // =========================================================
    // INIZIALIZZAZIONE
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
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initialize,
            { once: true }
        );
    } else {
        initialize();
    }

    console.info("[Dough Maker] Versione 3 caricata.");

})();
