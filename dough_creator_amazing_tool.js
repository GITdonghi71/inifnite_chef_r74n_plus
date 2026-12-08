
/*
=========================================================
 IMPASTO UNIVERSALE 2.1
 Infinite Chef R74n+
=========================================================

FUNZIONI:
- Seleziona 3 ingredienti con 3 click sul piatto.
- Accetta ingredienti base e derivati dalle altre mod.
- Supporta salse, affumicati, innesti e caramellati.
- Supporta impasti annidati.
- ID generato dai 3 ingredienti.
- Nome identico all'ID.
- Colore = media RGB reale dei 3 ingredienti.
- Nessun colore inventato.
- Database valido solo nella sessione corrente.
- Nessun localStorage.
- Ctrl+R elimina gli impasti creati.

API:
addIngredient()
addTool()
ingredients
=========================================================
*/

(function () {

"use strict";

const PREFIX = "impasto_universale";
const REQUIRED = 3;

// DATABASE TEMPORANEO
let database = [];
let selected = [];

let panel = null;
let status = null;
let selectionDisplay = null;
let list = null;
let search = null;

// -------------------------------------------------------
// CONTROLLO API
// -------------------------------------------------------

if (
    typeof addIngredient !== "function" ||
    typeof addTool !== "function" ||
    typeof ingredients !== "object"
) {
    console.error(
        "[Impasto Universale] API Infinite Chef non disponibili."
    );
    return;
}

// -------------------------------------------------------
// ACCESSO AL REGISTRO INGREDIENTI
// -------------------------------------------------------

function definitionOf(id) {
    return ingredients[id] || {};
}

function ingredientName(id) {
    const def = definitionOf(id);

    return String(
        def.name || id.replace(/_/g, " ")
    );
}

// -------------------------------------------------------
// IDENTIFICAZIONE ID
// -------------------------------------------------------

function cleanId(value) {

    return String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_+|_+$/g, "");

}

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

    // Riconoscimento tramite riferimento diretto.
    for (const [id, definition] of Object.entries(ingredients)) {

        if (definition === placed) {
            return id;
        }

    }

    console.warn(
        "[Impasto Universale] ID non riconosciuto:",
        placed
    );

    return null;

}

// -------------------------------------------------------
// ID DELL'IMPASTO
// -------------------------------------------------------

function makeDoughId(ids) {

    const parts = ids
        .map(cleanId)
        .filter(Boolean)
        .sort();

    return "impasto_" + parts.join("_con_");

}

// -------------------------------------------------------
// LETTURA COLORI REALI
// -------------------------------------------------------

function parseColor(value) {

    if (
        typeof value === "number" &&
        Number.isFinite(value)
    ) {

        const hex = Math.max(
            0,
            Math.min(0xFFFFFF, value)
        )
        .toString(16)
        .padStart(6, "0");

        return [
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16)
        ];

    }

    if (typeof value !== "string") {
        return null;
    }

    const s = value.trim();

    // HEX abbreviato.
    if (/^#[0-9a-f]{3}$/i.test(s)) {

        return s.slice(1).split("").map(c =>
            parseInt(c + c, 16)
        );

    }

    // HEX completo.
    if (/^#[0-9a-f]{6}$/i.test(s)) {

        return [
            parseInt(s.slice(1, 3), 16),
            parseInt(s.slice(3, 5), 16),
            parseInt(s.slice(5, 7), 16)
        ];

    }

    // HEX senza cancelletto.
    if (/^0x[0-9a-f]{6}$/i.test(s)) {

        return parseColor("#" + s.slice(2));

    }

    // RGB e RGBA.
    const match = s.match(
        /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i
    );

    if (match) {

        return match.slice(1, 4).map(n =>
            Math.max(0, Math.min(255, Number(n)))
        );

    }

    return null;

}

// -------------------------------------------------------
// RICERCA COLORE NELLE PROPRIETÀ
// -------------------------------------------------------

function findColorInObject(object, depth = 0) {

    if (
        !object ||
        typeof object !== "object" ||
        depth > 3
    ) {
        return null;
    }

    const colorKeys = [
        "color",
        "colour",
        "hex",
        "fill",
        "background"
    ];

    for (const key of colorKeys) {

        const parsed = parseColor(object[key]);

        if (parsed) {
            return parsed;
        }

    }

    const nestedKeys = [
        "style",
        "data",
        "properties",
        "visual",
        "render"
    ];

    for (const key of nestedKeys) {

        const nested = object[key];

        if (nested && typeof nested === "object") {

            const found = findColorInObject(
                nested,
                depth + 1
            );

            if (found) {
                return found;
            }

        }

    }

    return null;

}

// -------------------------------------------------------
// RECUPERO COLORE CON EREDITARIETÀ
// -------------------------------------------------------

function ingredientColor(id, property = "color", visited = []) {

    if (visited.includes(id)) {
        return null;
    }

    const def = definitionOf(id);

    if (!def || !Object.keys(def).length) {
        return null;
    }

    // Prima cerca il colore specifico dell'ingrediente.
    const direct = findColorInObject(
        { [property]: def[property] }
    );

    if (direct) {
        return direct;
    }

    // Cerca eventuali proprietà annidate.
    const nested = findColorInObject(def);

    if (nested && property === "color") {
        return nested;
    }

    // Se il colore non è definito, cerca quello ereditato
    // dal tipo, purché il tipo sia un ingrediente registrato.
    const parentType = def.type;

    if (
        typeof parentType === "string" &&
        ingredients[parentType]
    ) {

        return ingredientColor(
            parentType,
            property,
            [...visited, id]
        );

    }

    return null;

}

// -------------------------------------------------------
// CONVERSIONE RGB -> HEX
// -------------------------------------------------------

function rgbToHex(rgb) {

    return "#" + rgb.map(value => {

        return Math.round(
            Math.max(0, Math.min(255, value))
        )
        .toString(16)
        .padStart(2, "0");

    }).join("");

}

// -------------------------------------------------------
// MEDIA RGB DEI TRE INGREDIENTI
// -------------------------------------------------------

function averageColors(ids, property = "color") {

    const colors = ids.map(id =>
        ingredientColor(id, property)
    );

    // Non inventare colori mancanti.
    if (
        colors.length !== 3 ||
        colors.some(color =>
            !Array.isArray(color) ||
            color.length !== 3
        )
    ) {

        console.error(
            "[Impasto Universale] Colore non disponibile:",
            ids,
            colors
        );

        return null;

    }

    const average = [0, 1, 2].map(channel => {

        const total = colors.reduce(
            (sum, color) => sum + color[channel],
            0
        );

        return Math.round(total / 3);

    });

    return rgbToHex(average);

}

// -------------------------------------------------------
// COLORE COMPLESSIVO DELL'IMPASTO
// -------------------------------------------------------

function makeColors(ids) {

    // Media dei tre colori principali.
    const color = averageColors(ids, "color");

    if (!color) {
        return null;
    }

    // Media dei tre colori interni, se disponibili.
    // Se non sono disponibili tutti e tre, usa il colore
    // principale già calcolato, senza inventare tonalità.
    const innerColor =
        averageColors(ids, "innerColor") || color;

    return {
        color: color,
        innerColor: innerColor
    };

}

// -------------------------------------------------------
// LIVELLO IMPASTO
// -------------------------------------------------------

function calculateLevel(ids) {

    let maxLevel = 0;

    for (const id of ids) {

        const level = Number(
            definitionOf(id).doughLevel || 0
        );

        if (level > maxLevel) {
            maxLevel = level;
        }

    }

    return maxLevel + 1;

}

// -------------------------------------------------------
// DEFINIZIONE INGREDIENTE
// -------------------------------------------------------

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

        reactions: {}

    };

}

// -------------------------------------------------------
// REGISTRAZIONE INGREDIENTE NEL GIOCO
// -------------------------------------------------------

function registerDough(record) {

    try {

        const data = makeDefinition(record);

        if (!ingredients[record.id]) {

            addIngredient(record.id, data);

        }

        if (!ingredients[record.id]) {

            console.error(
                "[Impasto Universale] Registrazione fallita:",
                record.id
            );

            return false;

        }

        Object.assign(
            ingredients[record.id],
            data
        );

        ingredients[record.id].name = record.id;

        return true;

    } catch (error) {

        console.error(
            "[Impasto Universale] Errore:",
            error
        );

        return false;

    }

}

// -------------------------------------------------------
// CREAZIONE IMPASTO
// -------------------------------------------------------

function createDough(ids) {

    const sorted = ids.slice().sort();

    const id = makeDoughId(sorted);

    // Non duplicare la medesima combinazione.
    const existing = database.find(
        item => item.id === id
    );

    if (existing) {

        registerDough(existing);

        showStatus(
            "Impasto già presente: " + id
        );

        return existing;

    }

    // Calcolo del colore reale.
    const colors = makeColors(sorted);

    if (!colors) {

        showStatus(
            "Creazione interrotta: colore non disponibile " +
            "per uno o più ingredienti. Controlla la console."
        );

        return null;

    }

    const record = {

        id: id,

        name: id,

        ingredients: sorted,

        description: sorted
            .map(ingredientName)
            .join(" + "),

        color: colors.color,

        innerColor: colors.innerColor,

        level: calculateLevel(sorted),

        createdAt: Date.now()

    };

    // Registra nel database del gioco.
    if (!registerDough(record)) {

        showStatus(
            "Errore nella registrazione dell'impasto."
        );

        return null;

    }

    // Database esclusivamente temporaneo.
    database.push(record);

    renderDatabase();

    showStatus(
        "Creato: " + id +
        " | Colore medio: " + record.color
    );

    console.log(
        "[Impasto Universale] Nuovo impasto:",
        record
    );

    console.log(
        "[Impasto Universale] Colori utilizzati:",
        sorted.map(id => ({
            id: id,
            color: rgbToHex(ingredientColor(id, "color"))
        }))
    );

    return record;

}

// -------------------------------------------------------
// SELEZIONE INGREDIENTI
// -------------------------------------------------------

function selectIngredient(placed) {

    const id = getId(placed);

    if (!id) {

        showStatus(
            "Ingrediente non riconosciuto."
        );

        return;

    }

    if (selected.includes(id)) {

        showStatus(
            ingredientName(id) +
            " è già selezionato. Scegline un altro."
        );

        return;

    }

    selected.push(id);

    renderSelection();

    showStatus(
        "Ingrediente " +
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

// -------------------------------------------------------
// INTERFACCIA
// -------------------------------------------------------

function showStatus(message) {

    console.log(
        "[Impasto Universale]",
        message
    );

    if (status) {
        status.textContent = message;
    }

}

function renderSelection() {

    if (!selectionDisplay) return;

    selectionDisplay.textContent = selected.length

        ? selected.map((id, index) =>
            (index + 1) + ". " + ingredientName(id)
        ).join(" | ")

        : "Nessun ingrediente selezionato.";

}

function resetSelection() {

    selected = [];

    renderSelection();

    showStatus(
        "Selezione azzerata."
    );

}

// -------------------------------------------------------
// PULSANTI
// -------------------------------------------------------

function makeButton(label, callback) {

    const button = document.createElement("button");

    button.type = "button";

    button.textContent = label;

    button.style.cssText =
        "padding:8px 10px;margin:4px;" +
        "border:1px solid #a88b5d;" +
        "border-radius:7px;" +
        "background:#55432d;color:white;" +
        "cursor:pointer;";

    button.addEventListener("click", callback);

    return button;

}

// -------------------------------------------------------
// VISUALIZZAZIONE DATABASE TEMPORANEO
// -------------------------------------------------------

function renderDatabase() {

    if (!list) return;

    list.replaceChildren();

    const query = search
        ? search.value.toLowerCase().trim()
        : "";

    const results = database.filter(item => {

        return (
            item.id.toLowerCase().includes(query) ||
            item.description.toLowerCase().includes(query)
        );

    });

    if (!results.length) {

        const empty = document.createElement("div");

        empty.textContent =
            "Nessun impasto creato in questa sessione.";

        list.appendChild(empty);

        return;

    }

    for (const item of results) {

        const row = document.createElement("div");

        row.style.cssText =
            "padding:9px;margin:6px 0;" +
            "background:#302a22;" +
            "border-radius:7px;" +
            "overflow-wrap:anywhere;";

        const title = document.createElement("strong");

        title.textContent = "🥣 " + item.id;

        const swatch = document.createElement("div");

        swatch.style.cssText =
            "height:10px;width:100%;" +
            "border-radius:5px;margin:7px 0;" +
            "background:" + item.color + ";";

        const details = document.createElement("div");

        details.style.cssText =
            "font-size:12px;color:#ddd;";

        details.textContent =
            "Ingredienti: " + item.description;

        const colorText = document.createElement("div");

        colorText.style.cssText =
            "font-size:11px;color:#d9bd8c;margin-top:5px;";

        colorText.textContent =
            "Colore medio: " + item.color;

        const level = document.createElement("div");

        level.style.cssText =
            "font-size:11px;color:#d9bd8c;margin-top:4px;";

        level.textContent =
            "Livello impasto: " + item.level;

        row.append(
            title,
            swatch,
            details,
            colorText,
            level
        );

        list.appendChild(row);

    }

}

// -------------------------------------------------------
// CREAZIONE PANNELLO
// -------------------------------------------------------

function createPanel() {

    if (panel) return;

    panel = document.createElement("div");

    panel.id = PREFIX + "-panel";

    panel.style.cssText =
        "position:fixed;right:14px;bottom:76px;" +
        "width:390px;" +
        "max-width:calc(100vw - 28px);" +
        "max-height:72vh;overflow:auto;" +
        "z-index:999999;" +
        "background:#211d18;color:white;" +
        "border:2px solid #b18b52;" +
        "border-radius:12px;padding:12px;" +
        "font:14px Arial,sans-serif;" +
        "box-shadow:0 5px 25px #0009;" +
        "display:none;";

    const title = document.createElement("h3");

    title.textContent =
        "🥣 Impasto Universale 2.1";

    title.style.marginTop = "0";

    const instructions = document.createElement("div");

    instructions.textContent =
        "Clicca tre ingredienti distinti sul piatto. " +
        "Sono ammessi ingredienti base, salse, affumicati, " +
        "innesti, caramellati e altri impasti.";

    instructions.style.cssText =
        "font-size:12px;color:#ddd;line-height:1.5;";

    const selectionTitle = document.createElement("strong");

    selectionTitle.textContent =
        "Ingredienti selezionati:";

    selectionDisplay = document.createElement("div");

    selectionDisplay.style.cssText =
        "font-size:12px;margin:8px 0;overflow-wrap:anywhere;";

    status = document.createElement("div");

    status.style.cssText =
        "margin:8px 0;color:#e6c994;font-size:12px;";

    const databaseTitle = document.createElement("h4");

    databaseTitle.textContent =
        "Impasti della sessione corrente";

    search = document.createElement("input");

    search.type = "search";

    search.placeholder =
        "Cerca per ID o ingrediente...";

    search.style.cssText =
        "box-sizing:border-box;width:100%;" +
        "padding:8px;margin-bottom:8px;";

    search.addEventListener(
        "input",
        renderDatabase
    );

    list = document.createElement("div");

    panel.append(

        title,

        instructions,

        selectionTitle,

        selectionDisplay,

        status,

        makeButton(
            "↺ Azzera selezione",
            resetSelection
        ),

        makeButton(
            "Chiudi",
            function () {
                panel.style.display = "none";
            }
        ),

        databaseTitle,

        search,

        list

    );

    document.body.appendChild(panel);

    renderSelection();

    renderDatabase();

}

// -------------------------------------------------------
// PULSANTE DI ACCESSO
// -------------------------------------------------------

function createLauncher() {

    if (
        document.getElementById(PREFIX + "-launcher")
    ) {
        return;
    }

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

    button.id = PREFIX + "-launcher";

    button.style.cssText +=
        "position:fixed;right:14px;bottom:14px;" +
        "z-index:999998;" +
        "background:#55432d;" +
        "border:2px solid #b18b52;" +
        "font-weight:bold;";

    document.body.appendChild(button);

}

// -------------------------------------------------------
// REGISTRAZIONE TOOL INFINITE CHEF
// -------------------------------------------------------

addTool("impasto_universale", {

    name: "Impasto Universale (3 ingredienti)",

    color: "#b18b52",

    shape: "solid",

    spin: true,

    onSelect: function () {

        createPanel();

        panel.style.display = "block";

        showStatus(
            "Pronto: seleziona tre ingredienti sul piatto."
        );

        renderSelection();

        renderDatabase();

    },

    func: function (placed) {

        selectIngredient(placed);

    }

});

// -------------------------------------------------------
// AVVIO
// -------------------------------------------------------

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
    "[Impasto Universale 2.1] Caricato correttamente."
);

console.log(
    "[Impasto Universale 2.1] Database temporaneo attivo."
);

console.log(
    "[Impasto Universale 2.1] Colori calcolati con media RGB."
);

})();
