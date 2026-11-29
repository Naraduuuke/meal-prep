(function () {
  "use strict";

  const STORAGE_KEYS = {
    RECIPES: "mealprep_recipes_v1",
    PLAN: "mealprep_plan_v1",
    CHECKED: "mealprep_checked_v1"
  };

  const CATEGORIES = window.RecipeParser
    ? window.RecipeParser.CATEGORIES
    : ["精肉・鮮魚", "野菜・冷凍", "調味料・缶詰", "卵・乳製品・その他"];

  const FILTER_DEFINITIONS = [
    { key: "all", label: "すべて" },
    { key: "channel:マッスルランチ", label: "マッスルランチ" },
    { key: "channel:たんぱく食堂", label: "たんぱく食堂" },
    { key: "tag:高タンパク", label: "高タンパク" },
    { key: "tag:冷凍可", label: "冷凍可" },
    { key: "microwave", label: "レンジ調理" },
    { key: "tag:低脂質", label: "低脂質" },
    { key: "tag:節約", label: "節約" },
    { key: "tag:炊飯器", label: "炊飯器" }
  ];

  const state = {
    recipes: [],
    plan: {}, // { [recipeId]: servings }
    checked: {}, // { [shoppingKey]: true }
    activeTab: "recipes",
    activeFilter: "all",
    searchQuery: "",
    modalRecipeId: null,
    modalScaleServings: 5,
    wakeLock: null,
    wakeLockEnabled: false,
    timerRemainingSec: 0,
    timerRunning: false,
    timerEndTime: 0,
    timerIntervalId: null,
    pendingYouTubeRecipe: null,
    pendingMdRecipes: [],
    pendingCsvRecipes: []
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function formatAmount(num) {
    const rounded = Math.round(Number(num) * 10) / 10;
    if (!isFinite(rounded)) return "0";
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("is-hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.classList.add("is-hidden");
    }, 2400);
  }

  function loadStorage() {
    try {
      const rawRecipes = localStorage.getItem(STORAGE_KEYS.RECIPES);
      if (rawRecipes) {
        const parsed = JSON.parse(rawRecipes);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.recipes = parsed;
        }
      }
    } catch (_) {}

    if (state.recipes.length === 0 && Array.isArray(window.PRESET_RECIPES)) {
      state.recipes = clone(window.PRESET_RECIPES);
      saveRecipes();
    }

    try {
      const rawPlan = localStorage.getItem(STORAGE_KEYS.PLAN);
      if (rawPlan) state.plan = JSON.parse(rawPlan) || {};
    } catch (_) {}

    try {
      const rawChecked = localStorage.getItem(STORAGE_KEYS.CHECKED);
      if (rawChecked) state.checked = JSON.parse(rawChecked) || {};
    } catch (_) {}
  }

  function saveRecipes() {
    localStorage.setItem(STORAGE_KEYS.RECIPES, JSON.stringify(state.recipes));
  }

  function savePlan() {
    localStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(state.plan));
  }

  function saveChecked() {
    localStorage.setItem(STORAGE_KEYS.CHECKED, JSON.stringify(state.checked));
  }

  function matchesFilter(recipe, filterKey) {
    if (filterKey === "all") return true;
    if (filterKey.startsWith("channel:")) {
      return recipe.channel === filterKey.slice(8);
    }
    if (filterKey.startsWith("tag:")) {
      const t = filterKey.slice(4);
      return Array.isArray(recipe.tags) && recipe.tags.indexOf(t) !== -1;
    }
    if (filterKey === "microwave") {
      const hasTag = Array.isArray(recipe.tags) && recipe.tags.some((t) => /レンジ/.test(t));
      const hasStep = Array.isArray(recipe.steps) && recipe.steps.some((s) => /レンジ|600W|500W/i.test(s));
      return hasTag || hasStep;
    }
    return true;
  }

  function matchesSearch(recipe, q) {
    if (!q) return true;
    const needle = q.toLowerCase();
    if ((recipe.title || "").toLowerCase().includes(needle)) return true;
    if ((recipe.channel || "").toLowerCase().includes(needle)) return true;
    if (Array.isArray(recipe.tags) && recipe.tags.some((t) => t.toLowerCase().includes(needle))) return true;
    if (Array.isArray(recipe.ingredients) && recipe.ingredients.some((i) => (i.name || "").toLowerCase().includes(needle))) return true;
    return false;
  }

  function getChannelBadgeClass(channel) {
    if (channel === "マッスルランチ") return "badge-ml";
    if (channel === "たんぱく食堂") return "badge-ts";
    return "badge-custom";
  }

  function renderPfcBar(n) {
    const pCal = (n.protein || 0) * 4;
    const fCal = (n.fat || 0) * 9;
    const cCal = (n.carbs || 0) * 4;
    const total = pCal + fCal + cCal || 1;
    return (
      '<div class="pfc-bar" aria-hidden="true">' +
      `<div class="pfc-seg-p" style="width:${((pCal / total) * 100).toFixed(1)}%"></div>` +
      `<div class="pfc-seg-f" style="width:${((fCal / total) * 100).toFixed(1)}%"></div>` +
      `<div class="pfc-seg-c" style="width:${((cCal / total) * 100).toFixed(1)}%"></div>` +
      "</div>"
    );
  }

  function renderFilterChips() {
    const container = $("filter-chips");
    container.innerHTML = FILTER_DEFINITIONS.map((f) => {
      const count = state.recipes.filter((r) => matchesFilter(r, f.key)).length;
      const showCount = f.key === "all" || f.key.startsWith("channel:");
      const label = showCount ? `${f.label} (${count})` : f.label;
      const activeClass = state.activeFilter === f.key ? " is-active" : "";
      return `<button type="button" class="filter-chip${activeClass}" data-filter="${escapeHtml(f.key)}">${escapeHtml(label)}</button>`;
    }).join("");
  }

  function renderRecipes() {
    $("header-stat").textContent = `${state.recipes.length}品`;
    renderFilterChips();

    const filtered = state.recipes.filter(
      (r) => matchesFilter(r, state.activeFilter) && matchesSearch(r, state.searchQuery)
    );

    $("recipe-count-label").textContent = `${filtered.length}件のレシピ`;

    const listEl = $("recipe-list");
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty-state">条件に一致するレシピがありません。<br>検索ワードやフィルタを変更してください。</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map((r) => {
        const n = r.nutrition || { kcal: 0, protein: 0, fat: 0, carbs: 0 };
        const isPlanned = Boolean(state.plan[r.id]);
        const tagsHtml = (r.tags || [])
          .slice(0, 4)
          .map((t) => `<span class="mini-tag">#${escapeHtml(t)}</span>`)
          .join("");
        return `
          <article class="recipe-card" data-id="${escapeHtml(r.id)}">
            <div class="card-top">
              <div class="badge-group">
                <span class="badge ${getChannelBadgeClass(r.channel)}">${escapeHtml(r.channel)}</span>
                <span class="badge badge-neutral">❄ 冷凍${r.storageDays}日</span>
                <span class="badge badge-neutral">${r.servings}食分</span>
              </div>
            </div>
            <h3 class="recipe-title">${escapeHtml(r.title)}</h3>
            <div class="pfc-row">
              <span class="kcal-val">${Math.round(n.kcal)} kcal</span>
              <div class="pfc-vals">
                <span class="p-txt">P ${formatAmount(n.protein)}g</span>
                <span class="f-txt">F ${formatAmount(n.fat)}g</span>
                <span class="c-txt">C ${formatAmount(n.carbs)}g</span>
              </div>
            </div>
            ${renderPfcBar(n)}
            <div class="card-bottom">
              <div class="tag-row">${tagsHtml}</div>
              <button
                type="button"
                class="quick-add-btn${isPlanned ? " is-added" : ""}"
                data-plan-toggle="${escapeHtml(r.id)}"
              >${isPlanned ? `✓ ${state.plan[r.id]}食` : "+ 今週"}</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function updatePlanBadge() {
    const entries = Object.keys(state.plan).filter((id) => state.plan[id] > 0);
    const totalServings = entries.reduce((sum, id) => sum + state.plan[id], 0);
    const badge = $("plan-badge");
    if (totalServings > 0) {
      badge.textContent = String(totalServings);
      badge.classList.remove("is-hidden");
    } else {
      badge.classList.add("is-hidden");
    }
  }

  function aggregateShoppingList() {
    const grouped = {};
    CATEGORIES.forEach((c) => {
      grouped[c] = [];
    });

    const merged = {}; // key -> { name, amount, unit, category }

    Object.keys(state.plan).forEach((recipeId) => {
      const targetServings = state.plan[recipeId];
      if (!targetServings || targetServings <= 0) return;
      const recipe = state.recipes.find((r) => r.id === recipeId);
      if (!recipe) return;
      const ratio = targetServings / (recipe.servings || 1);

      (recipe.ingredients || []).forEach((ing) => {
        const cat = CATEGORIES.indexOf(ing.category) !== -1 ? ing.category : "卵・乳製品・その他";
        const cleanName = (ing.name || "").trim();
        let unit = (ing.unit || "").trim();
        let amount = Number(ing.amount) || 0;
        const isVague = /^(適量|少々|お好み)$/.test(unit);

        if (!isVague) {
          amount = amount * ratio;
        } else {
          amount = 1;
        }

        // Normalize 大さじ / 小さじ into 小さじ internally when merging same ingredient
        let mergeUnit = unit;
        let mergeAmount = amount;
        if (unit === "大さじ") {
          mergeUnit = "小さじ_eq";
          mergeAmount = amount * 3;
        } else if (unit === "小さじ") {
          mergeUnit = "小さじ_eq";
          mergeAmount = amount;
        }

        const key = `${cat}__${cleanName}__${mergeUnit}`;
        if (!merged[key]) {
          merged[key] = {
            key: `${cat}__${cleanName}__${mergeUnit}`,
            name: cleanName,
            amount: isVague ? 1 : mergeAmount,
            unit: mergeUnit,
            category: cat,
            isVague: isVague
          };
        } else if (!isVague) {
          merged[key].amount += mergeAmount;
        }
      });
    });

    Object.keys(merged).forEach((k) => {
      const item = merged[k];
      if (item.unit === "小さじ_eq") {
        if (item.amount >= 3) {
          item.amount = Math.round((item.amount / 3) * 10) / 10;
          item.unit = "大さじ";
        } else {
          item.amount = Math.round(item.amount * 10) / 10;
          item.unit = "小さじ";
        }
      } else if (!item.isVague) {
        item.amount = Math.round(item.amount * 10) / 10;
      }
      grouped[item.category].push(item);
    });

    CATEGORIES.forEach((cat) => {
      grouped[cat].sort((a, b) => a.name.localeCompare(b.name, "ja"));
    });

    return grouped;
  }

  function renderPlanAndShopping() {
    updatePlanBadge();

    const plannedItems = Object.keys(state.plan)
      .map((id) => ({
        recipe: state.recipes.find((r) => r.id === id),
        servings: state.plan[id]
      }))
      .filter((x) => x.recipe && x.servings > 0);

    const summaryEl = $("plan-summary");
    const planListEl = $("plan-list");

    if (plannedItems.length === 0) {
      summaryEl.innerHTML = '<div class="muted-text">まだ今週の仕込みレシピが選ばれていません。レシピ一覧から「+ 今週」を押して追加してください。</div>';
      planListEl.innerHTML = "";
    } else {
      let totalServings = 0;
      let sumKcal = 0;
      let sumP = 0;
      let sumF = 0;
      let sumC = 0;

      plannedItems.forEach(({ recipe, servings }) => {
        const n = recipe.nutrition || {};
        totalServings += servings;
        sumKcal += (n.kcal || 0) * servings;
        sumP += (n.protein || 0) * servings;
        sumF += (n.fat || 0) * servings;
        sumC += (n.carbs || 0) * servings;
      });

      const avgKcal = Math.round(sumKcal / totalServings);
      const avgP = formatAmount(sumP / totalServings);
      const avgF = formatAmount(sumF / totalServings);
      const avgC = formatAmount(sumC / totalServings);

      summaryEl.innerHTML = `
        <div class="summary-stats">
          <div class="stat-box"><span class="stat-num">${totalServings}食</span><span class="stat-lbl">合計食数</span></div>
          <div class="stat-box"><span class="stat-num">${avgKcal}</span><span class="stat-lbl">平均kcal</span></div>
          <div class="stat-box"><span class="stat-num p-txt">${avgP}g</span><span class="stat-lbl">平均P</span></div>
          <div class="stat-box"><span class="stat-num f-txt">${avgF}g</span><span class="stat-lbl">平均F / C${avgC}</span></div>
        </div>
      `;

      planListEl.innerHTML = plannedItems
        .map(({ recipe, servings }) => `
          <div class="plan-item">
            <div class="plan-item-info">
              <h3 class="plan-item-title" data-open-recipe="${escapeHtml(recipe.id)}">${escapeHtml(recipe.title)}</h3>
              <p class="muted-text">${escapeHtml(recipe.channel)} ・ 1食 ${Math.round(recipe.nutrition.kcal)}kcal / P${formatAmount(recipe.nutrition.protein)}g</p>
            </div>
            <div class="plan-item-actions">
              <div class="stepper">
                <button type="button" class="stepper-btn" data-plan-delta="-1" data-id="${escapeHtml(recipe.id)}" aria-label="食数を減らす">−</button>
                <span class="stepper-val">${servings}食</span>
                <button type="button" class="stepper-btn" data-plan-delta="1" data-id="${escapeHtml(recipe.id)}" aria-label="食数を増やす">＋</button>
              </div>
              <button type="button" class="text-danger-btn" data-plan-remove="${escapeHtml(recipe.id)}" aria-label="献立から削除">✕</button>
            </div>
          </div>
        `)
        .join("");
    }

    const grouped = aggregateShoppingList();
    const shopEl = $("shopping-list");
    let totalItems = 0;
    let checkedItems = 0;

    const sectionsHtml = CATEGORIES.map((cat) => {
      const items = grouped[cat];
      if (!items || items.length === 0) return "";
      totalItems += items.length;
      const catChecked = items.filter((i) => state.checked[i.key]).length;
      checkedItems += catChecked;

      const rowsHtml = items
        .map((item) => {
          const isChecked = Boolean(state.checked[item.key]);
          const qtyText = item.isVague ? item.unit : `${formatAmount(item.amount)} ${item.unit}`;
          return `
            <button type="button" class="shop-row${isChecked ? " is-checked" : ""}" data-shop-key="${escapeHtml(item.key)}">
              <span class="shop-row-left">
                <span class="check-box" aria-hidden="true">${isChecked ? "✓" : ""}</span>
                <span class="shop-name">${escapeHtml(item.name)}</span>
              </span>
              <span class="shop-qty">${escapeHtml(qtyText)}</span>
            </button>
          `;
        })
        .join("");

      return `
        <div class="shop-cat-card">
          <div class="shop-cat-head">
            <span>${escapeHtml(cat)}</span>
            <span class="muted-text">${catChecked} / ${items.length}</span>
          </div>
          ${rowsHtml}
        </div>
      `;
    })
      .filter(Boolean)
      .join("");

    $("shopping-progress").textContent = `${checkedItems} / ${totalItems} チェック済み`;
    shopEl.innerHTML = sectionsHtml || '<div class="empty-state">今週の献立を追加すると、スーパーの売り場別に合算された買い物リストが自動生成されます。</div>';
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".view").forEach((el) => el.classList.remove("is-active"));
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tabName);
    });
    const target = $(`view-${tabName}`);
    if (target) target.classList.add("is-active");
    if (tabName === "plan") renderPlanAndShopping();
    if (tabName === "recipes") renderRecipes();
  }

  function extractTimerSecondsFromStep(stepText) {
    const s = String(stepText || "");
    const minMatch = s.match(/(\d+(?:\.\d+)?)\s*分/);
    if (minMatch) return Math.round(parseFloat(minMatch[1]) * 60);
    const secMatch = s.match(/(\d+)\s*秒/);
    if (secMatch) return parseInt(secMatch[1], 10);
    return 0;
  }

  function renderModalContent() {
    const recipe = state.recipes.find((r) => r.id === state.modalRecipeId);
    if (!recipe) return;

    $("modal-title").textContent = recipe.title;

    const tagsHtml = (recipe.tags || [])
      .map((t) => `<span class="badge badge-neutral">#${escapeHtml(t)}</span>`)
      .join("");
    $("modal-meta-row").innerHTML =
      `<span class="badge ${getChannelBadgeClass(recipe.channel)}">${escapeHtml(recipe.channel)}</span>` +
      `<span class="badge badge-neutral">❄ 冷凍目安 ${recipe.storageDays}日</span>` +
      tagsHtml;

    const ytLink = $("modal-youtube-link");
    if (recipe.youtubeUrl) {
      ytLink.href = recipe.youtubeUrl;
      ytLink.classList.remove("is-hidden");
    } else {
      ytLink.classList.add("is-hidden");
    }

    const n = recipe.nutrition || { kcal: 0, protein: 0, fat: 0, carbs: 0 };
    $("modal-nutrition-box").innerHTML = `
      <div class="summary-stats" style="margin-bottom: 10px;">
        <div class="stat-box"><span class="stat-num">${Math.round(n.kcal)}</span><span class="stat-lbl">kcal / 食</span></div>
        <div class="stat-box"><span class="stat-num p-txt">${formatAmount(n.protein)}g</span><span class="stat-lbl">タンパク質</span></div>
        <div class="stat-box"><span class="stat-num f-txt">${formatAmount(n.fat)}g</span><span class="stat-lbl">脂質</span></div>
        <div class="stat-box"><span class="stat-num c-txt">${formatAmount(n.carbs)}g</span><span class="stat-lbl">炭水化物</span></div>
      </div>
      ${renderPfcBar(n)}
    `;

    $("scale-base-note").textContent = `元の動画基準: ${recipe.servings}食分`;
    $("scale-value").textContent = `${state.modalScaleServings}食`;
    $("ing-servings-label").textContent = String(state.modalScaleServings);

    const ratio = state.modalScaleServings / (recipe.servings || 1);
    $("modal-ingredients-list").innerHTML = (recipe.ingredients || [])
      .map((ing) => {
        const isVague = /^(適量|少々|お好み)$/.test(ing.unit || "");
        const qtyStr = isVague
          ? ing.unit
          : `${formatAmount((Number(ing.amount) || 0) * ratio)} ${ing.unit}`;
        return `
          <li class="ing-row" data-toggle-done="1">
            <span>${escapeHtml(ing.name)}<span class="ing-cat">${escapeHtml(ing.category)}</span></span>
            <span class="ing-amt">${escapeHtml(qtyStr)}</span>
          </li>
        `;
      })
      .join("");

    $("modal-steps-list").innerHTML = (recipe.steps || [])
      .map((step, idx) => {
        const sec = extractTimerSecondsFromStep(step);
        const timerBtnHtml = sec > 0
          ? `<button type="button" class="step-timer-btn" data-set-timer="${sec}">⏱ ${sec >= 60 ? `${formatAmount(sec / 60)}分` : `${sec}秒`}タイマーをセット</button>`
          : "";
        return `
          <li class="step-row" data-toggle-done="1">
            <span class="step-num">${idx + 1}</span>
            <div class="step-content">
              <div>${escapeHtml(step)}</div>
              ${timerBtnHtml}
            </div>
          </li>
        `;
      })
      .join("");
  }

  function openRecipeModal(recipeId) {
    const recipe = state.recipes.find((r) => r.id === recipeId);
    if (!recipe) return;
    state.modalRecipeId = recipeId;
    state.modalScaleServings = Math.max(1, Math.min(10, recipe.servings || 5));
    renderModalContent();
    $("recipe-modal").classList.remove("is-hidden");
    document.body.style.overflow = "hidden";
    updateWakeLockUI();
  }

  function closeRecipeModal() {
    $("recipe-modal").classList.add("is-hidden");
    document.body.style.overflow = "";
    state.modalRecipeId = null;
    if (state.wakeLockEnabled) {
      $("wakelock-toggle").checked = false;
      state.wakeLockEnabled = false;
      releaseWakeLock();
    }
  }

  // Wake Lock API
  async function acquireWakeLock() {
    if (!("wakeLock" in navigator)) {
      updateWakeLockUI("非対応");
      return;
    }
    try {
      state.wakeLock = await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", () => {
        if (!state.wakeLockEnabled) updateWakeLockUI("OFF");
      });
      updateWakeLockUI("ON維持中");
    } catch (_) {
      state.wakeLockEnabled = false;
      $("wakelock-toggle").checked = false;
      updateWakeLockUI("OFF");
      showToast("画面消灯防止を有効にできませんでした");
    }
  }

  async function releaseWakeLock() {
    if (state.wakeLock) {
      try {
        await state.wakeLock.release();
      } catch (_) {}
      state.wakeLock = null;
    }
    updateWakeLockUI("OFF");
  }

  function updateWakeLockUI(forcedLabel) {
    const statusEl = $("wakelock-status");
    if (!("wakeLock" in navigator)) {
      statusEl.textContent = "非対応";
      return;
    }
    if (forcedLabel) {
      statusEl.textContent = forcedLabel;
    } else {
      statusEl.textContent = state.wakeLockEnabled ? "ON維持中" : "OFF";
    }
  }

  // Kitchen Timer
  function renderTimer() {
    const sec = Math.max(0, Math.ceil(state.timerRemainingSec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    $("timer-display").textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    $("timer-start-btn").textContent = state.timerRunning ? "一時停止" : "スタート";
  }

  function playTimerChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [0, 0.25, 0.5].forEach((delay) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + 0.2);
      });
    } catch (_) {}
  }

  function startTimer() {
    if (state.timerRemainingSec <= 0) {
      showToast("先にタイマー時間を追加してください");
      return;
    }
    state.timerRunning = true;
    state.timerEndTime = Date.now() + state.timerRemainingSec * 1000;
    clearInterval(state.timerIntervalId);
    state.timerIntervalId = setInterval(() => {
      const rem = (state.timerEndTime - Date.now()) / 1000;
      if (rem <= 0) {
        clearInterval(state.timerIntervalId);
        state.timerRunning = false;
        state.timerRemainingSec = 0;
        renderTimer();
        playTimerChime();
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        showToast("⏰ タイマーが終了しました！");
      } else {
        state.timerRemainingSec = rem;
        renderTimer();
      }
    }, 250);
    renderTimer();
  }

  function pauseTimer() {
    clearInterval(state.timerIntervalId);
    state.timerRunning = false;
    renderTimer();
  }

  function resetTimer() {
    clearInterval(state.timerIntervalId);
    state.timerRunning = false;
    state.timerRemainingSec = 0;
    renderTimer();
  }

  // File download & Clipboard helpers
  function downloadTextFile(filename, text, mimeType) {
    const blob = new Blob([text], { type: mimeType || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyToClipboard(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(successMsg);
    }
  }

  function formatPreviewList(recipes) {
    return recipes
      .map((r) => `
        <div class="preview-item">
          <strong>${escapeHtml(r.title)}</strong><br>
          <span class="muted-text">${escapeHtml(r.channel)} / ${r.servings}食 / ${r.nutrition.kcal}kcal (P${r.nutrition.protein} F${r.nutrition.fat} C${r.nutrition.carbs}) / 材料${r.ingredients.length}件・手順${r.steps.length}件</span>
        </div>
      `)
      .join("");
  }

  function bindEvents() {
    // Bottom tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Search
    $("search-input").addEventListener("input", (e) => {
      state.searchQuery = e.target.value.trim();
      $("search-clear-btn").classList.toggle("is-hidden", !state.searchQuery);
      renderRecipes();
    });

    $("search-clear-btn").addEventListener("click", () => {
      $("search-input").value = "";
      state.searchQuery = "";
      $("search-clear-btn").classList.add("is-hidden");
      renderRecipes();
    });

    // Filter chips
    $("filter-chips").addEventListener("click", (e) => {
      const chip = e.target.closest(".filter-chip");
      if (!chip) return;
      state.activeFilter = chip.dataset.filter;
      renderRecipes();
    });

    // Recipe card clicks & quick add
    $("recipe-list").addEventListener("click", (e) => {
      const quickBtn = e.target.closest("[data-plan-toggle]");
      if (quickBtn) {
        e.stopPropagation();
        const id = quickBtn.dataset.planToggle;
        const recipe = state.recipes.find((r) => r.id === id);
        if (!recipe) return;
        if (state.plan[id]) {
          delete state.plan[id];
          showToast("今週の仕込みから外しました");
        } else {
          state.plan[id] = recipe.servings || 5;
          showToast(`今週の仕込みに ${state.plan[id]}食分を追加しました`);
        }
        savePlan();
        updatePlanBadge();
        renderRecipes();
        return;
      }

      const card = e.target.closest(".recipe-card");
      if (card) {
        openRecipeModal(card.dataset.id);
      }
    });

    // Plan & Shopping actions
    $("plan-list").addEventListener("click", (e) => {
      const openTitle = e.target.closest("[data-open-recipe]");
      if (openTitle) {
        openRecipeModal(openTitle.dataset.openRecipe);
        return;
      }

      const deltaBtn = e.target.closest("[data-plan-delta]");
      if (deltaBtn) {
        const id = deltaBtn.dataset.id;
        const delta = parseInt(deltaBtn.dataset.planDelta, 10);
        const next = (state.plan[id] || 0) + delta;
        if (next <= 0) delete state.plan[id];
        else state.plan[id] = Math.min(30, next);
        savePlan();
        renderPlanAndShopping();
        return;
      }

      const removeBtn = e.target.closest("[data-plan-remove]");
      if (removeBtn) {
        delete state.plan[removeBtn.dataset.planRemove];
        savePlan();
        renderPlanAndShopping();
      }
    });

    $("shopping-list").addEventListener("click", (e) => {
      const row = e.target.closest(".shop-row");
      if (!row) return;
      const key = row.dataset.shopKey;
      if (state.checked[key]) delete state.checked[key];
      else state.checked[key] = true;
      saveChecked();
      renderPlanAndShopping();
    });

    $("clear-checked-btn").addEventListener("click", () => {
      state.checked = {};
      saveChecked();
      renderPlanAndShopping();
      showToast("チェックをすべて解除しました");
    });

    $("clear-plan-btn").addEventListener("click", () => {
      if (Object.keys(state.plan).length === 0) return;
      if (!confirm("今週の仕込みリストをすべてクリアしますか？")) return;
      state.plan = {};
      state.checked = {};
      savePlan();
      saveChecked();
      renderPlanAndShopping();
      showToast("今週の仕込みをクリアしました");
    });

    $("copy-shopping-btn").addEventListener("click", () => {
      const grouped = aggregateShoppingList();
      const lines = [];
      CATEGORIES.forEach((cat) => {
        const items = grouped[cat];
        if (!items || items.length === 0) return;
        lines.push(`【${cat}】`);
        items.forEach((item) => {
          const mark = state.checked[item.key] ? "[x]" : "[ ]";
          const qty = item.isVague ? item.unit : `${formatAmount(item.amount)} ${item.unit}`;
          lines.push(`${mark} ${item.name}：${qty}`);
        });
        lines.push("");
      });
      if (lines.length === 0) {
        showToast("コピーする買い物リストがありません");
        return;
      }
      copyToClipboard(lines.join("\n").trim(), "買い物リストをコピーしました");
    });

    // Modal controls
    $("modal-close-btn").addEventListener("click", closeRecipeModal);

    $("modal-delete-btn").addEventListener("click", () => {
      const recipe = state.recipes.find((r) => r.id === state.modalRecipeId);
      if (!recipe) return;
      if (!confirm(`「${recipe.title}」を削除しますか？`)) return;
      state.recipes = state.recipes.filter((r) => r.id !== recipe.id);
      delete state.plan[recipe.id];
      saveRecipes();
      savePlan();
      closeRecipeModal();
      renderRecipes();
      updatePlanBadge();
      showToast("レシピを削除しました");
    });

    $("scale-minus-btn").addEventListener("click", () => {
      state.modalScaleServings = Math.max(1, state.modalScaleServings - 1);
      renderModalContent();
    });

    $("scale-plus-btn").addEventListener("click", () => {
      state.modalScaleServings = Math.min(10, state.modalScaleServings + 1);
      renderModalContent();
    });

    $("modal-add-plan-btn").addEventListener("click", () => {
      if (!state.modalRecipeId) return;
      state.plan[state.modalRecipeId] = state.modalScaleServings;
      savePlan();
      updatePlanBadge();
      showToast(`今週の仕込みに ${state.modalScaleServings}食分で追加しました`);
    });

    // Wake Lock toggle
    $("wakelock-toggle").addEventListener("change", (e) => {
      state.wakeLockEnabled = e.target.checked;
      if (state.wakeLockEnabled) acquireWakeLock();
      else releaseWakeLock();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.wakeLockEnabled && state.modalRecipeId) {
        acquireWakeLock();
      }
    });

    // Timer controls
    document.querySelectorAll(".timer-add-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const add = parseInt(btn.dataset.sec, 10) || 0;
        state.timerRemainingSec += add;
        if (state.timerRunning) state.timerEndTime += add * 1000;
        renderTimer();
      });
    });

    $("timer-start-btn").addEventListener("click", () => {
      if (state.timerRunning) pauseTimer();
      else startTimer();
    });

    $("timer-reset-btn").addEventListener("click", resetTimer);

    // Ingredient & Step interactive check + step timer shortcut
    $("modal-ingredients-list").addEventListener("click", (e) => {
      const row = e.target.closest(".ing-row");
      if (row) row.classList.toggle("is-done");
    });

    $("modal-steps-list").addEventListener("click", (e) => {
      const tBtn = e.target.closest(".step-timer-btn");
      if (tBtn) {
        e.stopPropagation();
        const sec = parseInt(tBtn.dataset.setTimer, 10) || 0;
        resetTimer();
        state.timerRemainingSec = sec;
        renderTimer();
        showToast(`タイマーに ${sec >= 60 ? `${formatAmount(sec / 60)}分` : `${sec}秒`} をセットしました`);
        return;
      }
      const row = e.target.closest(".step-row");
      if (row) row.classList.toggle("is-done");
    });

    // Manage Subtabs
    $("manage-subtabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      document.querySelectorAll(".manage-panel").forEach((p) => p.classList.remove("is-active"));
      $(`subtab-${btn.dataset.subtab}`).classList.add("is-active");
    });

    // YouTube paste parser
    $("yt-parse-btn").addEventListener("click", () => {
      const desc = $("yt-desc-input").value.trim();
      if (!desc) {
        showToast("概要欄テキストを貼り付けてください");
        return;
      }
      const parsed = window.RecipeParser.parseYouTubeDescription(desc, {
        title: $("yt-title-input").value,
        channel: $("yt-channel-input").value,
        youtubeUrl: $("yt-url-input").value
      });
      state.pendingYouTubeRecipe = parsed;

      $("yt-prev-title").value = parsed.title;
      $("yt-prev-channel").value = parsed.channel;
      $("yt-prev-servings").value = parsed.servings;
      $("yt-prev-storage").value = parsed.storageDays;
      $("yt-prev-kcal").value = parsed.nutrition.kcal;
      $("yt-prev-p").value = parsed.nutrition.protein;
      $("yt-prev-f").value = parsed.nutrition.fat;
      $("yt-prev-c").value = parsed.nutrition.carbs;
      $("yt-prev-url").value = parsed.youtubeUrl;

      $("yt-preview-details").innerHTML =
        `<strong>抽出された材料（${parsed.ingredients.length}件）：</strong>` +
        escapeHtml(parsed.ingredients.map((i) => `${i.name}(${i.amount}${i.unit})`).join(" / ")) +
        `<br><strong>抽出された手順（${parsed.steps.length}工程）</strong>`;
      $("yt-preview-card").classList.remove("is-hidden");
      showToast("概要欄を解析しました");
    });

    $("yt-clear-btn").addEventListener("click", () => {
      ["yt-title-input", "yt-channel-input", "yt-url-input", "yt-desc-input"].forEach((id) => {
        $(id).value = "";
      });
      $("yt-preview-card").classList.add("is-hidden");
      state.pendingYouTubeRecipe = null;
    });

    $("yt-save-btn").addEventListener("click", () => {
      if (!state.pendingYouTubeRecipe) return;
      const r = clone(state.pendingYouTubeRecipe);
      r.title = $("yt-prev-title").value.trim() || r.title;
      r.channel = $("yt-prev-channel").value.trim() || "カスタム";
      r.servings = Math.max(1, parseInt($("yt-prev-servings").value, 10) || 5);
      r.storageDays = Math.max(1, parseInt($("yt-prev-storage").value, 10) || 5);
      r.nutrition = {
        kcal: Math.round(parseFloat($("yt-prev-kcal").value) || 0),
        protein: Math.round((parseFloat($("yt-prev-p").value) || 0) * 10) / 10,
        fat: Math.round((parseFloat($("yt-prev-f").value) || 0) * 10) / 10,
        carbs: Math.round((parseFloat($("yt-prev-c").value) || 0) * 10) / 10
      };
      r.youtubeUrl = $("yt-prev-url").value.trim();

      state.recipes.unshift(r);
      saveRecipes();
      $("yt-preview-card").classList.add("is-hidden");
      $("yt-desc-input").value = "";
      state.pendingYouTubeRecipe = null;
      showToast(`「${r.title}」を登録しました`);
      switchTab("recipes");
    });

    // Obsidian Markdown import
    $("md-file-input").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;
      const texts = await Promise.all(files.map((f) => f.text()));
      state.pendingMdRecipes = texts.map((txt) => window.RecipeParser.parseObsidianMarkdown(txt));
      $("md-preview-count").textContent = String(state.pendingMdRecipes.length);
      $("md-preview-list").innerHTML = formatPreviewList(state.pendingMdRecipes);
      $("md-preview-card").classList.remove("is-hidden");
      e.target.value = "";
    });

    $("md-parse-btn").addEventListener("click", () => {
      const txt = $("md-text-input").value.trim();
      if (!txt) {
        showToast("Markdownテキストを入力してください");
        return;
      }
      // Support multiple notes separated by "\n===\n" or multiple "---" frontmatter blocks
      const chunks = txt.split(/\n===\s*\n/).map((c) => c.trim()).filter(Boolean);
      state.pendingMdRecipes = chunks.map((c) => window.RecipeParser.parseObsidianMarkdown(c));
      $("md-preview-count").textContent = String(state.pendingMdRecipes.length);
      $("md-preview-list").innerHTML = formatPreviewList(state.pendingMdRecipes);
      $("md-preview-card").classList.remove("is-hidden");
    });

    $("md-clear-btn").addEventListener("click", () => {
      $("md-text-input").value = "";
      state.pendingMdRecipes = [];
      $("md-preview-card").classList.add("is-hidden");
    });

    $("md-import-btn").addEventListener("click", () => {
      if (state.pendingMdRecipes.length === 0) return;
      state.recipes = state.pendingMdRecipes.concat(state.recipes);
      saveRecipes();
      const count = state.pendingMdRecipes.length;
      state.pendingMdRecipes = [];
      $("md-text-input").value = "";
      $("md-preview-card").classList.add("is-hidden");
      showToast(`${count}件のMarkdownレシピをインポートしました`);
      switchTab("recipes");
    });

    // CSV import
    function handleCsvParse(csvText) {
      const list = window.RecipeParser.parseCSV(csvText);
      if (list.length === 0) {
        showToast("有効なCSV行が見つかりませんでした");
        return;
      }
      state.pendingCsvRecipes = list;
      $("csv-preview-count").textContent = String(list.length);
      $("csv-preview-list").innerHTML = formatPreviewList(list);
      $("csv-preview-card").classList.remove("is-hidden");
    }

    $("csv-file-input").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      handleCsvParse(await file.text());
      e.target.value = "";
    });

    $("csv-parse-btn").addEventListener("click", () => {
      const txt = $("csv-text-input").value.trim();
      if (!txt) {
        showToast("CSVテキストを入力してください");
        return;
      }
      handleCsvParse(txt);
    });

    $("csv-clear-btn").addEventListener("click", () => {
      $("csv-text-input").value = "";
      state.pendingCsvRecipes = [];
      $("csv-preview-card").classList.add("is-hidden");
    });

    $("csv-import-btn").addEventListener("click", () => {
      if (state.pendingCsvRecipes.length === 0) return;
      state.recipes = state.pendingCsvRecipes.concat(state.recipes);
      saveRecipes();
      const count = state.pendingCsvRecipes.length;
      state.pendingCsvRecipes = [];
      $("csv-text-input").value = "";
      $("csv-preview-card").classList.add("is-hidden");
      showToast(`${count}件のCSVレシピをインポートしました`);
      switchTab("recipes");
    });

    // Templates & JSON backup & Preset Reset
    $("copy-md-tpl-btn").addEventListener("click", () => {
      copyToClipboard(window.RecipeParser.TEMPLATES.obsidianMarkdown, "Obsidianテンプレートをコピーしました");
    });

    $("dl-md-tpl-btn").addEventListener("click", () => {
      downloadTextFile("mealprep-template.md", window.RecipeParser.TEMPLATES.obsidianMarkdown, "text/markdown;charset=utf-8");
    });

    $("copy-csv-tpl-btn").addEventListener("click", () => {
      copyToClipboard(window.RecipeParser.TEMPLATES.sampleCsv, "サンプルCSVをコピーしました");
    });

    $("dl-csv-tpl-btn").addEventListener("click", () => {
      downloadTextFile("mealprep-sample.csv", "\uFEFF" + window.RecipeParser.TEMPLATES.sampleCsv, "text/csv;charset=utf-8");
    });

    $("json-export-btn").addEventListener("click", () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        recipes: state.recipes,
        plan: state.plan,
        checked: state.checked
      };
      downloadTextFile("mealprep-backup.json", JSON.stringify(payload, null, 2), "application/json");
      showToast("JSONバックアップを保存しました");
    });

    $("json-import-input").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const importedRecipes = Array.isArray(data) ? data : data.recipes;
        if (!Array.isArray(importedRecipes)) throw new Error("Invalid format");
        state.recipes = importedRecipes;
        if (!Array.isArray(data) && data.plan) state.plan = data.plan;
        if (!Array.isArray(data) && data.checked) state.checked = data.checked;
        saveRecipes();
        savePlan();
        saveChecked();
        renderRecipes();
        updatePlanBadge();
        showToast(`${importedRecipes.length}件のデータを復元しました`);
      } catch (_) {
        showToast("JSONファイルの読み込みに失敗しました");
      }
      e.target.value = "";
    });

    $("reimport-preset-btn").addEventListener("click", () => {
      if (!Array.isArray(window.PRESET_RECIPES)) return;
      const presetIds = new Set(window.PRESET_RECIPES.map((r) => r.id));
      const customOnly = state.recipes.filter((r) => !presetIds.has(r.id));
      state.recipes = clone(window.PRESET_RECIPES).concat(customOnly);
      saveRecipes();
      renderRecipes();
      showToast("初期レシピ20品を再インポートしました");
    });

    $("reset-preset-btn").addEventListener("click", () => {
      if (!Array.isArray(window.PRESET_RECIPES)) return;
      if (!confirm("カスタムレシピと今週の献立を含むすべてのデータを初期レシピ20品にリセットしますか？")) return;
      state.recipes = clone(window.PRESET_RECIPES);
      state.plan = {};
      state.checked = {};
      saveRecipes();
      savePlan();
      saveChecked();
      renderRecipes();
      updatePlanBadge();
      showToast("初期レシピ20品に完全リセットしました");
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && /^https?:$/.test(window.location.protocol)) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }
  }

  function init() {
    loadStorage();
    bindEvents();
    renderRecipes();
    updatePlanBadge();
    renderTimer();
    registerServiceWorker();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
