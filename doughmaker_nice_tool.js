
(function () {
    "use strict";

    // =========================================================
    // DOUGH MAKER V6 - INFINITE CHEF R74N+
    // Compatibile con:
    // - Ingredienti normali e mod
    // - Smoker: *_smoked
    // - Caramellatore: *_caramellato / caramelizedFrom
    // - Innestatore: innesto_*_con_*_liv1 / liv2
    // - SauceMaker e impasti precedenti
    // =========================================================

    const VERSION = 6;
    const TOOL_ID = "dough_maker";
    const PANEL_ID = "doughmaker-panel";
    const REQUIRED_INGREDIENTS = 3;

    const W = window;
    const ING = W.ingredients;

    if (
        !ING ||
        typeof W.addTool !== "function" ||
        typeof W.addIngredient !== "function"
    ) {
        console.error("[Dough Maker V6] API del gioco non disponibili.");
        return;
    }

    if (W.DoughMaker && W.DoughMaker.version >= VERSION) {
        console.warn("[Dough Maker] Versione già caricata.");
        return;
    }

    let selectedIngredients = [];
    let database = [];
    let panel = null;
    let selectionElement = null;
    let statusElement = null;
    let databaseElement = null;

    // =========================================================
    // UTILITÀ
    // =========================================================

    function log(...args) {
        console.log("[Dough Maker V6]", ...args);
    }

    function showStatus(message) {
        log(message);
        if (statusElement) statusElement.textContent = message;
    }

    function has(id) {
        return typeof id === "string" &&
            Object.prototype.hasOwnProperty.call(ING, id) &&
            !!ING[id];
    }

    function getDefinition(id) {
        return has(id) ? ING[id] : null;
    }

    function getName(id) {
        const def = getDefinition(id);
        return String(def?.name || id);
    }

    function cleanId(value) {
        return String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    function unique(values) {
        return [...new Set(values.filter(Boolean))];
    }

    // =========================================================
    // IDENTIFICAZIONE OGGETTI
    // =========================================================

    function getId(placed) {
        if (typeof placed === "string") {
            return has(placed) ? placed : null;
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
            if (typeof candidate === "string" && candidate.trim()) {
                if (has(candidate)) return candidate;
            }

            if (
                candidate &&
                typeof candidate === "object" &&
                typeof candidate.id === "string" &&
                has(candidate.id)
            ) {
                return candidate.id;
            }
        }

        // Alcuni strumenti modificano direttamente l'oggetto
        // e possono lasciare un ID non ancora registrato.
        const rawId = candidates.find(
            value => typeof value === "string" && value.trim()
        );

        if (
            typeof rawId === "string" &&
            (
                placed.name ||
                placed.color ||
                placed.shape ||
                placed.type
            )
        ) {
            const definition = {};

            for (const key of Object.keys(placed)) {
                if (!["x", "y", "r"].includes(key)) {
                    definition[key] = placed[key];
                }
            }

            definition.name = definition.name || rawId;
            definition.derivedIngredient = true;

            try {
                W.addIngredient(rawId, definition);
            } catch (error) {
                console.warn("[Dough Maker] Registrazione derivato:", error);
            }

            if (!has(rawId)) {
                ING[rawId] = definition;
            }

            if (has(rawId)) {
                log("Ingrediente derivato riconosciuto:", rawId);
                return rawId;
            }
        }

        // Ultimo tentativo: confronto con le definizioni registrate.
        for (const [id, definition] of Object.entries(ING)) {
            if (definition === placed) return id;
        }

        console.warn("[Dough Maker] Oggetto non riconosciuto:", placed);
        return null;
    }

    // =========================================================
    // RICONOSCIMENTO INNESTI
    // =========================================================

    function parseGraftId(id) {
        if (!id || !id.startsWith("innesto_")) return [];

        const suffixMatch = id.match(/_liv([12])$/);
        if (!suffixMatch) return [];

        const body = id.slice(8).replace(/_liv[12]$/, "");
        const knownIds = Object.keys(ING)
            .sort((a, b) => cleanId(b).length - cleanId(a).length);

        // L'ID dell'Innestatore è:
        // innesto_<idA>_con_<idB>_liv1 oppure liv2.
        // Usiamo gli ID realmente presenti nel catalogo per
        // evitare di dividere male gli ID che contengono underscore.
        for (const first of knownIds) {
            const firstToken = cleanId(first);
            const prefix = firstToken + "_con_";

            if (!body.startsWith(prefix)) continue;

            const secondToken = body.slice(prefix.length);

            const second = knownIds.find(
                candidate => cleanId(candidate) === secondToken
            );

            if (second && first !== second) {
                return [first, second];
            }
        }

        return [];
    }

    // =========================================================
    // RICOSTRUZIONE DELLA PROVENIENZA
    // =========================================================

    function getSourceIngredients(id) {
        const def = getDefinition(id);
        if (!def) return [];

        const sources = [];

        // 1. Campi espliciti usati da altri strumenti.
        const fields = [
            "doughOriginalIngredients",
            "doughIngredients",
            "doughIngredientIds",
            "originalIngredients",
            "sauceIngredients",
            "parentIngredients",
            "parts",
            "ingredients"
        ];

        for (const field of fields) {
            const value = def[field];

            if (typeof value === "string" && has(value)) {
                sources.push(value);
            } else if (Array.isArray(value)) {
                for (const item of value) {
                    if (typeof item === "string" && has(item)) {
                        sources.push(item);
                    } else if (
                        item &&
                        typeof item === "object" &&
                        typeof item.id === "string" &&
                        has(item.id)
                    ) {
                        sources.push(item.id);
                    }
                }
            } else if (
                value &&
                typeof value === "object" &&
                typeof value.id === "string" &&
                has(value.id)
            ) {
                sources.push(value.id);
            }
        }

        // 2. Smoker del repository:
        // crea ID con suffisso _smoked e placed.smoked = true.
        if (id.endsWith("_smoked")) {
            const baseId = id.slice(0, -7);
            if (has(baseId)) sources.push(baseId);
        }

        // 3. Caramellatore del repository:
        // usa caramelizedFrom nella definizione.
        if (typeof def.caramelizedFrom === "string") {
            if (has(def.caramelizedFrom)) {
                sources.push(def.caramelizedFrom);
            }
        }

        // Compatibilità aggiuntiva con ID *_caramellato.
        if (id.endsWith("_caramellato")) {
            const baseId = id.slice(0, -12);
            if (has(baseId)) sources.push(baseId);
        }

        // 4. Innestatore del repository:
        // innesto_<idA>_con_<idB>_liv1/liv2.
        if (id.startsWith("innesto_")) {
            sources.push(...parseGraftId(id));
        }

        // 5. Altri metadati eventualmente usati da mod esterne.
        const extraFields = [
            "smokedFrom",
            "caramelizedFrom",
            "graftedFrom",
            "innestoFrom",
            "derivedFrom",
            "sourceIngredient",
            "sourceId"
        ];

        for (const field of extraFields) {
            const value = def[field];

            if (typeof value === "string" && has(value)) {
                sources.push(value);
            } else if (Array.isArray(value)) {
                for (const item of value) {
                    if (typeof item === "string" && has(item)) {
                        sources.push(item);
                    }
                }
            }
        }

        return unique(sources).filter(source => source !== id);
    }

    function getOriginalIngredients(id, visited = new Set()) {
        if (!has(id)) return [];

        if (visited.has(id)) return [];

        const nextVisited = new Set(visited);
        nextVisited.add(id);

        const sources = getSourceIngredients(id);

        if (!sources.length) return [id];

        const result = [];

        for (const sourceId of sources) {
            result.push(
                ...getOriginalIngredients(sourceId, nextVisited)
            );
        }

        return unique(result);
    }

    function getAllOriginalIngredients(ids) {
        return unique(
            ids.flatMap(id => getOriginalIngredients(id))
        ).sort();
    }

    // =========================================================
    // ID DELL'IMPASTO
    // =========================================================

    function createDoughId(ids) {
        // L'ID riassume gli ingredienti effettivamente selezionati.
        // Mantiene quindi anche smoked, caramellato e innesto.
        const tokens = ids
            .map(id => cleanId(id))
            .filter(Boolean)
            .sort();

        if (!tokens.length) {
            throw new Error("Nessun ingrediente valido per l'ID.");
        }

        return "dough_" + tokens.join("_");
    }

    // =========================================================
    // COLORI
    // =========================================================

    function parseColor(value) {
        if (Array.isArray(value)) value = value[0];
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
        const colors = [];

        for (const id of ids) {
            const def = getDefinition(id);
            if (!def) continue;

            const rgb = parseColor(def.color);
            if (rgb) colors.push(rgb);
        }

        if (!colors.length) return "#d9bd91";

        const average = [0, 1, 2].map(channel =>
            colors.reduce((sum, rgb) => sum + rgb[channel], 0) /
            colors.length
        );

        return rgbToHex(
            average.map(value => value * 0.78 + 255 * 0.22)
        );
    }

    // =========================================================
    // PROPRIETÀ DELL'IMPASTO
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
                Array.isArray(def.keywords)
                    ? def.keywords.join(" ")
                    : def.keywords,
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
            Math.min(100, 28 + ids.length * 7 +
                flour * 4 + liquid * 2 - fat)
        ));

        const width = Math.round(size * (1.10 + liquid * 0.025));
        const height = Math.round(size * (0.78 + solid * 0.025));

        const cookTime = Math.round(
            15 + ids.length * 5 + solid * 2 +
            liquid * 1.5 + flour * 2 + sugar * 2 +
            fat * 2 + protein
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

    function makeButton(label, callback, color = "#98704a") {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;
        button.style.cssText =
            "padding:8px 11px;margin:4px;border:0;" +
            "border-radius:7px;background:" + color + ";" +
            "color:white;cursor:pointer;font-weight:bold;";

        button.addEventListener("click", callback);
        return button;
    }

    function renderSelection() {
        if (!selectionElement) return;

        selectionElement.replaceChildren();

        if (!selectedIngredients.length) {
            const empty = document.createElement("div");
            empty.textContent = "Clicca 3 ingredienti distinti sul piano.";
            empty.style.cssText =
                "padding:8px;color:#d9c4ac;font-size:12px;";
            selectionElement.appendChild(empty);
            return;
        }

        selectedIngredients.forEach((id, index) => {
            const item = document.createElement("div");
            item.textContent =
                (index + 1) + "/" + REQUIRED_INGREDIENTS +
                " - " + getName(id);

            item.style.cssText =
                "padding:7px;margin:4px 0;" +
                "background:#392c22;border-radius:6px;" +
                "overflow-wrap:anywhere;";

            selectionElement.appendChild(item);
        });
    }

    function resetSelection() {
        selectedIngredients = [];
        renderSelection();
        showStatus("Selezione azzerata.");
    }

    function renderDatabase() {
        if (!databaseElement) return;

        databaseElement.replaceChildren();

        const search = panel?.querySelector("input[type=search]");
        const query = String(search?.value || "").toLowerCase().trim();

        const results = database.filter(item => {
            const text = [
                item.id,
                item.name,
                ...(item.ingredients || []),
                ...(item.originalIngredients || [])
            ].join(" ").toLowerCase();

            return text.includes(query);
        });

        if (!results.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessun impasto creato in questa partita.";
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
                " | Componenti: " + item.ingredients.join(", ") +
                " | Origine: " + item.originalIngredients.join(", ") +
                " | Cottura: " + item.cookTime + " s";

            row.append(title, details);
            databaseElement.appendChild(row);
        }
    }

    function createPanel() {
        if (panel && panel.isConnected) return;

        panel = document.getElementById(PANEL_ID);

        if (panel) {
            selectionElement = panel.querySelector("[data-dough-selection]");
            statusElement = panel.querySelector("[data-dough-status]");
            databaseElement = panel.querySelector("[data-dough-database]");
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
        title.textContent = "🥣 Dough Maker V6";

        const instructions = document.createElement("p");
        instructions.textContent =
            "Seleziona tre ingredienti distinti. Sono supportati " +
            "ingredienti normali, affumicati, caramellati, innesti, " +
            "salse e impasti già creati.";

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
    // CREAZIONE IMPASTO
    // =========================================================

    function createDough(ids, placed) {
        const sorted = unique(ids).sort();

        if (sorted.length !== REQUIRED_INGREDIENTS) {
            throw new Error("Numero di ingredienti non valido.");
        }

        for (const id of sorted) {
            if (!has(id)) {
                throw new Error("Ingrediente non registrato: " + id);
            }
        }

        const originals = getAllOriginalIngredients(sorted);
        const id = createDoughId(sorted);
        const combination = JSON.stringify(sorted);

        const existing = getDefinition(id);

        if (existing && !existing.doughMaker) {
            throw new Error("ID già utilizzato da un altro ingrediente: " + id);
        }

        if (
            existing?.doughMaker &&
            existing.doughCombination !== combination
        ) {
            throw new Error("Collisione ID impasto: " + id);
        }

        const color = createDoughColor(sorted);
        const properties = calculateProperties(sorted);

        const readableName = "Impasto di " +
            sorted.map(getName).join(", ");

        const definition = {
            name: readableName,

            color: [color],
            innerColor: "#e9d1ad",

            type: "solid",
            shape: "rhombus",
            group: "other",

            keywords:
                "dough impasto bakery baking " +
                sorted.join(" ") + " " + originals.join(" "),

            doughMaker: true,

            // Ingredienti selezionati direttamente.
            doughIngredients: sorted.slice(),
            doughIngredientIds: sorted.slice(),

            // Ingredienti di origine ricostruiti.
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

        if (!existing) {
            W.addIngredient(id, definition);
        }

        if (!has(id)) {
            ING[id] = {};
        }

        Object.assign(ING[id], definition);

        if (
            !has(id) ||
            !ING[id].doughMaker ||
            ING[id].doughCombination !== combination
        ) {
            throw new Error("Registrazione dell'impasto fallita.");
        }

        // Trasforma l'oggetto cliccato per ultimo.
        if (placed && typeof placed === "object") {
            const x = placed.x;
            const y = placed.y;
            const r = placed.r;

            Object.assign(placed, definition);

            placed.id = id;
            placed.x = x;
            placed.y = y;
            placed.r = r;

            if (typeof W.updateSize === "function") {
                try {
                    W.updateSize(placed);
                } catch (error) {
                    console.warn("[Dough Maker] updateSize:", error);
                }
            }

            placed.id = id;
            placed.width = properties.width;
            placed.height = properties.height;
            placed.size = properties.size;
        }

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

        const index = database.findIndex(item => item.id === id);

        if (index >= 0) {
            database[index] = record;
        } else {
            database.unshift(record);
        }

        renderDatabase();

        showStatus(
            "Impasto creato! ID: " + id +
            " | Cottura: " + properties.cookTime + " secondi."
        );

        log("ID impasto:", id);
        log("Ingredienti selezionati:", sorted);
        log("Ingredienti originali:", originals);
        log("Definizione:", ING[id]);
        log("Oggetto trasformato:", placed);

        return record;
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

        if (selectedIngredients.includes(id)) {
            showStatus("Ingrediente già selezionato: " + id);
            return;
        }

        selectedIngredients.push(id);
        renderSelection();

        showStatus(
            "Ingrediente " + selectedIngredients.length +
            "/" + REQUIRED_INGREDIENTS + ": " + getName(id)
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
            showStatus("Errore: " + error.message);
        }
    }

    // =========================================================
    // TOOL NATIVO
    // =========================================================

    function registerTool() {
        const controls = document.getElementById("prepControls");
        if (!controls) return false;

        try {
            W.addTool(TOOL_ID, {
                name: "Dough Maker",
                shape: "rhombus",
                color: "#bd956b",
                spin: false,

                onSelect: function () {
                    openPanel();
                    showStatus("Clicca tre ingredienti distinti sul piano.");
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

            const button = document.getElementById("button-" + TOOL_ID);
            if (!button) return false;

            button.title = "Dough Maker V6 - Crea impasti";

            console.info("[Dough Maker V6] Tool registrato correttamente.");
            return true;

        } catch (error) {
            console.error("[Dough Maker V6] Errore registrazione:", error);
            return false;
        }
    }

    // =========================================================
    // API PUBBLICA
    // =========================================================

    W.DoughMaker = {
        version: VERSION,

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
            return Object.keys(ING).filter(
                id => ING[id]?.doughMaker === true
            );
        },

        getDefinition: function (id) {
            return ING[id] || null;
        },

        getProperties: calculateProperties,

        getDoughId: createDoughId,

        getOriginalIngredients: getOriginalIngredients,

        getSourceIngredients: getSourceIngredients,

        isDough: function (id) {
            return !!ING[id]?.doughMaker;
        },

        identify: getId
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

    console.info("[Dough Maker V6] Versione 6 caricata.");

})();
