
/*
 * IMPASTO UNIVERSALE — Infinite Chef R74n+
 * VERSIONE 2.0
 *
 * - Selezione di 3 ingredienti con click sul piatto.
 * - Supporta ingredienti base e derivati dalle altre mod.
 * - Supporta impasti dentro altri impasti.
 * - ID generato dai 3 ingredienti.
 * - Colore specifico per ogni combinazione.
 * - Salvataggio esclusivamente in memoria durante la sessione.
 * - Ctrl+R / F5 elimina tutti gli impasti creati.
 *
 * API: addTool, addIngredient, window.ingredients
 */

(function () {
    "use strict";

    const MOD = "impasto-universale";
    const REQUIRED = 3;

    if (
        typeof window === "undefined" ||
        typeof document === "undefined" ||
        typeof window.addTool !== "function" ||
        typeof window.addIngredient !== "function" ||
        !window.ingredients ||
        typeof window.ingredients !== "object"
    ) {
        console.error("[Impasto Universale] API non disponibili.");
        return;
    }

    // DATABASE TEMPORANEO: esiste soltanto in questa sessione.
    // Nessun localStorage, nessun salvataggio permanente.
    let database = [];

    let selected = [];
    let panel = null;
    let statusNode = null;
    let selectionNode = null;
    let savedList = null;
    let searchNode = null;

    // Registro dinamico: include ingredienti aggiunti dalle altre mod.
    const ingredientRegistry = new Proxy({}, {
        get: (_, id) => window.ingredients && window.ingredients[id],

        ownKeys: () =>
            Reflect.ownKeys(window.ingredients || {}),

        getOwnPropertyDescriptor: (_, id) => {
            if (!window.ingredients || !(id in window.ingredients)) {
                return undefined;
            }

            return {
                configurable: true,
                enumerable: true,
                writable: true,
                value: window.ingredients[id]
            };
        }
    });

    // --------------------------------------------------
    // IDENTIFICAZIONE INGREDIENTI
    // --------------------------------------------------

    function cleanId(value) {
        return String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "");
    }

    function getId(placed) {
        if (
            typeof placed === "string" &&
            ingredientRegistry[placed]
        ) {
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
            placed.ingredient,
            placed.type
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                ingredientRegistry[candidate]
            ) {
                return candidate;
            }

            if (candidate && typeof candidate === "object") {
                if (
                    typeof candidate.id === "string" &&
                    ingredientRegistry[candidate.id]
                ) {
                    return candidate.id;
                }

                if (typeof candidate.name === "string") {
                    const found = Object.keys(window.ingredients).find(id =>
                        String(
                            window.ingredients[id]?.name || ""
                        ).toLowerCase() === candidate.name.toLowerCase()
                    );

                    if (found) return found;
                }
            }
        }

        // Supporta anche istanze passate direttamente dal gioco.
        for (const [id, definition] of Object.entries(window.ingredients)) {
            if (definition === placed) return id;
        }

        return null;
    }

    function ingredientName(id) {
        const definition = ingredientRegistry[id] || {};

        return String(
            definition.name || id.replace(/_/g, " ")
        );
    }

    // --------------------------------------------------
    // ID UNIVOCO DELLA COMBINAZIONE
    // --------------------------------------------------

    function makeId(ids) {
        const sorted = ids.slice().sort();

        return "impasto_" +
            sorted.map(cleanId).join("_con_");
    }

    // --------------------------------------------------
    // GENERAZIONE COLORI
    // --------------------------------------------------

    function hashString(text) {
        let hash = 2166136261;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return hash >>> 0;
    }

    function makeColors(ids) {
        const sorted = ids.slice().sort();
        const key = sorted.join("|");
        const hash = hashString(key);

        // Colore principale determinato dalla combinazione.
        const hue = hash % 360;

        const saturation = 48 + ((hash >>> 8) % 35);
        const lightness = 42 + ((hash >>> 16) % 22);

        const color =
            "hsl(" + hue + ", " +
            saturation + "%, " +
            lightness + "%)";

        // Colore interno leggermente più chiaro.
        const innerColor =
            "hsl(" + hue + ", " +
            Math.max(25, saturation - 12) + "%, " +
            Math.min(82, lightness + 24) + "%)";

        return {
            color,
            innerColor
        };
    }

    // --------------------------------------------------
    // CREAZIONE INGREDIENTE IMPASTO
    // --------------------------------------------------

    function makeDefinition(record) {
        return {
            name: record.id,

            color: record.color,
            innerColor: record.innerColor,

            type: "solid",
            shape: "loaf",

            keywords: [
                "impasto",
                "dough",
                "massa",
                "preparazione",
                ...record.ingredients,
                record.id
            ].join(" "),

            universalDough: true,

            doughIngredients: record.ingredients.slice(),

            doughDescription: record.description,

            doughLevel: record.level,

            // Gli impasti sono ingredienti autonomi.
            reactions: {}
        };
    }

    function registerRecord(record) {
        try {
            const definition = makeDefinition(record);

            if (!ingredientRegistry[record.id]) {
                window.addIngredient(record.id, definition);
            }

            if (ingredientRegistry[record.id]) {
                Object.assign(
                    ingredientRegistry[record.id],
                    definition
                );

                return true;
            }
        } catch (error) {
            console.error(
                "[Impasto Universale] Errore registrazione:",
                error
            );
        }

        return false;
    }

    // --------------------------------------------------
    // INTERFACCIA
    // --------------------------------------------------

    function setStatus(message) {
        console.log("[Impasto Universale]", message);

        if (statusNode) {
            statusNode.textContent = message;
        }
    }

    function renderSelection() {
        if (!selectionNode) return;

        selectionNode.textContent = selected.length
            ? selected.map((id, index) =>
                (index + 1) + ". " + ingredientName(id)
            ).join(" | ")
            : "Nessun ingrediente selezionato.";
    }

    function clearSelection() {
        selected = [];

        renderSelection();

        setStatus("Selezione azzerata.");
    }

    function makeButton(label, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.cssText =
            "cursor:pointer;padding:8px 10px;margin:4px;" +
            "border:1px solid #a88b5d;border-radius:7px;" +
            "background:#55432d;color:white;";

        button.addEventListener("click", callback);

        return button;
    }

    function renderDatabase() {
        if (!savedList) return;

        savedList.replaceChildren();

        const query = String(searchNode?.value || "")
            .trim()
            .toLowerCase();

        const results = database.filter(record =>
            !query ||
            record.id.toLowerCase().includes(query) ||
            record.ingredients.some(id =>
                ingredientName(id).toLowerCase().includes(query)
            )
        );

        if (!results.length) {
            const empty = document.createElement("div");

            empty.textContent =
                "Nessun impasto creato in questa sessione.";

            savedList.appendChild(empty);

            return;
        }

        results.forEach(record => {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:9px;margin:6px 0;" +
                "background:#302a22;border-radius:7px;" +
                "overflow-wrap:anywhere;";

            const title = document.createElement("strong");

            title.textContent = "🥣 " + record.id;

            const color = document.createElement("div");

            color.style.cssText =
                "width:100%;height:8px;border-radius:5px;" +
                "margin-top:7px;background:" + record.color;

            const details = document.createElement("div");

            details.style.cssText =
                "font-size:12px;color:#ddd;margin-top:6px;";

            details.textContent =
                "Ingredienti: " +
                record.ingredients.map(ingredientName).join(" + ");

            const level = document.createElement("div");

            level.style.cssText =
                "font-size:11px;color:#d9bd8c;margin-top:4px;";

            level.textContent =
                "Livello impasto: " + record.level;

            row.append(title, color, details, level);

            savedList.appendChild(row);
        });
    }

    function createPanel() {
        if (panel) return;

        panel = document.createElement("section");

        panel.id = MOD + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:76px;" +
            "width:390px;max-width:calc(100vw - 28px);" +
            "max-height:72vh;overflow:auto;" +
            "z-index:999999;background:#211d18;color:white;" +
            "border:2px solid #b18b52;border-radius:12px;" +
            "padding:12px;font:14px Arial,sans-serif;" +
            "box-shadow:0 5px 25px #0009;display:none;";

        const title = document.createElement("h3");

        title.textContent = "🥣 Impasto Universale";

        const instructions = document.createElement("div");

        instructions.textContent =
            "Clicca tre ingredienti distinti sul piatto. " +
            "Sono validi ingredienti base, salse, affumicati, " +
            "innesti, caramellati e altri impasti.";

        instructions.style.cssText =
            "font-size:12px;color:#ddd;line-height:1.5;";

        const selectionTitle = document.createElement("strong");

        selectionTitle.textContent =
            "Selezione ingredienti (3):";

        selectionNode = document.createElement("div");

        selectionNode.style.cssText =
            "font-size:12px;margin:8px 0;overflow-wrap:anywhere;";

        statusNode = document.createElement("div");

        statusNode.style.cssText =
            "margin:8px 0;color:#e6c994;font-size:12px;";

        const databaseTitle = document.createElement("h4");

        databaseTitle.textContent =
            "Impasti della sessione corrente";

        searchNode = document.createElement("input");

        searchNode.type = "search";
        searchNode.placeholder = "Cerca impasto...";

        searchNode.style.cssText =
            "box-sizing:border-box;width:100%;padding:8px;";

        searchNode.addEventListener("input", renderDatabase);

        savedList = document.createElement("div");

        panel.append(
            title,
            instructions,
            selectionTitle,
            selectionNode,
            statusNode,
            makeButton("↺ Azzera selezione", clearSelection),
            makeButton("Chiudi", () => {
                panel.style.display = "none";
            }),
            databaseTitle,
            searchNode,
            savedList
        );

        document.body.appendChild(panel);

        renderSelection();
        renderDatabase();
    }

    // --------------------------------------------------
    // GENERAZIONE NUOVO IMPASTO
    // --------------------------------------------------

    function createDough(ids) {
        const sorted = ids.slice().sort();

        const id = makeId(sorted);

        // La stessa combinazione non viene duplicata.
        const existing = database.find(
            record => record.id === id
        );

        if (existing) {
            registerRecord(existing);

            setStatus(
                "Combinazione già creata: " + id
            );

            return existing;
        }

        // Colore deterministico per la nuova combinazione.
        const colors = makeColors(sorted);

        // Livello crescente se contiene altri impasti.
        const level = 1 + Math.max(
            0,
            ...sorted.map(sourceId =>
                Number(
                    ingredientRegistry[sourceId]?.doughLevel || 0
                )
            )
        );

        const record = {
            id: id,

            name: id,

            ingredients: sorted,

            description: sorted
                .map(ingredientName)
                .join(" + "),

            color: colors.color,

            innerColor: colors.innerColor,

            level: level,

            createdAt: Date.now()
        };

        // Registrazione nel gioco.
        if (!registerRecord(record)) {
            setStatus(
                "Errore durante la creazione dell'impasto."
            );

            return null;
        }

        // Solo memoria RAM: nessun salvataggio permanente.
        database.push(record);

        renderDatabase();

        setStatus(
            "Nuovo impasto creato: " + id
        );

        console.log(
            "[Impasto Universale] Creato:",
            record
        );

        return record;
    }

    // --------------------------------------------------
    // SELEZIONE CON CLICK SUL PIATTO
    // --------------------------------------------------

    function selectIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            setStatus(
                "Ingrediente non riconosciuto. " +
                "Clicca direttamente un ingrediente sul piatto."
            );

            return;
        }

        if (selected.includes(id)) {
            setStatus(
                "Ingrediente già selezionato. Scegline un altro."
            );

            return;
        }

        selected.push(id);

        renderSelection();

        setStatus(
            "Selezionato " +
            selected.length + "/" + REQUIRED +
            ": " + ingredientName(id)
        );

        if (selected.length === REQUIRED) {
            const trio = selected.slice();

            selected = [];

            renderSelection();

            createDough(trio);
        }
    }

    // --------------------------------------------------
    // REGISTRAZIONE TOOL
    // --------------------------------------------------

    window.addTool("impasto_universale", {
        name: "Impasto Universale (3 ingredienti)",

        color: "#b18b52",

        shape: "loaf",

        spin: true,

        onSelect: function () {
            createPanel();

            panel.style.display = "block";

            setStatus(
                "Pronto: clicca tre ingredienti sul piatto."
            );

            renderSelection();

            renderDatabase();
        },

        func: function (placed) {
            selectIngredient(placed);
        }
    });

    // --------------------------------------------------
    // PULSANTE SEMPRE VISIBILE
    // --------------------------------------------------

    function createLauncher() {
        if (
            document.getElementById(MOD + "-launcher")
        ) return;

        const button = makeButton(
            "🥣 Impasti",
            function () {
                createPanel();

                panel.style.display =
                    panel.style.display === "none"
                        ? "block"
                        : "none";

                renderDatabase();
            }
        );

        button.id = MOD + "-launcher";

        button.style.cssText +=
            "position:fixed;right:14px;bottom:14px;" +
            "z-index:999998;background:#55432d;" +
            "border:2px solid #b18b52;font-weight:bold;";

        document.body.appendChild(button);
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            createLauncher,
            { once: true }
        );
    } else {
        createLauncher();
    }

    console.log(
        "[Impasto Universale 2.0] Caricato.",
        "Gli impasti saranno temporanei."
    );

})();

