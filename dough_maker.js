
/*
 * IMPASTO UNIVERSALE — Infinite Chef R74n+
 *
 * Seleziona 3 ingredienti cliccandoli sul piatto di lavoro.
 * Crea un ingrediente impasto riutilizzabile, con ID deterministico
 * composto dai tre ID sorgente (ordine di selezione irrilevante).
 *
 * Compatibilità: legge dinamicamente window.ingredients, quindi può
 * usare ingredienti registrati dal gioco, da altre mod e dai tool
 * (salse, affumicati, innesti, caramellati e impasti già creati).
 *
 * Salvataggio: localStorage. Gli impasti salvati vengono ripristinati
 * nel registro ingredienti quando la mod viene caricata.
 *
 * API usate: addTool, addIngredient, window.ingredients.
 */
(function () {
    "use strict";

    const MOD = "impasto-universale";
    const DB_KEY = "infinite_chef_impasto_universale_v1";
    const REQUIRED = 3;

    if (
        typeof window === "undefined" ||
        typeof document === "undefined" ||
        typeof window.addTool !== "function" ||
        typeof window.addIngredient !== "function" ||
        !window.ingredients ||
        typeof window.ingredients !== "object"
    ) {
        console.error("[Impasto Universale] API di Infinite Chef non disponibili.");
        return;
    }

    // Registro dinamico degli ingredienti.
    const ingredientRegistry = new Proxy({}, {
        get: (_, id) => window.ingredients && window.ingredients[id],
        ownKeys: () => Reflect.ownKeys(window.ingredients || {}),
        getOwnPropertyDescriptor: (_, id) => {
            if (!window.ingredients || !(id in window.ingredients)) return undefined;
            return {
                configurable: true,
                enumerable: true,
                writable: true,
                value: window.ingredients[id]
            };
        }
    });

    let selected = [];
    let database = [];
    let panel = null;
    let statusNode = null;
    let selectionNode = null;
    let savedList = null;
    let searchNode = null;

    function loadDatabase() {
        try {
            const parsed = JSON.parse(localStorage.getItem(DB_KEY) || "[]");
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            console.warn("[Impasto Universale] Database non leggibile:", error);
            return [];
        }
    }

    function saveDatabase() {
        try {
            localStorage.setItem(DB_KEY, JSON.stringify(database));
            return true;
        } catch (error) {
            console.error("[Impasto Universale] Salvataggio fallito:", error);
            setStatus("Impossibile salvare: spazio locale non disponibile.");
            return false;
        }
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

    function getId(placed) {
        if (typeof placed === "string" && ingredientRegistry[placed]) return placed;
        if (!placed || typeof placed !== "object") return null;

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
            if (typeof candidate === "string" && ingredientRegistry[candidate]) {
                return candidate;
            }

            if (candidate && typeof candidate === "object") {
                if (typeof candidate.id === "string" && ingredientRegistry[candidate.id]) {
                    return candidate.id;
                }

                if (typeof candidate.name === "string") {
                    const byName = Object.keys(window.ingredients).find(id =>
                        String(window.ingredients[id]?.name || "").toLowerCase() ===
                        candidate.name.toLowerCase()
                    );

                    if (byName) return byName;
                }
            }
        }

        // Alcuni tool passano direttamente la definizione/istanza registrata.
        for (const [id, definition] of Object.entries(window.ingredients || {})) {
            if (definition === placed) return id;
        }

        return null;
    }

    function ingredientName(id) {
        const definition = ingredientRegistry[id] || {};
        return String(definition.name || id.replace(/_/g, " "));
    }

    function makeId(ids) {
        return "impasto_" +
            ids.slice().sort().map(cleanId).join("_con_");
    }

    function colorToRgb(color) {
        if (typeof color !== "string") return null;

        let hex = color.trim();

        if (/^#[0-9a-f]{3}$/i.test(hex)) {
            hex = "#" + hex.slice(1).split("").map(c => c + c).join("");
        }

        if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;

        return [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16)
        ];
    }

    function averageColor(ids, property, fallback) {
        const colors = ids
            .map(id => colorToRgb(ingredientRegistry[id]?.[property]))
            .filter(Boolean);

        if (!colors.length) return fallback;

        const rgb = [0, 1, 2].map(channel =>
            Math.round(
                colors.reduce((sum, color) => sum + color[channel], 0) /
                colors.length
            )
        );

        return "#" + rgb.map(value =>
            value.toString(16).padStart(2, "0")
        ).join("");
    }

    function makeDefinition(record) {
        return {
            name: record.id,
            color: record.color || "#d8b879",
            innerColor: record.innerColor || "#f0d9a0",
            type: "solid",
            shape: "loaf",

            keywords: [
                "impasto",
                "dough",
                "massa",
                "preparazione",
                ...(record.ingredients || []),
                record.id
            ].join(" "),

            universalDough: true,
            doughIngredients: (record.ingredients || []).slice(),
            doughDescription: record.description || "",
            doughLevel: record.level || 1,

            reactions: {}
        };
    }

    function registerRecord(record) {
        if (!record || !record.id ||
            !Array.isArray(record.ingredients)) return false;

        const definition = makeDefinition(record);

        try {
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
                record.id,
                error
            );
        }

        return false;
    }

    function restoreSavedDoughs() {
        database.forEach(registerRecord);
    }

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
            ).join("  |  ")
            : "Nessun ingrediente selezionato.";
    }

    function clearSelection() {
        selected = [];
        renderSelection();

        setStatus(
            "Selezione azzerata. Clicca tre ingredienti sul piatto."
        );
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
            (record.ingredients || []).some(id =>
                ingredientName(id).toLowerCase().includes(query)
            )
        );

        if (!results.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessun impasto salvato.";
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

            const details = document.createElement("div");

            details.style.cssText =
                "font-size:12px;color:#ddd;margin-top:5px;";

            details.textContent =
                "Ingredienti: " +
                (record.ingredients || [])
                    .map(ingredientName)
                    .join(" + ");

            const level = document.createElement("div");

            level.style.cssText =
                "font-size:11px;color:#d9bd8c;margin-top:4px;";

            level.textContent =
                "Livello impasto: " + (record.level || 1);

            row.append(title, details, level);
            savedList.appendChild(row);
        });
    }

    function makeButton(label, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.cssText =
            "cursor:pointer;padding:8px 10px;margin:4px 4px 0 0;" +
            "border:1px solid #a88b5d;border-radius:7px;" +
            "background:#55432d;color:#fff;";

        button.addEventListener("click", callback);

        return button;
    }

    function createPanel() {
        if (panel) return;

        panel = document.createElement("section");
        panel.id = MOD + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:76px;width:390px;" +
            "max-width:calc(100vw - 28px);max-height:72vh;" +
            "overflow:auto;z-index:999999;background:#211d18;" +
            "color:#fff;border:2px solid #b18b52;" +
            "border-radius:12px;padding:12px;" +
            "font:14px Arial,sans-serif;" +
            "box-shadow:0 5px 25px #0009;display:none;";

        const title = document.createElement("h3");
        title.textContent = "🥣 Impasto Universale";
        title.style.marginTop = "0";

        const instructions = document.createElement("div");

        instructions.textContent =
            "Seleziona il tool e clicca tre ingredienti distinti " +
            "direttamente sul piatto. Sono validi anche ingredienti " +
            "creati da altre mod e da altri tool.";

        instructions.style.cssText =
            "font-size:12px;color:#ddd;line-height:1.4;margin-bottom:8px;";

        const selectionTitle = document.createElement("strong");
        selectionTitle.textContent = "Selezione (3 ingredienti):";

        selectionNode = document.createElement("div");

        selectionNode.style.cssText =
            "font-size:12px;line-height:1.5;margin:6px 0 10px;" +
            "overflow-wrap:anywhere;";

        statusNode = document.createElement("div");

        statusNode.style.cssText =
            "margin:8px 0;color:#e6c994;font-size:12px;";

        const databaseTitle = document.createElement("h4");
        databaseTitle.textContent = "Impasti salvati";
        databaseTitle.style.margin = "12px 0 6px";

        searchNode = document.createElement("input");

        searchNode.type = "search";
        searchNode.placeholder = "Cerca per ID o ingrediente...";

        searchNode.style.cssText =
            "box-sizing:border-box;width:100%;" +
            "padding:8px;margin-bottom:6px;";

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

    function createDough(ids) {
        const sorted = ids.slice().sort();
        const id = makeId(sorted);

        const existing = database.find(
            record => record.id === id
        );

        if (existing) {
            registerRecord(existing);

            setStatus(
                "Questo impasto esiste già: " + id
            );

            return existing;
        }

        const record = {
            id,
            name: id,
            ingredients: sorted,

            description: sorted
                .map(ingredientName)
                .join(" + "),

            color: averageColor(
                sorted,
                "color",
                "#d8b879"
            ),

            innerColor: averageColor(
                sorted,
                "innerColor",
                "#f0d9a0"
            ),

            level: 1 + Math.max(
                0,
                ...sorted.map(sourceId =>
                    Number(
                        ingredientRegistry[sourceId]?.doughLevel || 0
                    )
                )
            ),

            createdAt: new Date().toISOString()
        };

        if (!registerRecord(record)) {
            setStatus(
                "Errore: il gioco non ha registrato " + id
            );

            return null;
        }

        database.unshift(record);

        if (!saveDatabase()) {
            database = database.filter(
                item => item.id !== id
            );

            return null;
        }

        renderDatabase();

        setStatus(
            "Impasto creato e salvato: " + id
        );

        console.log(
            "[Impasto Universale] Creato:",
            record
        );

        return record;
    }

    function selectIngredient(placed) {
        const id = getId(placed);

        if (!id) {
            setStatus(
                "Ingrediente non riconosciuto: clicca un ingrediente presente sul piatto."
            );

            return;
        }

        if (selected.includes(id)) {
            setStatus(
                "Ingrediente già selezionato. Scegline uno diverso."
            );

            return;
        }

        selected.push(id);
        renderSelection();

        if (selected.length < REQUIRED) {
            setStatus(
                "Selezionato " +
                selected.length +
                "/" +
                REQUIRED +
                ": " +
                ingredientName(id)
            );

            return;
        }

        const trio = selected.slice();

        selected = [];
        renderSelection();

        createDough(trio);
    }

    // Ripristina gli impasti persistenti.
    database = loadDatabase();
    restoreSavedDoughs();

    // Registra il tool nel selettore strumenti nativo.
    window.addTool("impasto_universale", {
        name: "Impasto Universale (3 ingredienti)",
        color: "#b18b52",
        shape: "loaf",
        spin: true,

        onSelect: function () {
            createPanel();

            panel.style.display = "block";

            setStatus(
                "Pronto: clicca tre ingredienti distinti sul piatto."
            );

            renderSelection();
            renderDatabase();
        },

        func: function (placed) {
            selectIngredient(placed);
        }
    });

    // Pulsante di accesso sempre visibile.
    function createLauncher() {
        if (
            document.getElementById(
                MOD + "-launcher"
            )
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
        "[Impasto Universale] Caricato. Ingredienti registrati:",
        Object.keys(window.ingredients).length
    );

})();
