
(function () {
    "use strict";

    // ============================================================
    // INFINITE CHEF - CHEF JUDGE v6.0
    // Riconoscimento dinamico ID, derivati, snapshot e valutazione
    // ============================================================

    const VERSION = "6.0";
    const PREFIX = "chef-judge-v6";
    const DB_KEY = "infinite_chef_judge_history_v6";

    if (!window.ingredients || typeof window.addTool !== "function") {
        console.error("[Chef Judge] API Infinite Chef non disponibili.");
        return;
    }

    if (window.ChefJudge && window.ChefJudge.version === VERSION) {
        console.warn("[Chef Judge] v6 già installato.");
        return;
    }

    const state = {
        panel: null,
        launcher: null,
        status: null,
        result: null,
        selectedPlate: null,
        lastInteracted: null,
        lastSnapshot: null,
        history: [],
        operations: new WeakMap(),
        captureCount: 0
    };

    // ------------------------------------------------------------
    // DATABASE
    // ------------------------------------------------------------

    try {
        const saved = JSON.parse(localStorage.getItem(DB_KEY) || "[]");
        state.history = Array.isArray(saved) ? saved : [];
    } catch (_) {
        state.history = [];
    }

    function saveHistory() {
        try {
            localStorage.setItem(
                DB_KEY,
                JSON.stringify(state.history.slice(0, 100))
            );
        } catch (error) {
            console.warn("[Chef Judge] Storico non salvato:", error);
        }
    }

    function clone(value) {
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_) {
            return null;
        }
    }

    function getRegistry() {
        return window.ingredients || {};
    }

    function isIngredientId(value) {
        return typeof value === "string" &&
            Object.prototype.hasOwnProperty.call(getRegistry(), value);
    }

    // ------------------------------------------------------------
    // IDENTIFICAZIONE ID
    // ------------------------------------------------------------

    function getId(object) {
        if (typeof object === "string") {
            return isIngredientId(object) ? object : null;
        }

        if (!object || typeof object !== "object") return null;

        const candidates = [
            object.id,
            object.ingredientId,
            object.ingredient_id,
            object.elementId,
            object.element_id,
            object.type,
            object.ingredient,
            object.element,
            object.item,
            object.data && object.data.id,
            object.ingredient && object.ingredient.id
        ];

        for (const candidate of candidates) {
            if (isIngredientId(candidate)) return candidate;

            if (
                candidate &&
                typeof candidate === "object" &&
                isIngredientId(candidate.id)
            ) {
                return candidate.id;
            }
        }

        // Alcuni oggetti del gioco possono essere direttamente
        // gli oggetti definiti nel registro.
        const registry = getRegistry();

        for (const id of Object.keys(registry)) {
            if (registry[id] === object) return id;
        }

        return null;
    }

    function getQuantity(object) {
        if (!object || typeof object !== "object") return 1;

        for (const key of ["quantity", "amount", "count", "stack"]) {
            const n = Number(object[key]);

            if (Number.isFinite(n) && n > 0 && n < 10000) {
                return n;
            }
        }

        return 1;
    }

    // ------------------------------------------------------------
    // RICONOSCIMENTO DEI DERIVATI
    // ------------------------------------------------------------

    function parseInnesto(id) {
        if (!id.startsWith("innesto_")) return null;

        const match = id.match(/_liv(\d+)$/);
        if (!match) return null;

        const core = id.slice(8, match.index);
        const registry = getRegistry();

        // Cerca la separazione che corrisponde a due ID
        // realmente presenti nel registro.
        let position = core.indexOf("_con_");

        while (position !== -1) {
            const first = core.slice(0, position);
            const second = core.slice(position + 5);

            if (
                isIngredientId(first) &&
                isIngredientId(second)
            ) {
                return {
                    kind: "innesto",
                    components: [first, second],
                    level: Number(match[1])
                };
            }

            position = core.indexOf("_con_", position + 1);
        }

        return null;
    }

    function getDerivation(id, definition) {
        definition = definition || getRegistry()[id] || {};

        // Caramellizzazione: usa prima il metadato ufficiale.
        if (
            definition.caramelizedFrom &&
            isIngredientId(definition.caramelizedFrom)
        ) {
            return {
                kind: "caramellato",
                components: [definition.caramelizedFrom]
            };
        }

        // Affumicatura: il tool crea originalId + "_smoked".
        if (id.endsWith("_smoked")) {
            const original = id.slice(0, -7);

            if (isIngredientId(original)) {
                return {
                    kind: "affumicato",
                    components: [original]
                };
            }
        }

        // Caramellizzazione: fallback tramite ID.
        if (id.endsWith("_caramellato")) {
            const original = id.slice(0, -12);

            if (isIngredientId(original)) {
                return {
                    kind: "caramellato",
                    components: [original]
                };
            }
        }

        // SauceMaker salva gli ID degli ingredienti originali.
        if (
            Array.isArray(definition.sauceIngredients) &&
            definition.sauceIngredients.length
        ) {
            return {
                kind: "salsa",
                components: definition.sauceIngredients.filter(
                    isIngredientId
                )
            };
        }

        // Innesti: ricostruzione dalla struttura effettiva dell'ID.
        const graft = parseInnesto(id);

        if (graft) return graft;

        return null;
    }

    // ------------------------------------------------------------
    // CLASSIFICAZIONE: SOLO METADATI ESPLICITI
    // Non usa parole contenute nell'ID.
    // ------------------------------------------------------------

    const CATEGORY_MAP = {
        meat: "proteina",
        protein: "proteina",
        seafood: "pesce",
        fish: "pesce",
        vegetable: "vegetale",
        fruit: "frutta",
        dairy: "latticini",
        grain: "cereali",
        seasoning: "condimento",
        spice: "condimento",
        sauce: "salsa",
        liquid: "liquido",
        sweet: "dolce",
        dessert: "dolce"
    };

    function classify(id) {
        const definition = getRegistry()[id] || {};

        const explicit = [
            definition.category,
            definition.foodGroup,
            definition.foodType,
            definition.group,
            definition.type
        ];

        for (const value of explicit) {
            if (typeof value !== "string") continue;

            const key = value.toLowerCase().trim();

            if (CATEGORY_MAP[key]) return CATEGORY_MAP[key];
        }

        const derivation = getDerivation(id, definition);

        if (derivation) return derivation.kind;

        return "non classificato";
    }

    // ------------------------------------------------------------
    // STRUTTURA DEI COMPONENTI
    // ------------------------------------------------------------

    const CHILD_KEYS = [
        "ingredients",
        "sauceIngredients",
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

    function readPlate(plate) {
        const found = new Map();
        const visited = new WeakSet();
        const maxDepth = 20;

        function add(id, object) {
            const quantity = getQuantity(object);
            const definition = getRegistry()[id] || {};

            if (!found.has(id)) {
                found.set(id, {
                    id: id,
                    quantity: 0,
                    category: classify(id),
                    definition: clone(definition) || {},
                    derivation: getDerivation(id, definition)
                });
            }

            found.get(id).quantity += quantity;
        }

        function scan(value, depth) {
            if (
                value === null ||
                value === undefined ||
                depth > maxDepth
            ) return;

            if (typeof value === "string") {
                if (isIngredientId(value)) add(value, null);
                return;
            }

            if (typeof value !== "object") return;
            if (visited.has(value)) return;

            visited.add(value);

            const id = getId(value);

            if (id) {
                add(id, value);

                const definition = getRegistry()[id] || {};

                // I componenti interni dei derivati possono essere
                // memorizzati nella definizione, non nell'oggetto.
                const derivation = getDerivation(id, definition);

                if (derivation) {
                    derivation.components.forEach(function (componentId) {
                        scan(componentId, depth + 1);
                    });
                }
            }

            CHILD_KEYS.forEach(function (key) {
                const child = value[key];

                if (child === undefined || child === null) return;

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

        scan(plate, 0);

        return Array.from(found.values());
    }

    // ------------------------------------------------------------
    // LAVORAZIONI
    // ------------------------------------------------------------

    function registerOperation(placed, toolId, operation) {
        if (!placed || typeof placed !== "object") return false;

        let list = state.operations.get(placed);

        if (!list) {
            list = [];
            state.operations.set(placed, list);
        }

        list.push({
            toolId: String(toolId || "unknown"),
            action: String(operation && operation.action || "processing"),
            originalId: operation && operation.originalId || null,
            resultId: operation && operation.resultId || null,
            parameters: clone(operation && operation.parameters || {}),
            date: new Date().toISOString()
        });

        return true;
    }

    function getOperations(placed) {
        if (!placed || typeof placed !== "object") return [];
        return (state.operations.get(placed) || []).slice();
    }

    // ------------------------------------------------------------
    // RICERCA DEL PIATTO SELEZIONATO
    // ------------------------------------------------------------

    function findSelectedPlate() {
        const candidates = [
            window.selectedPlate,
            window.selectedObject,
            window.selectedIngredient,
            window.selectedItem,
            window.currentSelection,
            window.currentSelected,
            window.selected,
            window.placed,
            window.activeIngredient,
            window.game && window.game.selected,
            window.game && window.game.selectedObject,
            window.game && window.game.selectedPlate
        ];

        for (const candidate of candidates) {
            if (
                candidate &&
                typeof candidate === "object" &&
                getId(candidate)
            ) {
                return candidate;
            }
        }

        // Ultimo oggetto passato a un tool del gioco.
        if (
            state.lastInteracted &&
            typeof state.lastInteracted === "object"
        ) {
            return state.lastInteracted;
        }

        return null;
    }

    // API per eventuali mod o sistemi che conoscono la selezione.
    function setSelectedPlate(placed) {
        if (!placed || typeof placed !== "object") return false;

        state.selectedPlate = placed;
        state.lastInteracted = placed;

        return true;
    }

    // ------------------------------------------------------------
    // VALUTAZIONE
    // ------------------------------------------------------------

    function clamp(value) {
        return Math.max(0, Math.min(100, Math.round(value)));
    }

    function average(values) {
        if (!values.length) return 0;

        return values.reduce((a, b) => a + b, 0) / values.length;
    }

    function countDerived(items) {
        return items.filter(item => item.derivation).length;
    }

    function evaluateGoodness(items) {
        if (!items.length) return 0;

        const categories = new Set(
            items.map(item => item.category)
        );

        const derived = countDerived(items);

        let score = 35;
        score += Math.min(20, items.length * 3);
        score += Math.min(20, categories.size * 5);
        score += Math.min(15, derived * 5);

        return clamp(score);
    }

    function evaluateComplexity(items, operations) {
        let score = 10;

        score += Math.min(30, items.length * 3);
        score += Math.min(25, countDerived(items) * 8);
        score += Math.min(20, operations.length * 5);

        const innesti = items.filter(
            item => item.derivation && item.derivation.kind === "innesto"
        ).length;

        const salse = items.filter(
            item => item.derivation && item.derivation.kind === "salsa"
        ).length;

        score += Math.min(10, innesti * 5);
        score += Math.min(10, salse * 5);

        return clamp(score);
    }

    function evaluateCreativity(items) {
        let score = 20;

        const derivations = new Set(
            items
                .filter(item => item.derivation)
                .map(item => item.derivation.kind)
        );

        score += Math.min(40, derivations.size * 10);
        score += Math.min(20, countDerived(items) * 4);

        const categories = new Set(items.map(item => item.category));
        score += Math.min(20, categories.size * 4);

        return clamp(score);
    }

    function evaluateCost(items) {
        if (!items.length) return 0;

        const costs = [];

        items.forEach(function (item) {
            const definition = getRegistry()[item.id] || {};
            const cost = Number(definition.cost);

            if (Number.isFinite(cost) && cost >= 0) {
                costs.push(Math.min(100, cost));
            }
        });

        // Se non ci sono dati economici reali, il costo è ignoto.
        return costs.length ? clamp(average(costs)) : null;
    }

    function evaluatePresentation(plate) {
        if (!plate || typeof plate !== "object") return 35;

        let score = 40;

        const keys = [
            "plating",
            "presentation",
            "decoration",
            "garnish",
            "shape",
            "layout"
        ];

        let found = 0;

        keys.forEach(function (key) {
            const value = plate[key];

            if (
                value !== undefined &&
                value !== null &&
                value !== false &&
                value !== ""
            ) found++;
        });

        score += Math.min(30, found * 10);

        if (Array.isArray(plate.children)) {
            score += Math.min(15, plate.children.length * 3);
        }

        return clamp(score);
    }

    function gourmetLevel(score) {
        if (score >= 95) return "Gourmet eccezionale";
        if (score >= 85) return "Alta cucina";
        if (score >= 75) return "Gourmet";
        if (score >= 60) return "Cucina raffinata";
        if (score >= 45) return "Cucina casalinga";
        if (score >= 25) return "Cucina semplice";
        return "Da migliorare";
    }

    // ------------------------------------------------------------
    // IMPRONTA UNIVOCA
    // ------------------------------------------------------------

    function fingerprint(items, operations) {
        const data = {
            ingredients: items.map(item => ({
                id: item.id,
                quantity: item.quantity,
                derivation: item.derivation
            })).sort((a, b) => a.id.localeCompare(b.id)),

            operations: operations.map(op => ({
                tool: op.toolId,
                action: op.action,
                original: op.originalId,
                result: op.resultId,
                parameters: op.parameters
            }))
        };

        const source = JSON.stringify(data);
        let hash = 2166136261;

        for (let i = 0; i < source.length; i++) {
            hash ^= source.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return "CJ6-" + (hash >>> 0).toString(16).padStart(8, "0");
    }

    // ------------------------------------------------------------
    // SNAPSHOT E GIUDIZIO
    // ------------------------------------------------------------

    function capture(plate) {
        if (!plate || typeof plate !== "object") {
            setStatus("Nessun piatto selezionato.");
            return null;
        }

        const items = readPlate(plate);

        if (!items.length) {
            setStatus(
                "Oggetto trovato, ma non contiene ID riconosciuti nel registro."
            );
            console.warn("[Chef Judge] Oggetto non leggibile:", plate);
            return null;
        }

        const operations = getOperations(plate);

        const goodness = evaluateGoodness(items);
        const complexity = evaluateComplexity(items, operations);
        const creativity = evaluateCreativity(items);
        const presentation = evaluatePresentation(plate);
        const cost = evaluateCost(items);

        // Se il costo non è noto, non viene inventato.
        const total = clamp(
            goodness * 0.35 +
            complexity * 0.20 +
            creativity * 0.20 +
            presentation * 0.25
        );

        const result = {
            version: VERSION,
            date: new Date().toISOString(),
            fingerprint: fingerprint(items, operations),

            total: total,
            goodness: goodness,
            complexity: complexity,
            creativity: creativity,
            presentation: presentation,
            cost: cost,

            gourmet: gourmetLevel(total),

            ingredients: items.map(item => ({
                id: item.id,
                quantity: item.quantity,
                category: item.category,
                derivation: item.derivation
            })),

            operations: clone(operations) || [],

            registryCount: Object.keys(getRegistry()).length,
            ingredientCount: items.length
        };

        state.selectedPlate = plate;
        state.lastSnapshot = result;
        state.captureCount++;

        const oldIndex = state.history.findIndex(
            entry => entry.fingerprint === result.fingerprint
        );

        if (oldIndex !== -1) state.history.splice(oldIndex, 1);

        state.history.unshift(result);
        state.history = state.history.slice(0, 100);

        saveHistory();
        renderResult(result);

        setStatus(
            "Fotografia completata: " +
            items.length +
            " ID riconosciuti."
        );

        console.log("[Chef Judge] Snapshot:", result);

        return result;
    }

    function automaticCapture() {
        const plate = findSelectedPlate();

        if (!plate) {
            setStatus(
                "Non trovo un riferimento al piatto selezionato. " +
                "Seleziona un oggetto con un tool del gioco oppure usa l'API setSelectedPlate."
            );
            return null;
        }

        return capture(plate);
    }

    // ------------------------------------------------------------
    // INTERFACCIA
    // ------------------------------------------------------------

    function makeButton(label, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.cssText =
            "padding:9px 11px;border:0;border-radius:8px;" +
            "background:#76508f;color:white;cursor:pointer;" +
            "font-weight:bold;";

        button.addEventListener("click", callback);

        return button;
    }

    function setStatus(message) {
        if (state.status) state.status.textContent = message;
    }

    function createPanel() {
        if (state.panel) return;

        const panel = document.createElement("div");
        panel.id = PREFIX + "-panel";

        panel.style.cssText =
            "position:fixed;right:14px;bottom:78px;" +
            "width:370px;max-width:calc(100vw - 28px);" +
            "max-height:78vh;overflow:auto;z-index:1000000;" +
            "display:none;background:#211b28;color:#f6efff;" +
            "border:2px solid #80619a;border-radius:14px;" +
            "padding:14px;font:14px Arial,sans-serif;" +
            "box-shadow:0 6px 28px #000b;";

        const heading = document.createElement("div");

        heading.style.cssText =
            "display:flex;justify-content:space-between;" +
            "align-items:center;margin-bottom:12px;";

        const title = document.createElement("strong");
        title.textContent = "👨‍🍳 CHEF JUDGE v6.0";

        heading.append(
            title,
            makeButton("✕", closePanel)
        );

        const description = document.createElement("div");

        description.textContent =
            "Giudice ID: legge ingredienti, derivati, salse, innesti e lavorazioni.";

        description.style.cssText =
            "font-size:12px;color:#d4c2e3;" +
            "line-height:1.5;margin-bottom:12px;";

        const actions = document.createElement("div");

        actions.style.cssText =
            "display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;";

        actions.append(
            makeButton("📸 SCATTA FOTO DEL PIATTO", automaticCapture),
            makeButton("Rivaluta", function () {
                if (state.selectedPlate) capture(state.selectedPlate);
                else automaticCapture();
            }),
            makeButton("Storico", renderHistory),
            makeButton("Esporta", exportHistory)
        );

        const result = document.createElement("div");

        const status = document.createElement("div");

        status.style.cssText =
            "font-size:12px;color:#cbb4df;" +
            "margin-top:12px;border-top:1px solid #574361;" +
            "padding-top:10px;";

        status.textContent = "Pronto per fotografare il piatto.";

        const registryInfo = document.createElement("div");
        registryInfo.style.cssText =
            "font-size:11px;color:#a994b7;margin-top:8px;";

        registryInfo.textContent =
            "ID nel registro: " + Object.keys(getRegistry()).length;

        panel.append(
            heading,
            description,
            actions,
            result,
            status,
            registryInfo
        );

        document.body.appendChild(panel);

        state.panel = panel;
        state.status = status;
        state.result = result;
        state.registryInfo = registryInfo;
    }

    function openPanel() {
        createPanel();
        state.panel.style.display = "block";

        if (state.lastSnapshot) {
            renderResult(state.lastSnapshot);
        }

        if (state.registryInfo) {
            state.registryInfo.textContent =
                "ID nel registro: " + Object.keys(getRegistry()).length;
        }
    }

    function closePanel() {
        if (state.panel) state.panel.style.display = "none";
    }

    function renderMetric(name, value, detail) {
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
        number.textContent = value === null ? "N/D" : value + "/100";

        top.append(label, number);

        const text = document.createElement("div");
        text.textContent = detail || "";
        text.style.cssText =
            "font-size:11px;color:#cbb9d8;margin-top:4px;";

        row.append(top, text);

        if (value !== null) {
            const bar = document.createElement("div");
            bar.style.cssText =
                "height:6px;background:#1c1622;" +
                "border-radius:8px;margin-top:7px;overflow:hidden;";

            const fill = document.createElement("div");
            fill.style.cssText =
                "height:100%;width:" + value + "%;" +
                "background:#b18bd2;border-radius:8px;";

            bar.appendChild(fill);
            row.appendChild(bar);
        }

        return row;
    }

    function renderResult(result) {
        if (!state.result) return;

        state.result.replaceChildren();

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
            renderMetric("Bontà", result.goodness, "Equilibrio e varietà"),
            renderMetric("Complessità", result.complexity, "Derivati e lavorazioni"),
            renderMetric("Creatività", result.creativity, "Varietà delle trasformazioni"),
            renderMetric("Impiattamento", result.presentation, "Dati strutturali rilevati"),
            renderMetric(
                "Costo",
                result.cost,
                result.cost === null
                    ? "Non disponibile nei metadati degli ingredienti"
                    : "Indice basato sui costi registrati"
            )
        );

        const ingredientTitle = document.createElement("strong");
        ingredientTitle.textContent =
            "📸 Componenti riconosciuti (" + result.ingredients.length + ")";

        ingredientTitle.style.cssText =
            "display:block;margin:13px 0 7px;";

        const list = document.createElement("div");
        list.style.cssText =
            "font-size:12px;color:#e1d3eb;" +
            "line-height:1.8;overflow-wrap:anywhere;";

        result.ingredients.forEach(function (item) {
            const line = document.createElement("div");

            let extra = "";

            if (item.derivation) {
                extra = " → " + item.derivation.kind;

                if (item.derivation.components.length) {
                    extra += " [" + item.derivation.components.join(", ") + "]";
                }
            }

            line.textContent =
                "• " + item.id +
                " × " + item.quantity +
                " (" + item.category + ")" +
                extra;

            list.appendChild(line);
        });

        const fingerprint = document.createElement("div");
        fingerprint.textContent =
            "ID snapshot: " + result.fingerprint;

        fingerprint.style.cssText =
            "font-size:10px;color:#a994b7;" +
            "margin-top:12px;overflow-wrap:anywhere;";

        const registry = document.createElement("div");
        registry.textContent =
            "Registro ingredienti letto: " + result.registryCount + " ID";

        registry.style.cssText =
            "font-size:10px;color:#a994b7;margin-top:5px;";

        state.result.append(
            headline,
            metrics,
            ingredientTitle,
            list,
            fingerprint,
            registry
        );
    }

    // ------------------------------------------------------------
    // STORICO ED ESPORTAZIONE
    // ------------------------------------------------------------

    function renderHistory() {
        if (!state.result) return;

        state.result.replaceChildren();

        const title = document.createElement("strong");
        title.textContent = "📚 Storico valutazioni";
        state.result.appendChild(title);

        if (!state.history.length) {
            const empty = document.createElement("div");
            empty.textContent = "Nessuna valutazione registrata.";
            state.result.appendChild(empty);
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

            const ids = document.createElement("div");
            ids.textContent =
                (entry.ingredients || []).map(x => x.id).join(", ");

            ids.style.cssText =
                "font-size:10px;color:#cbb9d8;margin-top:5px;";

            row.append(date, score, ids);
            state.result.appendChild(row);
        });
    }

    function exportHistory() {
        const blob = new Blob(
            [JSON.stringify(state.history, null, 2)],
            { type: "application/json" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "chef_judge_v6_history.json";
        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // ------------------------------------------------------------
    // ICONA
    // ------------------------------------------------------------

    function createLauncher() {
        if (document.getElementById(PREFIX + "-launcher")) return;

        const button = document.createElement("button");

        button.id = PREFIX + "-launcher";
        button.type = "button";
        button.title = "Apri Chef Judge";
        button.textContent = "👨‍🍳";

        button.style.cssText =
            "position:fixed;right:14px;bottom:14px;" +
            "z-index:1000001;width:54px;height:54px;" +
            "border:2px solid #b18bd2;border-radius:50%;" +
            "background:#443052;color:white;cursor:pointer;" +
            "font-size:27px;box-shadow:0 4px 15px #0009;";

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

    // ------------------------------------------------------------
    // INTERCETTAZIONE DEI TOOL REGISTRATI SUCCESSIVAMENTE
    // ------------------------------------------------------------

    function installToolObserver() {
        const original = window.addTool;

        if (typeof original !== "function") return;

        if (original.__chefJudgeWrapped) return;

        function wrappedAddTool(id, definition) {
            if (
                definition &&
                typeof definition === "object" &&
                typeof definition.func === "function" &&
                id !== "chef_judge"
            ) {
                const originalFunc = definition.func;

                definition = Object.assign({}, definition, {
                    func: function (placed) {
                        if (placed && typeof placed === "object") {
                            state.lastInteracted = placed;
                        }

                        return originalFunc.apply(this, arguments);
                    }
                });
            }

            return original.apply(this, arguments);
        }

        wrappedAddTool.__chefJudgeWrapped = true;
        wrappedAddTool.__chefJudgeOriginal = original;

        window.addTool = wrappedAddTool;
    }

    // ------------------------------------------------------------
    // STRUMENTO CHEF JUDGE
    // ------------------------------------------------------------

    function installGameTool() {
        try {
            window.addTool("chef_judge", {
                name: "Chef Judge",
                shape: "liquid",
                color: "#80619a",
                spin: false,

                onSelect: function () {
                    openPanel();
                    setStatus(
                        "Chef Judge pronto. Usa il pulsante per fotografare."
                    );
                },

                func: function (placed) {
                    if (!placed || typeof placed !== "object") return;

                    state.lastInteracted = placed;
                    state.selectedPlate = placed;

                    openPanel();
                    capture(placed);
                }
            });

            console.log("[Chef Judge] Tool registrato.");
        } catch (error) {
            console.error("[Chef Judge] Errore registrazione tool:", error);
        }
    }

    // ------------------------------------------------------------
    // API PUBBLICA
    // ------------------------------------------------------------

    const ChefJudge = {
        version: VERSION,

        capture: capture,
        judge: capture,
        automaticCapture: automaticCapture,

        setSelectedPlate: setSelectedPlate,

        registerOperation: registerOperation,

        getSnapshot: function () {
            return clone(state.lastSnapshot);
        },

        getHistory: function () {
            return clone(state.history);
        },

        getIngredientIds: function () {
            return Object.keys(getRegistry());
        },

        getDerivation: getDerivation,

        open: openPanel,
        close: closePanel
    };

    window.ChefJudge = ChefJudge;

    window.ChefTrace = window.ChefTrace || {};
    window.ChefTrace.record = registerOperation;

    // ------------------------------------------------------------
    // INIZIALIZZAZIONE
    // ------------------------------------------------------------

    function initialize() {
        installToolObserver();
        createLauncher();
        createPanel();
        installGameTool();

        console.log(
            "[Chef Judge] v" + VERSION + " caricato.",
            "Ingredienti nel registro:",
            Object.keys(getRegistry()).length
        );
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, {
            once: true
        });
    } else {
        initialize();
    }

})();
