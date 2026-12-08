
/*
 * TripleDoughMaker.js — Infinite Chef R74n+
 *
 * - Seleziona 3 ingredienti distinti sul piatto.
 * - Compatibile con ingredienti base e derivati dalle altre mod.
 * - ID deterministico composto dai 3 ingredienti.
 * - Ogni impasto è un ingrediente registrato e riutilizzabile.
 * - Il terzo ingrediente viene trasformato nell'impasto.
 * - shape sempre "loaf".
 * - Colore RGB calcolato dalla varianza dei componenti.
 */

(function () {
    "use strict";

    if (
        typeof addTool !== "function" ||
        typeof addIngredient !== "function" ||
        typeof ingredients !== "object" ||
        ingredients === null
    ) {
        console.error("[TripleDoughMaker] API del gioco non disponibili.");
        return;
    }

    const PREFIX = "tripledoughmaker";
    const COUNT = 3;

    let selected = [];
    let panel;
    let status;
    let list;

    // ---------------- UTILITÀ ----------------

    function hash(text) {
        let h = 2166136261;

        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }

        return h >>> 0;
    }

    function cleanId(value) {
        return String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 100);
    }

    function normalizeIngredientId(value) {
        let result = String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");

        // Conserva i livelli degli innesti.
        result = result.replace(
            /innesto[\s._-]*([12])/g,
            (_, level) => level === "1"
                ? "LIVELLOINNESTOUNO"
                : "LIVELLOINNESTODUE"
        );

        result = result
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_+|_+$/g, "");

        result = result
            .replace(/livelloinnestouno/g, "innesto1")
            .replace(/livelloinnestodue/g, "innesto2");

        return result.replace(/_+/g, "_");
    }

    function definitionOf(id) {
        return ingredients[id] || {};
    }

    function ingredientName(id) {
        return String(
            definitionOf(id).name || id
        );
    }

    function describeIngredients(ids) {
        return ids.map(ingredientName).join(" + ");
    }

    function showStatus(message) {
        console.log("[TripleDoughMaker]", message);

        if (status) {
            status.textContent = message;
        }
    }

    // ---------------- RICONOSCIMENTO ----------------

    function getId(placed) {
        if (typeof placed === "string") {
            return ingredients[placed] ? placed : null;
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

        for (const [id, def] of Object.entries(ingredients)) {
            if (def === placed) return id;
        }

        console.warn(
            "[TripleDoughMaker] Ingrediente non riconosciuto:",
            placed
        );

        return null;
    }

    // ---------------- ID IMPASTO ----------------

    function createDoughId(ids) {
        const parts = ids
            .map(normalizeIngredientId)
            .filter(Boolean)
            .sort();

        return "dough_" + parts.join("_");
    }

    // ---------------- COLORI ----------------

    function parseColor(value) {
        if (typeof value === "number") {
            const hex = Math.max(0, Math.min(0xFFFFFF, value))
                .toString(16)
                .padStart(6, "0");

            return [
                parseInt(hex.slice(0, 2), 16),
                parseInt(hex.slice(2, 4), 16),
                parseInt(hex.slice(4, 6), 16)
            ];
        }

        if (typeof value !== "string") return null;

        const s = value.trim();

        if (/^#[0-9a-f]{3}$/i.test(s)) {
            return s.slice(1).split("")
                .map(c => parseInt(c + c, 16));
        }

        if (/^#[0-9a-f]{6}$/i.test(s)) {
            return [
                parseInt(s.slice(1, 3), 16),
                parseInt(s.slice(3, 5), 16),
                parseInt(s.slice(5, 7), 16)
            ];
        }

        if (/^0x[0-9a-f]{6}$/i.test(s)) {
            return parseColor("#" + s.slice(2));
        }

        const match = s.match(
            /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i
        );

        if (match) {
            return match.slice(1, 4).map(Number);
        }

        return null;
    }

    function findColorInObject(object, depth = 0) {
        if (
            !object ||
            typeof object !== "object" ||
            depth > 3
        ) {
            return null;
        }

        for (const key of [
            "color",
            "colour",
            "hex",
            "fill",
            "background"
        ]) {
            const parsed = parseColor(object[key]);
            if (parsed) return parsed;
        }

        for (const key of [
            "style",
            "data",
            "properties",
            "visual",
            "render"
        ]) {
            const found = findColorInObject(
                object[key],
                depth + 1
            );

            if (found) return found;
        }

        return null;
    }

    function ingredientColor(id) {
        return findColorInObject(definitionOf(id));
    }

    function rgbToHex(rgb) {
        return "#" + rgb.map(value =>
            Math.round(Math.max(0, Math.min(255, value)))
                .toString(16)
                .padStart(2, "0")
        ).join("");
    }

    function createDoughColor(ids) {
        const colors = ids
            .map(ingredientColor)
            .filter(color => color && color.length === 3);

        // Fallback deterministico.
        if (colors.length === 0) {
            const seed = hash(ids.slice().sort().join("+"));
            const hue = seed % 360;

            const h = hue / 60;
            const x = 1 - Math.abs(h % 2 - 1);

            let rgb;

            if (h < 1) rgb = [1, x, 0];
            else if (h < 2) rgb = [x, 1, 0];
            else if (h < 3) rgb = [0, 1, x];
            else if (h < 4) rgb = [0, x, 1];
            else if (h < 5) rgb = [x, 0, 1];
            else rgb = [1, 0, x];

            return rgbToHex(
                rgb.map(v => 65 + v * 145)
            );
        }

        // Media RGB e varianza dei tre ingredienti.
        const result = [0, 1, 2].map(channel => {
            const values = colors.map(c => c[channel]);

            const mean = values.reduce(
                (a, b) => a + b, 0
            ) / values.length;

            const variance = values.reduce(
                (sum, value) =>
                    sum + Math.pow(value - mean, 2),
                0
            ) / values.length;

            // La varianza influenza il colore finale.
            const deviation = Math.sqrt(variance);

            return Math.round(
                mean * 0.75 + deviation * 0.25
            );
        });

        return rgbToHex(result);
    }

    // ---------------- CREAZIONE IMPASTO ----------------

    function createDough(ids, placed) {
        const sorted = ids.slice().sort();

        const id = createDoughId(sorted);
        const name = id;
        const color = createDoughColor(sorted);
        const description = describeIngredients(sorted);

        const data = {
            id: id,
            name: name,
            description: description,

            color: color,
            shape: "loaf",
            type: "solid",

            keywords:
                "dough bread loaf impasto triple_dough " +
                sorted.join(" ") + " " +
                id + " " + description,

            tripleDoughMaker: true,

            // Ingredienti utilizzati.
            doughIngredients: sorted.slice(),

            // Metadati utili alle altre mod.
            doughRecipe: {
                ingredients: sorted.slice(),
                color: color,
                shape: "loaf"
            }
        };

        // Registra il nuovo ingrediente nel gioco.
        if (!ingredients[id]) {
            addIngredient(id, data);
        }

        if (!ingredients[id]) {
            throw new Error(
                "Il gioco non ha registrato l'impasto: " + id
            );
        }

        // Aggiorna la definizione globale.
        Object.assign(ingredients[id], data);

        ingredients[id].id = id;
        ingredients[id].name = id;
        ingredients[id].shape = "loaf";
        ingredients[id].color = color;

        // IMPORTANTE:
        // Trasforma il terzo ingrediente sul piatto
        // nel nuovo impasto, come SauceMaker.
        if (placed && typeof placed === "object") {
            Object.assign(placed, data);

            placed.id = id;
            placed.name = id;
            placed.shape = "loaf";
            placed.color = color;
        }

        console.log(
            "[TripleDoughMaker] Impasto creato:",
            ingredients[id]
        );

        showStatus(
            "Impasto creato: " + id +
            " | Colore: " + color
        );

        return ingredients[id];
    }

    // ---------------- INTERFACCIA ----------------

    function makeButton(label, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.cssText =
            "padding:7px 10px;" +
            "border:0;border-radius:6px;" +
            "background:#bd854c;color:white;" +
            "cursor:pointer;margin:3px;";

        button.addEventListener("click", callback);

        return button;
    }

    function resetSelection() {
        selected = [];

        showStatus(
            "Selezione azzerata. Scegli 3 ingredienti distinti."
        );

        if (list) list.textContent = "Nessun ingrediente selezionato.";
    }

    function updateSelection() {
        if (!list) return;

        list.textContent = selected.length
            ? selected.map((id, index) =>
                (index + 1) + ". " + id
            ).join(" | ")
            : "Nessun ingrediente selezionato.";
    }

    function createPanel() {
        if (panel) return;

        panel = document.createElement("div");

        panel.id = PREFIX + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:75px;" +
            "width:350px;max-width:calc(100vw - 28px);" +
            "z-index:999999;background:#292018;color:white;" +
            "border:2px solid #bd854c;border-radius:12px;" +
            "padding:12px;font:14px Arial,sans-serif;" +
            "display:none;box-shadow:0 5px 25px #0009;";

        const title = document.createElement("h3");
        title.textContent = "🍞 Triple Dough Maker";
        title.style.marginTop = "0";

        const help = document.createElement("div");
        help.textContent =
            "Clicca tre ingredienti distinti sul piatto. " +
            "Anche gli impasti già creati possono essere riutilizzati.";

        help.style.cssText =
            "font-size:12px;color:#ead8c3;margin-bottom:10px;";

        list = document.createElement("div");

        list.style.cssText =
            "padding:9px;background:#1d1712;" +
            "border-radius:6px;overflow-wrap:anywhere;";

        status = document.createElement("div");

        status.style.cssText =
            "margin:10px 0;color:#f0c995;font-size:12px;";

        panel.append(
            title,
            help,
            list,
            status,
            makeButton("Azzera selezione", resetSelection),
            makeButton("Chiudi", function () {
                panel.style.display = "none";
            })
        );

        document.body.appendChild(panel);

        updateSelection();

        showStatus("Pronto: scegli 3 ingredienti.");
    }

    // ---------------- TOOL ----------------

    addTool("tripledoughmaker", {
        name: "Triple Dough Maker",
        color: "#bd854c",
        shape: "loaf",
        spin: true,

        onSelect: function () {
            createPanel();

            panel.style.display = "block";

            showStatus(
                "Clicca 3 ingredienti distinti sul piatto."
            );
        },

        func: function (placed) {
            const id = getId(placed);

            if (!id) {
                showStatus("Ingrediente non riconosciuto.");
                return;
            }

            if (selected.includes(id)) {
                showStatus(
                    "Ingrediente già selezionato: " + id
                );
                return;
            }

            selected.push(id);

            updateSelection();

            showStatus(
                "Ingrediente " +
                selected.length + "/" + COUNT +
                ": " + ingredientName(id)
            );

            if (selected.length < COUNT) return;

            const chosen = selected.slice(0, COUNT);

            selected = [];
            updateSelection();

            try {
                createDough(chosen, placed);
            } catch (error) {
                console.error(
                    "[TripleDoughMaker] Errore:",
                    error
                );

                showStatus(
                    "Errore durante la creazione: " +
                    error.message
                );
            }
        }
    });

    // ---------------- AVVIO ----------------

    function initialize() {
        createPanel();

        if (!document.getElementById(PREFIX + "-launcher")) {
            const launcher = makeButton(
                "🍞 Dough Maker",
                function () {
                    createPanel();

                    panel.style.display =
                        panel.style.display === "none"
                            ? "block"
                            : "none";
                }
            );

            launcher.id = PREFIX + "-launcher";

            launcher.style.cssText +=
                "position:fixed;right:14px;bottom:14px;" +
                "z-index:999999;padding:11px;" +
                "border:2px solid #e0b47e;";

            document.body.appendChild(launcher);
        }

        console.log(
            "[TripleDoughMaker] Caricato correttamente."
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

})();
