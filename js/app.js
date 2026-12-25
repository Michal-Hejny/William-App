/**
 * WILLIAM – UI ŘADIČ, ÚLOŽIŠTĚ A GRAFY (MINIMALIST RESPONSIVE EDITION)
 * ====================================================================
 * Plně datově řízené UI napojené na `WilliamCatalog` a `WilliamEngine`:
 *   - Automatická podpora více kvalitních značek krmiv (aktivuje filtr při > 1 značce)
 *   - Dynamické vykreslování libovolného počtu doplňků stravy dle porce (snídaně / večeře / obě)
 *   - 100% zpětná kompatibilita se stávajícími daty v `localStorage` (`wk_*` klíče) i `?w=` odkazy
 */
(function () {
  'use strict';

  const Catalog = window.WilliamCatalog;
  const Engine = window.WilliamEngine;
  const VetKarta = window.WilliamVetKarta;

  const TABS = [
    { btnId: 'tab-btn-bowl', panelId: 'bowl-tab' },
    { btnId: 'tab-btn-weight', panelId: 'weight-tab' },
    { btnId: 'tab-btn-vet', panelId: 'vet-tab' }
  ];

  const DEFAULT_WEIGHINGS = [
    { id: 'init-1', date: '2026-11-05', weight: 2.00, note: 'Vážení u veterináře (začátek listopadu)' },
    { id: 'init-2', date: '2026-11-21', weight: 1.98, note: 'Domácí převážení' }
  ];

  const MIN_WEIGHT_KG = 0.40;
  const MAX_WEIGHT_KG = 15.00;

  const CHECK_ICON_SVG = `<svg class="check-box-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg>`;
  const UNCHECK_ICON_SVG = `<svg class="check-box-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/></svg>`;
  const REMOVE_ICON_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

  let storagePersistent = false;
  let toastTimer = null;
  let vetKartaReady = false;

  function getActiveDogProfile() {
    if (VetKarta && typeof VetKarta.getActiveProfile === 'function') {
      return VetKarta.getActiveProfile();
    }
    return {
      name: 'William I. Magic Heart von Diamond',
      breed: 'Jezevčík krátkosrstý trpasličí / králičí',
      birthDate: Engine.BIRTH_DATE_STR
    };
  }

  function getActiveBirthDate() {
    const profile = getActiveDogProfile();
    return (profile && profile.birthDate) ? profile.birthDate : Engine.BIRTH_DATE_STR;
  }

  let appState = {
    baseBrandFilter: 'all',
    topperBrandFilter: 'all',
    selectedBase: 'kibble_kureci',
    selectedTopper: 'none',
    topperMode: 'none', // 'none' | 'half' | 'full'
    mealType: 'bf',     // 'bf' (60 %) | 'dn' (40 %)
    bcsOffset: 0.0,     // -0.10 | 0.0 | +0.10
    boost15: false,     // false | true (+15 %)
    enabledSupplements: {},
    suppTiming: {},     // { [suppId]: 'bf' | 'dn' | 'both_equal' }
    suppDialogBrand: 'all',
    selectedPackSizeByBase: {}, // { [baseId]: packSizeG }
    openContainers: [], // [{ id, name, openedAtMs, shelfLifeHours }]
    weighings: DEFAULT_WEIGHINGS.map(w => ({ ...w })),
    suppChecks: {
      date: Engine.getTodayLocalDate(),
      byId: {}
    }
  };

  /* ==========================================================================
   * 1. SPRÁVA STAVU A ZPĚTNĚ KOMPATIBILNÍ LOCALSTORAGE
   * ========================================================================== */
  function isStoragePersistent() {
    try {
      const testKey = '__wk_persist_test__';
      localStorage.setItem(testKey, 'ok');
      const val = localStorage.getItem(testKey);
      localStorage.removeItem(testKey);
      return val === 'ok';
    } catch (_) {
      return false;
    }
  }

  function createFreshSuppChecks(dateStr) {
    const byId = {};
    Object.values(Catalog.SUPPLEMENTS_BY_ID).forEach(supp => {
      byId[supp.id] = false;
    });
    return { date: dateStr, byId };
  }

  function ensureTodaySuppChecks() {
    const today = Engine.getTodayLocalDate();
    if (!appState.suppChecks || appState.suppChecks.date !== today || typeof appState.suppChecks.byId !== 'object') {
      appState.suppChecks = createFreshSuppChecks(today);
      return;
    }
    Object.values(Catalog.SUPPLEMENTS_BY_ID).forEach(supp => {
      if (!Object.prototype.hasOwnProperty.call(appState.suppChecks.byId, supp.id)) {
        appState.suppChecks.byId[supp.id] = false;
      }
    });
  }

  function migrateStoredSuppChecks(rawObj) {
    const today = Engine.getTodayLocalDate();
    const fresh = createFreshSuppChecks(today);
    if (!rawObj || rawObj.date !== today) return fresh;

    const sourceById = (rawObj.byId && typeof rawObj.byId === 'object') ? rawObj.byId : {};
    Object.values(Catalog.SUPPLEMENTS_BY_ID).forEach(supp => {
      if (Object.prototype.hasOwnProperty.call(sourceById, supp.id)) {
        fresh.byId[supp.id] = Boolean(sourceById[supp.id]);
      } else if (supp.legacyCheckKey && Object.prototype.hasOwnProperty.call(rawObj, supp.legacyCheckKey)) {
        fresh.byId[supp.id] = Boolean(rawObj[supp.legacyCheckKey]);
      }
    });
    return fresh;
  }

  function serializeSuppChecksForStorage() {
    ensureTodaySuppChecks();
    const payload = {
      date: appState.suppChecks.date,
      byId: { ...appState.suppChecks.byId }
    };
    Object.values(Catalog.SUPPLEMENTS_BY_ID).forEach(supp => {
      if (supp.legacyCheckKey) {
        payload[supp.legacyCheckKey] = Boolean(appState.suppChecks.byId[supp.id]);
      }
    });
    return payload;
  }

  function sanitizeWeighingList(list) {
    if (!Array.isArray(list)) return [];
    const birthDate = getActiveBirthDate();
    return list
      .filter(w => w && typeof w.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.date) &&
        Engine.diffCalendarDays(birthDate, w.date) >= 0 &&
        typeof w.weight === 'number' && !Number.isNaN(w.weight) &&
        w.weight >= MIN_WEIGHT_KG && w.weight <= MAX_WEIGHT_KG)
      .map((w, i) => ({
        id: typeof w.id === 'string' && w.id ? w.id : `w-imp-${i}-${w.date}`,
        date: w.date,
        weight: parseFloat(w.weight.toFixed(2)),
        note: typeof w.note === 'string' ? w.note.slice(0, 140) : ''
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function loadStateFromLocalStorage() {
    storagePersistent = isStoragePersistent();
    ensureTodaySuppChecks();
    if (!storagePersistent) return;

    try {
      const storedBaseBrand = localStorage.getItem('wk_baseBrandFilter');
      if (storedBaseBrand && (storedBaseBrand === 'all' || Catalog.FOOD_BRANDS[storedBaseBrand])) {
        appState.baseBrandFilter = storedBaseBrand;
      }

      const storedTopperBrand = localStorage.getItem('wk_topperBrandFilter');
      if (storedTopperBrand && (storedTopperBrand === 'all' || Catalog.FOOD_BRANDS[storedTopperBrand])) {
        appState.topperBrandFilter = storedTopperBrand;
      }

      const storedBase = localStorage.getItem('wk_kibble');
      if (storedBase) appState.selectedBase = Catalog.resolveBaseFoodId(storedBase);

      const storedTopper = localStorage.getItem('wk_topper');
      if (storedTopper) appState.selectedTopper = Catalog.resolveTopperId(storedTopper);

      const storedMode = localStorage.getItem('wk_topperMode');
      if (storedMode === 'none' || storedMode === 'half' || storedMode === 'full') {
        appState.topperMode = storedMode;
      }
      if (appState.selectedTopper === 'none') {
        appState.topperMode = 'none';
      }

      const storedMeal = localStorage.getItem('wk_mealType');
      if (storedMeal === 'bf' || storedMeal === 'dn') {
        appState.mealType = storedMeal;
      }

      const storedBcs = localStorage.getItem('wk_bcsOffset');
      if (storedBcs !== null && !Number.isNaN(parseFloat(storedBcs))) {
        const parsedBcs = parseFloat(storedBcs);
        if ([-0.10, 0, 0.10].includes(parsedBcs)) appState.bcsOffset = parsedBcs;
      }

      const storedBoost = localStorage.getItem('wk_boost15');
      if (storedBoost !== null) appState.boost15 = (storedBoost === 'true');

      const storedEnabledSupps = localStorage.getItem('wk_enabledSupplements');
      if (storedEnabledSupps) {
        const parsedEnabled = JSON.parse(storedEnabledSupps);
        if (parsedEnabled && typeof parsedEnabled === 'object') {
          appState.enabledSupplements = parsedEnabled;
        }
      }

      const storedSuppTiming = localStorage.getItem('wk_suppTiming');
      if (storedSuppTiming) {
        const parsedTiming = JSON.parse(storedSuppTiming);
        if (parsedTiming && typeof parsedTiming === 'object') {
          appState.suppTiming = parsedTiming;
        }
      }

      const storedPackSizes = localStorage.getItem('wk_packSizes');
      if (storedPackSizes) {
        const parsedPacks = JSON.parse(storedPackSizes);
        if (parsedPacks && typeof parsedPacks === 'object') {
          appState.selectedPackSizeByBase = parsedPacks;
        }
      }

      const storedOpenContainers = localStorage.getItem('wk_openContainers');
      if (storedOpenContainers) {
        const parsedOpen = JSON.parse(storedOpenContainers);
        if (Array.isArray(parsedOpen)) {
          appState.openContainers = parsedOpen.filter(c => c && c.id && c.name && typeof c.openedAtMs === 'number');
        }
      }

      const storedWeighings = localStorage.getItem('wk_weighings');
      if (storedWeighings) {
        const sanitized = sanitizeWeighingList(JSON.parse(storedWeighings));
        if (sanitized.length > 0) {
          appState.weighings = sanitized;
        }
      }

      const storedSupp = localStorage.getItem('wk_suppChecks');
      if (storedSupp) {
        appState.suppChecks = migrateStoredSuppChecks(JSON.parse(storedSupp));
      }
    } catch (_) {
      storagePersistent = false;
    }
    ensureTodaySuppChecks();
  }

  function saveStateToLocalStorage() {
    if (!storagePersistent) return false;
    try {
      localStorage.setItem('wk_baseBrandFilter', appState.baseBrandFilter);
      localStorage.setItem('wk_topperBrandFilter', appState.topperBrandFilter);
      localStorage.setItem('wk_kibble', appState.selectedBase);
      localStorage.setItem('wk_topper', appState.selectedTopper);
      localStorage.setItem('wk_topperMode', appState.topperMode);
      localStorage.setItem('wk_mealType', appState.mealType);
      localStorage.setItem('wk_bcsOffset', String(appState.bcsOffset));
      localStorage.setItem('wk_boost15', String(appState.boost15));
      localStorage.setItem('wk_enabledSupplements', JSON.stringify(appState.enabledSupplements));
      localStorage.setItem('wk_suppTiming', JSON.stringify(appState.suppTiming));
      localStorage.setItem('wk_packSizes', JSON.stringify(appState.selectedPackSizeByBase));
      localStorage.setItem('wk_openContainers', JSON.stringify(appState.openContainers));
      localStorage.setItem('wk_weighings', JSON.stringify(appState.weighings));
      localStorage.setItem('wk_suppChecks', JSON.stringify(serializeSuppChecksForStorage()));
      return true;
    } catch (_) {
      storagePersistent = false;
      return false;
    }
  }

  /* ==========================================================================
   * 2. VYKRESLOVÁNÍ ZNAČEK, KRMIV A OCHUCOVADEL
   * ========================================================================== */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderBrandControls() {
    const activeBrands = Catalog.getActiveFoodBrands();
    const isMultiBrand = activeBrands.length > 1;

    const baseBadge = document.getElementById('base-brand-badge');
    const topperBadge = document.getElementById('topper-brand-badge');
    const baseFilterWrap = document.getElementById('base-brand-filter-wrap');
    const topperFilterWrap = document.getElementById('topper-brand-filter-wrap');

    if (!isMultiBrand && activeBrands.length === 1) {
      const singleBrand = activeBrands[0];
      baseBadge.textContent = singleBrand.name;
      topperBadge.textContent = singleBrand.name;
      baseBadge.style.display = 'inline-flex';
      topperBadge.style.display = 'inline-flex';
      baseFilterWrap.classList.remove('visible');
      topperFilterWrap.classList.remove('visible');
      return;
    }

    baseBadge.style.display = 'none';
    topperBadge.style.display = 'none';
    baseFilterWrap.classList.add('visible');
    topperFilterWrap.classList.add('visible');

    ['base-brand-select', 'topper-brand-select'].forEach((selectId, idx) => {
      const sel = document.getElementById(selectId);
      sel.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'Všechny ověřené značky';
      sel.appendChild(allOpt);

      activeBrands.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.id;
        opt.textContent = `${b.name} (${b.country})`;
        sel.appendChild(opt);
      });
      sel.value = idx === 0 ? appState.baseBrandFilter : appState.topperBrandFilter;
    });
  }

  function populateBaseFoodSelect() {
    const kibbleSelect = document.getElementById('kibble-select');
    kibbleSelect.innerHTML = '';
    const groups = Catalog.getBaseFoodGroups(appState.baseBrandFilter);

    let foundSelected = false;
    let firstOptionId = null;

    groups.forEach(grp => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = grp.groupLabel;
      grp.items.forEach(item => {
        if (!firstOptionId) firstOptionId = item.id;
        if (item.id === appState.selectedBase) foundSelected = true;
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.name;
        optgroup.appendChild(opt);
      });
      kibbleSelect.appendChild(optgroup);
    });

    if (!foundSelected && firstOptionId) {
      appState.selectedBase = firstOptionId;
    }
    kibbleSelect.value = appState.selectedBase;
  }

  function populateTopperSelect() {
    const topperSelect = document.getElementById('topper-select');
    topperSelect.innerHTML = '';
    const groups = Catalog.getTopperGroups(appState.topperBrandFilter);

    let foundSelected = false;

    groups.forEach(grp => {
      if (grp.groupKey === 'none') {
        grp.items.forEach(item => {
          if (item.id === appState.selectedTopper) foundSelected = true;
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.name;
          topperSelect.appendChild(opt);
        });
      } else {
        const optgroup = document.createElement('optgroup');
        optgroup.label = grp.groupLabel;
        grp.items.forEach(item => {
          if (item.id === appState.selectedTopper) foundSelected = true;
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.name;
          optgroup.appendChild(opt);
        });
        topperSelect.appendChild(optgroup);
      }
    });

    if (!foundSelected) {
      appState.selectedTopper = 'none';
      appState.topperMode = 'none';
    }
    topperSelect.value = appState.selectedTopper;
  }

  /* ==========================================================================
   * 3. DYNAMICKÉ VYKRESLOVÁNÍ DOPLŇKŮ, MIKRONUTRIENTŮ, ZÁSOB A 48H ČERSTVOSTI
   * ========================================================================== */
  function renderSupplementsUI(mealSupplements, isBreakfast) {
    ensureTodaySuppChecks();
    const cardEl = document.getElementById('supplements-meal-card');
    const titleEl = document.getElementById('supplements-card-title');
    const badgeEl = document.getElementById('supp-progress-badge');
    const rowsContainer = document.getElementById('supplements-rows-container');
    const footnoteEl = document.getElementById('supplements-footnote');
    const otherNoteEl = document.getElementById('supplements-other-meal-note');
    const otherNoteTextEl = document.getElementById('supplements-other-meal-text');

    const thisMealItems = mealSupplements.itemsForThisMeal;
    const otherMealItems = mealSupplements.itemsForOtherMeal;

    if (thisMealItems.length === 0) {
      cardEl.style.display = 'none';
      rowsContainer.innerHTML = '';
      if (otherMealItems.length > 0) {
        const brandNames = [...new Set(otherMealItems.map(s => Catalog.SUPPLEMENT_BRANDS[s.brandId]?.name).filter(Boolean))];
        const suppNames = otherMealItems.map(s => s.name).join(', ');
        const targetMealWord = isBreakfast ? 'k večeři' : 'ke snídani';
        otherNoteTextEl.textContent = `Doplňky ${brandNames.join(', ')} (${suppNames}) jsou nastaveny ${targetMealWord}.`;
      } else {
        otherNoteTextEl.textContent = 'K této porci nejsou zapnuty žádné doplňky stravy.';
      }
      otherNoteEl.style.display = 'flex';
      return;
    }

    otherNoteEl.style.display = 'none';
    cardEl.style.display = 'flex';
    const brandNames = [...new Set(thisMealItems.map(it => Catalog.SUPPLEMENT_BRANDS[it.supplement.brandId]?.name).filter(Boolean))];
    const mealWord = isBreakfast ? 'ke snídani' : 'k večeři';
    titleEl.textContent = `Doplňky ${mealWord}${brandNames.length ? ` · ${brandNames.join(', ')}` : ''}`;

    rowsContainer.innerHTML = '';
    let doneCount = 0;
    const footnotes = new Set();

    thisMealItems.forEach(item => {
      const supp = item.supplement;
      const isChecked = Boolean(appState.suppChecks.byId[supp.id]);
      if (isChecked) doneCount++;

      if (supp.dosing.ruleSummary) footnotes.add(supp.dosing.ruleSummary);

      const row = document.createElement('div');
      row.className = `supplement-row${isChecked ? ' checked' : ''}`;

      const info = document.createElement('div');
      info.className = 'supplement-info';

      const topLine = document.createElement('div');
      topLine.className = 'supplement-top-line';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'supplement-name-text';
      nameSpan.textContent = supp.roleLabel ? `${supp.name} · ${supp.roleLabel}` : supp.name;

      const doseLine = document.createElement('span');
      doseLine.className = 'supplement-dose-line';
      const doseSpan = document.createElement('span');
      doseSpan.className = 'supplement-dose-val';
      doseSpan.textContent = item.doseText;
      doseLine.appendChild(doseSpan);

      if (item.measureText) {
        const measureSpan = document.createElement('span');
        measureSpan.className = 'supplement-measure-tag';
        measureSpan.textContent = `(${item.measureText})`;
        doseLine.appendChild(measureSpan);
      }

      topLine.appendChild(nameSpan);
      topLine.appendChild(doseLine);

      const subLine = document.createElement('div');
      subLine.className = 'supplement-sub';
      const packDur = supp.packSizeUnits
        ? Engine.computePackDuration(item.dailyDose, supp.packSizeUnits)
        : null;
      const subParts = [
        supp.summaryText,
        packDur && packDur.days > 0 ? `balení ${supp.packSizeLabel} ≈ ${packDur.label}` : ''
      ].filter(Boolean);
      subLine.textContent = subParts.join(' · ');

      info.appendChild(topLine);
      info.appendChild(subLine);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `supp-check-btn${isChecked ? ' checked' : ''}`;
      btn.setAttribute('aria-pressed', String(isChecked));
      btn.setAttribute('aria-label', `${isChecked ? 'Zrušit označení' : 'Označit jako přidáno'}: ${supp.name} (${item.doseText})`);
      btn.innerHTML = `${isChecked ? CHECK_ICON_SVG : UNCHECK_ICON_SVG}<span>${isChecked ? 'Přidáno' : 'Přidat'}</span>`;
      btn.addEventListener('click', () => toggleSupplementCheck(supp.id));

      row.appendChild(info);
      row.appendChild(btn);
      rowsContainer.appendChild(row);
    });

    const totalCount = thisMealItems.length;
    const allDone = doneCount === totalCount;
    badgeEl.textContent = allDone ? 'Hotovo' : `${doneCount} / ${totalCount} přidáno`;
    badgeEl.className = `supplements-progress${allDone ? ' all-done' : ''}`;
    footnoteEl.textContent = Array.from(footnotes).slice(0, 2).join(' · ');
  }

  function renderMicronutrientsPanel(microEval) {
    const badgeEl = document.getElementById('micro-summary-badge');
    const alertsEl = document.getElementById('micro-alerts');
    const listEl = document.getElementById('micro-list');

    if (microEval.highCount > 0) {
      badgeEl.className = 'micro-summary-badge danger';
      badgeEl.textContent = `${microEval.highCount}× nad limitem`;
    } else if (microEval.lowCount > 0) {
      badgeEl.className = 'micro-summary-badge warn';
      badgeEl.textContent = `${microEval.okCount}/${microEval.rows.length} v normě`;
    } else {
      badgeEl.className = 'micro-summary-badge';
      badgeEl.textContent = `${microEval.rows.length}/${microEval.rows.length} v normě`;
    }

    alertsEl.innerHTML = microEval.alerts
      .map(a => `<div class="micro-alert-item">${escapeHtml(a.text)}</div>`)
      .join('');

    listEl.innerHTML = microEval.rows.map(r => {
      const valStr = r.per1000.toFixed(r.decimals).replace('.', ',');
      const minStr = r.min.toFixed(r.decimals).replace('.', ',');
      const maxStr = r.max !== null ? ` – max ${r.max.toFixed(r.decimals).replace('.', ',')}` : '+';
      const suppStr = r.suppPer1000 >= (r.decimals === 0 ? 1 : Math.pow(10, -r.decimals))
        ? `<span class="micro-val-supp">(+${r.suppPer1000.toFixed(r.decimals).replace('.', ',')} z doplňků)</span>`
        : '';

      let fillPct = Math.min(100, Math.max(4, Math.round((r.per1000 / Math.max(0.0001, r.min)) * 55)));
      if (r.status === 'high') fillPct = 100;
      const fillClass = r.status === 'low' ? ' low' : (r.status === 'high' ? ' high' : '');

      return `
        <div class="micro-row">
          <div class="micro-row-top">
            <span class="micro-name">${escapeHtml(r.label)}</span>
            <span class="micro-val">${valStr} ${r.unit}${suppStr}</span>
          </div>
          <div class="micro-bar-track">
            <div class="micro-bar-fill${fillClass}" style="width:${fillPct}%"></div>
          </div>
          <div class="micro-row-sub">
            <span>${escapeHtml(r.role)}</span>
            <span>min ${minStr}${maxStr} ${r.unit}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function formatPackWeightLabel(grams) {
    return grams >= 1000 ? `${(grams / 1000).toFixed(grams % 1000 === 0 ? 0 : 1).replace('.', ',')} kg` : `${grams} g`;
  }

  function formatCzechDeadline(ms) {
    const d = new Date(ms);
    const days = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${days[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}. v ${hh}:${mm}`;
  }

  function renderPantryPanel(mainObj, dailyMainG, topperObj) {
    const rateEl = document.getElementById('pantry-daily-rate');
    const durationEl = document.getElementById('pack-duration-text');
    const pillsEl = document.getElementById('pack-size-pills');
    const freshListEl = document.getElementById('freshness-list');
    const openBtn = document.getElementById('btn-open-fresh-now');

    rateEl.textContent = `${Math.round(dailyMainG)} g / den`;

    const packSizes = (mainObj.packSizesG && mainObj.packSizesG.length > 0)
      ? mainObj.packSizesG
      : [2000, 5000];
    let selectedPack = appState.selectedPackSizeByBase[mainObj.id];
    if (!packSizes.includes(selectedPack)) {
      selectedPack = packSizes[0];
    }

    const dur = Engine.computePackDuration(dailyMainG, selectedPack);
    durationEl.textContent = `${formatPackWeightLabel(selectedPack)} → ${dur.label}`;

    pillsEl.innerHTML = '';
    packSizes.forEach(sizeG => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pack-pill${sizeG === selectedPack ? ' active' : ''}`;
      btn.setAttribute('aria-pressed', String(sizeG === selectedPack));
      btn.textContent = formatPackWeightLabel(sizeG);
      btn.addEventListener('click', () => {
        appState.selectedPackSizeByBase[mainObj.id] = sizeG;
        saveStateToLocalStorage();
        updateUI();
      });
      pillsEl.appendChild(btn);
    });

    // Tlačítko pro 48h časovač otevřeného vlhkého/vařeného krmiva
    const targetWet = (topperObj && topperObj.category !== 'none' && topperObj.openShelfLifeHours)
      ? topperObj
      : (mainObj.openShelfLifeHours ? mainObj : null);
    openBtn.textContent = targetWet ? `Otevřeno teď (${targetWet.name.split('–')[0].trim().slice(0, 18)})` : 'Otevřeno teď';

    // Seznam otevřených balení (48 h)
    freshListEl.innerHTML = '';
    if (!appState.openContainers || appState.openContainers.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'freshness-empty';
      empty.textContent = 'Žádné rozdělané mokré krmivo. Kliknutím na „Otevřeno teď“ spustíte 48h odpočet čerstvosti (bez konzervantů).';
      freshListEl.appendChild(empty);
      return;
    }

    const nowMs = Date.now();
    appState.openContainers.forEach(entry => {
      const shelfH = entry.shelfLifeHours || 48;
      const deadlineMs = entry.openedAtMs + shelfH * 3600000;
      const remMs = deadlineMs - nowMs;
      const remHours = Math.floor(remMs / 3600000);
      const remMins = Math.max(0, Math.floor((remMs % 3600000) / 60000));

      let stateClass = '';
      let metaText = '';
      if (remMs <= 0) {
        stateClass = ' expired';
        metaText = `Překročeno 48 h (limit byl ${formatCzechDeadline(deadlineMs)})`;
      } else if (remHours < 6) {
        stateClass = ' warn';
        metaText = `Zbývá ${remHours} h ${remMins} min · spotřebovat do ${formatCzechDeadline(deadlineMs)}`;
      } else {
        metaText = `Zbývá ${remHours} h · spotřebovat do ${formatCzechDeadline(deadlineMs)}`;
      }

      const row = document.createElement('div');
      row.className = `freshness-item${stateClass}`;

      const info = document.createElement('div');
      info.className = 'freshness-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'freshness-name';
      nameEl.textContent = entry.name;
      const metaEl = document.createElement('div');
      metaEl.className = 'freshness-meta';
      metaEl.textContent = metaText;
      info.appendChild(nameEl);
      info.appendChild(metaEl);

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn-secondary';
      clearBtn.textContent = 'Spotřebováno';
      clearBtn.addEventListener('click', () => {
        appState.openContainers = appState.openContainers.filter(c => c.id !== entry.id);
        saveStateToLocalStorage();
        updateUI();
        showToast('Otevřené krmivo odebráno ze seznamu.');
      });

      row.appendChild(info);
      row.appendChild(clearBtn);
      freshListEl.appendChild(row);
    });
  }

  function renderSupplementSettingsDialog() {
    const listEl = document.getElementById('supp-settings-list');
    const countEl = document.getElementById('supp-dialog-count');
    const todayStr = Engine.getTodayLocalDate();
    const ageWeeks = Engine.getAgeInWeeks(todayStr);
    const weightKg = Engine.getProjectedWeight(todayStr, appState.weighings);

    ['all', 'canislab', 'yoggies'].forEach(brand => {
      const btn = document.getElementById(`btn-supp-brand-${brand}`);
      if (btn) {
        btn.classList.toggle('active', appState.suppDialogBrand === brand);
        btn.setAttribute('aria-pressed', String(appState.suppDialogBrand === brand));
      }
    });

    const allSupps = Object.values(Catalog.SUPPLEMENTS_BY_ID);
    const activeCount = Catalog.getActiveSupplements(appState.enabledSupplements).length;
    countEl.textContent = `Aktivní: ${activeCount} ${activeCount === 1 ? 'doplněk' : (activeCount >= 2 && activeCount <= 4 ? 'doplňky' : 'doplňků')}`;

    const filtered = allSupps.filter(s => appState.suppDialogBrand === 'all' || s.brandId === appState.suppDialogBrand);
    listEl.innerHTML = '';

    filtered.forEach(supp => {
      const isEnabled = Object.prototype.hasOwnProperty.call(appState.enabledSupplements, supp.id)
        ? Boolean(appState.enabledSupplements[supp.id])
        : supp.enabledByDefault;
      const brand = Catalog.SUPPLEMENT_BRANDS[supp.brandId];
      const tooYoung = supp.minAgeWeeks && ageWeeks < supp.minAgeWeeks;
      const dailyDose = Engine.computeSupplementDailyDose(supp, weightKg);
      const doseStr = Engine.formatDoseCzech(dailyDose, supp.dosing.unit, supp.dosing.decimals);
      const packDur = supp.packSizeUnits ? Engine.computePackDuration(dailyDose, supp.packSizeUnits) : null;
      const effectiveTiming = appState.suppTiming[supp.id] || supp.mealTiming;

      const card = document.createElement('div');
      card.className = `supp-setting-item${isEnabled ? ' active' : ''}`;

      const top = document.createElement('div');
      top.className = 'supp-setting-top';

      const label = document.createElement('label');
      label.className = 'supp-setting-check';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isEnabled;
      checkbox.addEventListener('change', () => {
        appState.enabledSupplements[supp.id] = checkbox.checked;
        saveStateToLocalStorage();
        updateUI();
        renderSupplementSettingsDialog();
      });

      const textWrap = document.createElement('span');
      const titleSpan = document.createElement('span');
      titleSpan.className = 'supp-setting-title';
      titleSpan.textContent = `${brand ? brand.name + ' · ' : ''}${supp.name}`;
      const metaSpan = document.createElement('span');
      metaSpan.className = 'supp-setting-meta';
      metaSpan.textContent = `${supp.roleLabel} · ${supp.summaryText}`;
      textWrap.appendChild(titleSpan);
      textWrap.appendChild(metaSpan);

      label.appendChild(checkbox);
      label.appendChild(textWrap);
      top.appendChild(label);

      if (tooYoung) {
        const ageTag = document.createElement('span');
        ageTag.className = 'supp-age-tag';
        ageTag.textContent = `Od ${Math.round(supp.minAgeWeeks / 4.33)} měs.`;
        top.appendChild(ageTag);
      }

      card.appendChild(top);

      if (isEnabled) {
        const controls = document.createElement('div');
        controls.className = 'supp-setting-controls';

        const doseInfo = document.createElement('span');
        doseInfo.className = 'dialog-sub';
        doseInfo.textContent = `Dávka dnes: ${doseStr}${packDur && packDur.days > 0 ? ` · balení ${supp.packSizeLabel} ≈ ${packDur.label}` : ''}`;

        const timingSel = document.createElement('select');
        timingSel.className = 'supp-timing-select';
        timingSel.setAttribute('aria-label', `Časování pro ${supp.name}`);
        [
          { value: 'bf', label: 'Ke snídani' },
          { value: 'dn', label: 'K večeři' },
          { value: 'both_equal', label: 'Rozdělit 50 / 50' }
        ].forEach(optDef => {
          const opt = document.createElement('option');
          opt.value = optDef.value;
          opt.textContent = optDef.label;
          timingSel.appendChild(opt);
        });
        timingSel.value = effectiveTiming;
        timingSel.addEventListener('change', () => {
          appState.suppTiming[supp.id] = timingSel.value;
          saveStateToLocalStorage();
          updateUI();
        });

        controls.appendChild(doseInfo);
        controls.appendChild(timingSel);
        card.appendChild(controls);
      }

      listEl.appendChild(card);
    });
  }

  function renderCookedDeficiencyCard(mainFood, evalInfo) {
    const box = document.getElementById('cooked-deficiency-box');
    if (!mainFood || !mainFood.isCooked) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    const { norms, caPer1000, pPer1000, ratioFormatted, vitD3Per1000, vitD3DeficitPct, suppVitD3Iu, mineralIssues, isCritical } = evalInfo;

    let html = `<div class="deficiency-title">Nutriční hodnocení vařené porce pro štěně (FEDIAF 2025)</div>`;

    if (mainFood.highFat) {
      html += `
        <div class="deficiency-section deficiency-section-highlight">
          <strong>Upozornění k receptuře – ${escapeHtml(mainFood.name)}</strong>
          <ul class="deficiency-list">
            <li>Nízký obsah vápníku i fosforu (<strong>0,18 % Ca a 0,18 % P</strong>, poměr <strong>Ca:P 1,00 : 1</strong>).</li>
            <li>Vysoký podíl tuku (<strong>${String(mainFood.fatPct).replace('.', ',')} %</strong>) – nevhodné jako každodenní základ u štěněte jezevčíka.</li>
          </ul>
        </div>
      `;
    }

    html += `
      <div class="deficiency-section">
        <strong>Vápník a fosfor (Ca ${caPer1000.toFixed(2).replace('.', ',')} g · P ${pPer1000.toFixed(2).replace('.', ',')} g / 1000 kcal · Ca:P ${ratioFormatted.replace('.', ',')} : 1)</strong>
    `;
    if (mineralIssues.length === 0) {
      html += `<span>Vápník, fosfor i poměr Ca:P této porce odpovídají normě ${escapeHtml(norms.shortStageLabel)}.</span>`;
    } else {
      html += `<ul class="deficiency-list">${mineralIssues.map(m => `<li>${escapeHtml(m)}</li>`).join('')}</ul>`;
    }
    html += `</div>`;

    const suppD3Note = suppVitD3Iu > 0
      ? ` (včetně ranního doplňku +${suppVitD3Iu.toFixed(1).replace('.', ',')} IU)`
      : '';

    html += `
      <div class="deficiency-section">
        <strong>Vitamín D3, stopové prvky a probiotika na 1000 kcal</strong>
        <ul class="deficiency-list">
          <li>Deklarovaných ${mainFood.vitD3IuPerKg || 175} IU vit. D3/kg odpovídá v této porci <strong>${Math.round(vitD3Per1000)} IU vit. D3 / 1000 kcal</strong>${suppD3Note} oproti štěněcímu minimu FEDIAF <strong>138 IU / 1000 kcal</strong>${vitD3DeficitPct > 0 ? ` (−${vitD3DeficitPct} %)` : ''}.</li>
          <li>Stopové prvky (<strong>zinek, železo, měď, jód, selen</strong>) pokrývají na 1000 kcal přibližně 30–45 % normy pro růst štěněte a chybí <strong>živá probiotika</strong> z granulí MINI.</li>
        </ul>
      </div>
      <div class="deficiency-rec">
        Doporučení: Vařenou stravu střídejte s kompletními granulemi Yoggies MINI (např. 1 porce vařená, 1 porce granule).
      </div>
    `;

    box.className = `deficiency-card${isCritical ? ' critical' : ''}`;
    box.innerHTML = html;
    box.style.display = 'flex';
  }

  /* ==========================================================================
   * 4. HLAVNÍ PŘEPOČET A AKTUALIZACE UI
   * ========================================================================== */
  function setChoiceButtonState(btn, isActive) {
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  }

  function updateUI(skipVetRender = false) {
    const profile = getActiveDogProfile();
    const birthDate = profile.birthDate || Engine.BIRTH_DATE_STR;
    const todayStr = Engine.getTodayLocalDate();
    const ageWeeks = Engine.getAgeInWeeks(todayStr, birthDate);
    const projectedKg = Engine.getProjectedWeight(todayStr, appState.weighings, birthDate);
    const dailyKcal = Engine.calculateDailyKcalTarget(
      todayStr,
      appState.weighings,
      appState.bcsOffset,
      appState.boost15,
      birthDate
    );
    const isBreakfast = appState.mealType === 'bf';
    const mealShare = isBreakfast ? 0.60 : 0.40;
    const mealTargetKcal = dailyKcal * mealShare;

    // 1. Hlavička (dynamicky napojená na aktivní profil psa)
    const headerNameEl = document.getElementById('dog-header-name');
    const headerMetaEl = document.getElementById('dog-header-meta');
    if (headerNameEl) headerNameEl.textContent = profile.name;
    if (headerMetaEl) {
      const birthFormatted = VetKarta?.formatDateCzech ? VetKarta.formatDateCzech(birthDate) : birthDate;
      headerMetaEl.textContent = [profile.breed, `nar. ${birthFormatted}`].filter(Boolean).join(' · ');
    }
    document.getElementById('status-age').textContent = Engine.formatAgeCzech(todayStr, birthDate);
    document.getElementById('status-weight').textContent = `${projectedKg.toFixed(2).replace('.', ',')} kg`;
    document.getElementById('status-kcal').textContent = `${Math.round(dailyKcal)} kcal`;

    // 2. Přepínače porce a +15 %
    setChoiceButtonState(document.getElementById('btn-meal-bf'), isBreakfast);
    setChoiceButtonState(document.getElementById('btn-meal-dn'), !isBreakfast);

    const boostBtn = document.getElementById('btn-boost-15');
    boostBtn.classList.toggle('active', appState.boost15);
    boostBtn.setAttribute('aria-pressed', String(appState.boost15));
    document.getElementById('boost-pill-label').textContent = appState.boost15 ? '+15 % aktivní' : 'Vypnuto';

    // 3. Doplňky stravy pro vybranou porci
    const activeSupps = Catalog.getActiveSupplements(appState.enabledSupplements);
    const mealSupplements = Engine.computeMealSupplements(
      activeSupps,
      projectedKg,
      ageWeeks,
      appState.mealType,
      mealShare,
      appState.suppTiming
    );

    // 4. Bezpečná gramáž ochucovadla a hlavního krmiva
    const mainObj = Catalog.BASE_FOODS_BY_ID[Catalog.resolveBaseFoodId(appState.selectedBase)];
    const topperObj = Catalog.TOPPERS_BY_ID[Catalog.resolveTopperId(appState.selectedTopper)];

    const safety = Engine.computeMaxSafeTopperGrams(
      mainObj,
      topperObj,
      mealTargetKcal,
      projectedKg,
      ageWeeks,
      mealShare,
      mealSupplements.totals
    );

    const maxSafeG = safety.maxSafeGrams;
    const halfSafeG = Math.round(maxSafeG * 0.5);
    const isNoneTopper = topperObj.category === 'none';

    if (!isNoneTopper && maxSafeG === 0 && appState.topperMode !== 'none') {
      appState.topperMode = 'none';
    }

    const btnTopperNone = document.getElementById('btn-topper-none');
    const btnTopperHalf = document.getElementById('btn-topper-half');
    const btnTopperFull = document.getElementById('btn-topper-full');

    setChoiceButtonState(btnTopperNone, appState.topperMode === 'none');
    setChoiceButtonState(btnTopperHalf, appState.topperMode === 'half');
    setChoiceButtonState(btnTopperFull, appState.topperMode === 'full');

    btnTopperHalf.disabled = isNoneTopper || maxSafeG === 0;
    btnTopperFull.disabled = isNoneTopper || maxSafeG === 0;

    document.getElementById('label-topper-half').textContent = isNoneTopper ? '-- g' : `${halfSafeG} g`;
    document.getElementById('label-topper-full').textContent = isNoneTopper ? '-- g' : `${maxSafeG} g`;

    let actualTopperG = 0;
    if (appState.topperMode === 'half') actualTopperG = halfSafeG;
    if (appState.topperMode === 'full') actualTopperG = maxSafeG;

    const foodTargetKcal = Math.max(0, mealTargetKcal - mealSupplements.totals.kcal);
    const topperKcal = (actualTopperG / 100.0) * topperObj.kcal;
    const remKcal = Math.max(0, foodTargetKcal - topperKcal);
    const rawMainG = (remKcal / mainObj.kcal) * 100.0;
    const roundedMainG = Math.round(rawMainG);

    // 5. Nutriční vyhodnocení misky + celodenní bilance mikronutrientů (FEDIAF 2025)
    const evalInfo = Engine.evaluateServedBowl(
      mainObj,
      rawMainG,
      topperObj,
      actualTopperG,
      mealSupplements.totals,
      ageWeeks
    );

    const dailyMainG = rawMainG / mealShare;
    const dailyTopperG = actualTopperG / mealShare;
    const microEval = Engine.evaluateDailyMicronutrients(
      mainObj,
      dailyMainG,
      topperObj,
      dailyTopperG,
      activeSupps,
      projectedKg,
      ageWeeks
    );

    // 6. Výpis výsledku
    const baseMealLabel = isBreakfast ? 'Snídaně · 60 %' : 'Večeře · 40 %';
    document.getElementById('readout-meal-label').textContent = appState.boost15
      ? `${baseMealLabel} · +15 %`
      : baseMealLabel;

    document.getElementById('readout-kibble-name').textContent = mainObj.name;
    document.getElementById('readout-kibble-g').textContent = String(roundedMainG);
    document.getElementById('readout-kibble-exact').textContent = `${rawMainG.toFixed(1).replace('.', ',')} g · ${Math.round(remKcal)} kcal`;

    document.getElementById('readout-topper-name').textContent = isNoneTopper ? 'Ochucovadlo' : topperObj.name;
    document.getElementById('readout-topper-g').textContent = String(actualTopperG);
    if (isNoneTopper || actualTopperG === 0) {
      document.getElementById('readout-topper-exact').textContent = 'bez ochucovadla';
    } else if (topperObj.category === 'omacka') {
      document.getElementById('readout-topper-exact').textContent = `${actualTopperG} g (≈ ${actualTopperG} ml) · ${Math.round(topperKcal)} kcal`;
    } else {
      document.getElementById('readout-topper-exact').textContent = `${actualTopperG} g · ${Math.round(topperKcal)} kcal`;
    }

    // 7. Doplňky stravy, mikronutrienty a zásoby / 48h čerstvost
    renderSupplementsUI(mealSupplements, isBreakfast);
    renderMicronutrientsPanel(microEval);
    renderPantryPanel(mainObj, dailyMainG, topperObj);

    // 8. Stavový řádek a případná analýza vařené stravy
    const badgeEl = document.getElementById('reassurance-badge');
    const badgeTextEl = document.getElementById('reassurance-text');
    const ratioDisplay = evalInfo.ratioFormatted.replace('.', ',');
    const stageText = evalInfo.norms.shortStageLabel;

    renderCookedDeficiencyCard(mainObj, evalInfo);

    if (microEval.highCount > 0) {
      badgeEl.className = 'status-banner danger';
      badgeTextEl.textContent = `Pozor na předávkování mikronutrienty (${microEval.highCount}× nad limitem FEDIAF) · Ca:P ${ratioDisplay} : 1`;
    } else if (mainObj.isCooked) {
      if (evalInfo.severity === 'danger') {
        badgeEl.className = 'status-banner danger';
        badgeTextEl.textContent = `Nevyvážené pro trvalý růst štěněte · Ca:P ${ratioDisplay} : 1 (${stageText})`;
      } else {
        badgeEl.className = 'status-banner warn';
        badgeTextEl.textContent = `Vařená strava ke střídání s granulemi · Ca:P ${ratioDisplay} : 1`;
      }
    } else if (evalInfo.severity === 'danger') {
      badgeEl.className = 'status-banner danger';
      badgeTextEl.textContent = `Mimo minerální normu štěněte · Ca:P ${ratioDisplay} : 1 (${stageText})`;
    } else {
      badgeEl.className = 'status-banner';
      badgeTextEl.textContent = `V normě pro kosti a páteř · Ca:P ${ratioDisplay} : 1 (${stageText})`;
    }

    const minAgeReq = Math.max(
      mainObj.minRecommendedAgeWeeks || 8,
      actualTopperG > 0 ? (topperObj.minRecommendedAgeWeeks || 8) : 8
    );
    document.getElementById('varna-warning').style.display = (ageWeeks < minAgeReq) ? 'flex' : 'none';

    // 9. Záložka 2: Kalibrace BCS, upozornění, historie a SVG graf
    setChoiceButtonState(document.getElementById('btn-bcs-slim'), appState.bcsOffset === 0.10);
    setChoiceButtonState(document.getElementById('btn-bcs-ideal'), appState.bcsOffset === 0);
    setChoiceButtonState(document.getElementById('btn-bcs-heavy'), appState.bcsOffset === -0.10);

    const { stagnated } = Engine.analyzeGrowthTrend(appState.weighings, birthDate);
    document.getElementById('stagnation-alert').style.display = stagnated ? 'flex' : 'none';

    const waltham = Engine.checkWalthamRapidGain(appState.weighings, birthDate);
    const walthamBox = document.getElementById('waltham-alert');
    if (waltham.warning) {
      walthamBox.style.display = 'flex';
      document.getElementById('waltham-pct').textContent = String(waltham.pctIncrease);
    } else {
      walthamBox.style.display = 'none';
    }

    renderHistoryList();
    renderGrowthChart(appState.weighings);

    // Překreslit VetKarta profil & tiskovou kartu (aktuální váha, věk)
    if (!skipVetRender && vetKartaReady && VetKarta && typeof VetKarta.renderAll === 'function') {
      VetKarta.renderAll();
    }
  }

  /* ==========================================================================
   * 5. OVLÁDÁNÍ ZÁLOŽEK, VÁŽENÍ, GRAFU A SDÍLENÍ
   * ========================================================================== */
  function switchTab(tabId, moveFocus = false) {
    let activeBtn = null;
    TABS.forEach(({ btnId, panelId }) => {
      const isSelected = panelId === tabId;
      const btn = document.getElementById(btnId);
      const panel = document.getElementById(panelId);
      if (btn) {
        btn.classList.toggle('active', isSelected);
        btn.setAttribute('aria-selected', String(isSelected));
        btn.tabIndex = isSelected ? 0 : -1;
        if (isSelected) activeBtn = btn;
      }
      if (panel) {
        panel.classList.toggle('active', isSelected);
        panel.hidden = !isSelected;
      }
    });

    if (activeBtn) {
      if (typeof activeBtn.scrollIntoView === 'function') {
        activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (moveFocus) {
        activeBtn.focus();
      }
    }
  }

  function toggleSupplementCheck(suppId) {
    ensureTodaySuppChecks();
    appState.suppChecks.byId[suppId] = !appState.suppChecks.byId[suppId];
    saveStateToLocalStorage();
    updateUI();
  }

  function upsertWeighingData(dateInput, weightInput, noteInput) {
    const birthDate = getActiveBirthDate();
    if (!dateInput || !/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
      return { ok: false, reason: 'Vyberte platné datum vážení.' };
    }
    if (Engine.diffCalendarDays(birthDate, dateInput) < 0) {
      const formattedBirth = VetKarta?.formatDateCzech ? VetKarta.formatDateCzech(birthDate) : birthDate;
      return { ok: false, reason: `Datum vážení nemůže být před narozením (${formattedBirth}).` };
    }
    const todayStr = Engine.getTodayLocalDate();
    if (Engine.diffCalendarDays(todayStr, dateInput) > 1) {
      return { ok: false, reason: 'Nelze zadat vážení do budoucnosti.' };
    }
    if (Number.isNaN(weightInput) || weightInput < MIN_WEIGHT_KG || weightInput > MAX_WEIGHT_KG) {
      return { ok: false, reason: 'Zadejte hmotnost v rozmezí 0,40 až 15,00 kg.' };
    }

    const newRecord = {
      id: 'w-' + Date.now(),
      date: dateInput,
      weight: parseFloat(weightInput.toFixed(2)),
      note: (noteInput || '').trim().slice(0, 140) || `Vážení (${Math.round(Engine.getAgeInWeeks(dateInput, birthDate))}. týden)`
    };

    const existingIndex = appState.weighings.findIndex(w => w.date === dateInput);
    if (existingIndex >= 0) {
      appState.weighings[existingIndex] = newRecord;
    } else {
      appState.weighings.push(newRecord);
    }

    appState.weighings.sort((a, b) => a.date.localeCompare(b.date));
    const saved = saveStateToLocalStorage();
    updateUI();
    return { ok: true, saved };
  }

  function addWeighingRecord(event) {
    if (event) event.preventDefault();
    const dateInput = document.getElementById('input-weigh-date').value;
    const rawWeightStr = document.getElementById('input-weigh-kg').value.replace(',', '.');
    const weightInput = parseFloat(rawWeightStr);
    const noteInput = document.getElementById('input-weigh-note').value.trim();

    const result = upsertWeighingData(dateInput, weightInput, noteInput);
    if (!result.ok) {
      showToast(result.reason);
      return;
    }

    document.getElementById('input-weigh-kg').value = '';
    document.getElementById('input-weigh-note').value = '';
    showToast(result.saved ? 'Vážení uloženo.' : 'Vážení uloženo pouze pro tuto relaci.');
  }

  function deleteWeighingRecord(id) {
    if (appState.weighings.length <= 1) {
      showToast('Poslední záznam vážení nelze odstranit.');
      return;
    }
    appState.weighings = appState.weighings.filter(w => w.id !== id);
    saveStateToLocalStorage();
    updateUI();
    showToast('Záznam odstraněn.');
  }

  function renderHistoryList() {
    const birthDate = getActiveBirthDate();
    const listEl = document.getElementById('history-list');
    listEl.innerHTML = '';
    const sorted = [...appState.weighings].sort((a, b) => b.date.localeCompare(a.date));

    sorted.forEach(w => {
      const item = document.createElement('div');
      item.className = 'history-item';

      const info = document.createElement('div');
      info.className = 'history-info';

      const dateEl = document.createElement('div');
      dateEl.className = 'history-date';
      dateEl.textContent = `${w.date} · ${Engine.formatAgeCzech(w.date, birthDate)}`;

      const noteDiv = document.createElement('div');
      noteDiv.className = 'history-note';
      noteDiv.textContent = w.note || 'Bez poznámky';

      info.appendChild(dateEl);
      info.appendChild(noteDiv);

      const rightWrap = document.createElement('div');
      rightWrap.className = 'history-right';

      const weightEl = document.createElement('div');
      weightEl.className = 'history-weight';
      weightEl.textContent = `${w.weight.toFixed(2).replace('.', ',')} kg`;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'delete-btn';
      delBtn.innerHTML = REMOVE_ICON_SVG;
      delBtn.setAttribute('aria-label', `Odstranit vážení ${w.weight.toFixed(2)} kg ze dne ${w.date}`);
      delBtn.addEventListener('click', () => deleteWeighingRecord(w.id));

      rightWrap.appendChild(weightEl);
      rightWrap.appendChild(delBtn);

      item.appendChild(info);
      item.appendChild(rightWrap);
      listEl.appendChild(item);
    });
  }

  function renderGrowthChart(weighings) {
    const birthDate = getActiveBirthDate();
    const svg = document.getElementById('growth-svg');
    const adultKg = Engine.estimateAdultWeight(weighings, birthDate);
    document.getElementById('chart-adult-kg').textContent = `~${adultKg.toFixed(2).replace('.', ',')} kg`;

    const svgWidth = 380;
    const svgHeight = 210;
    const padding = { top: 18, right: 18, bottom: 28, left: 38 };
    const chartW = svgWidth - padding.left - padding.right;
    const chartH = svgHeight - padding.top - padding.bottom;

    const minW = 8;
    const maxW = 52;
    const minKg = 0.5;
    const maxObserved = weighings.reduce((mx, w) => Math.max(mx, w.weight), 0);
    const maxKg = Math.max(5.5, Math.ceil(Math.max(adultKg, maxObserved) + 0.5));

    function getX(w) {
      return padding.left + ((w - minW) / (maxW - minW)) * chartW;
    }
    function getY(kg) {
      const clampedKg = Math.min(maxKg, Math.max(minKg, kg));
      return padding.top + chartH - ((clampedKg - minKg) / (maxKg - minKg)) * chartH;
    }

    let svgInner = `<title>Růstová křivka od 8. do 52. týdne věku s odhadem dospělé váhy ${adultKg.toFixed(2)} kg</title>`;

    const ySteps = 4;
    for (let i = 0; i <= ySteps; i++) {
      const kgVal = minKg + (i / ySteps) * (maxKg - minKg);
      const y = getY(kgVal);
      svgInner += `<line x1="${padding.left}" y1="${y}" x2="${svgWidth - padding.right}" y2="${y}" stroke="var(--border)" stroke-width="1"/>`;
      svgInner += `<text x="${padding.left - 8}" y="${y + 3.5}" font-size="9.5" fill="var(--ink-muted)" text-anchor="end">${kgVal.toFixed(1).replace('.', ',')}</text>`;
    }

    const xWeeks = [8, 16, 26, 36, 52];
    xWeeks.forEach(w => {
      const x = getX(w);
      svgInner += `<text x="${x}" y="${svgHeight - 8}" font-size="9.5" fill="var(--ink-muted)" text-anchor="middle">${w}. týden</text>`;
    });

    // Projekční křivka FEDIAF 2025
    let curvePath = '';
    for (let w = minW; w <= maxW; w += 0.5) {
      const projKg = Engine.getProjectedWeightAtWeeks(w, weighings, birthDate);
      const x = getX(w);
      const y = getY(projKg);
      curvePath += (w === minW ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : ` L ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    svgInner += `<path d="${curvePath}" fill="none" stroke="var(--chart-proj)" stroke-width="2" stroke-dasharray="4,3"/>`;

    // Naměřená vážení
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    let measuredPath = '';
    let hasMoved = false;
    sorted.forEach(wObj => {
      const wAge = Engine.getAgeInWeeks(wObj.date, birthDate);
      if (wAge >= minW && wAge <= maxW) {
        const x = getX(wAge);
        const y = getY(wObj.weight);
        measuredPath += (!hasMoved ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : ` L ${x.toFixed(2)} ${y.toFixed(2)}`);
        hasMoved = true;
      }
    });
    if (measuredPath) {
      svgInner += `<path d="${measuredPath}" fill="none" stroke="var(--ink)" stroke-width="1.75"/>`;
    }

    sorted.forEach(wObj => {
      const wAge = Engine.getAgeInWeeks(wObj.date, birthDate);
      if (wAge >= minW && wAge <= maxW) {
        const x = getX(wAge);
        const y = getY(wObj.weight);
        svgInner += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.5" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.5"/>`;
      }
    });

    // Dnešní bod
    const todayStr = Engine.getTodayLocalDate();
    const todayAge = Engine.getAgeInWeeks(todayStr, birthDate);
    if (todayAge >= minW && todayAge <= maxW) {
      const todayKg = Engine.getProjectedWeight(todayStr, weighings, birthDate);
      const xToday = getX(todayAge);
      const yToday = getY(todayKg);
      svgInner += `<line x1="${xToday.toFixed(2)}" y1="${padding.top}" x2="${xToday.toFixed(2)}" y2="${padding.top + chartH}" stroke="var(--ink-faint)" stroke-width="1" stroke-dasharray="2,2"/>`;
      svgInner += `<circle cx="${xToday.toFixed(2)}" cy="${yToday.toFixed(2)}" r="5" fill="var(--chart-today)" stroke="var(--surface)" stroke-width="2"/>`;
    }

    svg.innerHTML = svgInner;
  }

  function encodePartnerPayload(payload) {
    const jsonStr = JSON.stringify(payload);
    return btoa(encodeURIComponent(jsonStr));
  }

  function decodePartnerPayload(encoded) {
    const jsonStr = decodeURIComponent(atob(encoded));
    return JSON.parse(jsonStr);
  }

  async function shareWeighingsWithPartner() {
    try {
      const payload = {
        w: appState.weighings,
        b: appState.bcsOffset
      };
      const encoded = encodePartnerPayload(payload);
      const url = `${window.location.origin}${window.location.pathname}?w=${encodeURIComponent(encoded)}`;

      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const dummy = document.createElement('input');
        dummy.value = url;
        dummy.setAttribute('readonly', '');
        dummy.style.position = 'fixed';
        dummy.style.opacity = '0';
        document.body.appendChild(dummy);
        dummy.select();
        document.execCommand('copy');
        document.body.removeChild(dummy);
      }

      showToast('Synchronizační odkaz zkopírován do schránky.');
    } catch (_) {
      showToast('Nepodařilo se zkopírovat odkaz.');
    }
  }

  function checkPartnerUrlImport() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const wParam = urlParams.get('w');
      if (!wParam) return;

      const parsed = decodePartnerPayload(wParam);
      if (parsed && Array.isArray(parsed.w)) {
        const sanitized = sanitizeWeighingList(parsed.w);
        if (sanitized.length > 0) {
          appState.weighings = sanitized;
          if ([-0.10, 0, 0.10].includes(parsed.b)) {
            appState.bcsOffset = parsed.b;
          }
          saveStateToLocalStorage();
          showToast('Historie vážení byla synchronizována z odkazu.');
          const cleanUrl = `${window.location.origin}${window.location.pathname}`;
          window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
        }
      }
    } catch (e) {
      console.warn('Nelze načíst data z URL parametru ?w=', e);
    }
  }

  function showToast(msg) {
    const toast = document.getElementById('toast-msg');
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }

  /* ==========================================================================
   * 6. PŘEPÍNAČ SVĚTLÉHO / TMAVÉHO REŽIMU (dle Modern Web Guidance)
   * ========================================================================== */
  function getSystemScheme() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function toggleColorScheme() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta) return;
    const current = (meta.content === 'dark' || meta.content === 'light')
      ? meta.content
      : getSystemScheme();
    const target = current === 'dark' ? 'light' : 'dark';
    const system = getSystemScheme();

    if (target === system) {
      try { localStorage.removeItem('color-scheme'); } catch (_) {}
      meta.content = 'light dark';
    } else {
      try { localStorage.setItem('color-scheme', target); } catch (_) {}
      meta.content = target;
    }
  }

  /* ==========================================================================
   * 7. INICIALIZACE A POSLUCHAČE UDÁLOSTÍ
   * ========================================================================== */
  function bindEvents() {
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleColorScheme);

    window.addEventListener('storage', e => {
      if (e.key === 'color-scheme') {
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
          meta.content = (e.newValue === 'light' || e.newValue === 'dark') ? e.newValue : 'light dark';
        }
      }
    });

    document.getElementById('btn-weigh-shortcut').addEventListener('click', () => {
      switchTab('weight-tab');
      document.getElementById('input-weigh-kg').focus();
    });
    document.getElementById('tab-btn-bowl').addEventListener('click', () => switchTab('bowl-tab'));
    document.getElementById('tab-btn-weight').addEventListener('click', () => switchTab('weight-tab'));
    document.getElementById('tab-btn-vet')?.addEventListener('click', () => switchTab('vet-tab'));

    document.querySelector('.nav-tabs').addEventListener('keydown', e => {
      const currentIdx = TABS.findIndex(({ panelId }) => document.getElementById(panelId)?.classList.contains('active'));
      if (currentIdx < 0) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % TABS.length;
      else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + TABS.length) % TABS.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = TABS.length - 1;

      if (nextIdx >= 0) {
        e.preventDefault();
        switchTab(TABS[nextIdx].panelId, true);
      }
    });

    document.getElementById('btn-meal-bf').addEventListener('click', () => {
      appState.mealType = 'bf';
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-meal-dn').addEventListener('click', () => {
      appState.mealType = 'dn';
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-boost-15').addEventListener('click', () => {
      appState.boost15 = !appState.boost15;
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('base-brand-select').addEventListener('change', e => {
      appState.baseBrandFilter = e.target.value;
      populateBaseFoodSelect();
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('topper-brand-select').addEventListener('change', e => {
      appState.topperBrandFilter = e.target.value;
      populateTopperSelect();
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('kibble-select').addEventListener('change', e => {
      appState.selectedBase = e.target.value;
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('topper-select').addEventListener('change', e => {
      const newTopper = e.target.value;
      const oldTopper = appState.selectedTopper;
      appState.selectedTopper = newTopper;
      if (newTopper === 'none') {
        appState.topperMode = 'none';
      } else if (oldTopper === 'none' || appState.topperMode === 'none') {
        appState.topperMode = 'full';
      }
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('btn-topper-none').addEventListener('click', () => {
      appState.topperMode = 'none';
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-topper-half').addEventListener('click', () => {
      appState.topperMode = 'half';
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-topper-full').addEventListener('click', () => {
      appState.topperMode = 'full';
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('weighing-form').addEventListener('submit', addWeighingRecord);

    document.getElementById('btn-bcs-slim').addEventListener('click', () => {
      appState.bcsOffset = 0.10;
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-bcs-ideal').addEventListener('click', () => {
      appState.bcsOffset = 0.0;
      saveStateToLocalStorage();
      updateUI();
    });
    document.getElementById('btn-bcs-heavy').addEventListener('click', () => {
      appState.bcsOffset = -0.10;
      saveStateToLocalStorage();
      updateUI();
    });

    document.getElementById('btn-share-partner').addEventListener('click', shareWeighingsWithPartner);

    // Nastavení doplňků stravy (<dialog>)
    const suppDialog = document.getElementById('supplements-dialog');
    const openSuppSettings = () => {
      renderSupplementSettingsDialog();
      if (typeof suppDialog.showModal === 'function') {
        suppDialog.showModal();
      } else {
        suppDialog.setAttribute('open', '');
      }
    };
    const closeSuppSettings = () => {
      if (typeof suppDialog.close === 'function') {
        suppDialog.close();
      } else {
        suppDialog.removeAttribute('open');
      }
    };

    document.getElementById('btn-open-supp-settings').addEventListener('click', openSuppSettings);
    document.getElementById('btn-open-supp-settings-alt').addEventListener('click', openSuppSettings);
    document.getElementById('btn-close-supp-dialog').addEventListener('click', closeSuppSettings);
    document.getElementById('btn-done-supp-dialog').addEventListener('click', closeSuppSettings);
    suppDialog.addEventListener('click', e => {
      if (e.target === suppDialog) closeSuppSettings();
    });

    ['all', 'canislab', 'yoggies'].forEach(brand => {
      document.getElementById(`btn-supp-brand-${brand}`).addEventListener('click', () => {
        appState.suppDialogBrand = brand;
        renderSupplementSettingsDialog();
      });
    });

    document.getElementById('btn-reset-supp-defaults').addEventListener('click', () => {
      appState.enabledSupplements = {};
      appState.suppTiming = {};
      saveStateToLocalStorage();
      updateUI();
      renderSupplementSettingsDialog();
      showToast('Obnoveny výchozí doplňky (Movement Junior + Imunovital Junior).');
    });

    // Časovač otevřeného vlhkého / vařeného krmiva (48 h)
    document.getElementById('btn-open-fresh-now').addEventListener('click', () => {
      const mainObj = Catalog.BASE_FOODS_BY_ID[Catalog.resolveBaseFoodId(appState.selectedBase)];
      const topperObj = Catalog.TOPPERS_BY_ID[Catalog.resolveTopperId(appState.selectedTopper)];
      const target = (topperObj && topperObj.category !== 'none' && topperObj.openShelfLifeHours)
        ? topperObj
        : (mainObj.openShelfLifeHours ? mainObj : null);

      const label = target ? target.name : 'Otevřené mokré / vařené krmivo';
      appState.openContainers.unshift({
        id: 'open-' + Date.now(),
        name: label,
        openedAtMs: Date.now(),
        shelfLifeHours: (target && target.openShelfLifeHours) || 48
      });
      if (appState.openContainers.length > 6) {
        appState.openContainers = appState.openContainers.slice(0, 6);
      }
      saveStateToLocalStorage();
      updateUI();
      showToast(`Spuštěn 48h odpočet: ${label}`);
    });
  }

  function registerAppBridge() {
    window.WilliamApp = {
      showToast,
      switchTab,
      getWeightSummary() {
        const birthDate = getActiveBirthDate();
        const todayStr = Engine.getTodayLocalDate();
        const sorted = [...appState.weighings].sort((a, b) => a.date.localeCompare(b.date));
        return {
          projectedKg: Engine.getProjectedWeight(todayStr, appState.weighings, birthDate),
          latestWeighing: sorted.length > 0 ? { ...sorted[sorted.length - 1] } : null,
          birthDate
        };
      },
      upsertWeighing(dateStr, weightKg, note) {
        return upsertWeighingData(dateStr, weightKg, note);
      },
      onProfileChanged() {
        const dateEl = document.getElementById('input-weigh-date');
        if (dateEl) dateEl.min = getActiveBirthDate();
        updateUI(true);
      },
      getNutritionAndWeighingsBackup() {
        return {
          baseBrandFilter: appState.baseBrandFilter,
          topperBrandFilter: appState.topperBrandFilter,
          selectedBase: appState.selectedBase,
          selectedTopper: appState.selectedTopper,
          topperMode: appState.topperMode,
          mealType: appState.mealType,
          bcsOffset: appState.bcsOffset,
          boost15: appState.boost15,
          enabledSupplements: { ...appState.enabledSupplements },
          weighings: appState.weighings.map(w => ({ ...w }))
        };
      },
      restoreNutritionAndWeighingsBackup(data) {
        if (!data || typeof data !== 'object') return;
        if (data.baseBrandFilter === 'all' || Catalog.FOOD_BRANDS[data.baseBrandFilter]) {
          appState.baseBrandFilter = data.baseBrandFilter;
        }
        if (data.topperBrandFilter === 'all' || Catalog.FOOD_BRANDS[data.topperBrandFilter]) {
          appState.topperBrandFilter = data.topperBrandFilter;
        }
        if (typeof data.selectedBase === 'string') {
          appState.selectedBase = Catalog.resolveBaseFoodId(data.selectedBase);
        }
        if (typeof data.selectedTopper === 'string') {
          appState.selectedTopper = Catalog.resolveTopperId(data.selectedTopper);
        }
        if (['none', 'half', 'full'].includes(data.topperMode)) {
          appState.topperMode = appState.selectedTopper === 'none' ? 'none' : data.topperMode;
        }
        if (data.mealType === 'bf' || data.mealType === 'dn') {
          appState.mealType = data.mealType;
        }
        if ([-0.10, 0, 0.10].includes(data.bcsOffset)) {
          appState.bcsOffset = data.bcsOffset;
        }
        if (typeof data.boost15 === 'boolean') {
          appState.boost15 = data.boost15;
        }
        if (data.enabledSupplements && typeof data.enabledSupplements === 'object') {
          appState.enabledSupplements = { ...data.enabledSupplements };
        }
        if (Array.isArray(data.weighings)) {
          const sanitized = sanitizeWeighingList(data.weighings);
          if (sanitized.length > 0) appState.weighings = sanitized;
        }
        saveStateToLocalStorage();
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        updateUI();
      }
    };
  }

  function initApp() {
    loadStateFromLocalStorage();
    renderBrandControls();
    populateBaseFoodSelect();
    populateTopperSelect();

    const dateEl = document.getElementById('input-weigh-date');
    const todayStr = Engine.getTodayLocalDate();
    dateEl.min = getActiveBirthDate();
    dateEl.max = todayStr;
    dateEl.value = todayStr;

    document.getElementById('storage-warning').style.display = storagePersistent ? 'none' : 'flex';

    registerAppBridge();
    bindEvents();
    checkPartnerUrlImport();

    if (VetKarta && typeof VetKarta.init === 'function') {
      VetKarta.init();
      vetKartaReady = true;
    }

    updateUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
