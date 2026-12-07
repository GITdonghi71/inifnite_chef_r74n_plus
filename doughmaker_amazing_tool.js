
(function () {
    "use strict";

    // =========================================================
    // DOUGH MAKER V5 - INFINITE CHEF R74N+
    // =========================================================

    const TOOL_ID = "dough_maker";
    const PANEL_ID = "doughmaker-panel";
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
        return String(def?.name || id);
    }

    function cleanId(value) {
        return String(value)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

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

    // =========================================================
    // RICONOSCIMENTO DEGLI INGREDIENTI DERIVATI
    // =========================================================

    function extractIngredientIds(value) {
        if (!value) return [];

        if (typeof value === "string") {
            return Object.prototype.hasOwnProperty.call(
                INGREDIENTS,
                value
            ) ? [value] : [];
        }

        if (Array.isArray(value)) {
            return value.flatMap(item =>
                extractIngredientIds(item)
            );
        }

        if (typeof value === "object") {
            const id =
                value.id ||
                value.ingredientId ||
                value.ingredient_id ||
                value.elementId;

            if (
                typeof id === "string" &&
                Object.prototype.hasOwnProperty.call(
                    INGREDIENTS,
                    id
                )
            ) {
                return [id];
            }
        }

        return [];
    }

    function getSourceIngredients(def) {
        if (!def) return [];

        // Cerca le informazioni sulle trasformazioni.
        // L'ordine dà priorità alla composizione degli impasti.

        const fields = [
            "doughOriginalIngredients",
            "doughIngredients",
            "originalIngredients",
            "sauceIngredients",
            "parentIngredients",
            "smokedFrom",
            "caramelizedFrom",
            "graftedFrom",
            "parts",
            "ingredients"
        ];

        for (const field of fields) {
            if (!Object.prototype.hasOwnProperty.call(
                def,
                field
            )) {
                continue;
            }

            const result = extractIngredientIds(def[field]);

            if (result.length) {
                return [...new Set(result)];
            }
        }

        return [];
    }

    // Espande ricorsivamente gli ingredienti.
    // Un impasto viene scomposto nei suoi ingredienti originali.

    function getOriginalIngredients(id, visited = new Set()) {
        if (!getDefinition(id)) return [];

        if (visited.has(id)) {
            return [id];
        }

        const nextVisited = new Set(visited);
        nextVisited.add(id);

        const def = getDefinition(id);
        const sources = getSourceIngredients(def);

        if (!sources.length) {
            return [id];
        }

        const result = [];

        for (const sourceId of sources) {
            result.push(
                ...getOriginalIngredients(
                    sourceId,
                    nextVisited
                )
            );
        }

        return [...new Set(result)];
    }

    function getAllOriginalIngredients(ids) {
        return [
            ...new Set(
                ids.flatMap(id =>
                    getOriginalIngredients(id)
                )
            )
        ].sort();
    }

    // =========================================================
    // ID LEGGIBILE E COMPLETO
    // =========================================================

    function createDoughId(ids) {
        const originals = getAllOriginalIngredients(ids);

        if (!originals.length) {
            throw new Error(
                "Impossibile determinare gli ingredienti originali."
            );
        }

        const entries = originals.map(id => ({
            id,
            name: cleanId(getIngredientName(id)) || "ingrediente"
        }));

        // Conta i nomi uguali per evitare collisioni.

        const nameCounts = {};

        for (const entry of entries) {
            nameCounts[entry.name] =
                (nameCounts[entry.name] || 0) + 1;
        }

        // Se due ingredienti hanno lo stesso nome,
        // aggiunge il rispettivo ID originale.

        const tokens = entries.map(entry => {
            if (nameCounts[entry.name] > 1) {
                return entry.name + "__" + cleanId(entry.id);
            }

            return entry.name;
        });

        tokens.sort();

        return "dough_" + tokens.join("_");
    }

    function createCombination(ids) {
        return JSON.stringify(
            getAllOriginalIngredients(ids)
        );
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

        if (!colors.length) return "#d9bd91";

        const average = [0, 1, 2].map(channel =>
            colors.reduce(
                (sum, rgb) => sum + rgb[channel],
                0
            ) / colors.length
        );

        return rgbToHex(
            average.map(value => value * 0.78 + 255 * 0.22)
        );
    }

    // =========================================================
    // DIMENSIONI E TEMPI DI COTTURA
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

            const type = String(
                def.type || ""
            ).toLowerCase();

            const group = String(
                def.group || ""
            ).toLowerCase();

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

        const width = Math.round(
            size * (1.10 + liquid * 0.025)
        );

        const height = Math.round(
            size * (0.78 + solid * 0.025)
        );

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
            "Seleziona tre ingredienti distinti. " +
            "Puoi usare anche salse, affumicati, caramellati, " +
            "innesti e impasti già creati.";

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
        databaseTitle.textContent = "Impasti di questa partita";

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
    // DATABASE TEMPORANEO
    // =========================================================

    function renderDatabase() {
        if (!databaseElement) return;

        databaseElement.replaceChildren();

        const search = panel.querySelector(
            "input[type=search]"
        );

        const query = String(
            search?.value || ""
        ).toLowerCase().trim();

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

            empty.textContent =
                "Nessun impasto creato in questa partita.";

            empty.style.cssText =
                "padding:8px;color:#d9c4ac;";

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
                " | Ingredienti originali: " +
                item.originalIngredients.join(", ") +
                " | Dimensione: " + item.size +
                " | Cottura: " + item.cookTime + " s";

            row.append(title, details);
            databaseElement.appendChild(row);
        }
    }

    // =========================================================
    // CREAZIONE IMPASTO
    // =========================================================

    function createDough(ids, placed) {
        const sorted = [...new Set(ids)].sort();

        if (sorted.length !== REQUIRED_INGREDIENTS) {
            throw new Error(
                "Numero di ingredienti non valido."
            );
        }

        for (const id of sorted) {
            if (!Object.prototype.hasOwnProperty.call(
                INGREDIENTS,
                id
            )) {
                throw new Error(
                    "Ingrediente non registrato: " + id
                );
            }
        }

        const originals = getAllOriginalIngredients(sorted);

        const id = createDoughId(sorted);
        const combination = JSON.stringify(originals);

        const existing = INGREDIENTS[id];

        if (
            existing?.doughMaker &&
            existing.doughCombination !== combination
        ) {
            throw new Error(
                "Collisione ID impasto: " + id
            );
        }

        if (existing && !existing.doughMaker) {
            throw new Error(
                "ID già utilizzato da un altro ingrediente: " + id
            );
        }

        const color = createDoughColor(sorted);
        const properties = calculateProperties(sorted);

        const readableName =
            "Impasto di " +
            originals.map(getIngredientName).join(", ");

        const definition = {
            name: readableName,

            color: [color],
            innerColor: "#e9d1ad",

            type: "solid",
            shape: "rhombus",
            group: "other",

            keywords:
                "dough impasto bakery baking " +
                originals.join(" "),

            doughMaker: true,

            // Ingredienti selezionati direttamente.
            doughIngredients: sorted.slice(),
            doughIngredientIds: sorted.slice(),

            // Composizione completa e ricorsiva.
            doughOriginalIngredients: originals.slice(),
            originalIngredients: originals.slice(),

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
            derivationType: "dough"
        };

        // Registra l'ingrediente con l'ID leggibile.

        if (!INGREDIENTS[id]) {
            window.addIngredient(id, definition);
        }

        if (!INGREDIENTS[id]) {
            INGREDIENTS[id] = {};
        }

        Object.assign(INGREDIENTS[id], definition);

        if (
            !INGREDIENTS[id].doughMaker ||
            INGREDIENTS[id].doughCombination !== combination
        ) {
            throw new Error(
                "Registrazione dell'impasto fallita."
            );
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
                    console.warn(
                        "[Dough Maker] updateSize:",
                        error
                    );
                }
            }

            placed.id = id;
            placed.width = properties.width;
            placed.height = properties.height;
            placed.size = properties.size;
        }

        // Database solo in memoria.

        const record = {
            id,
            name: readableName,
            ingredients: sorted.slice(),
            originalIngredients: originals.slice(),
            combination,
            color,
            size: properties.size,
            width: properties.width,
            height: properties.height,
            cookTime: properties.cookTime
        };

        const index = database.findIndex(
            item => item.id === id
        );

        if (index >= 0) {
            database[index] = record;
        } else {
            database.unshift(record);
        }

        renderDatabase();

        showStatus(
            "Impasto creato! ID: " + id +
            " | Cottura: " + properties.cookTime +
            " secondi."
        );

        console.log("[Dough Maker] ID leggibile:", id);
        console.log("[Dough Maker] Ingredienti diretti:", sorted);
        console.log("[Dough Maker] Ingredienti originali:", originals);
        console.log("[Dough Maker] Definizione:", INGREDIENTS[id]);
        console.log("[Dough Maker] Oggetto:", placed);

        return record;
    }

    // =========================================================
    // SELEZIONE INGREDIENTI
    // =========================================================

    function selectIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            showStatus(
                "Ingrediente non riconosciuto nel catalogo."
            );
            return;
        }

        // Gli impasti sono ingredienti selezionabili.
        // Non viene avviata automaticamente la cottura.

        if (selectedIngredients.includes(id)) {
            showStatus(
                "Ingrediente già selezionato: " + id
            );
            return;
        }

        selectedIngredients.push(id);

        renderSelection();

        showStatus(
            "Ingrediente " +
            selectedIngredients.length +
            "/" + REQUIRED_INGREDIENTS +
            ": " + getIngredientName(id)
        );

        if (
            selectedIngredients.length !== REQUIRED_INGREDIENTS
        ) {
            return;
        }

        const chosen = selectedIngredients.slice();

        selectedIngredients = [];
        renderSelection();

        try {
            createDough(chosen, placed);
        } catch (error) {
            console.error(
                "[Dough Maker] Errore:",
                error
            );

            showStatus(
                "Errore: " + error.message
            );
        }
    }

    // =========================================================
    // TOOL NATIVO
    // =========================================================

    function registerTool() {
        const controls = document.getElementById(
            "prepControls"
        );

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
                    if (
                        !placed ||
                        typeof placed !== "object"
                    ) {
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

            button.title =
                "Dough Maker - Crea impasti";

            console.info(
                "[Dough Maker] Tool registrato correttamente."
            );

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
    // API PUBBLICA
    // =========================================================

    window.DoughMaker = {
        version: 5,

        open: openPanel,

        close: function () {
            if (panel) {
                panel.style.display = "none";
            }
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

        getOriginalIngredients: getOriginalIngredients,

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

            if (
                registerTool() ||
                attempts >= 40
            ) {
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

    console.info("[Dough Maker] Versione 5 caricata.");

})();
