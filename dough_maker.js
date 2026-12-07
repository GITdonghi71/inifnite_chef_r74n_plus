
(function () {
    "use strict";

    // =========================================================
    // DOUGH MAKER - Infinite Chef R74n+
    // Impasti personalizzati con dimensioni e cottura automatiche
    // =========================================================

    const PREFIX = "dough-maker";
    const DB_KEY = "infinite_chef_dough_maker_db_v1";
    const TOOL_ID = "dough_maker";
    const MIN_INGREDIENTS = 2;

    if (
        !window.ingredients ||
        typeof addIngredient !== "function" ||
        typeof addTool !== "function"
    ) {
        console.error("[Dough Maker] API del gioco non disponibili.");
        return;
    }

    const ingredients = window.ingredients;

    let selected = [];
    let selectedObjects = new WeakSet();
    let database = [];
    let panel = null;
    let list = null;
    let statusElement = null;
    let countElement = null;
    let search = null;

    // ---------------------------------------------------------
    // DATABASE
    // ---------------------------------------------------------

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

    // ---------------------------------------------------------
    // UTILITÀ
    // ---------------------------------------------------------

    function hash(text) {
        let h = 2166136261;

        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }

        return h >>> 0;
    }

    function normalizeId(value) {
        return String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 100);
    }

    function getId(placed) {
        if (typeof placed === "string" && ingredients[placed]) {
            return placed;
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
            placed.data && placed.data.id,
            placed.ingredient
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                ingredients[candidate]
            ) {
                return candidate;
            }

            if (
                candidate &&
                typeof candidate === "object" &&
                typeof candidate.id === "string" &&
                ingredients[candidate.id]
            ) {
                return candidate.id;
            }
        }

        for (const [id, definition] of Object.entries(ingredients)) {
            if (definition === placed) return id;
        }

        return null;
    }

    function ingredientName(id) {
        return String(ingredients[id]?.name || id);
    }

    function showStatus(message) {
        console.log("[Dough Maker]", message);

        if (statusElement) {
            statusElement.textContent = message;
        }
    }

    function makeButton(label, callback, color) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;
        button.style.cssText =
            "padding:8px 11px;margin:3px;border:0;" +
            "border-radius:7px;background:" +
            (color || "#986b42") +
            ";color:white;cursor:pointer;font-weight:bold;";

        button.addEventListener("click", callback);

        return button;
    }

    function cleanSelection() {
        selected = [];
        selectedObjects = new WeakSet();
        renderSelection();

        showStatus("Selezione azzerata. Clicca gli ingredienti.");
    }

    // ---------------------------------------------------------
    // COLORE AUTOMATICO
    // ---------------------------------------------------------

    function parseColor(value) {
        if (typeof value !== "string") return null;

        let hex = value.trim();

        if (/^#[0-9a-f]{3}$/i.test(hex)) {
            hex = "#" + hex.slice(1)
                .split("")
                .map(c => c + c)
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
            Math.max(0, Math.min(255, Math.round(value)))
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function createDoughColor(ids) {
        const colors = ids
            .map(id => {
                const def = ingredients[id] || {};
                return parseColor(
                    typeof def.color === "string"
                        ? def.color
                        : Array.isArray(def.color)
                            ? def.color[0]
                            : null
                );
            })
            .filter(Boolean);

        if (colors.length) {
            const average = [0, 1, 2].map(channel =>
                colors.reduce((sum, rgb) => sum + rgb[channel], 0) /
                colors.length
            );

            // Schiarisce leggermente il colore per l'aspetto dell'impasto.
            return rgbToHex(
                average.map(value => value * 0.75 + 255 * 0.25)
            );
        }

        const hue = hash(ids.slice().sort().join("+")) % 360;
        return `hsl(${hue}, 38%, 66%)`;
    }

    // ---------------------------------------------------------
    // COMPOSIZIONE E IDENTITÀ
    // ---------------------------------------------------------

    function combinationKey(ids) {
        return ids
            .map(normalizeId)
            .filter(Boolean)
            .sort()
            .join("+");
    }

    function createDoughId(ids) {
        const parts = ids
            .map(normalizeId)
            .filter(Boolean)
            .sort();

        return "dough_" + parts.join("_");
    }

    function describeIngredients(ids) {
        return ids.map(ingredientName).join(" + ");
    }

    // ---------------------------------------------------------
    // DIMENSIONE E TEMPO DI COTTURA
    // ---------------------------------------------------------

    function calculateProperties(ids) {
        const count = ids.length;

        let density = 0;
        let liquidCount = 0;
        let solidCount = 0;
        let flourCount = 0;
        let sugarCount = 0;
        let fatCount = 0;

        for (const id of ids) {
            const def = ingredients[id] || {};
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
                type.includes("water") ||
                type.includes("fluid")
            ) {
                liquidCount++;
            } else {
                solidCount++;
            }

            if (/flour|farina|wheat|starch/.test(searchable)) {
                flourCount++;
            }

            if (/sugar|honey|syrup/.test(searchable)) {
                sugarCount++;
            }

            if (/butter|oil|fat|lard/.test(searchable)) {
                fatCount++;
            }

            density +=
                type.includes("liquid") ? 0.7 :
                type.includes("solid") ? 1.0 : 0.9;
        }

        const averageDensity = density / count;

        // Dimensione deterministica: dipende dal numero e dalla
        // tipologia degli ingredienti, non da numeri casuali.
        const baseSize = 24 + count * 5;
        const size = Math.round(
            Math.max(24, Math.min(100,
                baseSize +
                flourCount * 3 +
                liquidCount * 2 -
                fatCount
            ))
        );

        const width = Math.round(size * (
            1.15 + Math.min(liquidCount, 4) * 0.025
        ));

        const height = Math.round(size * (
            0.78 + averageDensity * 0.08
        ));

        // Tempo in secondi. Composizioni più dense o ricche
        // di ingredienti richiedono tempi maggiori.
        const cookTime = Math.round(
            12 +
            count * 5 +
            solidCount * 2 +
            liquidCount * 1.5 +
            sugarCount * 2 +
            fatCount * 2 +
            flourCount * 1.5
        );

        return {
            size,
            width,
            height,
            cookTime,
            ingredientCount: count,
            liquidCount,
            solidCount,
            flourCount,
            sugarCount,
            fatCount,
            density: Number(averageDensity.toFixed(2))
        };
    }

    // ---------------------------------------------------------
    // SELEZIONE INGREDIENTI
    // ---------------------------------------------------------

    function addSelectedIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            showStatus("Ingrediente non riconosciuto.");
            return;
        }

        if (placed && typeof placed === "object") {
            if (selectedObjects.has(placed)) {
                showStatus("Hai già selezionato questo oggetto.");
                return;
            }

            selectedObjects.add(placed);
        }

        selected.push(id);

        renderSelection();

        showStatus(
            "Ingrediente " + selected.length +
            ": " + ingredientName(id)
        );
    }

    function renderSelection() {
        if (!list) return;

        list.replaceChildren();

        if (!selected.length) {
            const empty = document.createElement("div");
            empty.textContent =
                "Nessun ingrediente selezionato. Clicca gli ingredienti sul piano.";
            empty.style.cssText = "color:#cdbba8;padding:8px;";
            list.appendChild(empty);
        }

        selected.forEach((id, index) => {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:7px;margin:4px 0;background:#35291f;" +
                "border-radius:6px;display:flex;" +
                "justify-content:space-between;gap:8px;";

            const label = document.createElement("span");
            label.textContent = (index + 1) + ". " + ingredientName(id);

            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "✕";
            remove.style.cssText =
                "border:0;border-radius:5px;background:#713c36;" +
                "color:white;cursor:pointer;";

            remove.addEventListener("click", () => {
                selected.splice(index, 1);
                selectedObjects = new WeakSet();
                renderSelection();
                showStatus("Ingrediente rimosso dalla selezione.");
            });

            row.append(label, remove);
            list.appendChild(row);
        }

        if (countElement) {
            countElement.textContent =
                selected.length + " ingredienti selezionati";
        }
    }

    // ---------------------------------------------------------
    // CREAZIONE IMPASTO
    // ---------------------------------------------------------

    function createDough(placed) {
        if (selected.length < MIN_INGREDIENTS) {
            showStatus(
                "Servono almeno " + MIN_INGREDIENTS +
                " ingredienti per creare un impasto."
            );
            return null;
        }

        const ids = selected.slice().sort();
        const key = combinationKey(ids);
        const id = createDoughId(ids);
        const color = createDoughColor(ids);
        const properties = calculateProperties(ids);

        const data = {
            name: id,
            color,
            innerColor: "#e9cda1",
            type: "solid",
            shape: "liquid",
            group: "dough",
            keywords:
                "dough dough_maker impasto bakery baking " +
                ids.join(" ") + " " + id,

            doughMaker: true,
            doughIngredients: ids.slice(),
            doughCombination: key,

            doughSize: properties.size,
            doughWidth: properties.width,
            doughHeight: properties.height,

            doughCookTime: properties.cookTime,
            doughCookTimeSeconds: properties.cookTime,
            doughCooked: false,
            doughCooking: false,

            doughProperties: properties
        };

        // Registra l'ingrediente nel catalogo globale.
        if (!ingredients[id]) {
            addIngredient(id, data);
        }

        if (!ingredients[id]) {
            throw new Error(
                "Il gioco non ha registrato l'impasto: " + id
            );
        }

        Object.assign(ingredients[id], data);

        // Trasforma l'ultimo ingrediente cliccato nell'impasto.
        // Conserva posizione e rotazione dell'oggetto originale.
        if (placed && typeof placed === "object") {
            placed.id = id;
            Object.assign(placed, data);

            placed.width = properties.width;
            placed.height = properties.height;
            placed.size = properties.size;
        }

        const record = {
            id,
            name: id,
            ingredients: ids.slice(),
            description: describeIngredients(ids),
            color,
            size: properties.size,
            width: properties.width,
            height: properties.height,
            cookTime: properties.cookTime,
            cooked: false,
            date: new Date().toLocaleString()
        };

        const existing = database.findIndex(item => item.id === id);

        if (existing >= 0) {
            database[existing] = record;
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
        console.log("[Dough Maker] Definizione:", ingredients[id]);

        selected = [];
        selectedObjects = new WeakSet();
        renderSelection();

        return record;
    }

    // ---------------------------------------------------------
    // COTTURA
    // ---------------------------------------------------------

    function startCooking(placed) {
        if (!placed || typeof placed !== "object") return;

        const id = getId(placed);
        const definition = id ? ingredients[id] : null;

        if (
            !definition?.doughMaker &&
            !placed.doughMaker
        ) {
            showStatus("Questo oggetto non è un impasto Dough Maker.");
            return;
        }

        if (placed.doughCooked || definition?.doughCooked) {
            showStatus("Questo impasto è già cotto.");
            return;
        }

        if (placed.doughCooking) {
            showStatus("La cottura è già in corso.");
            return;
        }

        const seconds = Math.max(
            1,
            Number(
                placed.doughCookTime ||
                definition.doughCookTime ||
                15
            )
        );

        placed.doughCooking = true;

        showStatus(
            "Cottura avviata: " + seconds + " secondi."
        );

        const startedAt = Date.now();

        const timer = setInterval(() => {
            const elapsed = Math.floor(
                (Date.now() - startedAt) / 1000
            );

            const remaining = Math.max(0, seconds - elapsed);

            if (remaining > 0) {
                showStatus("Impasto in cottura: " + remaining + " secondi.");
                return;
            }

            clearInterval(timer);

            placed.doughCooking = false;
            placed.doughCooked = true;
            placed.doughBaked = true;

            if (ingredients[id]) {
                ingredients[id].doughCooked = true;
                ingredients[id].doughBaked = true;
            }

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

    // ---------------------------------------------------------
    // DATABASE VISIVO
    // ---------------------------------------------------------

    function renderDatabase() {
        if (!panel) return;

        const databaseList = panel.querySelector("[data-dough-database]");
        if (!databaseList) return;

        databaseList.replaceChildren();

        const query = String(search?.value || "")
            .toLowerCase()
            .trim();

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
            empty.textContent = "Nessun impasto nel database.";
            empty.style.cssText = "padding:8px;color:#cdbba8;";
            databaseList.appendChild(empty);
            return;
        }

        for (const item of results) {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:9px;margin:6px 0;background:#35291f;" +
                "border-radius:7px;overflow-wrap:anywhere;";

            const heading = document.createElement("strong");
            heading.textContent = "🥣 " + item.id;

            const details = document.createElement("div");
            details.style.cssText =
                "font-size:12px;color:#dfcbb5;margin-top:5px;";

            details.textContent =
                "Ingredienti: " + (item.ingredients || []).join(", ") +
                " | Dimensione: " + item.size +
                " | Cottura: " + item.cookTime + " s";

            const state = document.createElement("div");
            state.style.cssText =
                "font-size:12px;margin-top:5px;color:" +
                (item.cooked ? "#8de0a2" : "#f1c47b") + ";";

            state.textContent = item.cooked
                ? "✓ Cotto"
                : "○ Da cuocere";

            row.append(heading, details, state);
            databaseList.appendChild(row);
        }
    }

    // ---------------------------------------------------------
    // PANNELLO
    // ---------------------------------------------------------

    function createPanel() {
        if (panel && panel.isConnected) return;

        panel = document.getElementById(PREFIX + "-panel");

        if (panel) {
            list = panel.querySelector("[data-dough-selection]");
            statusElement = panel.querySelector("[data-dough-status]");
            countElement = panel.querySelector("[data-dough-count]");
            search = panel.querySelector("[data-dough-search]");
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

        const explanation = document.createElement("p");
        explanation.textContent =
            "Seleziona il tool e clicca almeno due ingredienti. " +
            "Poi premi CREA IMPASTO.";
        explanation.style.cssText =
            "font-size:12px;color:#d4c2ae;line-height:1.5;";

        countElement = document.createElement("div");
        countElement.setAttribute("data-dough-count", "");
        countElement.style.cssText =
            "margin:8px 0;color:#e8c49b;font-weight:bold;";

        list = document.createElement("div");
        list.setAttribute("data-dough-selection", "");

        statusElement = document.createElement("div");
        statusElement.setAttribute("data-dough-status", "");
        statusElement.style.cssText =
            "margin:9px 0;color:#e8c49b;font-size:12px;";

        const createButton = makeButton(
            "🥣 CREA IMPASTO",
            () => {
                const objects = selected.slice();

                if (objects.length < MIN_INGREDIENTS) {
                    showStatus("Seleziona almeno due ingredienti.");
                    return;
                }

                // La posizione del risultato è quella dell'ultimo
                // oggetto selezionato, se è ancora disponibile.
                const lastPlaced = lastSelectedObject;

                try {
                    createDough(lastPlaced);
                } catch (error) {
                    console.error("[Dough Maker] Errore:", error);
                    showStatus("Errore durante la creazione dell'impasto.");
                }
            },
            "#98704a"
        );

        const resetButton = makeButton(
            "Azzera selezione",
            cleanSelection,
            "#67483b"
        );

        const closeButton = makeButton(
            "Chiudi",
            () => {
                panel.style.display = "none";
            },
            "#59463a"
        );

        const separator = document.createElement("hr");
        separator.style.cssText =
            "border:0;border-top:1px solid #6c5542;margin:13px 0;";

        const databaseTitle = document.createElement("h4");
        databaseTitle.textContent = "Database impasti";
        databaseTitle.style.cssText =
            "margin:8px 0;color:#e8c49b;";

        search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Cerca un impasto...";
        search.setAttribute("data-dough-search", "");
        search.style.cssText =
            "box-sizing:border-box;width:100%;padding:8px;" +
            "border-radius:6px;border:1px solid #8a705b;" +
            "margin:5px 0 8px;";

        search.addEventListener("input", renderDatabase);

        const databaseList = document.createElement("div");
        databaseList.setAttribute("data-dough-database", "");

        panel.append(
            title,
            explanation,
            countElement,
            list,
            createButton,
            resetButton,
            statusElement,
            separator,
            databaseTitle,
            search,
            databaseList,
            closeButton
        );

        document.body.appendChild(panel);

        renderSelection();
        renderDatabase();
    }

    let lastSelectedObject = null;

    // ---------------------------------------------------------
    // TOOL NATIVO
    // ---------------------------------------------------------

    addTool(TOOL_ID, {
        name: "Dough Maker",
        shape: "liquid",
        color: "#bd956b",
        spin: true,

        onSelect: function () {
            createPanel();
            panel.style.display = "block";

            showStatus(
                "Dough Maker pronto. Clicca gli ingredienti da impastare."
            );
        },

        func: function (placed) {
            if (!placed || typeof placed !== "object") {
                showStatus("Oggetto non valido.");
                return;
            }

            const id = getId(placed);

            // Se viene cliccato un impasto già creato,
            // avvia il suo timer di cottura.
            if (
                (id && ingredients[id]?.doughMaker) ||
                placed.doughMaker
            ) {
                startCooking(placed);
                return;
            }

            createPanel();

            if (panel.style.display === "none") {
                panel.style.display = "block";
            }

            addSelectedIngredient(placed);
            lastSelectedObject = placed;

            showStatus(
                selected.length + " ingredienti selezionati. " +
                "Aggiungine altri oppure crea l'impasto."
            );
        }
    });

    // ---------------------------------------------------------
    // AVVIO
    // ---------------------------------------------------------

    function initialize() {
        createPanel();

        console.info(
            "[Dough Maker] Caricato correttamente.",
            "Tool:", TOOL_ID,
            "Ingredienti disponibili:", Object.keys(ingredients).length
        );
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

    // ---------------------------------------------------------
    // API PER LE ALTRE MOD
    // ---------------------------------------------------------

    window.DoughMaker = {
        version: 1,

        getDatabase: function () {
            return database.slice();
        },

        getSelection: function () {
            return selected.slice();
        },

        getIngredientIds: function () {
            return Object.keys(ingredients).filter(
                id => ingredients[id]?.doughMaker
            );
        },

        getDefinition: function (id) {
            return ingredients[id] || null;
        },

        open: function () {
            createPanel();
            panel.style.display = "block";
        },

        close: function () {
            if (panel) panel.style.display = "none";
        },

        reset: cleanSelection
    };

})();
