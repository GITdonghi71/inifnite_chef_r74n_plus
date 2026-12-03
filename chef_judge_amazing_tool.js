
(function () {
    "use strict";

    // =========================================================
    // INFINITE CHEF - CHEF JUDGE TOOL v5.0
    // Giudice gastronomico con icona e strumento di gioco
    // =========================================================

    const PREFIX = "chef-judge-v5";
    const DB_KEY = "infinite_chef_judge_history_v5";

    if (
        !window.ingredients ||
        typeof addTool !== "function"
    ) {
        console.error("[Chef Judge] API del gioco non disponibili.");
        alert("Chef Judge: API di Infinite Chef non disponibili.");
        return;
    }

    // Evita doppie installazioni
    if (window.ChefJudge && window.ChefJudge.version === "5.0") {
        console.warn("[Chef Judge] È già installato.");
        return;
    }

    const ingredients = window.ingredients;

    const state = {
        selectedPlate: null,
        lastResult: null,
        operations: new WeakMap(),
        ingredientMetadata: {},
        toolMetadata: {},
        history: [],
        panel: null,
        launcher: null,
        status: null,
        resultArea: null
    };

    // =========================================================
    // DATABASE
    // =========================================================

    try {
        const saved = localStorage.getItem(DB_KEY);
        const parsed = saved ? JSON.parse(saved) : [];

        state.history = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        state.history = [];
    }

    function saveHistory() {
        try {
            localStorage.setItem(
                DB_KEY,
                JSON.stringify(state.history.slice(0, 100))
            );
        } catch (error) {
            console.warn("[Chef Judge] Salvataggio non riuscito.", error);
        }
    }

    // =========================================================
    // API PUBBLICA
    // =========================================================

    const ChefJudge = {
        version: "5.0",

        registerOperation: registerOperation,
        registerIngredient: registerIngredient,
        registerTool: registerTool,
        judge: judge,
        open: openPanel,
        close: closePanel,
        getHistory: function () {
            return state.history.slice();
        },
        clearHistory: clearHistory
    };

    window.ChefJudge = ChefJudge;

    // Compatibilità con eventuali tool che usano ChefTrace
    window.ChefTrace = window.ChefTrace || {};
    window.ChefTrace.record = registerOperation;

    // =========================================================
    // REGISTRAZIONE LAVORAZIONI
    // =========================================================

    function registerOperation(placed, toolId, operation) {
        if (!placed || typeof placed !== "object") {
            console.warn(
                "[Chef Judge] Per registrare una lavorazione serve l'oggetto placed."
            );
            return false;
        }

        const entry = {
            toolId: String(toolId || "unknown"),
            action: String(
                operation && operation.action || "processing"
            ),
            originalId: operation && operation.originalId
                ? String(operation.originalId)
                : null,
            resultId: operation && operation.resultId
                ? String(operation.resultId)
                : null,
            parameters: cloneData(
                operation && operation.parameters || {}
            ),
            date: new Date().toISOString()
        };

        let list = state.operations.get(placed);

        if (!list) {
            list = [];
            state.operations.set(placed, list);
        }

        list.push(entry);

        console.log("[Chef Judge] Lavorazione registrata:", entry);

        return true;
    }

    function registerIngredient(id, metadata) {
        if (!id) return false;

        state.ingredientMetadata[String(id)] =
            cloneData(metadata || {});

        return true;
    }

    function registerTool(id, metadata) {
        if (!id) return false;

        state.toolMetadata[String(id)] =
            cloneData(metadata || {});

        return true;
    }

    function cloneData(value) {
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (error) {
            return {};
        }
    }

    // =========================================================
    // IDENTIFICAZIONE INGREDIENTI
    // =========================================================

    function getId(object) {
        if (!object || typeof object !== "object") {
            return null;
        }

        const candidates = [
            object.id,
            object.ingredientId,
            object.ingredient_id,
            object.elementId,
            object.element_id,
            object.data && object.data.id,
            object.ingredient &&
                typeof object.ingredient === "object"
                ? object.ingredient.id
                : object.ingredient
        ];

        for (const candidate of candidates) {
            if (
                typeof candidate === "string" &&
                ingredients[candidate]
            ) {
                return candidate;
            }
        }

        return null;
    }

    function getQuantity(object) {
        if (!object || typeof object !== "object") {
            return 1;
        }

        const candidates = [
            object.quantity,
            object.amount,
            object.count,
            object.stack
        ];

        for (const value of candidates) {
            const number = Number(value);

            if (
                Number.isFinite(number) &&
                number > 0 &&
                number < 10000
            ) {
                return number;
            }
        }

        return 1;
    }

    // =========================================================
    // LETTURA DEL PIATTO
    // =========================================================

    const CHILD_KEYS = [
        "ingredients",
        "items",
        "contents",
        "children",
        "elements",
        "components",
        "placed",
        "objects",
        "food",
        "recipe"
    ];

    function readPlate(placed) {
        const found = [];
        const visited = new WeakSet();

        function addIngredient(id, object) {
            const existing = found.find(function (item) {
                return item.id === id;
            });

            const quantity = getQuantity(object);

            if (existing) {
                existing.quantity += quantity;
            } else {
                found.push({
                    id: id,
                    quantity: quantity,
                    definition: ingredients[id] || {},
                    object: object || null
                });
            }
        }

        function scan(value, depth) {
            if (
                value === null ||
                value === undefined ||
                depth > 12
            ) {
                return;
            }

            if (typeof value === "string") {
                if (ingredients[value]) {
                    addIngredient(value, null);
                }
                return;
            }

            if (typeof value !== "object") {
                return;
            }

            if (visited.has(value)) return;

            visited.add(value);

            const id = getId(value);

            if (id) {
                addIngredient(id, value);
            }

            CHILD_KEYS.forEach(function (key) {
                const child = value[key];

                if (child === undefined || child === null) {
                    return;
                }

                if (Array.isArray(child)) {
                    child.forEach(function (item) {
                        scan(item, depth + 1);
                    });
                } else if (typeof child === "object") {
                    scan(child, depth + 1);
                } else if (typeof child === "string") {
                    scan(child, depth + 1);
                }
            });
        }

        scan(placed, 0);

        return found;
    }

    // =========================================================
    // OPERAZIONI REGISTRATE
    // =========================================================

    function getOperations(placed) {
        if (!placed || typeof placed !== "object") {
            return [];
        }

        return (state.operations.get(placed) || []).slice();
    }

    // =========================================================
    // CLASSIFICAZIONE INGREDIENTI
    // =========================================================

    function classifyIngredient(item) {
        const id = item.id.toLowerCase();
        const definition = item.definition || {};
        const metadata = state.ingredientMetadata[item.id] || {};

        const type = String(
            metadata.type ||
            definition.type ||
            ""
        ).toLowerCase();

        const text = id + " " + type;

        if (/meat|beef|pork|chicken|lamb|veal|bacon|ham|sausage/.test(text)) {
            return "meat";
        }

        if (/fish|salmon|tuna|shrimp|prawn|seafood|crab|lobster/.test(text)) {
            return "seafood";
        }

        if (/vegetable|tomato|potato|carrot|onion|lettuce|mushroom|pepper/.test(text)) {
            return "vegetable";
        }

        if (/fruit|apple|pear|lemon|orange|berry|banana|mango/.test(text)) {
            return "fruit";
        }

        if (/cheese|milk|cream|butter|yogurt/.test(text)) {
            return "dairy";
        }

        if (/spice|salt|pepper|herb|basil|rosemary|thyme|garlic/.test(text)) {
            return "seasoning";
        }

        if (/grain|rice|pasta|bread|flour|wheat|noodle/.test(text)) {
            return "grain";
        }

        if (/sauce|oil|vinegar|stock|broth|dressing/.test(text)) {
            return "sauce";
        }

        if (/sweet|sugar|chocolate|honey|dessert|vanilla/.test(text)) {
            return "sweet";
        }

        return "other";
    }

    function ingredientCost(item) {
        const id = item.id.toLowerCase();
        const category = classifyIngredient(item);

        const custom = state.ingredientMetadata[item.id] || {};

        if (Number.isFinite(Number(custom.cost))) {
            return Math.max(0, Math.min(100, Number(custom.cost)));
        }

        const definition = item.definition || {};

        if (Number.isFinite(Number(definition.cost))) {
            return Math.max(0, Math.min(100, Number(definition.cost)));
        }

        const costs = {
            meat: 65,
            seafood: 80,
            vegetable: 25,
            fruit: 30,
            dairy: 40,
            seasoning: 15,
            grain: 20,
            sauce: 30,
            sweet: 35,
            other: 35
        };

        let result = costs[category];

        if (/truffle|caviar|saffron|wagyu|lobster/.test(id)) {
            result += 25;
        }

        if (/smoked|aged|premium|rare/.test(id)) {
            result += 8;
        }

        return Math.min(100, result);
    }

    // =========================================================
    // VALUTAZIONE
    // =========================================================

    function average(values) {
        if (!values.length) return 0;

        return values.reduce(function (a, b) {
            return a + b;
        }, 0) / values.length;
    }

    function clamp(value) {
        return Math.max(0, Math.min(100, Math.round(value)));
    }

    function evaluateGoodness(items, operations) {
        if (!items.length) return 0;

        const categories = new Set(
            items.map(classifyIngredient)
        );

        const hasProtein =
            categories.has("meat") ||
            categories.has("seafood") ||
            categories.has("dairy");

        const hasVegetable =
            categories.has("vegetable") ||
            categories.has("fruit");

        const hasBase =
            categories.has("grain") ||
            categories.has("vegetable");

        let score = 45;

        score += Math.min(20, items.length * 3);
        score += Math.min(15, categories.size * 3);

        if (hasProtein) score += 7;
        if (hasVegetable) score += 7;
        if (hasBase) score += 5;

        score += Math.min(10, operations.length * 2);

        return clamp(score);
    }

    function evaluateComplexity(items, operations) {
        const categories = new Set(
            items.map(classifyIngredient)
        );

        let score = 10;

        score += Math.min(30, items.length * 4);
        score += Math.min(20, categories.size * 5);
        score += Math.min(35, operations.length * 9);

        return clamp(score);
    }

    function evaluateCreativity(items, operations) {
        const ids = items.map(function (item) {
            return item.id;
        });

        const uniqueCategories = new Set(
            items.map(classifyIngredient)
        ).size;

        const unusualIngredients = ids.filter(function (id) {
            return /truffle|caviar|saffron|smoked|fermented|aged|exotic|rare/.test(id);
        }).length;

        const unusualProcesses = operations.filter(function (operation) {
            return /smok|ferment|sous|vacuum|confit|age|cure|dehydrat|flamb|marinat/.test(
                operation.action + " " + operation.toolId
            );
        }).length;

        return clamp(
            20 +
            uniqueCategories * 8 +
            unusualIngredients * 7 +
            unusualProcesses * 12 +
            Math.min(15, operations.length * 3)
        );
    }

    function evaluatePresentation(placed) {
        if (!placed || typeof placed !== "object") {
            return 35;
        }

        const text = JSON.stringify({
            plating: placed.plating,
            presentation: placed.presentation,
            decoration: placed.decoration,
            garnish: placed.garnish,
            shape: placed.shape,
            layout: placed.layout
        }).toLowerCase();

        let score = 40;

        if (/plating|presentation|decoration|garnish/.test(text)) {
            score += 20;
        }

        if (/sauce|garnish|decoration/.test(text)) {
            score += 10;
        }

        if (/symmetr|layer|pattern|arrangement/.test(text)) {
            score += 10;
        }

        return clamp(score);
    }

    function evaluateCost(items) {
        if (!items.length) return 0;

        const totalQuantity = items.reduce(function (sum, item) {
            return sum + item.quantity;
        }, 0);

        if (!totalQuantity) return 0;

        return clamp(
            average(
                items.map(function (item) {
                    return ingredientCost(item);
                })
            )
        );
    }

    function gourmetLevel(score) {
        if (score >= 95) return "Gourmet eccezionale";
        if (score >= 85) return "Alta cucina";
        if (score >= 75) return "Gourmet";
        if (score >= 60) return "Cucina raffinata";
        if (score >= 45) return "Cucina casalinga";
        if (score >= 25) return "Cucina semplice";

        return "Piatto da migliorare";
    }

    // =========================================================
    // IDENTIFICAZIONE DELLA COMBINAZIONE
    // =========================================================

    function makeFingerprint(items, operations, placed) {
        const ingredientData = items.map(function (item) {
            return {
                id: item.id,
                quantity: item.quantity
            };
        }).sort(function (a, b) {
            return a.id.localeCompare(b.id);
        });

        const operationData = operations.map(function (operation) {
            return {
                tool: operation.toolId,
                action: operation.action,
                original: operation.originalId,
                result: operation.resultId,
                parameters: operation.parameters
            };
        });

        const platingData = placed && typeof placed === "object"
            ? {
                plating: placed.plating || null,
                presentation: placed.presentation || null,
                decoration: placed.decoration || null,
                garnish: placed.garnish || null
            }
            : null;

        const source = JSON.stringify({
            ingredients: ingredientData,
            operations: operationData,
            plating: platingData
        });

        let hash = 2166136261;

        for (let i = 0; i < source.length; i++) {
            hash ^= source.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return (
            "CJ5-" +
            (hash >>> 0).toString(16).padStart(8, "0")
        );
    }

    // =========================================================
    // GENERAZIONE GIUDIZIO
    // =========================================================

    function judge(placed) {
        if (!placed || typeof placed !== "object") {
            console.warn("[Chef Judge] Piatto non valido.");
            return null;
        }

        const items = readPlate(placed);
        const operations = getOperations(placed);

        if (!items.length) {
            console.warn(
                "[Chef Judge] Non sono riuscito a trovare ingredienti nel piatto.",
                placed
            );

            if (state.status) {
                state.status.textContent =
                    "Non riesco a leggere gli ingredienti di questo oggetto.";
            }

            return null;
        }

        const goodness = evaluateGoodness(items, operations);
        const complexity = evaluateComplexity(items, operations);
        const creativity = evaluateCreativity(items, operations);
        const presentation = evaluatePresentation(placed);
        const cost = evaluateCost(items);

        // Il costo non aumenta automaticamente il voto:
        // viene valutato come indicatore separato.
        const total = clamp(
            goodness * 0.35 +
            complexity * 0.15 +
            creativity * 0.20 +
            presentation * 0.20 +
            (100 - cost) * 0.10
        );

        const fingerprint = makeFingerprint(
            items,
            operations,
            placed
        );

        const result = {
            fingerprint: fingerprint,
            date: new Date().toISOString(),
            goodness: goodness,
            complexity: complexity,
            creativity: creativity,
            presentation: presentation,
            cost: cost,
            total: total,
            gourmet: gourmetLevel(total),
            ingredients: items.map(function (item) {
                return {
                    id: item.id,
                    quantity: item.quantity,
                    category: classifyIngredient(item)
                };
            }),
            operations: operations.map(function (operation) {
                return cloneData(operation);
            })
        };

        state.selectedPlate = placed;
        state.lastResult = result;

        // Aggiorna il record della stessa combinazione
        const existingIndex = state.history.findIndex(function (entry) {
            return entry.fingerprint === fingerprint;
        });

        if (existingIndex !== -1) {
            state.history.splice(existingIndex, 1);
        }

        state.history.unshift(result);
        state.history = state.history.slice(0, 100);

        saveHistory();
        renderResult(result);

        if (state.status) {
            state.status.textContent =
                "Valutazione completata: " + result.gourmet;
        }

        console.log("[Chef Judge] Risultato:", result);

        return result;
    }

    // =========================================================
    // INTERFACCIA
    // =========================================================

    function makeButton(text, callback) {
        const button = document.createElement("button");

        button.textContent = text;

        button.style.cssText =
            "padding:8px 11px;border:0;border-radius:8px;" +
            "background:#554064;color:white;cursor:pointer;" +
            "font-weight:600;";

        button.addEventListener("click", callback);

        return button;
    }

    function createPanel() {
        if (state.panel) return;

        const panel = document.createElement("div");

        panel.id = PREFIX + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:78px;" +
            "width:350px;max-width:calc(100vw - 28px);" +
            "max-height:75vh;overflow:auto;z-index:1000000;" +
            "display:none;background:#211b28;color:#f6efff;" +
            "border:2px solid #80619a;border-radius:14px;" +
            "padding:14px;font:14px Arial,sans-serif;" +
            "box-shadow:0 6px 28px #000b;";

        const heading = document.createElement("div");

        heading.style.cssText =
            "display:flex;align-items:center;" +
            "justify-content:space-between;gap:8px;" +
            "margin-bottom:12px;";

        const title = document.createElement("strong");
        title.textContent = "👨‍🍳 Chef Judge v5.0";

        heading.append(
            title,
            makeButton("✕", closePanel)
        );

        const description = document.createElement("div");

        description.textContent =
            "Seleziona Chef Judge nel gioco e clicca sul piatto completo per valutarlo.";

        description.style.cssText =
            "color:#d4c2e3;font-size:12px;" +
            "line-height:1.5;margin-bottom:12px;";

        const actionButtons = document.createElement("div");

        actionButtons.style.cssText =
            "display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;";

        actionButtons.append(
            makeButton("Valuta di nuovo", function () {
                if (state.selectedPlate) {
                    judge(state.selectedPlate);
                } else {
                    state.status.textContent =
                        "Prima seleziona un piatto con lo strumento Chef Judge.";
                }
            }),
            makeButton("Storico", renderHistory),
            makeButton("Esporta", exportHistory)
        );

        const resultArea = document.createElement("div");
        resultArea.id = PREFIX + "-result";

        const status = document.createElement("div");
        status.id = PREFIX + "-status";

        status.style.cssText =
            "font-size:12px;color:#cbb4df;" +
            "margin-top:12px;border-top:1px solid #574361;" +
            "padding-top:10px;";

        status.textContent =
            "In attesa di un piatto da giudicare.";

        panel.append(
            heading,
            description,
            actionButtons,
            resultArea,
            status
        );

        document.body.appendChild(panel);

        state.panel = panel;
        state.status = status;
        state.resultArea = resultArea;
    }

    function openPanel() {
        createPanel();

        state.panel.style.display = "block";

        if (state.lastResult) {
            renderResult(state.lastResult);
        }
    }

    function closePanel() {
        if (state.panel) {
            state.panel.style.display = "none";
        }
    }

    function renderMetric(name, value, description) {
        const row = document.createElement("div");

        row.style.cssText =
            "background:#352a3e;border-radius:8px;" +
            "padding:9px;margin:6px 0;";

        const top = document.createElement("div");

        top.style.cssText =
            "display:flex;justify-content:space-between;" +
            "gap:8px;font-weight:bold;";

        const label = document.createElement("span");
        label.textContent = name;

        const number = document.createElement("span");
        number.textContent = value + "/100";

        top.append(label, number);

        const detail = document.createElement("div");
        detail.textContent = description || "";

        detail.style.cssText =
            "font-size:11px;color:#cbb9d8;margin-top:4px;";

        const bar = document.createElement("div");

        bar.style.cssText =
            "height:6px;background:#1c1622;" +
            "border-radius:8px;margin-top:7px;overflow:hidden;";

        const fill = document.createElement("div");

        fill.style.cssText =
            "height:100%;width:" + value + "%;" +
            "background:#b18bd2;border-radius:8px;";

        bar.appendChild(fill);
        row.append(top, detail, bar);

        return row;
    }

    function renderResult(result) {
        if (!state.resultArea) return;

        state.resultArea.replaceChildren();

        const headline = document.createElement("div");

        headline.style.cssText =
            "text-align:center;background:#392c45;" +
            "border:1px solid #80619a;border-radius:10px;" +
            "padding:14px;margin-bottom:10px;";

        const score = document.createElement("div");

        score.textContent = result.total + "/100";

        score.style.cssText =
            "font-size:34px;font-weight:bold;color:#e3c4ff;";

        const gourmet = document.createElement("div");

        gourmet.textContent = result.gourmet;

        gourmet.style.cssText =
            "font-weight:bold;margin-top:5px;color:#d9b8f5;";

        headline.append(score, gourmet);

        const metrics = document.createElement("div");

        metrics.append(
            renderMetric(
                "Bontà",
                result.goodness,
                "Equilibrio e varietà degli ingredienti"
            ),
            renderMetric(
                "Complessità",
                result.complexity,
                "Numero di ingredienti e lavorazioni"
            ),
            renderMetric(
                "Creatività",
                result.creativity,
                "Originalità degli ingredienti e dei processi"
            ),
            renderMetric(
                "Impiattamento",
                result.presentation,
                "Dati di presentazione rilevati"
            ),
            renderMetric(
                "Costo relativo",
                result.cost,
                "Indice stimato: non è un prezzo reale"
            )
        );

        const ingredientsTitle = document.createElement("strong");
        ingredientsTitle.textContent =
            "Ingredienti (" + result.ingredients.length + ")";

        ingredientsTitle.style.cssText =
            "display:block;margin:13px 0 7px;";

        const ingredientsList = document.createElement("div");

        ingredientsList.style.cssText =
            "font-size:12px;color:#e1d3eb;" +
            "line-height:1.7;overflow-wrap:anywhere;";

        result.ingredients.forEach(function (item) {
            const line = document.createElement("div");

            line.textContent =
                "• " + item.id +
                " × " + item.quantity +
                " (" + item.category + ")";

            ingredientsList.appendChild(line);
        });

        const operationsTitle = document.createElement("strong");
        operationsTitle.textContent =
            "Lavorazioni (" + result.operations.length + ")";

        operationsTitle.style.cssText =
            "display:block;margin:13px 0 7px;";

        const operationsList = document.createElement("div");

        operationsList.style.cssText =
            "font-size:12px;color:#e1d3eb;" +
            "line-height:1.7;overflow-wrap:anywhere;";

        if (!result.operations.length) {
            operationsList.textContent =
                "Nessuna lavorazione aggiuntiva registrata.";
        } else {
            result.operations.forEach(function (operation) {
                const line = document.createElement("div");

                line.textContent =
                    "• " + operation.toolId +
                    " — " + operation.action +
                    (
                        operation.resultId
                            ? " → " + operation.resultId
                            : ""
                    );

                operationsList.appendChild(line);
            });
        }

        const fingerprint = document.createElement("div");

        fingerprint.textContent =
            "ID combinazione: " + result.fingerprint;

        fingerprint.style.cssText =
            "font-size:10px;color:#a994b7;" +
            "margin-top:12px;overflow-wrap:anywhere;";

        state.resultArea.append(
            headline,
            metrics,
            ingredientsTitle,
            ingredientsList,
            operationsTitle,
            operationsList,
            fingerprint
        );
    }

    // =========================================================
    // STORICO
    // =========================================================

    function renderHistory() {
        if (!state.resultArea) return;

        state.resultArea.replaceChildren();

        const title = document.createElement("strong");
        title.textContent = "📚 Storico valutazioni";

        title.style.cssText =
            "display:block;margin-bottom:10px;";

        state.resultArea.appendChild(title);

        if (!state.history.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessuna valutazione registrata.";
            state.resultArea.appendChild(empty);
            return;
        }

        state.history.forEach(function (entry) {
            const row = document.createElement("div");

            row.style.cssText =
                "padding:9px;margin:6px 0;" +
                "border-radius:8px;background:#352a3e;" +
                "font-size:12px;overflow-wrap:anywhere;";

            const date = document.createElement("div");
            date.textContent = new Date(entry.date).toLocaleString();

            const score = document.createElement("strong");
            score.textContent =
                entry.total + "/100 — " + entry.gourmet;

            score.style.cssText =
                "display:block;margin-top:5px;color:#e3c4ff;";

            const id = document.createElement("div");
            id.textContent = entry.fingerprint;

            id.style.cssText =
                "font-size:10px;color:#ad99bb;margin-top:4px;";

            row.append(date, score, id);
            state.resultArea.appendChild(row);
        });
    }

    function clearHistory() {
        if (!confirm("Vuoi cancellare tutto lo storico di Chef Judge?")) {
            return;
        }

        state.history = [];
        saveHistory();

        if (state.resultArea) {
            renderHistory();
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
        link.download = "chef_judge_history.json";
        link.click();

        setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1000);
    }

    // =========================================================
    // ICONA DI AVVIO
    // =========================================================

    function createLauncher() {
        if (document.getElementById(PREFIX + "-launcher")) {
            state.launcher = document.getElementById(
                PREFIX + "-launcher"
            );
            return;
        }

        const button = document.createElement("button");

        button.id = PREFIX + "-launcher";
        button.type = "button";
        button.title = "Apri Chef Judge";
        button.setAttribute("aria-label", "Apri Chef Judge");

        button.textContent = "👨‍🍳";

        button.style.cssText =
            "position:fixed;right:14px;bottom:14px;" +
            "z-index:1000001;width:54px;height:54px;" +
            "border:2px solid #b18bd2;border-radius:50%;" +
            "background:#443052;color:white;cursor:pointer;" +
            "font-size:27px;box-shadow:0 4px 15px #0009;" +
            "display:flex;align-items:center;" +
            "justify-content:center;";

        button.addEventListener("click", function () {
            createPanel();

            if (state.panel.style.display === "none") {
                openPanel();
            } else {
                closePanel();
            }
        });

        document.body.appendChild(button);

        state.launcher = button;
    }

    // =========================================================
    // REGISTRAZIONE STRUMENTO DI GIOCO
    // =========================================================

    function installGameTool() {
        try {
            addTool("chef_judge", {
                name: "Chef Judge",

                // Aspetto dello strumento nella barra del gioco
                shape: "liquid",
                color: "#80619a",
                spin: false,

                onSelect: function () {
                    openPanel();

                    if (state.status) {
                        state.status.textContent =
                            "Chef Judge pronto: clicca sul piatto completo.";
                    }
                },

                func: function (placed) {
                    if (!placed || typeof placed !== "object") {
                        return;
                    }

                    openPanel();
                    judge(placed);
                }
            });

            console.log("[Chef Judge] Strumento di gioco registrato.");
        } catch (error) {
            console.error(
                "[Chef Judge] Registrazione dello strumento non riuscita.",
                error
            );
        }
    }

    // =========================================================
    // INIZIALIZZAZIONE
    // =========================================================

    function initialize() {
        createLauncher();
        createPanel();
        installGameTool();

        console.log(
            "[Chef Judge] v5.0 caricato.",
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

})();
