
/*
 * American Crystal Renty — Infinite Chef R74n+
 * Tool interattivo per cristallizzare ingredienti e consultare
 * il database condiviso degli ingredienti.
 */
(function () {
    "use strict";

    const MOD_ID = "american-crystal-renty";
    const TOOL_ID = "american_crystal_renty";
    const RESULT_SUFFIX = "_crystal_renty";
    const DB_KEY = "american_crystal_renty_history_v1";

    if (window[MOD_ID] && window[MOD_ID].loaded) {
        console.info("[American Crystal Renty] Mod già caricato.");
        return;
    }

    if (
        !window.ingredients ||
        typeof window.addIngredient !== "function" ||
        typeof window.addTool !== "function"
    ) {
        console.error(
            "[American Crystal Renty] API non disponibili. " +
            "Carica il mod dopo l'avvio del gioco."
        );
        return;
    }

    const state = {
        panel: null,
        search: null,
        list: null,
        detail: null,
        status: null,
        count: null,
        selectedId: null,
        history: readHistory()
    };

    // Accesso dinamico al database condiviso degli ingredienti.
    const ingredientStore = new Proxy({}, {
        get: (_, id) =>
            window.ingredients && window.ingredients[id],

        ownKeys: () =>
            Reflect.ownKeys(window.ingredients || {}),

        getOwnPropertyDescriptor: (_, id) => {
            if (
                !Object.prototype.hasOwnProperty.call(
                    window.ingredients || {},
                    id
                )
            ) {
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

    function readHistory() {
        try {
            const value = JSON.parse(
                localStorage.getItem(DB_KEY) || "[]"
            );

            return Array.isArray(value) ? value : [];
        } catch (_) {
            return [];
        }
    }

    function saveHistory() {
        try {
            localStorage.setItem(
                DB_KEY,
                JSON.stringify(state.history.slice(0, 250))
            );
        } catch (error) {
            console.warn(
                "[American Crystal Renty] Cronologia non salvata:",
                error
            );
        }
    }

    function prettyName(id) {
        const definition = ingredientStore[id];

        return (
            definition &&
            (definition.name || definition.label)
        ) || String(id || "ingrediente")
            .replace(/_/g, " ")
            .replace(/\b\w/g, c => c.toUpperCase());
    }

    function setStatus(message) {
        if (state.status) {
            state.status.textContent = message;
        }

        console.info("[American Crystal Renty] " + message);
    }

    function makeButton(label, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;
        button.style.cssText =
            "padding:7px 10px;margin:3px;" +
            "border:1px solid #6b9ed0;" +
            "border-radius:7px;background:#d9efff;" +
            "color:#16344d;cursor:pointer;";

        button.addEventListener("click", callback);

        return button;
    }

    function makeText(tag, text, css) {
        const element = document.createElement(tag);

        element.textContent = text;

        if (css) {
            element.style.cssText = css;
        }

        return element;
    }

    function getPlacedId(placed) {
        if (
            typeof placed === "string" &&
            ingredientStore[placed]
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
            placed.ingredient,
            placed.data && placed.data.id
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                ingredientStore[candidate]
            ) {
                return candidate;
            }

            if (
                candidate &&
                typeof candidate === "object" &&
                typeof candidate.id === "string" &&
                ingredientStore[candidate.id]
            ) {
                return candidate.id;
            }
        }

        for (
            const [id, definition]
            of Object.entries(window.ingredients || {})
        ) {
            if (definition === placed) {
                return id;
            }
        }

        return null;
    }

    function crystalColor(value) {
        const fallback = "#8ee8ff";

        if (typeof value !== "string") {
            return fallback;
        }

        let hex = value.trim();

        if (/^#[0-9a-f]{3}$/i.test(hex)) {
            hex = "#" + hex.slice(1)
                .split("")
                .map(c => c + c)
                .join("");
        }

        if (!/^#[0-9a-f]{6}$/i.test(hex)) {
            return fallback;
        }

        const rgb = [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16)
        ];

        const crystal = [142, 232, 255];

        return "#" + rgb.map((v, i) =>
            Math.round(v * 0.35 + crystal[i] * 0.65)
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function recordResult(resultId, originalId) {
        const entry = {
            id: resultId,
            source: originalId,
            name: prettyName(originalId) + " Crystal",
            createdAt: new Date().toISOString()
        };

        state.history = state.history.filter(
            item => item.id !== resultId
        );

        state.history.unshift(entry);
        state.history = state.history.slice(0, 250);

        saveHistory();
        renderPanel();
    }

    function crystalize(placed) {
        const originalId = getPlacedId(placed);

        if (!originalId) {
            setStatus(
                "Non riesco a identificare questo ingrediente."
            );
            return;
        }

        if (
            typeof placed === "object" &&
            placed.crystalRentyDone
        ) {
            setStatus(
                "Questo oggetto è già stato cristallizzato."
            );
            return;
        }

        const original = ingredientStore[originalId];

        if (!original) {
            setStatus(
                "Definizione dell'ingrediente non trovata."
            );
            return;
        }

        const resultId = originalId.endsWith(RESULT_SUFFIX)
            ? originalId
            : originalId + RESULT_SUFFIX;

        try {
            if (!ingredientStore[resultId]) {
                const definition = Object.assign({}, original, {
                    name: prettyName(originalId) + " Crystal",
                    color: crystalColor(original.color),
                    innerColor: crystalColor(
                        original.innerColor || original.color
                    ),
                    crystalRenty: true,
                    crystalRentyFrom: originalId
                });

                if (
                    original.reactions &&
                    typeof original.reactions === "object"
                ) {
                    definition.reactions = Object.assign(
                        {},
                        original.reactions
                    );
                }

                window.addIngredient(resultId, definition);
            }

            // Registra una ricetta solo se l'API è disponibile.
            if (
                typeof window.addRecipe === "function" &&
                originalId !== resultId
            ) {
                try {
                    window.addRecipe(
                        originalId + "+sugar",
                        resultId
                    );
                } catch (recipeError) {
                    console.warn(
                        "[American Crystal Renty] " +
                        "Ricetta non aggiunta:",
                        recipeError
                    );
                }
            }

            if (
                placed &&
                typeof placed === "object"
            ) {
                placed.id = resultId;
                placed.name = prettyName(originalId) + " Crystal";
                placed.color = crystalColor(
                    placed.color || original.color
                );
                placed.innerColor = crystalColor(
                    placed.innerColor ||
                    original.innerColor ||
                    original.color
                );
                placed.crystalRentyDone = true;
            }

            recordResult(resultId, originalId);

            setStatus(
                "Cristallizzazione completata: " +
                prettyName(originalId) +
                " Crystal."
            );
        } catch (error) {
            console.error(
                "[American Crystal Renty] Errore:",
                error
            );

            setStatus(
                "Errore durante la cristallizzazione: " +
                error.message
            );
        }
    }

    function showIngredientDetails(id) {
        state.selectedId = id;

        if (!state.detail) return;

        state.detail.replaceChildren();

        const definition = ingredientStore[id];

        if (!definition) {
            state.detail.appendChild(
                makeText("p", "Ingrediente non più disponibile.")
            );
            return;
        }

        state.detail.append(
            makeText("strong", prettyName(id)),
            makeText(
                "div",
                "ID: " + id,
                "font-size:12px;overflow-wrap:anywhere;margin-top:4px;"
            ),
            makeText(
                "div",
                "Tipo: " + (definition.type || "non specificato"),
                "font-size:12px;margin-top:4px;"
            ),
            makeText(
                "div",
                "Colore: " + (definition.color || "non specificato"),
                "font-size:12px;margin-top:4px;"
            )
        );

        state.detail.appendChild(
            makeButton(
                "Cristallizza questo ingrediente",
                () => {
                    const current = ingredientStore[
                        state.selectedId
                    ];

                    if (!current) {
                        setStatus("Ingrediente non disponibile.");
                        return;
                    }

                    crystalize({
                        id: state.selectedId,
                        color: current.color,
                        innerColor: current.innerColor
                    });
                }
            )
        );
    }

    function renderPanel() {
        if (!state.list || !state.count) {
            return;
        }

        state.list.replaceChildren();

        const query = state.search
            ? state.search.value.trim().toLowerCase()
            : "";

        const entries = Object.keys(window.ingredients || {})
            .filter(id => {
                const name = prettyName(id).toLowerCase();
                const def = ingredientStore[id] || {};

                return !query ||
                    id.toLowerCase().includes(query) ||
                    name.includes(query) ||
                    String(def.type || "")
                        .toLowerCase()
                        .includes(query);
            })
            .sort((a, b) =>
                prettyName(a).localeCompare(prettyName(b))
            );

        state.count.textContent =
            entries.length +
            " ingredienti disponibili nel database condiviso";

        if (!entries.length) {
            state.list.appendChild(
                makeText("p", "Nessun ingrediente corrispondente.")
            );
        } else {
            const fragment = document.createDocumentFragment();

            entries.slice(0, 300).forEach(id => {
                const row = document.createElement("div");

                row.style.cssText =
                    "display:flex;align-items:center;" +
                    "justify-content:space-between;gap:8px;" +
                    "padding:6px;margin:3px 0;" +
                    "background:#f0f7fc;border-radius:6px;";

                const name = makeText(
                    "span",
                    prettyName(id) + " [" + id + "]",
                    "font-size:12px;overflow-wrap:anywhere;flex:1;"
                );

                row.append(
                    name,
                    makeButton(
                        "Dettagli",
                        () => showIngredientDetails(id)
                    )
                );

                fragment.appendChild(row);
            });

            state.list.appendChild(fragment);

            if (entries.length > 300) {
                state.list.appendChild(
                    makeText(
                        "small",
                        "Mostrati i primi 300 risultati: " +
                        "usa la ricerca per restringere l'elenco."
                    )
                );
            }
        }

        if (state.history.length) {
            state.list.appendChild(
                makeText(
                    "strong",
                    "Ultimi ingredienti cristallizzati",
                    "display:block;margin:12px 0 5px;"
                )
            );

            state.history.slice(0, 8).forEach(item => {
                state.list.appendChild(
                    makeText(
                        "div",
                        "💎 " + (item.name || item.id) +
                        " — origine: " + item.source,
                        "font-size:12px;padding:4px 0;" +
                        "overflow-wrap:anywhere;"
                    )
                );
            });
        }
    }

    function exportHistory() {
        const blob = new Blob(
            [JSON.stringify(state.history, null, 2)],
            { type: "application/json" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download =
            "american-crystal-renty-history.json";

        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function createPanel() {
        if (state.panel && state.panel.isConnected) {
            return state.panel;
        }

        const panel = document.createElement("section");

        panel.id = MOD_ID + "-panel";
        panel.style.cssText =
            "position:fixed;right:14px;bottom:72px;" +
            "width:370px;max-width:calc(100vw - 28px);" +
            "max-height:72vh;overflow:auto;z-index:999999;" +
            "background:#f8fcff;color:#18344a;" +
            "border:2px solid #63bde9;border-radius:12px;" +
            "padding:12px;font:14px/1.4 Arial,sans-serif;" +
            "box-shadow:0 6px 26px #0005;display:none;";

        const heading = makeText(
            "strong",
            "💎 American Crystal Renty",
            "display:block;font-size:17px;"
        );

        const explanation = makeText(
            "p",
            "Cerca gli ingredienti condivisi, consulta i dettagli " +
            "e cristallizza gli ingredienti supportati dal gioco.",
            "margin:7px 0;font-size:12px;"
        );

        state.search = document.createElement("input");
        state.search.type = "search";
        state.search.placeholder =
            "Cerca per nome, ID o tipo...";
        state.search.setAttribute(
            "aria-label",
            "Cerca ingredienti"
        );
        state.search.style.cssText =
            "box-sizing:border-box;width:100%;padding:8px;" +
            "border:1px solid #9bb9ca;border-radius:6px;" +
            "margin:5px 0 8px;";

        state.search.addEventListener("input", renderPanel);

        state.count = makeText(
            "div",
            "",
            "font-size:12px;margin:4px 0;color:#36566b;"
        );

        state.detail = makeText(
            "div",
            "Seleziona un ingrediente per i dettagli.",
            "padding:8px;margin:8px 0;" +
            "background:#e6f5ff;border-radius:7px;"
        );

        state.list = makeText(
            "div",
            "",
            "overflow-wrap:anywhere;"
        );

        state.status = makeText(
            "div",
            "Pronto.",
            "margin:8px 0;color:#17628a;font-size:12px;"
        );

        panel.append(
            heading,
            explanation,
            state.search,
            state.count,
            state.detail,
            state.list,
            state.status,
            makeButton("Aggiorna elenco", renderPanel),
            makeButton("Esporta cronologia", exportHistory),
            makeButton("Chiudi", () => {
                panel.style.display = "none";
            })
        );

        document.body.appendChild(panel);
        state.panel = panel;

        renderPanel();

        return panel;
    }

    function createLauncher() {
        if (
            document.getElementById(MOD_ID + "-launcher")
        ) {
            return;
        }

        const button = makeButton(
            "💎 Crystal Renty",
            () => {
                const panel = createPanel();

                panel.style.display =
                    panel.style.display === "none"
                        ? "block"
                        : "none";

                renderPanel();
            }
        );

        button.id = MOD_ID + "-launcher";

        button.style.cssText +=
            "position:fixed;right:14px;bottom:14px;" +
            "z-index:999999;padding:10px 12px;" +
            "font-weight:bold;border:2px solid #63bde9;";

        document.body.appendChild(button);
    }

    // Registra il tool nel gioco.
    window.addTool(TOOL_ID, {
        name: "American Crystal Renty",
        color: "#8ee8ff",
        shape: "crystal",
        spin: true,

        onSelect: function () {
            const panel = createPanel();

            panel.style.display = "block";

            setStatus(
                "Tool attivo: seleziona un ingrediente " +
                "nel gioco per cristallizzarlo."
            );
        },

        func: crystalize
    });

    function initialize() {
        createPanel();
        createLauncher();

        setStatus(
            "Caricato. Ingredienti rilevati: " +
            Object.keys(window.ingredients || {}).length
        );

        console.info(
            "[American Crystal Renty] Caricato correttamente."
        );
    }

    window[MOD_ID] = {
        loaded: true,
        refresh: renderPanel,

        open: function () {
            const panel = createPanel();
            panel.style.display = "block";
            renderPanel();
        },

        crystalize: crystalize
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
})();
