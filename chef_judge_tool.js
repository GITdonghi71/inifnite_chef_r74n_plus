
/* ============================================================================
 * CHEF JUDGE TOOL v4.0
 * Infinite Chef r74n
 *
 * File: chef_judge_tool.js
 *
 * API:
 *   ChefJudge.registerOperation(placed, toolId, operation)
 *   ChefJudge.registerIngredient(id, metadata)
 *   ChefJudge.registerTool(id, metadata)
 *   ChefJudge.judge(placed)
 *   ChefJudge.open(placed)
 *   ChefJudge.getHistory()
 *
 * Esempio:
 *   ChefJudge.registerOperation(placed, "smoker_tool", {
 *     originalId: "salmon",
 *     resultId: "smoked_salmon",
 *     action: "smoking",
 *     parameters: {
 *       temperature: 90,
 *       duration: 30,
 *       wood: "oak"
 *     }
 *   });
 * ========================================================================== */

(() => {
    "use strict";

    const VERSION = "4.0.0";
    const STORAGE_KEY = "chef_judge_history_v4";
    const MAX_HISTORY = 100;
    const MAX_DEPTH = 24;
    const MAX_NODES = 12000;

    if (window.ChefJudge?.version === VERSION) return;

    const state = {
        version: VERSION,
        operations: new WeakMap(),
        globalOperations: [],
        ingredients: new Map(),
        tools: new Map(),
        wrappedDefinitions: new WeakMap(),
        originalAddTool: null,
        history: loadHistory(),
        lastResult: null,
        panel: null,
        timer: null
    };

    /* ============================================================
       UTILITIES
    ============================================================ */

    function isObject(value) {
        return value !== null && typeof value === "object";
    }

    function clamp(value, min = 0, max = 100) {
        const n = Number(value);
        return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
    }

    function asArray(value) {
        if (Array.isArray(value)) return value;
        return value == null ? [] : [value];
    }

    function safeClone(value) {
        try {
            if (typeof structuredClone === "function") {
                return structuredClone(value);
            }
        } catch (_) {}

        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_) {
            return { value: String(value) };
        }
    }

    function stableStringify(value) {
        const seen = new WeakSet();

        function normalize(v, depth) {
            if (depth > MAX_DEPTH) return "[depth]";

            if (v === null || typeof v !== "object") {
                if (typeof v === "function") return "[function]";
                if (typeof v === "undefined") return "[undefined]";
                return v;
            }

            if (seen.has(v)) return "[circular]";
            seen.add(v);

            if (Array.isArray(v)) {
                return v.map(x => normalize(x, depth + 1));
            }

            const result = {};

            Object.keys(v).sort().forEach(key => {
                if (/^(parent|parentNode|ownerDocument|canvas|context|imageData|cache|__.*)$/i.test(key)) {
                    return;
                }

                try {
                    const value = v[key];

                    if (typeof value !== "function" && value !== undefined) {
                        result[key] = normalize(value, depth + 1);
                    }
                } catch (_) {}
            });

            return result;
        }

        try {
            return JSON.stringify(normalize(value, 0));
        } catch (_) {
            return String(value);
        }
    }

    function hashString(input) {
        let hash = 0x811c9dc5;

        for (let i = 0; i < input.length; i++) {
            hash ^= input.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }

        return (hash >>> 0).toString(16).padStart(8, "0");
    }

    function getId(object) {
        if (typeof object === "string") return object;
        if (!isObject(object)) return null;

        const keys = [
            "id",
            "elementId",
            "element",
            "ingredientId",
            "ingredient",
            "type",
            "name",
            "key"
        ];

        for (const key of keys) {
            const value = object[key];

            if (typeof value === "string" && value.trim()) {
                return value;
            }

            if (isObject(value)) {
                for (const sub of ["id", "elementId", "name", "key"]) {
                    if (typeof value[sub] === "string" && value[sub].trim()) {
                        return value[sub];
                    }
                }
            }
        }

        return null;
    }

    function loadHistory() {
        try {
            const result = JSON.parse(
                localStorage.getItem(STORAGE_KEY) || "[]"
            );

            return Array.isArray(result)
                ? result.slice(-MAX_HISTORY)
                : [];
        } catch (_) {
            return [];
        }
    }

    function saveHistory() {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(state.history.slice(-MAX_HISTORY))
            );
        } catch (_) {}
    }

    /* ============================================================
       INGREDIENT AND TOOL REGISTRY
    ============================================================ */

    function registerIngredient(id, metadata = {}) {
        if (!id) return false;

        id = String(id);

        state.ingredients.set(id, {
            ...(state.ingredients.get(id) || {}),
            ...metadata
        });

        return true;
    }

    function registerTool(id, metadata = {}) {
        if (!id) return false;

        id = String(id);

        state.tools.set(id, {
            ...(state.tools.get(id) || {}),
            ...metadata
        });

        return true;
    }

    /* ============================================================
       OPERATION LEDGER
    ============================================================ */

    function getOperationList(placed) {
        if (!isObject(placed)) {
            return state.globalOperations;
        }

        let operations = state.operations.get(placed);

        if (!operations) {
            operations = [];
            state.operations.set(placed, operations);
        }

        return operations;
    }

    function registerOperation(placed, toolId, operation = {}) {
        if (typeof toolId !== "string" || !toolId.trim()) {
            throw new TypeError(
                "ChefJudge.registerOperation: toolId non valido."
            );
        }

        const record = {
            toolId,
            originalId: operation.originalId ?? null,
            resultId: operation.resultId ?? null,
            action: operation.action ??
                state.tools.get(toolId)?.action ??
                toolId,

            parameters: isObject(operation.parameters)
                ? safeClone(operation.parameters)
                : {},

            inputs: asArray(operation.inputs)
                .map(item => typeof item === "string" ? item : getId(item))
                .filter(Boolean),

            output: operation.output ?? null,
            timestamp: Date.now(),
            source: "explicit"
        };

        getOperationList(placed).push(record);

        return record;
    }

    function getOperations(placed) {
        const local = isObject(placed)
            ? state.operations.get(placed) || []
            : [];

        return [...local, ...state.globalOperations];
    }

    /* ============================================================
       INGREDIENT RECOGNITION
    ============================================================ */

    const FOOD_GROUPS = {
        protein: /\b(salmon|fish|tuna|meat|beef|pork|chicken|duck|egg|tofu|shrimp|crab|lobster|lamb|turkey|sausage|bacon|cheese|bean|lentil)\b/i,

        vegetable: /\b(tomato|onion|garlic|carrot|potato|pepper|lettuce|spinach|mushroom|broccoli|cabbage|zucchini|eggplant|corn|pea|asparagus|cucumber|celery|beet|radish)\b/i,

        fruit: /\b(apple|pear|lemon|lime|orange|berry|strawberry|blueberry|raspberry|banana|peach|mango|pineapple|grape|fig|cherry|avocado)\b/i,

        starch: /\b(rice|pasta|noodle|bread|flour|dough|potato|oat|wheat|quinoa|couscous|polenta|cornmeal)\b/i,

        dairy: /\b(milk|cream|butter|yogurt|cheese|parmesan|mozzarella)\b/i,

        seasoning: /\b(salt|pepper|spice|herb|basil|thyme|rosemary|sage|paprika|chili|cumin|cinnamon|nutmeg|vanilla|sugar|honey|vinegar|soy|oil)\b/i
    };

    function categoryFor(id, metadata = {}) {
        if (metadata.category) {
            return String(metadata.category).toLowerCase();
        }

        for (const [category, pattern] of Object.entries(FOOD_GROUPS)) {
            if (pattern.test(String(id))) return category;
        }

        return "other";
    }

    function estimateIngredient(id, metadata = {}) {
        const category = categoryFor(id, metadata);

        const defaultCosts = {
            protein: 18,
            vegetable: 7,
            fruit: 8,
            starch: 5,
            dairy: 10,
            seasoning: 3,
            other: 9
        };

        const defaultQuality = {
            protein: 76,
            vegetable: 78,
            fruit: 80,
            starch: 68,
            dairy: 74,
            seasoning: 73,
            other: 65
        };

        const suppliedCost = Number(metadata.cost ?? metadata.price);
        const suppliedQuality = Number(metadata.quality);

        return {
            category,

            cost: Number.isFinite(suppliedCost)
                ? clamp(suppliedCost)
                : defaultCosts[category],

            quality: Number.isFinite(suppliedQuality)
                ? clamp(suppliedQuality)
                : defaultQuality[category]
        };
    }

    /* ============================================================
       PLATE SCANNER
    ============================================================ */

    function extractQuantity(object) {
        if (!isObject(object)) return 1;

        for (const key of [
            "quantity",
            "amount",
            "count",
            "qty",
            "stack",
            "units"
        ]) {
            const value = Number(object[key]);

            if (Number.isFinite(value) && value > 0) {
                return value;
            }
        }

        return 1;
    }

    function collectObjects(root) {
        const result = [];
        const seen = new WeakSet();

        let nodes = 0;

        function walk(value, depth) {
            if (
                !isObject(value) ||
                depth > MAX_DEPTH ||
                nodes++ > MAX_NODES ||
                seen.has(value)
            ) {
                return;
            }

            seen.add(value);

            const id = getId(value);

            if (id) {
                result.push({
                    id,
                    object: value,
                    quantity: extractQuantity(value)
                });
            }

            if (Array.isArray(value)) {
                for (const item of value) {
                    walk(item, depth + 1);
                }
            } else {
                for (const key of Object.keys(value)) {
                    if (/^(parent|parentNode|ownerDocument|canvas|context|imageData|cache|__.*)$/i.test(key)) {
                        continue;
                    }

                    try {
                        const child = value[key];

                        if (isObject(child)) {
                            walk(child, depth + 1);
                        }
                    } catch (_) {}
                }
            }
        }

        walk(root, 0);

        return result;
    }

    function deduplicateIngredients(items) {
        const map = new Map();

        for (const item of items) {
            const old = map.get(item.id);

            if (!old || item.quantity > old.quantity) {
                map.set(item.id, item);
            }
        }

        return [...map.values()];
    }

    function readPlate(placed) {
        const objects = deduplicateIngredients(
            collectObjects(placed)
        );

        const ingredients = objects.map(item => {
            const metadata =
                state.ingredients.get(item.id) || {};

            return {
                id: item.id,
                quantity: item.quantity,
                ...estimateIngredient(item.id, metadata),
                metadata
            };
        });

        return {
            objects,
            ingredients,
            operations: getOperations(placed)
        };
    }

    /* ============================================================
       PROCESS RECOGNITION
    ============================================================ */

    const PROCESS_PATTERNS = [
        ["smoking", /\b(smok(e|ed|ing)|affumicat[oaie]*)\b/i, 7],
        ["fermentation", /\b(ferment(ed|ation)?|fermentazion[ei])\b/i, 10],
        ["sous-vide", /\b(sous[\s-]?vide)\b/i, 9],
        ["grilling", /\b(grill(ed|ing)?|barbecu(e|ed)|grigliat[oaie]*)\b/i, 5],
        ["roasting", /\b(roast(ed|ing)|baked|arrost|cottura al forno)\b/i, 5],
        ["frying", /\b(fry|fried|frying|fritt[oaie]*)\b/i, 4],
        ["boiling", /\b(boil(ed|ing)?|bollit[oaie]*)\b/i, 2],
        ["searing", /\b(sear(ed|ing)|scottat[oaie]*)\b/i, 4],
        ["pickling", /\b(pickl(ed|ing)|sottaceto|salamoia)\b/i, 6],
        ["curing", /\b(cur(ed|ing)|salum|stagionat[oaie]*)\b/i, 7],
        ["blending", /\b(blend(ed|ing)|frullat[oaie]*)\b/i, 2],
        ["plating", /\b(plate(d|ing)|plating|impiattament[oaie]*)\b/i, 3]
    ];

    function inferProcesses(placed, operations) {
        const result = operations.map(operation => ({
            action: String(operation.action || operation.toolId).toLowerCase(),
            toolId: operation.toolId,
            parameters: operation.parameters || {},
            explicit: true
        }));

        const haystack = stableStringify(placed).toLowerCase();

        const known = new Set(
            result.map(item => item.action)
        );

        for (const [name, pattern] of PROCESS_PATTERNS) {
            if (pattern.test(haystack) && !known.has(name)) {
                result.push({
                    action: name,
                    toolId: null,
                    parameters: {},
                    explicit: false
                });
            }
        }

        return result;
    }

    function operationComplexity(operations) {
        let points = 0;

        const distinct = new Set();

        for (const operation of operations) {
            const action = String(
                operation.action || operation.toolId || ""
            ).toLowerCase();

            distinct.add(action);

            const known = PROCESS_PATTERNS.find(
                item => action.includes(item[0])
            );

            points += known ? known[2] : 3;

            const parameters = operation.parameters || {};

            points += Math.min(
                4,
                Object.keys(parameters).length * 0.8
            );

            if (parameters.temperature != null) points += 1;
            if (parameters.duration != null) points += 1;
        }

        return clamp(
            points + Math.max(0, distinct.size - 1) * 2
        );
    }

    /* ============================================================
       DISH EVALUATION
    ============================================================ */

    function scorePlate(placed) {
        const data = readPlate(placed);

        const ingredients = data.ingredients;
        const processes = inferProcesses(
            placed,
            data.operations
        );

        const totalQuantity = ingredients.reduce(
            (sum, item) => sum + item.quantity,
            0
        );

        const categories = new Set(
            ingredients.map(item => item.category)
        );

        const uniqueIds = new Set(
            ingredients.map(item => item.id)
        );

        const weightedQuality = ingredients.length
            ? ingredients.reduce(
                (sum, item) =>
                    sum + item.quality * Math.min(item.quantity, 4),
                0
            ) /
            ingredients.reduce(
                (sum, item) => sum + Math.min(item.quantity, 4),
                0
            )
            : 0;

        const balance = ingredients.length
            ? clamp(
                100 - Math.max(
                    0,
                    Math.abs(categories.size - 4) - 1
                ) * 8
            )
            : 0;

        const complexity = clamp(
            uniqueIds.size * 5 +
            categories.size * 7 +
            operationComplexity(processes) * 0.75 +
            Math.min(totalQuantity, 12) * 1.5
        );

        const cost = ingredients.length
            ? clamp(
                ingredients.reduce(
                    (sum, item) =>
                        sum + item.cost * Math.min(item.quantity, 5),
                    0
                ) /
                Math.max(
                    1,
                    ingredients.reduce(
                        (sum, item) =>
                            sum + Math.min(item.quantity, 5),
                        0
                    )
                )
            )
            : 0;

        const creativePattern =
            /\b(smok|ferment|sous|infus|cure|pickle|foam|gel|dehydrat|emuls|clarif|age|affumic|marinat)\b/i;

        const creativeProcesses = processes.filter(
            item => creativePattern.test(item.action)
        ).length;

        const rareIngredients = ingredients.filter(
            item =>
                /\b(truffle|saffron|yuzu|miso|kombu|sumac|cardamom|matcha|caviar)\b/i.test(item.id)
        ).length;

        const creativity = clamp(
            ingredients.length
                ? 35 +
                  creativeProcesses * 12 +
                  rareIngredients * 8 +
                  Math.max(0, categories.size - 3) * 5
                : 0
        );

        const plateText = stableStringify(placed).toLowerCase();

        const plating = clamp(
            (/\b(plate|plating|garnish|garnished|impiatt|garnitur)\b/i.test(plateText)
                ? 68
                : 35) +
            (/\b(sauce|drizzle|foam|crisp|tuile|garnish|microgreen)\b/i.test(plateText)
                ? 12
                : 0)
        );

        const goodness = clamp(
            weightedQuality * 0.58 +
            balance * 0.27 +
            Math.min(processes.length, 5) * 2 -
            Math.max(0, categories.size - 6) * 3
        );

        const overall = clamp(
            goodness * 0.38 +
            complexity * 0.15 +
            (100 - cost) * 0.10 +
            creativity * 0.15 +
            plating * 0.12 +
            weightedQuality * 0.10
        );

        let gourmet;

        if (
            overall >= 88 &&
            complexity >= 60 &&
            creativity >= 60
        ) {
            gourmet = "Eccellenza";
        } else if (overall >= 78 && complexity >= 45) {
            gourmet = "Alta cucina";
        } else if (overall >= 65) {
            gourmet = "Gourmet";
        } else if (overall >= 48) {
            gourmet = "Artigianale";
        } else {
            gourmet = "Casalingo";
        }

        /*
         * Fingerprint semantico:
         * - ingredienti e quantità
         * - processi
         * - parametri di lavorazione
         *
         * Il timestamp non entra nell'identificativo.
         */
        const fingerprintData = {
            ingredients: ingredients.map(item => [
                item.id,
                Number(item.quantity.toFixed(3))
            ]).sort((a, b) =>
                String(a[0]).localeCompare(String(b[0]))
            ),

            operations: processes.map(item => ({
                toolId: item.toolId || "",
                action: item.action,
                parameters: item.parameters
            })).sort((a, b) =>
                stableStringify(a).localeCompare(stableStringify(b))
            ),

            plating
        };

        const fingerprint = hashString(
            stableStringify(fingerprintData)
        );

        return {
            version: VERSION,
            fingerprint,
            timestamp: Date.now(),

            scores: {
                goodness: Math.round(goodness),
                complexity: Math.round(complexity),
                cost: Math.round(cost),
                creativity: Math.round(creativity),
                plating: Math.round(plating),
                overall: Math.round(overall)
            },

            gourmet,

            ingredientCount: uniqueIds.size,
            totalQuantity: Number(totalQuantity.toFixed(2)),
            categories: [...categories],

            ingredients: ingredients.map(item => ({
                id: item.id,
                quantity: item.quantity,
                category: item.category
            })),

            operations: processes.map(item => ({
                toolId: item.toolId,
                action: item.action,
                parameters: item.parameters,
                explicit: item.explicit !== false
            })),

            caveat:
                "Valutazione euristica basata sui dati disponibili. " +
                "Il costo non è un prezzo monetario e la bontà non è " +
                "una simulazione sensoriale."
        };
    }

    function judge(placed, options = {}) {
        if (placed == null) {
            throw new TypeError(
                "ChefJudge.judge richiede il piatto da valutare."
            );
        }

        const result = scorePlate(placed);

        state.lastResult = result;

        if (options.save !== false) {
            const index = state.history.findIndex(
                item => item.fingerprint === result.fingerprint
            );

            if (index >= 0) {
                state.history.splice(index, 1);
            }

            state.history.push(result);

            state.history = state.history.slice(-MAX_HISTORY);

            saveHistory();
        }

        if (options.render !== false) {
            renderResult(result);
        }

        return result;
    }

    /* ============================================================
       INTERFACE
    ============================================================ */

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function colorFor(score) {
        if (score >= 80) return "#238636";
        if (score >= 60) return "#9a6700";
        return "#cf222e";
    }

    function metric(label, score) {
        return `
            <div class="cj-metric">
                <span>${label}</span>
                <b style="color:${colorFor(score)}">${score}/100</b>
                <i><u style="width:${score}%"></u></i>
            </div>
        `;
    }

    function installStyles() {
        if (document.getElementById("chef-judge-style")) return;

        const style = document.createElement("style");

        style.id = "chef-judge-style";

        style.textContent = `
            #chef-judge-panel {
                position: fixed;
                z-index: 2147483646;
                right: 16px;
                top: 16px;
                width: min(370px, calc(100vw - 32px));
                max-height: 85vh;
                overflow: auto;
                background: #17191f;
                color: #f4f4f5;
                border: 1px solid #444;
                border-radius: 14px;
                padding: 14px;
                font: 13px/1.45 system-ui, sans-serif;
                box-shadow: 0 12px 40px #0008;
            }

            #chef-judge-panel .cj-head {
                display: flex;
                justify-content: space-between;
                align-items: center;
                font-size: 16px;
            }

            #chef-judge-panel button {
                background: transparent;
                color: inherit;
                border: 0;
                font-size: 23px;
                cursor: pointer;
            }

            #chef-judge-panel .cj-grade {
                opacity: .8;
                margin-top: 8px;
            }

            #chef-judge-panel .cj-total {
                font-size: 44px;
                font-weight: 800;
                line-height: 1.15;
            }

            #chef-judge-panel .cj-total small {
                font-size: 14px;
                opacity: .65;
            }

            #chef-judge-panel .cj-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10px;
                margin: 12px 0;
            }

            #chef-judge-panel .cj-metric {
                display: grid;
                grid-template-columns: 1fr auto;
                gap: 3px;
            }

            #chef-judge-panel .cj-metric span {
                opacity: .8;
            }

            #chef-judge-panel .cj-metric b {
                font-size: 15px;
            }

            #chef-judge-panel .cj-metric i {
                grid-column: 1 / 3;
                height: 5px;
                background: #383b44;
                border-radius: 9px;
                overflow: hidden;
            }

            #chef-judge-panel .cj-metric u {
                display: block;
                height: 100%;
                background: #8b949e;
                text-decoration: none;
            }

            #chef-judge-panel .cj-meta,
            #chef-judge-panel .cj-foot {
                opacity: .65;
                margin: 8px 0;
                font-size: 11px;
            }

            #chef-judge-panel details {
                border-top: 1px solid #444;
                padding-top: 8px;
                margin-top: 8px;
                overflow-wrap: anywhere;
            }

            #chef-judge-panel summary {
                cursor: pointer;
            }
        `;

        document.head.appendChild(style);
    }

    function ensurePanel() {
        if (state.panel?.isConnected) {
            return state.panel;
        }

        installStyles();

        const panel = document.createElement("section");

        panel.id = "chef-judge-panel";
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-label", "Valutazione ChefJudge");

        document.body.appendChild(panel);

        state.panel = panel;

        return panel;
    }

    function renderResult(result) {
        const panel = ensurePanel();
        const scores = result.scores;

        panel.innerHTML = `
            <div class="cj-head">
                <strong>🍽️ CHEF JUDGE v${VERSION}</strong>
                <button type="button" class="cj-close">×</button>
            </div>

            <div class="cj-grade">
                ${escapeHTML(result.gourmet)}
            </div>

            <div class="cj-total">
                ${scores.overall}<small>/100</small>
            </div>

            <div class="cj-grid">
                ${metric("Bontà", scores.goodness)}
                ${metric("Complessità", scores.complexity)}
                ${metric("Costo stimato", scores.cost)}
                ${metric("Creatività", scores.creativity)}
                ${metric("Impiattamento", scores.plating)}
            </div>

            <div class="cj-meta">
                ${result.ingredientCount} ingredienti ·
                ${result.operations.length} lavorazioni
            </div>

            <details>
                <summary>Ingredienti e lavorazioni</summary>

                <p>
                    <b>Ingredienti:</b>
                    ${
                        result.ingredients.map(item =>
                            `${escapeHTML(item.id)} × ${item.quantity}`
                        ).join(", ") || "Non rilevati"
                    }
                </p>

                <p>
                    <b>Processi:</b>
                    ${
                        result.operations.map(item =>
                            `${escapeHTML(item.action)}${item.explicit ? " ✓" : " ~"}`
                        ).join(", ") || "Nessuno rilevato"
                    }
                </p>

                <p>
                    <b>Fingerprint:</b>
                    <code>${result.fingerprint}</code>
                </p>
            </details>

            <div class="cj-foot">
                ${escapeHTML(result.caveat)}
            </div>
        `;

        panel.querySelector(".cj-close")?.addEventListener(
            "click",
            () => panel.remove()
        );

        panel.style.display = "block";
    }

    function open(placed) {
        return judge(placed);
    }

    /* ============================================================
       OPTIONAL addTool INTEGRATION
    ============================================================ */

    function instrumentDefinition(toolId, definition) {
        if (!isObject(definition)) return;

        registerTool(toolId, {
            name: definition.name || definition.title || toolId,
            description: definition.description || "",
            action: definition.action || toolId
        });

        if (state.wrappedDefinitions.has(definition)) {
            return;
        }

        state.wrappedDefinitions.set(definition, true);

        for (const key of ["func", "callback", "run", "execute"]) {
            if (typeof definition[key] !== "function") continue;

            const original = definition[key];

            const wrapped = function(...args) {
                const before = args.find(isObject) || null;

                let result;

                try {
                    result = original.apply(this, args);
                } catch (error) {
                    if (before) {
                        registerOperation(before, toolId, {
                            action: toolId,
                            parameters: {
                                failed: true,
                                message: String(error?.message || error)
                            }
                        });
                    }

                    throw error;
                }

                function record(output) {
                    const target =
                        before || (isObject(output) ? output : null);

                    if (target) {
                        registerOperation(target, toolId, {
                            action: toolId,
                            originalId: getId(before),
                            resultId: getId(output),
                            parameters: {
                                autoDetected: true
                            }
                        });
                    }

                    return output;
                }

                return result && typeof result.then === "function"
                    ? result.then(record)
                    : record(result);
            };

            try {
                definition[key] = wrapped;
            } catch (_) {}
        }
    }

    function scanToolRegistries() {
        const registries = [
            window.tools,
            window.toolRegistry,
            window.toolList,
            window.toolDefinitions,
            window.toolsList,
            window.TOOLS
        ];

        for (const registry of registries) {
            if (!registry) continue;

            if (registry instanceof Map) {
                for (const [id, definition] of registry.entries()) {
                    instrumentDefinition(String(id), definition);
                }
            } else if (Array.isArray(registry)) {
                registry.forEach((definition, index) => {
                    instrumentDefinition(
                        definition?.id ||
                        definition?.name ||
                        `tool_${index}`,
                        definition
                    );
                });
            } else if (isObject(registry)) {
                for (const [id, definition] of Object.entries(registry)) {
                    instrumentDefinition(id, definition);
                }
            }
        }
    }

    function hookAddTool() {
        if (
            typeof window.addTool !== "function" ||
            window.addTool.__chefJudgeWrapped
        ) {
            return;
        }

        const original = window.addTool;

        state.originalAddTool = original;

        function wrappedAddTool(id, definition, ...rest) {
            instrumentDefinition(String(id), definition);

            return original.call(
                this,
                id,
                definition,
                ...rest
            );
        }

        wrappedAddTool.__chefJudgeWrapped = true;
        wrappedAddTool.__chefJudgeOriginal = original;

        try {
            window.addTool = wrappedAddTool;
        } catch (_) {}
    }

    function installAutoDiscovery() {
        hookAddTool();
        scanToolRegistries();

        if (state.timer) {
            clearInterval(state.timer);
        }

        state.timer = setInterval(() => {
            hookAddTool();
            scanToolRegistries();
        }, 1800);
    }

    /* ============================================================
       BEST-EFFORT CLICK SUPPORT
    ============================================================ */

    function bindDishClick() {
        document.addEventListener("click", event => {
            if (event.altKey || event.shiftKey) return;

            const target = event.target?.closest?.(
                "[data-placed], [data-element-id], [data-ingredient-id]"
            );

            if (!target) return;

            let placed = null;

            const raw = target.getAttribute("data-placed");

            if (raw) {
                try {
                    placed = JSON.parse(raw);
                } catch (_) {}
            }

            if (!placed) {
                const id =
                    target.getAttribute("data-element-id") ||
                    target.getAttribute("data-ingredient-id");

                if (id) {
                    placed = { id, name: id };
                }
            }

            if (placed) {
                try {
                    judge(placed);
                } catch (error) {
                    console.warn(
                        "[ChefJudge] Errore valutazione:",
                        error
                    );
                }
            }
        }, true);
    }

    /* ============================================================
       PUBLIC API
    ============================================================ */

    const api = {
        version: VERSION,

        registerOperation,
        registerIngredient,
        registerTool,

        judge,
        open,

        getHistory() {
            return state.history.slice();
        },

        getLastResult() {
            return state.lastResult;
        },

        clearHistory() {
            state.history = [];
            saveHistory();
        },

        linkOperation(placed, record) {
            return registerOperation(
                placed,
                record?.toolId || "unknown_tool",
                record || {}
            );
        },

        debug() {
            return {
                version: VERSION,
                registeredIngredients: state.ingredients.size,
                registeredTools: state.tools.size,
                evaluations: state.history.length,
                globalOperations: state.globalOperations.length
            };
        }
    };

    window.ChefJudge = api;

    // Compatibilità con il vecchio nome dell'API.
    window.ChefTrace = window.ChefTrace || {};

    window.ChefTrace.record = registerOperation;

    installAutoDiscovery();
    bindDishClick();

    console.info(
        `[ChefJudge] v${VERSION} installato correttamente.`
    );

})();
