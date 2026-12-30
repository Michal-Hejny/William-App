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

  function getActiveDogMeta() {
    const profile = getActiveDogProfile();
    return {
      birthDate: (profile && profile.birthDate) ? profile.birthDate : Engine.BIRTH_DATE_STR,
      targetAdultKg: Number(profile && profile.targetAdultKg) || 0,
      activityLevel: (profile && profile.activityLevel) || 'puppy_standard',
      neutered: Boolean(profile && profile.neutered)
    };
  }

  let appState = {
    feedingStyle: 'mixed',
    mealSchedule: '2x_60_40',
    allowedBrands: [],
    baseBrandFilter: 'all',
    topperBrandFilter: 'all',
    selectedBase: 'kibble_kureci',
    selectedTopper: 'none',
    topperMode: 'none', // 'none' | 'half' | 'full'
    mealType: 'bf',     // 'bf' | 'lunch' | 'dn'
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
   * 1. SPRÁVA STAVU A CLOUD SYNCHRONIZACE (bez localStorage pro doménová data)
   * ========================================================================== */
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
    return {
      date: appState.suppChecks.date,
      byId: { ...appState.suppChecks.byId }
    };
  }

  function capObjectEntries(obj, maxEntries = 25) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).slice(0, maxEntries).forEach(k => {
      out[k] = obj[k];
    });
    return out;
  }

  function serializeFeedingState() {
    const checks = serializeSuppChecksForStorage();
    return {
      style: appState.feedingStyle,
      mealSchedule: appState.mealSchedule,
      allowedBrands: Array.isArray(appState.allowedBrands) ? appState.allowedBrands.slice(0, 15) : [],
      baseBrandFilter: appState.baseBrandFilter,
      topperBrandFilter: appState.topperBrandFilter,
      selectedBase: appState.selectedBase,
      selectedTopper: appState.selectedTopper,
      topperMode: appState.topperMode,
      mealType: appState.mealType,
      bcsOffset: appState.bcsOffset,
      boost15: appState.boost15,
      enabledSupplements: capObjectEntries(appState.enabledSupplements, 25),
      suppTiming: capObjectEntries(appState.suppTiming, 25),
      selectedPackSizeByBase: capObjectEntries(appState.selectedPackSizeByBase, 25),
      openContainers: appState.openContainers.slice(0, 6).map(c => ({ ...c })),
      suppChecks: {
        date: checks.date,
        byId: capObjectEntries(checks.byId, 25)
      }
    };
  }

  function applyFeedingConfig(feeding) {
    if (!feeding || typeof feeding !== 'object') return;
    if (['mixed', 'kibble', 'cooked', 'wet', 'barf'].includes(feeding.style)) {
      appState.feedingStyle = feeding.style;
    }
    if (Engine.MEAL_SCHEDULES && Engine.MEAL_SCHEDULES[feeding.mealSchedule]) {
      appState.mealSchedule = feeding.mealSchedule;
    }
    appState.allowedBrands = Array.isArray(feeding.allowedBrands)
      ? feeding.allowedBrands.filter(id => typeof id === 'string')
      : [];
    appState.baseBrandFilter = feeding.baseBrandFilter && (feeding.baseBrandFilter === 'all' || Catalog.FOOD_BRANDS[feeding.baseBrandFilter])
      ? feeding.baseBrandFilter
      : 'all';
    appState.topperBrandFilter = feeding.topperBrandFilter && (feeding.topperBrandFilter === 'all' || Catalog.FOOD_BRANDS[feeding.topperBrandFilter])
      ? feeding.topperBrandFilter
      : 'all';
    appState.selectedBase = Catalog.resolveBaseFoodId(feeding.selectedBase);
    appState.selectedTopper = Catalog.resolveTopperId(feeding.selectedTopper);
    appState.topperMode = (feeding.selectedTopper !== 'none' && ['none', 'half', 'full'].includes(feeding.topperMode))
      ? feeding.topperMode
      : 'none';
    const sched = Engine.MEAL_SCHEDULES[appState.mealSchedule] || Engine.MEAL_SCHEDULES['2x_60_40'];
    appState.mealType = sched.some(m => m.key === feeding.mealType) ? feeding.mealType : sched[0].key;
    if ([-0.10, 0, 0.10].includes(feeding.bcsOffset)) appState.bcsOffset = feeding.bcsOffset;
    appState.boost15 = Boolean(feeding.boost15);
    appState.enabledSupplements = (feeding.enabledSupplements && typeof feeding.enabledSupplements === 'object')
      ? { ...feeding.enabledSupplements }
      : {};
    appState.suppTiming = (feeding.suppTiming && typeof feeding.suppTiming === 'object')
      ? { ...feeding.suppTiming }
      : {};
    appState.selectedPackSizeByBase = (feeding.selectedPackSizeByBase && typeof feeding.selectedPackSizeByBase === 'object')
      ? { ...feeding.selectedPackSizeByBase }
      : {};
    appState.openContainers = Array.isArray(feeding.openContainers)
      ? feeding.openContainers.filter(c => c && c.id && c.name && typeof c.openedAtMs === 'number')
      : [];
    if (feeding.suppChecks) {
      appState.suppChecks = migrateStoredSuppChecks(feeding.suppChecks);
    } else {
      ensureTodaySuppChecks();
    }
  }

  function sanitizeWeighingList(list) {
    if (!Array.isArray(list)) return [];
    const birthDate = getActiveBirthDate();
    return list
      .filter(w => w && typeof w.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.date) &&
        Engine.diffCalendarDays(birthDate, w.date) >= 0 &&
        typeof w.weight === 'number' && !Number.isNaN(w.weight) &&
        w.weight >= MIN_WEIGHT_KG && w.weight <= 90.0)
      .map((w, i) => ({
        id: typeof w.id === 'string' && w.id ? w.id : `w-imp-${i}-${w.date}`,
        date: w.date,
        weight: parseFloat(w.weight.toFixed(2)),
        note: typeof w.note === 'string' ? w.note.slice(0, 140) : ''
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function loadStateFromLocalStorage() {
    ensureTodaySuppChecks();
    storagePersistent = Boolean(window.WilliamCloud?.getCurrentUser?.());
  }

  let pendingSignInSave = false;
  let preAuthBaseline = null;
  let feedingSaveTimer = null;
  let inFlightFeedingSaves = 0;
  let lastCloudDogId = null;

  async function commitFeedingSnapshot(activeDogId, snapshot) {
    inFlightFeedingSaves += 1;
    try {
      await window.WilliamCloud.saveDogProfileAndFeeding(activeDogId, {
        feeding: snapshot
      });
      storagePersistent = true;
      return true;
    } catch (_) {
      return false;
    } finally {
      inFlightFeedingSaves = Math.max(0, inFlightFeedingSaves - 1);
    }
  }

  async function flushPendingFeedingSave() {
    if (feedingSaveTimer) {
      clearTimeout(feedingSaveTimer);
      feedingSaveTimer = null;
    }
    if (!window.WilliamCloud?.getCurrentUser?.()) return false;
    const activeDogId = window.WilliamCloud.getActiveDogId() || getActiveDogProfile().id;
    if (!activeDogId) return false;
    return commitFeedingSnapshot(activeDogId, serializeFeedingState());
  }

  async function saveStateToCloud(promptSignIn = true) {
    if (!window.WilliamCloud) return false;
    if (!window.WilliamCloud.getCurrentUser()) {
      if (!promptSignIn || pendingSignInSave) return false;
      const pendingSnapshot = serializeFeedingState();
      const base = preAuthBaseline || pendingSnapshot;
      const touchedPatch = {};
      Object.keys(pendingSnapshot).forEach(k => {
        if (JSON.stringify(pendingSnapshot[k]) !== JSON.stringify(base[k])) {
          touchedPatch[k] = pendingSnapshot[k];
        }
      });
      pendingSignInSave = true;
      try {
        await window.WilliamCloud.ensureSignedIn();
        const cloudBaseline = serializeFeedingState();
        const mergedFeeding = { ...cloudBaseline, ...touchedPatch };
        if (Object.keys(touchedPatch).length === 0) {
          return true;
        }
        applyFeedingConfig(mergedFeeding);
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        updateUI();
        const activeDogId = window.WilliamCloud.getActiveDogId() || getActiveDogProfile().id;
        if (!activeDogId) return false;
        return await commitFeedingSnapshot(activeDogId, serializeFeedingState());
      } catch (_) {
        return false;
      } finally {
        pendingSignInSave = false;
      }
    }
    if (feedingSaveTimer) clearTimeout(feedingSaveTimer);
    feedingSaveTimer = setTimeout(() => {
      feedingSaveTimer = null;
      flushPendingFeedingSave();
    }, 100);
    return true;
  }

  function saveStateToLocalStorage() {
    // Cloud-backed persistence only; deferred sign-in prompts on first change
    saveStateToCloud(true);
    return Boolean(window.WilliamCloud?.getCurrentUser?.());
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

  function renderMealButtons() {
    const group = document.getElementById('meal-selector-group');
    if (!group) return;
    const scheduleKey = Engine.MEAL_SCHEDULES?.[appState.mealSchedule] ? appState.mealSchedule : '2x_60_40';
    const meals = Engine.MEAL_SCHEDULES[scheduleKey];
    if (!meals.some(m => m.key === appState.mealType)) {
      appState.mealType = meals[0].key;
    }

    group.className = meals.length === 1 ? 'seg-grid-1' : (meals.length === 3 ? 'seg-grid-3' : 'seg-grid-2');
    group.innerHTML = '';
    meals.forEach(m => {
      const btn = document.createElement('button');
      const isSelected = appState.mealType === m.key;
      btn.type = 'button';
      btn.className = `choice-btn${isSelected ? ' active' : ''}`;
      btn.id = `btn-meal-${m.key}`;
      btn.setAttribute('data-meal-key', m.key);
      btn.setAttribute('aria-pressed', String(isSelected));
      const titleSpan = document.createElement('span');
      titleSpan.textContent = m.label;
      const subSpan = document.createElement('span');
      subSpan.className = 'choice-sub';
      subSpan.textContent = `${Math.round(m.share * 100)} % denní dávky`;
      btn.appendChild(titleSpan);
      btn.appendChild(subSpan);
      btn.addEventListener('click', () => {
        appState.mealType = m.key;
        saveStateToLocalStorage();
        updateUI();
      });
      group.appendChild(btn);
    });
  }

  function renderBrandControls() {
    const allowed = appState.allowedBrands;
    const activeBrands = Catalog.getActiveFoodBrands(allowed);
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
        opt.textContent = b.country ? `${b.name} (${b.country})` : b.name;
        sel.appendChild(opt);
      });
      sel.value = idx === 0 ? appState.baseBrandFilter : appState.topperBrandFilter;
      if (!sel.value) sel.value = 'all';
    });
  }

  function populateBaseFoodSelect() {
    const kibbleSelect = document.getElementById('kibble-select');
    kibbleSelect.innerHTML = '';
    const groups = Catalog.getBaseFoodGroups(appState.baseBrandFilter, appState.allowedBrands);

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
    const groups = Catalog.getTopperGroups(appState.topperBrandFilter, appState.allowedBrands);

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
  function renderSupplementsUI(mealSupplements, mealObj) {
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
    const mealKey = mealObj?.key || 'bf';
    const mealWord = mealKey === 'bf'
      ? (appState.mealSchedule === '1x_100' ? 'k denní dávce' : 'ke snídani')
      : (mealKey === 'lunch' ? 'k obědu' : 'k večeři');

    if (thisMealItems.length === 0) {
      cardEl.style.display = 'none';
      rowsContainer.innerHTML = '';
      if (otherMealItems.length > 0) {
        const brandNames = [...new Set(otherMealItems.map(s => Catalog.SUPPLEMENT_BRANDS[s.brandId]?.name).filter(Boolean))];
        const suppNames = otherMealItems.map(s => s.name).join(', ');
        otherNoteTextEl.textContent = `Doplňky ${brandNames.join(', ')} (${suppNames}) jsou nastaveny k jiné porci.`;
      } else {
        otherNoteTextEl.textContent = 'K této porci nejsou zapnuty žádné doplňky stravy.';
      }
      otherNoteEl.style.display = 'flex';
      return;
    }

    otherNoteEl.style.display = 'none';
    cardEl.style.display = 'flex';
    const brandNames = [...new Set(thisMealItems.map(it => Catalog.SUPPLEMENT_BRANDS[it.supplement.brandId]?.name).filter(Boolean))];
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
    const tabsEl = document.getElementById('supp-dialog-brand-tabs');
    const dogMeta = getActiveDogMeta();
    const todayStr = Engine.getTodayLocalDate();
    const ageWeeks = Engine.getAgeInWeeks(todayStr, dogMeta.birthDate);
    const weightKg = Engine.getProjectedWeight(todayStr, appState.weighings, dogMeta.birthDate, dogMeta);

    const suppBrands = Object.values(Catalog.SUPPLEMENT_BRANDS);
    if (appState.suppDialogBrand !== 'all' && !Catalog.SUPPLEMENT_BRANDS[appState.suppDialogBrand]) {
      appState.suppDialogBrand = 'all';
    }
    if (tabsEl) {
      tabsEl.innerHTML = '';
      [{ id: 'all', name: 'Vše' }, ...suppBrands].forEach(b => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = appState.suppDialogBrand === b.id;
        btn.className = `pack-pill${isActive ? ' active' : ''}`;
        btn.setAttribute('data-supp-brand', b.id);
        btn.setAttribute('aria-pressed', String(isActive));
        btn.textContent = b.name;
        btn.addEventListener('click', () => {
          appState.suppDialogBrand = b.id;
          renderSupplementSettingsDialog();
        });
        tabsEl.appendChild(btn);
      });
    }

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
    const dogMeta = getActiveDogMeta();
    const birthDate = dogMeta.birthDate;
    const todayStr = Engine.getTodayLocalDate();
    const ageWeeks = Engine.getAgeInWeeks(todayStr, birthDate);
    const projectedKg = Engine.getProjectedWeight(todayStr, appState.weighings, birthDate, dogMeta);
    const adultKg = Engine.estimateAdultWeight(appState.weighings, birthDate, dogMeta);
    const dailyKcal = Engine.calculateDailyKcalTarget(
      todayStr,
      appState.weighings,
      appState.bcsOffset,
      appState.boost15,
      birthDate,
      dogMeta
    );
    const scheduleKey = Engine.MEAL_SCHEDULES?.[appState.mealSchedule] ? appState.mealSchedule : '2x_60_40';
    const scheduleMeals = Engine.MEAL_SCHEDULES[scheduleKey];
    let mealObj = scheduleMeals.find(m => m.key === appState.mealType);
    if (!mealObj) {
      mealObj = scheduleMeals[0];
      appState.mealType = mealObj.key;
    }
    const mealShare = mealObj.share;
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
    renderMealButtons();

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
      mealObj.key,
      mealShare,
      appState.suppTiming,
      scheduleKey
    );

    // 4. Bezpečná gramáž ochucovadla a hlavního krmiva
    const mainObj = Catalog.BASE_FOODS_BY_ID[Catalog.resolveBaseFoodId(appState.selectedBase)];
    const topperObj = Catalog.TOPPERS_BY_ID[Catalog.resolveTopperId(appState.selectedTopper)];

    if (!mainObj) return;

    const safety = Engine.computeMaxSafeTopperGrams(
      mainObj,
      topperObj,
      mealTargetKcal,
      projectedKg,
      ageWeeks,
      mealShare,
      mealSupplements.totals,
      adultKg
    );

    const maxSafeG = safety.maxSafeGrams;
    const halfSafeG = Math.round(maxSafeG * 0.5);
    const isNoneTopper = !topperObj || topperObj.category === 'none';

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
    const topperKcal = (!isNoneTopper) ? (actualTopperG / 100.0) * topperObj.kcal : 0;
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
      ageWeeks,
      adultKg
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
      ageWeeks,
      adultKg
    );

    // 6. Výpis výsledku
    const baseMealLabel = `${mealObj.label} · ${Math.round(mealShare * 100)} %`;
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
    renderSupplementsUI(mealSupplements, mealObj);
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
    } else if (mainObj.isCooked && !evalInfo.norms.isAdult) {
      if (evalInfo.severity === 'danger') {
        badgeEl.className = 'status-banner danger';
        badgeTextEl.textContent = `Nevyvážené pro trvalý růst štěněte · Ca:P ${ratioDisplay} : 1 (${stageText})`;
      } else {
        badgeEl.className = 'status-banner warn';
        badgeTextEl.textContent = `Vařená strava ke střídání s granulemi · Ca:P ${ratioDisplay} : 1`;
      }
    } else if (evalInfo.severity === 'danger') {
      badgeEl.className = 'status-banner danger';
      badgeTextEl.textContent = `Mimo minerální normu · Ca:P ${ratioDisplay} : 1 (${stageText})`;
    } else {
      badgeEl.className = 'status-banner';
      badgeTextEl.textContent = `V normě · Ca:P ${ratioDisplay} : 1 (${stageText})`;
    }

    const minAgeReq = Math.max(
      mainObj.minRecommendedAgeWeeks || 8,
      (!isNoneTopper && actualTopperG > 0) ? (topperObj.minRecommendedAgeWeeks || 8) : 8
    );
    document.getElementById('varna-warning').style.display = (ageWeeks < minAgeReq) ? 'flex' : 'none';

    // 9. Záložka 2: Kalibrace BCS, upozornění, historie a SVG graf
    setChoiceButtonState(document.getElementById('btn-bcs-slim'), appState.bcsOffset === 0.10);
    setChoiceButtonState(document.getElementById('btn-bcs-ideal'), appState.bcsOffset === 0);
    setChoiceButtonState(document.getElementById('btn-bcs-heavy'), appState.bcsOffset === -0.10);

    const { stagnated } = Engine.analyzeGrowthTrend(appState.weighings, birthDate);
    document.getElementById('stagnation-alert').style.display = stagnated ? 'flex' : 'none';

    const waltham = Engine.checkWalthamRapidGain(appState.weighings, birthDate, dogMeta);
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

  async function upsertWeighingData(dateInput, weightInput, noteInput) {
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
    if (Number.isNaN(weightInput) || weightInput < MIN_WEIGHT_KG || weightInput > 90.0) {
      return { ok: false, reason: 'Zadejte hmotnost v rozmezí 0,40 až 90,00 kg.' };
    }

    const existing = appState.weighings.find(w => w.date === dateInput);
    const newRecord = {
      id: existing ? existing.id : ('w_' + dateInput),
      date: dateInput,
      weight: parseFloat(weightInput.toFixed(2)),
      note: (noteInput || '').trim().slice(0, 140) || `Vážení (${Math.round(Engine.getAgeInWeeks(dateInput, birthDate))}. týden)`
    };

    if (window.WilliamCloud) {
      try {
        await window.WilliamCloud.ensureSignedIn();
        const activeDogId = window.WilliamCloud.getActiveDogId() || getActiveDogProfile().id;
        await window.WilliamCloud.upsertWeighing(activeDogId, newRecord);
      } catch (_) {
        return { ok: false, reason: 'Nepodařilo se uložit vážení.' };
      }
    }

    const existingIndex = appState.weighings.findIndex(w => w.date === dateInput);
    if (existingIndex >= 0) {
      appState.weighings[existingIndex] = newRecord;
    } else {
      appState.weighings.push(newRecord);
    }

    appState.weighings.sort((a, b) => a.date.localeCompare(b.date));
    updateUI();
    return { ok: true, saved: true };
  }

  async function addWeighingRecord(event) {
    if (event) event.preventDefault();
    const dateInput = document.getElementById('input-weigh-date').value;
    const rawWeightStr = document.getElementById('input-weigh-kg').value.replace(',', '.');
    const weightInput = parseFloat(rawWeightStr);
    const noteInput = document.getElementById('input-weigh-note').value.trim();

    const result = await upsertWeighingData(dateInput, weightInput, noteInput);
    if (!result.ok) {
      showToast(result.reason);
      return;
    }

    document.getElementById('input-weigh-kg').value = '';
    document.getElementById('input-weigh-note').value = '';
    showToast('Vážení uloženo a synchronizováno.');
  }

  async function deleteWeighingRecord(id) {
    if (appState.weighings.length <= 1) {
      showToast('Poslední záznam vážení nelze odstranit.');
      return;
    }
    if (window.WilliamCloud) {
      try {
        await window.WilliamCloud.ensureSignedIn();
        const activeDogId = window.WilliamCloud.getActiveDogId() || getActiveDogProfile().id;
        await window.WilliamCloud.deleteWeighing(activeDogId, id);
      } catch (_) {
        return;
      }
    }
    appState.weighings = appState.weighings.filter(w => w.id !== id);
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
    const dogMeta = getActiveDogMeta();
    const birthDate = dogMeta.birthDate;
    const svg = document.getElementById('growth-svg');
    const adultKg = Engine.estimateAdultWeight(weighings, birthDate, dogMeta);
    document.getElementById('chart-adult-kg').textContent = `~${adultKg.toFixed(2).replace('.', ',')} kg`;

    const svgWidth = 380;
    const svgHeight = 210;
    const padding = { top: 18, right: 18, bottom: 28, left: 38 };
    const chartW = svgWidth - padding.left - padding.right;
    const chartH = svgHeight - padding.top - padding.bottom;

    const minW = 8;
    const maxW = 52;
    const minKg = adultKg > 15 ? 1.0 : 0.5;
    const maxObserved = weighings.reduce((mx, w) => Math.max(mx, w.weight), 0);
    const maxKg = Math.max(5.5, Math.ceil(Math.max(adultKg, maxObserved) * 1.15));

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
      const projKg = Engine.getProjectedWeightAtWeeks(w, weighings, birthDate, dogMeta);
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
      const todayKg = Engine.getProjectedWeight(todayStr, weighings, birthDate, dogMeta);
      const xToday = getX(todayAge);
      const yToday = getY(todayKg);
      svgInner += `<line x1="${xToday.toFixed(2)}" y1="${padding.top}" x2="${xToday.toFixed(2)}" y2="${padding.top + chartH}" stroke="var(--ink-faint)" stroke-width="1" stroke-dasharray="2,2"/>`;
      svgInner += `<circle cx="${xToday.toFixed(2)}" cy="${yToday.toFixed(2)}" r="5" fill="var(--chart-today)" stroke="var(--surface)" stroke-width="2"/>`;
    }

    svg.innerHTML = svgInner;
  }

  function checkPartnerUrlImport() {
    // Cloud sync handles sharing across devices; legacy ?w= links are safely ignored.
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
   * 7. DIALOGY: KRMMÝ REŽIM / NOVÝ PES, SDÍLENÍ A SPRÁVA KATALOGU
   * ========================================================================== */
  let frDialogState = { isNewDog: false, forceOnboarding: false };
  let sharingDraft = { dogId: null, joinPolicy: 'all_authenticated', invitedEmails: [] };
  let catMgrState = { tab: 'brands', editingId: null, search: '' };

  function renderHeaderDogsAndAuth(authSnap) {
    const signInBtn = document.getElementById('btn-google-signin');
    const userChip = document.getElementById('auth-user-chip');
    const userLabel = document.getElementById('auth-user-label');
    const syncDot = document.getElementById('auth-sync-dot');
    const previewBanner = document.getElementById('auth-preview-banner');
    const storageWarn = document.getElementById('storage-warning');

    const signedIn = Boolean(authSnap && authSnap.user);
    if (signInBtn) signInBtn.hidden = signedIn;
    if (userChip) userChip.hidden = !signedIn;
    if (userLabel && authSnap?.user) {
      userLabel.textContent = authSnap.user.displayName || authSnap.user.email || 'Přihlášen';
    }
    if (syncDot) {
      syncDot.className = `sync-dot ${authSnap?.syncStatus || ''}`.trim();
      syncDot.title = authSnap?.syncStatus === 'synced'
        ? 'Synchronizováno'
        : (authSnap?.syncStatus === 'syncing' ? 'Synchronizace…' : 'Nepřihlášeno');
    }
    if (previewBanner) {
      previewBanner.hidden = signedIn;
      previewBanner.style.display = signedIn ? 'none' : 'flex';
    }
    if (storageWarn) {
      storageWarn.style.display = signedIn ? 'none' : 'flex';
    }
  }

  function renderHeaderDogSwitcher(dogs, activeId) {
    const wrap = document.getElementById('header-dog-wrap');
    const sel = document.getElementById('header-dog-select');
    if (!wrap || !sel) return;
    if (!Array.isArray(dogs) || dogs.length <= 1) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    sel.innerHTML = '';
    dogs.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name || d.id;
      sel.appendChild(opt);
    });
    sel.value = activeId || dogs[0].id;
  }

  function populateFeedingRegimeFoodSelects(selectedBaseId, selectedTopperId) {
    const allowedCheckboxes = document.querySelectorAll('#fr-allowed-brands input[type="checkbox"]:checked');
    const allowed = Array.from(allowedCheckboxes).map(el => el.value);
    const baseSel = document.getElementById('fr-default-base');
    const topSel = document.getElementById('fr-default-topper');
    if (baseSel) {
      baseSel.innerHTML = '';
      Catalog.getBaseFoodGroups('all', allowed).forEach(g => {
        const og = document.createElement('optgroup');
        og.label = g.groupLabel;
        g.items.forEach(it => {
          const opt = document.createElement('option');
          opt.value = it.id;
          opt.textContent = it.name;
          og.appendChild(opt);
        });
        baseSel.appendChild(og);
      });
      if (selectedBaseId) baseSel.value = selectedBaseId;
      if (!baseSel.value && baseSel.options.length > 0) baseSel.selectedIndex = 0;
    }
    if (topSel) {
      topSel.innerHTML = '';
      Catalog.getTopperGroups('all', allowed).forEach(g => {
        g.items.forEach(it => {
          const opt = document.createElement('option');
          opt.value = it.id;
          opt.textContent = it.name;
          topSel.appendChild(opt);
        });
      });
      topSel.value = selectedTopperId || 'none';
      if (!topSel.value) topSel.value = 'none';
    }
  }

  function openFeedingRegimeDialog({ isNewDog = false, forceOnboarding = false } = {}) {
    const dlg = document.getElementById('dialog-feeding-regime');
    if (!dlg) return;
    frDialogState = { isNewDog: Boolean(isNewDog), forceOnboarding: Boolean(forceOnboarding) };

    const titleEl = document.getElementById('dialog-feeding-regime-title');
    const leadEl = document.getElementById('fr-lead-text');
    const newFields = document.getElementById('fr-new-dog-fields');
    const submitBtn = document.getElementById('btn-fr-submit');
    const cancelBtn = document.getElementById('btn-fr-cancel');

    titleEl.textContent = isNewDog ? 'Nový pes – Jak a čím krmím' : 'Krmný režim – Jak a čím krmím';
    leadEl.textContent = isNewDog
      ? 'Založte profil psa a zvolte jeho krmný režim, rozvrh porcí i preferované značky.'
      : 'Nastavte způsob krmení, rozdělení denních porcí a oblíbené značky pro aktivního psa.';
    newFields.hidden = !isNewDog;
    submitBtn.textContent = isNewDog ? 'Vytvořit profil psa' : 'Uložit krmný režim';
    if (cancelBtn) cancelBtn.hidden = forceOnboarding;
    dlg.setAttribute('closedby', forceOnboarding ? 'none' : 'any');

    const profile = getActiveDogProfile();
    if (isNewDog) {
      document.getElementById('fr-dog-name').value = '';
      document.getElementById('fr-dog-breed').value = '';
      document.getElementById('fr-dog-birth').value = Engine.getTodayLocalDate();
      document.getElementById('fr-dog-sex').value = 'male';
      document.getElementById('fr-dog-weight').value = '';
      document.getElementById('fr-dog-adult-kg').value = '';
      document.getElementById('fr-dog-neutered').checked = false;
      document.getElementById('fr-style').value = 'mixed';
      document.getElementById('fr-schedule').value = '2x_60_40';
      document.getElementById('fr-activity').value = 'puppy_standard';
    } else {
      document.getElementById('fr-style').value = appState.feedingStyle || 'mixed';
      document.getElementById('fr-schedule').value = appState.mealSchedule || '2x_60_40';
      document.getElementById('fr-activity').value = profile.activityLevel || 'puppy_standard';
    }

    const brandsWrap = document.getElementById('fr-allowed-brands');
    brandsWrap.innerHTML = '';
    const activeBrands = Object.values(Catalog.FOOD_BRANDS);
    const currentAllowed = isNewDog ? [] : (appState.allowedBrands || []);
    activeBrands.forEach(b => {
      const lbl = document.createElement('label');
      lbl.className = 'brand-check-card';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = b.id;
      cb.checked = currentAllowed.includes(b.id);
      cb.addEventListener('change', () => {
        populateFeedingRegimeFoodSelects(
          document.getElementById('fr-default-base').value,
          document.getElementById('fr-default-topper').value
        );
      });
      const txt = document.createElement('span');
      txt.textContent = b.name;
      lbl.appendChild(cb);
      lbl.appendChild(txt);
      brandsWrap.appendChild(lbl);
    });

    populateFeedingRegimeFoodSelects(
      isNewDog ? '' : appState.selectedBase,
      isNewDog ? 'none' : appState.selectedTopper
    );

    dlg.returnValue = '';
    dlg.showModal();
  }

  async function handleSaveFeedingRegime(e) {
    e.preventDefault();
    const style = document.getElementById('fr-style').value;
    const mealSchedule = document.getElementById('fr-schedule').value;
    const activityLevel = document.getElementById('fr-activity').value;
    const allowedBrands = Array.from(document.querySelectorAll('#fr-allowed-brands input[type="checkbox"]:checked')).map(el => el.value).slice(0, 15);
    const selectedBase = document.getElementById('fr-default-base').value || appState.selectedBase;
    const selectedTopper = document.getElementById('fr-default-topper').value || 'none';
    const sched = Engine.MEAL_SCHEDULES[mealSchedule] || Engine.MEAL_SCHEDULES['2x_60_40'];

    if (frDialogState.isNewDog) {
      const name = document.getElementById('fr-dog-name').value.trim();
      const birthDate = document.getElementById('fr-dog-birth').value;
      const weightVal = parseFloat(String(document.getElementById('fr-dog-weight').value).replace(',', '.'));
      const adultVal = parseFloat(String(document.getElementById('fr-dog-adult-kg').value || '0').replace(',', '.'));
      if (!name) {
        document.getElementById('fr-dog-name').focus();
        showToast('Zadejte jméno psa.');
        return;
      }
      if (!birthDate) {
        document.getElementById('fr-dog-birth').focus();
        showToast('Zadejte datum narození.');
        return;
      }
      if (Number.isNaN(weightVal) || weightVal < 0.4 || weightVal > 90) {
        document.getElementById('fr-dog-weight').focus();
        showToast('Zadejte platnou váhu (0,4–90 kg).');
        return;
      }
      try {
        await window.WilliamCloud.createDogWithRegime(
          {
            name,
            breed: document.getElementById('fr-dog-breed').value.trim(),
            birthDate,
            sex: document.getElementById('fr-dog-sex').value,
            neutered: document.getElementById('fr-dog-neutered').checked,
            targetAdultKg: !Number.isNaN(adultVal) && adultVal >= 0 ? Math.min(90, adultVal) : 0,
            activityLevel,
            joinPolicy: 'invite_only',
            invitedEmails: [],
            feeding: {
              style,
              mealSchedule,
              allowedBrands,
              baseBrandFilter: 'all',
              topperBrandFilter: 'all',
              selectedBase,
              selectedTopper,
              topperMode: selectedTopper === 'none' ? 'none' : 'full',
              mealType: sched[0].key,
              bcsOffset: 0,
              boost15: false,
              enabledSupplements: {},
              suppTiming: {},
              selectedPackSizeByBase: {},
              openContainers: [],
              suppChecks: { date: Engine.getTodayLocalDate(), byId: {} }
            }
          },
          {
            id: `w_${Engine.getTodayLocalDate()}`,
            date: Engine.getTodayLocalDate(),
            weight: weightVal,
            note: 'Vstupní vážení'
          }
        );
        document.getElementById('dialog-feeding-regime').close();
        showToast(`Profil „${name}“ vytvořen.`);
      } catch (_) {}
      return;
    }

    appState.feedingStyle = style;
    appState.mealSchedule = mealSchedule;
    appState.allowedBrands = allowedBrands;
    appState.baseBrandFilter = 'all';
    appState.topperBrandFilter = 'all';
    appState.selectedBase = Catalog.resolveBaseFoodId(selectedBase);
    appState.selectedTopper = Catalog.resolveTopperId(selectedTopper);
    appState.topperMode = appState.selectedTopper === 'none' ? 'none' : appState.topperMode;
    if (!sched.some(m => m.key === appState.mealType)) appState.mealType = sched[0].key;

    if (window.WilliamCloud) {
      try {
        await window.WilliamCloud.ensureSignedIn();
        const activeDogId = window.WilliamCloud.getActiveDogId() || getActiveDogProfile().id;
        await window.WilliamCloud.saveDogProfileAndFeeding(activeDogId, {
          activityLevel,
          feeding: serializeFeedingState()
        });
      } catch (_) {
        return;
      }
    }

    document.getElementById('dialog-feeding-regime').close();
    renderBrandControls();
    populateBaseFoodSelect();
    populateTopperSelect();
    updateUI();
    showToast('Krmný režim uložen.');
  }

  function renderSharingDialog() {
    const profile = getActiveDogProfile();
    const canManage = window.WilliamCloud ? window.WilliamCloud.isOwnerOrAdmin(profile) : false;
    const isAdmin = Boolean(window.WilliamCloud?.isAdminUser?.());
    const signedIn = Boolean(window.WilliamCloud?.getCurrentUser?.());
    const currentUid = window.WilliamCloud?.getCurrentUser?.()?.uid || '';

    document.getElementById('sharing-dog-summary').textContent = canManage
      ? `Nastavení přístupu pro profil „${profile.name}“.`
      : (signedIn
          ? `Aktuální přístup pro profil „${profile.name}“ (pouze vlastník nebo správce může měnit pozvánky).`
          : 'Přihlaste se přes Google pro správu sdílení a pozvánek.');

    const btnAll = document.getElementById('btn-policy-all');
    const btnInvite = document.getElementById('btn-policy-invite');
    btnAll.classList.toggle('active', sharingDraft.joinPolicy === 'all_authenticated');
    btnInvite.classList.toggle('active', sharingDraft.joinPolicy === 'invite_only');
    btnAll.disabled = !canManage || !isAdmin;
    btnInvite.disabled = !canManage;

    const invSection = document.getElementById('sharing-invites-section');
    invSection.hidden = sharingDraft.joinPolicy !== 'invite_only' || !canManage;

    const revokeWarn = document.getElementById('sharing-revoke-warning');
    if (revokeWarn) {
      revokeWarn.hidden = !(canManage && sharingDraft.originalPolicy === 'all_authenticated' && sharingDraft.joinPolicy === 'invite_only');
    }

    const saveBtn = document.getElementById('btn-save-sharing');
    if (saveBtn) saveBtn.hidden = !canManage;

    const addBtn = document.getElementById('btn-add-invite-email');
    const emailInput = document.getElementById('input-invite-email');
    if (addBtn) addBtn.disabled = !canManage;
    if (emailInput) emailInput.disabled = !canManage;

    const listEl = document.getElementById('sharing-invite-list');
    listEl.innerHTML = '';
    if (canManage) {
      if (sharingDraft.invitedEmails.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'freshness-empty';
        empty.textContent = 'Zatím nejsou přidány žádné pozvané e-maily.';
        listEl.appendChild(empty);
      } else {
        sharingDraft.invitedEmails.forEach(email => {
          const row = document.createElement('div');
          row.className = 'invite-item';
          const span = document.createElement('span');
          span.textContent = email;
          row.appendChild(span);
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'btn-secondary btn-compact';
          rm.textContent = 'Odebrat';
          rm.addEventListener('click', () => {
            sharingDraft.invitedEmails = sharingDraft.invitedEmails.filter(e => e !== email);
            renderSharingDialog();
          });
          row.appendChild(rm);
          listEl.appendChild(row);
        });
      }
    }

    const memSection = document.getElementById('sharing-members-section');
    const memListEl = document.getElementById('sharing-member-list');
    if (memSection && memListEl) {
      const members = Array.isArray(profile.memberIds) ? profile.memberIds : [];
      memSection.hidden = !canManage || members.length === 0;
      memListEl.innerHTML = '';
      if (canManage) {
        members.forEach(uid => {
          const row = document.createElement('div');
          row.className = 'invite-item';
          const span = document.createElement('span');
          const isOwner = uid === profile.ownerId;
          const isMe = uid === currentUid;
          const shortUid = `${String(uid).slice(0, 8)}…`;
          span.textContent = isOwner ? `Vlastník (${isMe ? 'vy' : shortUid})` : `Člen (${isMe ? 'vy' : shortUid})`;
          row.appendChild(span);
          if (!isOwner) {
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'btn-secondary btn-compact';
            rm.textContent = 'Odebrat přístup';
            rm.addEventListener('click', async () => {
              try {
                await window.WilliamCloud.revokeDogMember(profile.id, uid);
                showToast('Přístup člena odebrán.');
              } catch (_) {}
            });
            row.appendChild(rm);
          }
          memListEl.appendChild(row);
        });
      }
    }

    document.getElementById('input-app-share-url').value = `${window.location.origin}${window.location.pathname}`;
  }

  function openSharingDialog() {
    const dlg = document.getElementById('dialog-sharing');
    if (!dlg) return;
    const profile = getActiveDogProfile();
    const policy = profile.joinPolicy === 'invite_only' ? 'invite_only' : 'all_authenticated';
    sharingDraft = {
      dogId: profile.id,
      originalPolicy: policy,
      joinPolicy: policy,
      invitedEmails: []
    };
    renderSharingDialog();
    dlg.returnValue = '';
    dlg.showModal();
    if (window.WilliamCloud?.isOwnerOrAdmin?.(profile)) {
      window.WilliamCloud.listDogInvites(profile.id).then(emails => {
        if (sharingDraft.dogId === profile.id) {
          sharingDraft.invitedEmails = Array.isArray(emails) ? emails : [];
          renderSharingDialog();
        }
      }).catch(() => {});
    }
  }

  function openCatalogManagerDialog(initialTab = 'brands') {
    const dlg = document.getElementById('dialog-catalog-manager');
    if (!dlg) return;
    catMgrState = { tab: initialTab, editingId: null, search: '' };
    document.getElementById('cat-mgr-search').value = '';
    document.getElementById('cat-mgr-form').hidden = true;
    renderCatalogManagerDialog();
    dlg.returnValue = '';
    dlg.showModal();
  }

  function canEditCatalogItem(item) {
    const user = window.WilliamCloud?.getCurrentUser?.();
    if (!user) return false;
    return window.WilliamCloud.isAdminUser() || (item && item.creatorId === user.uid);
  }

  function renderCatalogManagerDialog() {
    ['brands', 'foods', 'supplements'].forEach(tab => {
      const btn = document.getElementById(`cat-tab-${tab}`);
      if (btn) {
        const isSel = catMgrState.tab === tab;
        btn.classList.toggle('active', isSel);
        btn.setAttribute('aria-pressed', String(isSel));
      }
    });

    const listEl = document.getElementById('cat-mgr-list');
    const countEl = document.getElementById('cat-mgr-count');
    const q = (catMgrState.search || '').toLowerCase().trim();
    listEl.innerHTML = '';

    let items = [];
    if (catMgrState.tab === 'brands') {
      items = [
        ...Object.values(Catalog.FOOD_BRANDS).map(b => ({ ...b, kind: 'food' })),
        ...Object.values(Catalog.SUPPLEMENT_BRANDS).map(b => ({ ...b, kind: 'supplement', qualityTier: 'supplement' }))
      ];
    } else if (catMgrState.tab === 'foods') {
      items = [
        ...Object.values(Catalog.BASE_FOODS_BY_ID).map(f => ({ ...f, role: 'base' })),
        ...Object.values(Catalog.TOPPERS_BY_ID).filter(t => t.category !== 'none').map(t => ({ ...t, role: 'topper' }))
      ];
    } else {
      items = Object.values(Catalog.SUPPLEMENTS_BY_ID);
    }

    const filtered = items.filter(it => !q || String(it.name || '').toLowerCase().includes(q) || String(it.brandId || '').toLowerCase().includes(q));
    countEl.textContent = `Zobrazeno položek: ${filtered.length} / ${items.length}`;

    filtered.forEach(item => {
      const row = document.createElement('div');
      row.className = 'catalog-mgr-row';
      const info = document.createElement('div');
      info.className = 'catalog-mgr-info';
      const title = document.createElement('div');
      title.className = 'catalog-mgr-title';
      title.textContent = item.name;
      const meta = document.createElement('div');
      meta.className = 'catalog-mgr-meta';
      const william = window.WilliamCloud?.getDogs?.()?.find(d => d.id === 'dog-william');
      const isOfficial = !item.creatorId || (william && item.creatorId === william.ownerId);
      const originLabel = isOfficial ? 'Ověřený základ' : 'Komunitní položka';
      if (catMgrState.tab === 'brands') {
        meta.textContent = `${item.kind === 'supplement' ? 'Doplňky' : 'Krmivo'} · ${item.country || '—'} · ${originLabel}`;
      } else if (catMgrState.tab === 'foods') {
        meta.textContent = `${item.role === 'topper' ? 'Ochucovadlo' : 'Hlavní krmivo'} · ${item.kcal} kcal/100 g · Ca ${item.caPct}% / P ${item.pPct}% · ${originLabel}`;
      } else {
        meta.textContent = `${item.roleLabel || item.category} · ${item.dosing?.ruleSummary || ''} · ${originLabel}`;
      }
      info.appendChild(title);
      info.appendChild(meta);
      row.appendChild(info);

      if (canEditCatalogItem(item)) {
        const actions = document.createElement('div');
        actions.className = 'catalog-mgr-actions';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn-secondary btn-compact';
        editBtn.textContent = 'Upravit';
        editBtn.addEventListener('click', () => openCatalogItemForm(item));
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-secondary btn-compact';
        delBtn.textContent = 'Smazat';
        delBtn.addEventListener('click', async () => {
          try {
            if (catMgrState.tab === 'brands') await window.WilliamCloud.deleteCatalogBrand(item.id);
            else if (catMgrState.tab === 'foods') await window.WilliamCloud.deleteCatalogFood(item.id);
            else await window.WilliamCloud.deleteCatalogSupplement(item.id);
            showToast('Položka odstraněna z katalogu.');
          } catch (_) {}
        });
        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        row.appendChild(actions);
      }

      listEl.appendChild(row);
    });
  }

  function openCatalogItemForm(existingItem = null) {
    const form = document.getElementById('cat-mgr-form');
    catMgrState.editingId = existingItem ? existingItem.id : null;
    catMgrState.editingItem = existingItem ? JSON.parse(JSON.stringify(existingItem)) : null;
    form.hidden = false;

    if (catMgrState.tab === 'brands') {
      form.innerHTML = `
        <strong>${existingItem ? 'Upravit značku' : 'Nová značka'}</strong>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-b-name">Název *</label><input id="cm-b-name" required maxlength="100" value="${escapeHtml(existingItem?.name || '')}"></div>
          <div class="field-group"><label for="cm-b-kind">Typ</label>
            <select id="cm-b-kind" ${existingItem ? 'disabled' : ''}>
              <option value="food" ${existingItem?.kind !== 'supplement' ? 'selected' : ''}>Krmivo</option>
              <option value="supplement" ${existingItem?.kind === 'supplement' ? 'selected' : ''}>Doplňky stravy</option>
            </select>
          </div>
        </div>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-b-country">Země původu</label><input id="cm-b-country" maxlength="80" value="${escapeHtml(existingItem?.country || '')}"></div>
          <div class="field-group"><label for="cm-b-tier">Kategorie kvality</label>
            <select id="cm-b-tier">
              <option value="holistic-superpremium">Holistické / superprémiové</option>
              <option value="cold-pressed-natural">Lisované za studena</option>
              <option value="complete-wet-natural">Kompletní mokré / konzervy</option>
              <option value="human-grade-cooked">Šetrně vařená strava</option>
              <option value="freeze-dried-raw">Lyofilizovaný BARF</option>
              <option value="raw-barf">Syrový BARF</option>
            </select>
          </div>
        </div>
        <div class="seg-grid-2">
          <button type="button" class="btn-secondary" id="cm-cancel-btn">Zrušit</button>
          <button type="submit" class="btn-primary">Uložit značku</button>
        </div>
      `;
      if (existingItem?.qualityTier && existingItem.qualityTier !== 'supplement') {
        document.getElementById('cm-b-tier').value = existingItem.qualityTier;
      }
    } else if (catMgrState.tab === 'foods') {
      const brandOpts = Object.values(Catalog.FOOD_BRANDS)
        .map(b => `<option value="${escapeHtml(b.id)}" ${existingItem?.brandId === b.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
        .join('');
      form.innerHTML = `
        <strong>${existingItem ? 'Upravit krmivo / ochucovadlo' : 'Nové krmivo / ochucovadlo'}</strong>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-f-name">Název produktu *</label><input id="cm-f-name" required maxlength="160" value="${escapeHtml(existingItem?.name || '')}"></div>
          <div class="field-group"><label for="cm-f-brand">Značka *</label><select id="cm-f-brand" required>${brandOpts}</select></div>
        </div>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-f-role">Role v kalkulačce</label>
            <select id="cm-f-role" ${existingItem ? 'disabled' : ''}>
              <option value="base" ${existingItem?.role !== 'topper' ? 'selected' : ''}>Hlavní krmivo</option>
              <option value="topper" ${existingItem?.role === 'topper' ? 'selected' : ''}>Ochucovadlo / doplňkové</option>
            </select>
          </div>
          <div class="field-group"><label for="cm-f-group">Skupina / typ</label>
            <select id="cm-f-group">
              <option value="kibble">Granule</option>
              <option value="cooked">Vařená strava</option>
              <option value="wet_complete">Kompletní konzerva</option>
              <option value="freeze_dried">BARF / lyofilizované</option>
              <option value="konzerva_cap">Doplňková konzerva</option>
              <option value="pastika">Paštika</option>
              <option value="omacka">Omáčka</option>
            </select>
          </div>
        </div>
        <div class="catalog-mgr-grid-3">
          <div class="field-group"><label for="cm-f-kcal">kcal / 100 g *</label><input id="cm-f-kcal" type="number" step="0.1" min="1" max="1500" required value="${existingItem?.kcal ?? 380}"></div>
          <div class="field-group"><label for="cm-f-ca">Vápník Ca (%)</label><input id="cm-f-ca" type="number" step="0.01" min="0" max="100" value="${existingItem?.caPct ?? 1.2}"></div>
          <div class="field-group"><label for="cm-f-p">Fosfor P (%)</label><input id="cm-f-p" type="number" step="0.01" min="0" max="100" value="${existingItem?.pPct ?? 0.95}"></div>
        </div>
        <div class="seg-grid-2">
          <button type="button" class="btn-secondary" id="cm-cancel-btn">Zrušit</button>
          <button type="submit" class="btn-primary">Uložit produkt</button>
        </div>
      `;
      if (existingItem?.groupKey) document.getElementById('cm-f-group').value = existingItem.groupKey;
      else if (existingItem?.category) document.getElementById('cm-f-group').value = existingItem.category;
    } else {
      const brandOpts = Object.values(Catalog.SUPPLEMENT_BRANDS)
        .map(b => `<option value="${escapeHtml(b.id)}" ${existingItem?.brandId === b.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
        .join('');
      form.innerHTML = `
        <strong>${existingItem ? 'Upravit doplněk stravy' : 'Nový doplněk stravy'}</strong>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-s-name">Název *</label><input id="cm-s-name" required maxlength="140" value="${escapeHtml(existingItem?.name || '')}"></div>
          <div class="field-group"><label for="cm-s-brand">Značka *</label><select id="cm-s-brand" required>${brandOpts}</select></div>
        </div>
        <div class="seg-grid-2">
          <div class="field-group"><label for="cm-s-role">Účel / štítek</label><input id="cm-s-role" maxlength="120" value="${escapeHtml(existingItem?.roleLabel || '')}"></div>
          <div class="field-group"><label for="cm-s-timing">Časování</label>
            <select id="cm-s-timing">
              <option value="bf" ${existingItem?.mealTiming === 'bf' ? 'selected' : ''}>Ke snídani</option>
              <option value="dn" ${existingItem?.mealTiming === 'dn' ? 'selected' : ''}>K večeři</option>
              <option value="both_equal" ${existingItem?.mealTiming === 'both_equal' ? 'selected' : ''}>Rozdělit rovnoměrně</option>
            </select>
          </div>
        </div>
        <div class="catalog-mgr-grid-3">
          <div class="field-group"><label for="cm-s-mode">Režim dávkování</label>
            <select id="cm-s-mode">
              <option value="per_kg" ${existingItem?.dosing?.mode === 'per_kg' ? 'selected' : ''}>Na kg váhy</option>
              <option value="fixed_daily" ${existingItem?.dosing?.mode === 'fixed_daily' ? 'selected' : ''}>Fixní denní</option>
            </select>
          </div>
          <div class="field-group"><label for="cm-s-amount">Množství *</label><input id="cm-s-amount" type="number" step="0.01" min="0.01" max="10000" required value="${existingItem?.dosing?.mode === 'fixed_daily' ? (existingItem?.dosing?.fixedAmount ?? 1) : (existingItem?.dosing?.amountPerKg ?? 0.5)}"></div>
          <div class="field-group"><label for="cm-s-unit">Jednotka</label><input id="cm-s-unit" maxlength="12" value="${escapeHtml(existingItem?.dosing?.unit || 'g')}"></div>
        </div>
        <div class="seg-grid-2">
          <button type="button" class="btn-secondary" id="cm-cancel-btn">Zrušit</button>
          <button type="submit" class="btn-primary">Uložit doplněk</button>
        </div>
      `;
    }

    document.getElementById('cm-cancel-btn')?.addEventListener('click', () => {
      form.hidden = true;
    });
  }

  async function handleSaveCatalogItem(e) {
    e.preventDefault();
    if (!window.WilliamCloud) return;
    const prev = catMgrState.editingItem || null;
    try {
      if (catMgrState.tab === 'brands') {
        const name = document.getElementById('cm-b-name').value.trim();
        const kind = prev ? prev.kind : document.getElementById('cm-b-kind').value;
        await window.WilliamCloud.upsertCatalogBrand({
          ...(prev || {}),
          id: catMgrState.editingId || null,
          name,
          kind,
          country: document.getElementById('cm-b-country').value.trim(),
          qualityTier: kind === 'supplement' ? 'supplement' : document.getElementById('cm-b-tier').value,
          enabled: prev ? prev.enabled !== false : true
        });
      } else if (catMgrState.tab === 'foods') {
        const name = document.getElementById('cm-f-name').value.trim();
        const role = prev ? prev.role : document.getElementById('cm-f-role').value;
        const groupKey = document.getElementById('cm-f-group').value;
        await window.WilliamCloud.upsertCatalogFood({
          ...(prev || {}),
          id: catMgrState.editingId || null,
          brandId: document.getElementById('cm-f-brand').value,
          name,
          role,
          groupKey,
          category: groupKey,
          groupLabel: prev?.groupLabel || (groupKey === 'cooked' ? 'Vařená strava' : (groupKey === 'kibble' ? 'Granule' : (groupKey === 'wet_complete' ? 'Kompletní konzervy' : (groupKey === 'freeze_dried' ? 'BARF' : 'Ochucovadla')))),
          kcal: parseFloat(document.getElementById('cm-f-kcal').value) || 100,
          caPct: parseFloat(document.getElementById('cm-f-ca').value) || 0,
          pPct: parseFloat(document.getElementById('cm-f-p').value) || 0,
          isCooked: groupKey === 'cooked',
          maxKcalShare: role === 'topper' ? (prev?.maxKcalShare ?? 0.10) : null
        });
      } else {
        const name = document.getElementById('cm-s-name').value.trim();
        const mode = document.getElementById('cm-s-mode').value;
        const maxAmt = mode === 'per_kg' ? 1000 : 10000;
        const amount = Math.min(maxAmt, Math.max(0.01, parseFloat(document.getElementById('cm-s-amount').value) || 1));
        const unit = document.getElementById('cm-s-unit').value.trim() || 'g';
        await window.WilliamCloud.upsertCatalogSupplement({
          ...(prev || {}),
          id: catMgrState.editingId || null,
          brandId: document.getElementById('cm-s-brand').value,
          name,
          roleLabel: document.getElementById('cm-s-role').value.trim(),
          mealTiming: document.getElementById('cm-s-timing').value,
          dosing: {
            ...(prev?.dosing || {}),
            mode,
            amountPerKg: mode === 'per_kg' ? amount : 0,
            fixedAmount: mode === 'fixed_daily' ? amount : 0,
            unit,
            decimals: prev?.dosing?.decimals ?? 1,
            ruleSummary: mode === 'per_kg' ? `${amount} ${unit} / kg / den` : `${amount} ${unit} / den`
          },
          nutrientsPerUnit: prev?.nutrientsPerUnit || {}
        });
      }
      document.getElementById('cat-mgr-form').hidden = true;
      catMgrState.editingItem = null;
      showToast('Položka uložena do katalogu.');
    } catch (_) {}
  }

  /* ==========================================================================
   * 8. INICIALIZACE A POSLUCHAČE UDÁLOSTÍ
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

    // Header utility bar & auth
    document.getElementById('btn-google-signin')?.addEventListener('click', () => window.WilliamCloud?.signIn?.().catch(() => {}));
    document.getElementById('btn-google-signout')?.addEventListener('click', () => window.WilliamCloud?.signOut?.());
    document.getElementById('header-dog-select')?.addEventListener('change', e => {
      if (VetKarta?.setActiveProfile) VetKarta.setActiveProfile(e.target.value);
    });
    document.getElementById('btn-add-dog')?.addEventListener('click', () => openFeedingRegimeDialog({ isNewDog: true }));
    document.getElementById('btn-open-feeding-regime')?.addEventListener('click', () => openFeedingRegimeDialog({ isNewDog: false }));
    document.getElementById('btn-open-sharing')?.addEventListener('click', openSharingDialog);
    document.getElementById('btn-open-catalog-mgr')?.addEventListener('click', () => openCatalogManagerDialog('brands'));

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

    document.getElementById('btn-share-partner').addEventListener('click', openSharingDialog);

    // Nastavení doplňků stravy (<dialog>)
    const suppDialog = document.getElementById('supplements-dialog');
    const openSuppSettings = () => {
      renderSupplementSettingsDialog();
      suppDialog.returnValue = '';
      suppDialog.showModal();
    };
    const closeSuppSettings = () => {
      suppDialog.close();
    };

    document.getElementById('btn-open-supp-settings').addEventListener('click', openSuppSettings);
    document.getElementById('btn-open-supp-settings-alt').addEventListener('click', openSuppSettings);
    document.getElementById('btn-close-supp-dialog').addEventListener('click', closeSuppSettings);
    document.getElementById('btn-done-supp-dialog').addEventListener('click', closeSuppSettings);

    document.getElementById('btn-reset-supp-defaults').addEventListener('click', () => {
      appState.enabledSupplements = {};
      appState.suppTiming = {};
      saveStateToLocalStorage();
      updateUI();
      renderSupplementSettingsDialog();
      showToast('Obnoveny výchozí doplňky (Movement Junior + Imunovital Junior).');
    });

    // Dialog: Krmný režim / nový pes
    document.getElementById('form-feeding-regime')?.addEventListener('submit', handleSaveFeedingRegime);
    document.getElementById('btn-fr-open-catalog')?.addEventListener('click', () => {
      document.getElementById('dialog-feeding-regime').close();
      openCatalogManagerDialog('brands');
    });

    // Dialog: Sdílení a přístup
    document.getElementById('btn-policy-all')?.addEventListener('click', () => {
      if (!window.WilliamCloud?.isAdminUser?.()) return;
      sharingDraft.joinPolicy = 'all_authenticated';
      renderSharingDialog();
    });
    document.getElementById('btn-policy-invite')?.addEventListener('click', () => {
      sharingDraft.joinPolicy = 'invite_only';
      renderSharingDialog();
    });
    document.getElementById('btn-add-invite-email')?.addEventListener('click', () => {
      const inp = document.getElementById('input-invite-email');
      const email = String(inp.value || '').trim().toLowerCase();
      if (email.length < 3 || email.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/.test(email)) {
        showToast('Zadejte platnou e-mailovou adresu (max. 120 znaků).');
        return;
      }
      if (sharingDraft.invitedEmails.length >= 20 && !sharingDraft.invitedEmails.includes(email)) {
        showToast('Lze pozvat nejvýše 20 e-mailových adres na profil.');
        return;
      }
      if (!sharingDraft.invitedEmails.includes(email)) {
        sharingDraft.invitedEmails.push(email);
      }
      inp.value = '';
      renderSharingDialog();
    });
    document.getElementById('btn-save-sharing')?.addEventListener('click', async () => {
      if (!window.WilliamCloud || !sharingDraft.dogId) return;
      try {
        await window.WilliamCloud.updateDogSharing(sharingDraft.dogId, {
          joinPolicy: sharingDraft.joinPolicy,
          invitedEmails: sharingDraft.invitedEmails
        });
        document.getElementById('dialog-sharing').close();
        showToast('Nastavení přístupu uloženo.');
      } catch (_) {}
    });
    document.getElementById('btn-copy-app-url')?.addEventListener('click', async () => {
      const url = document.getElementById('input-app-share-url').value;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(url);
        } else {
          document.getElementById('input-app-share-url').select();
          document.execCommand('copy');
        }
        showToast('Odkaz zkopírován do schránky.');
      } catch (_) {
        showToast('Odkaz se nepodařilo zkopírovat.');
      }
    });

    // Dialog: Správa katalogu
    ['brands', 'foods', 'supplements'].forEach(tab => {
      document.getElementById(`cat-tab-${tab}`)?.addEventListener('click', () => {
        catMgrState.tab = tab;
        catMgrState.editingId = null;
        document.getElementById('cat-mgr-form').hidden = true;
        renderCatalogManagerDialog();
      });
    });
    document.getElementById('cat-mgr-search')?.addEventListener('input', e => {
      catMgrState.search = e.target.value;
      renderCatalogManagerDialog();
    });
    document.getElementById('btn-cat-new-item')?.addEventListener('click', () => openCatalogItemForm(null));
    document.getElementById('cat-mgr-form')?.addEventListener('submit', handleSaveCatalogItem);

    // Časovač otevřeného vlhkého / vařeného krmiva (48 h)
    document.getElementById('btn-open-fresh-now').addEventListener('click', () => {
      const mainObj = Catalog.BASE_FOODS_BY_ID[Catalog.resolveBaseFoodId(appState.selectedBase)];
      const topperObj = Catalog.TOPPERS_BY_ID[Catalog.resolveTopperId(appState.selectedTopper)];
      const target = (topperObj && topperObj.category !== 'none' && topperObj.openShelfLifeHours)
        ? topperObj
        : (mainObj && mainObj.openShelfLifeHours ? mainObj : null);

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
      openFeedingRegimeOnboarding: opts => openFeedingRegimeDialog(opts || { isNewDog: true, forceOnboarding: true }),
      onAuthStateUpdated(authSnap) {
        storagePersistent = Boolean(authSnap?.user);
        renderHeaderDogsAndAuth(authSnap);
      },
      onCloudCatalogUpdated() {
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        const catDlg = document.getElementById('dialog-catalog-manager');
        if (catDlg && catDlg.open) renderCatalogManagerDialog();
        const suppDlg = document.getElementById('supplements-dialog');
        if (suppDlg && suppDlg.open) renderSupplementSettingsDialog();
        updateUI();
      },
      onCloudDogsUpdated(dogs, activeId) {
        renderHeaderDogSwitcher(dogs, activeId);
        const activeChanged = activeId !== lastCloudDogId;
        lastCloudDogId = activeId;
        if (activeChanged && feedingSaveTimer) {
          clearTimeout(feedingSaveTimer);
          feedingSaveTimer = null;
        }
        const activeDog = (dogs || []).find(d => d.id === activeId);
        const hasPendingLocalFeeding = !activeChanged && (feedingSaveTimer !== null || inFlightFeedingSaves > 0);
        if (activeDog && activeDog.feeding && !hasPendingLocalFeeding) {
          applyFeedingConfig(activeDog.feeding);
        }
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        const dateEl = document.getElementById('input-weigh-date');
        if (dateEl) dateEl.min = getActiveBirthDate();
        updateUI(true);
      },
      onCloudInvitesUpdated(invites) {
        const inviteBanner = document.getElementById('auth-alert-banner');
        if (!inviteBanner) return;
        const first = Array.isArray(invites) && invites.length > 0 ? invites[0] : null;
        if (first && first.dogId) {
          inviteBanner.hidden = false;
          inviteBanner.style.display = 'flex';
          inviteBanner.dataset.inviteBanner = '1';
          inviteBanner.innerHTML = '';
          const span = document.createElement('span');
          span.textContent = `Máte pozvánku ke sdílenému profilu „${first.dogName || 'Sdílený profil'}“.`;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-primary btn-compact';
          btn.textContent = 'Přijmout pozvánku';
          btn.addEventListener('click', () => {
            window.WilliamCloud.acceptDogInvite(first.dogId).catch(() => {});
          });
          const declineBtn = document.createElement('button');
          declineBtn.type = 'button';
          declineBtn.className = 'btn-secondary btn-compact';
          declineBtn.textContent = 'Odmítnout';
          declineBtn.addEventListener('click', () => {
            window.WilliamCloud.declineDogInvite(first.dogId).catch(() => {});
          });
          inviteBanner.appendChild(span);
          inviteBanner.appendChild(btn);
          inviteBanner.appendChild(declineBtn);
        } else if (inviteBanner.dataset.inviteBanner === '1') {
          inviteBanner.hidden = true;
          inviteBanner.style.display = 'none';
          delete inviteBanner.dataset.inviteBanner;
        }
      },
      onCloudWeighingsUpdated(dogId, list) {
        const sanitized = sanitizeWeighingList(list);
        if (sanitized.length > 0) {
          appState.weighings = sanitized;
        } else {
          appState.weighings = [];
        }
        updateUI();
      },
      onCloudSignedOut() {
        if (feedingSaveTimer) {
          clearTimeout(feedingSaveTimer);
          feedingSaveTimer = null;
        }
        lastCloudDogId = null;
        const inviteBanner = document.getElementById('auth-alert-banner');
        if (inviteBanner && inviteBanner.dataset.inviteBanner === '1') {
          inviteBanner.hidden = true;
          inviteBanner.style.display = 'none';
          delete inviteBanner.dataset.inviteBanner;
        }
        appState.weighings = DEFAULT_WEIGHINGS.map(w => ({ ...w }));
        appState.feedingStyle = 'mixed';
        appState.mealSchedule = '2x_60_40';
        appState.allowedBrands = [];
        appState.baseBrandFilter = 'all';
        appState.topperBrandFilter = 'all';
        appState.selectedBase = 'kibble_kureci';
        appState.selectedTopper = 'none';
        appState.topperMode = 'none';
        appState.mealType = 'bf';
        appState.bcsOffset = 0;
        appState.boost15 = false;
        appState.enabledSupplements = {};
        appState.suppTiming = {};
        appState.selectedPackSizeByBase = {};
        appState.openContainers = [];
        appState.suppChecks = createFreshSuppChecks(Engine.getTodayLocalDate());
        preAuthBaseline = JSON.parse(JSON.stringify(serializeFeedingState()));
        renderHeaderDogSwitcher([], null);
        if (VetKarta?.setCloudProfiles) {
          VetKarta.setCloudProfiles([VetKarta.createDefaultWilliamProfile()], VetKarta.DEFAULT_PROFILE_ID);
        }
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        updateUI();
      },
      flushPendingFeedingSave,
      getWeightSummary() {
        const dogMeta = getActiveDogMeta();
        const todayStr = Engine.getTodayLocalDate();
        const sorted = [...appState.weighings].sort((a, b) => a.date.localeCompare(b.date));
        return {
          projectedKg: Engine.getProjectedWeight(todayStr, appState.weighings, dogMeta.birthDate, dogMeta),
          latestWeighing: sorted.length > 0 ? { ...sorted[sorted.length - 1] } : null,
          birthDate: dogMeta.birthDate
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
          ...serializeFeedingState(),
          weighings: appState.weighings.map(w => ({ ...w }))
        };
      },
      restoreNutritionAndWeighingsBackup(data) {
        if (!data || typeof data !== 'object') return;
        applyFeedingConfig(data);
        if (Array.isArray(data.weighings)) {
          const sanitized = sanitizeWeighingList(data.weighings);
          if (sanitized.length > 0) appState.weighings = sanitized;
        }
        renderBrandControls();
        populateBaseFoodSelect();
        populateTopperSelect();
        updateUI();
      }
    };
  }

  function initApp() {
    loadStateFromLocalStorage();
    preAuthBaseline = JSON.parse(JSON.stringify(serializeFeedingState()));
    renderBrandControls();
    populateBaseFoodSelect();
    populateTopperSelect();

    const dateEl = document.getElementById('input-weigh-date');
    const todayStr = Engine.getTodayLocalDate();
    dateEl.min = getActiveBirthDate();
    dateEl.max = todayStr;
    dateEl.value = todayStr;

    renderHeaderDogsAndAuth({ user: null, syncStatus: 'signed_out', authReady: false });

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
