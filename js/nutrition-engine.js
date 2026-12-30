/**
 * KRÁLOVSKÁ KALKULAČKA KRMENÍ – VĚDECKÉ VÝPOČETNÍ JÁDRO
 * ======================================================
 * Čisté (pure) výpočetní funkce bez závislosti na DOMu:
 *   - Kalendářní výpočty věku (UTC, odolné vůči posunu letního/zimního času) + česká skloňování
 *   - Alometrická růstová křivka FEDIAF (září 2025) pro malá plemena (<= 7 kg dospělé váhy)
 *   - Plynulá (C0 spojitá) energetická křivka FEDIAF 2025 -> Bradley et al. (2021, WALTHAM)
 *   - Dynamická agregace doplňků stravy (dávkování, časování snídaně/večeře, Ca, P, Vit D3, kcal)
 *   - Autopilot bezpečné gramáže ochucovadel a analýza deficitů vařené stravy dle FEDIAF 2025
 */
(function (root) {
  'use strict';

  const BIRTH_DATE_STR = '2026-08-31';

  const MEAL_SCHEDULES = Object.freeze({
    '2x_60_40': Object.freeze([
      Object.freeze({ key: 'bf', label: 'Snídaně', share: 0.60 }),
      Object.freeze({ key: 'dn', label: 'Večeře', share: 0.40 })
    ]),
    '2x_50_50': Object.freeze([
      Object.freeze({ key: 'bf', label: 'Snídaně', share: 0.50 }),
      Object.freeze({ key: 'dn', label: 'Večeře', share: 0.50 })
    ]),
    '3x_35_35_30': Object.freeze([
      Object.freeze({ key: 'bf', label: 'Snídaně', share: 0.35 }),
      Object.freeze({ key: 'lunch', label: 'Oběd', share: 0.35 }),
      Object.freeze({ key: 'dn', label: 'Večeře', share: 0.30 })
    ]),
    '1x_100': Object.freeze([
      Object.freeze({ key: 'bf', label: 'Denní dávka', share: 1.00 })
    ])
  });

  function resolveBirthAndMeta(birthOrMeta) {
    if (birthOrMeta && typeof birthOrMeta === 'object') {
      return {
        birthDateStr: birthOrMeta.birthDate || BIRTH_DATE_STR,
        targetAdultKg: Number(birthOrMeta.targetAdultKg) > 0 ? Math.min(90.0, Math.max(0.8, Number(birthOrMeta.targetAdultKg))) : 0,
        activityLevel: birthOrMeta.activityLevel || 'puppy_standard',
        neutered: Boolean(birthOrMeta.neutered)
      };
    }
    return {
      birthDateStr: typeof birthOrMeta === 'string' && birthOrMeta ? birthOrMeta : BIRTH_DATE_STR,
      targetAdultKg: 0,
      activityLevel: 'puppy_standard',
      neutered: false
    };
  }

  function getAdultThresholdWeeks(adultKg) {
    return adultKg > 25 ? 70.0 : 52.0;
  }

  function isAdultDog(ageWeeks, adultKg = 4.2) {
    return ageWeeks >= getAdultThresholdWeeks(adultKg);
  }

  /* ==========================================================================
   * 1. DATUMY, VĚK A ČESKÉ FORMÁTOVÁNÍ
   * ========================================================================== */
  function parseLocalDate(dateStr) {
    const parts = String(dateStr).split('-');
    return new Date(Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
  }

  function getTodayLocalDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function diffCalendarDays(d1Str, d2Str) {
    const d1 = parseLocalDate(d1Str);
    const d2 = parseLocalDate(d2Str);
    return Math.round((d2 - d1) / 86400000);
  }

  function getAgeInWeeks(dateStr, birthDateStr = BIRTH_DATE_STR) {
    const { birthDateStr: bd } = resolveBirthAndMeta(birthDateStr);
    const days = diffCalendarDays(bd, dateStr);
    return Math.max(0.1, days / 7.0);
  }

  function pluralizeWeeksCzech(weeks) {
    if (weeks === 1) return 'týden';
    if (weeks >= 2 && weeks <= 4) return 'týdny';
    return 'týdnů';
  }

  function formatAgeCzech(dateStr, birthDateStr = BIRTH_DATE_STR) {
    const { birthDateStr: bd } = resolveBirthAndMeta(birthDateStr);
    const rawDays = diffCalendarDays(bd, dateStr);
    if (rawDays < 0) return 'před narozením';
    const weeks = Math.floor(rawDays / 7);
    const remDays = rawDays % 7;
    if (weeks >= 104) {
      const years = Math.floor(weeks / 52.1775);
      const months = Math.floor((rawDays - Math.round(years * 365.25)) / 30.4375);
      const yearWord = years === 1 ? 'rok' : (years >= 2 && years <= 4 ? 'roky' : 'let');
      if (months > 0) return `${years} ${yearWord} ${months} měs.`;
      return `${years} ${yearWord}`;
    }
    return `${weeks} ${pluralizeWeeksCzech(weeks)} ${remDays} d`;
  }

  function formatScoopFraction(measures) {
    if (measures < 0.20) return '≈ cca ⅕ odměrky';
    if (measures < 0.29) return '≈ ¼ odměrky';
    if (measures < 0.37) return '≈ ⅓ odměrky';
    if (measures < 0.45) return '≈ cca ⅖ odměrky';
    if (measures < 0.55) return '≈ ½ odměrky';
    if (measures < 0.67) return '≈ cca ⅗ odměrky';
    if (measures < 0.85) return '≈ ¾ odměrky';
    if (measures < 1.12) return '≈ 1 odměrka';
    if (measures < 1.38) return '≈ 1¼ odměrky';
    if (measures < 1.65) return '≈ 1½ odměrky';
    return `≈ ${measures.toFixed(1).replace('.', ',')} odměrky`;
  }

  function formatDoseCzech(amount, unit = 'g', decimals = 2) {
    return `${amount.toFixed(decimals).replace('.', ',')} ${unit}`;
  }

  function formatSupplementMeasure(doseAmount, measureCfg) {
    if (!measureCfg || !(measureCfg.unitsPerMeasure > 0)) return '';
    const count = doseAmount / measureCfg.unitsPerMeasure;
    if (measureCfg.formatter === 'scoopFraction') {
      return formatScoopFraction(count);
    }
    return `≈ ${count.toFixed(1).replace('.', ',')} ${measureCfg.name || ''}`.trim();
  }

  /* ==========================================================================
   * 2. RŮSTOVÝ A ENERGETICKÝ MODEL (FEDIAF 2025 + BRADLEY ET AL. 2021)
   * ========================================================================== */
  function getFediafGrowthFraction(ageWeeks) {
    if (ageWeeks >= 49) return 1.00;
    if (ageWeeks >= 8) {
      const frac = (36.92 * Math.log(ageWeeks) - 43.57) / 100.0;
      return Math.min(1.0, Math.max(0.30, frac));
    }
    const frac0 = 0.036;
    const frac8 = (36.92 * Math.log(8) - 43.57) / 100.0;
    return frac0 + (Math.max(0, ageWeeks) / 8.0) * (frac8 - frac0);
  }

  function analyzeGrowthTrend(weighings, birthDateStr = BIRTH_DATE_STR) {
    const { birthDateStr: bd } = resolveBirthAndMeta(birthDateStr);
    if (!weighings || weighings.length < 2) {
      return { paceFactor: 1.0, stagnated: false };
    }
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    if (isAdultDog(getAgeInWeeks(latest.date, bd))) {
      return { paceFactor: 1.0, stagnated: false };
    }
    let earlier = null;
    for (let i = sorted.length - 2; i >= 0; i--) {
      if (diffCalendarDays(sorted[i].date, latest.date) >= 5) {
        earlier = sorted[i];
        break;
      }
    }
    if (!earlier) return { paceFactor: 1.0, stagnated: false };

    const earlierFrac = getFediafGrowthFraction(Math.max(1, getAgeInWeeks(earlier.date, bd)));
    const latestFrac = getFediafGrowthFraction(Math.max(1, getAgeInWeeks(latest.date, bd)));
    const expectedDelta = (earlier.weight / earlierFrac) * (latestFrac - earlierFrac);
    if (expectedDelta <= 0.01) return { paceFactor: 1.0, stagnated: false };

    const actualDelta = latest.weight - earlier.weight;
    if (actualDelta <= 0) {
      // Pojistka při stagnaci: křivka nikdy neprojektuje úbytek váhy rostoucího štěněte
      return { paceFactor: 1.0, stagnated: true };
    }

    const rawRatio = actualDelta / expectedDelta;
    const boundedFactor = Math.min(1.15, Math.max(0.85, rawRatio));
    return { paceFactor: boundedFactor, stagnated: false };
  }

  function estimateAdultWeight(weighings, birthDateStr = BIRTH_DATE_STR, dogMeta = null) {
    const meta = dogMeta ? resolveBirthAndMeta({ ...dogMeta, birthDate: birthDateStr }) : resolveBirthAndMeta(birthDateStr);
    if (!weighings || weighings.length === 0) {
      return meta.targetAdultKg > 0 ? meta.targetAdultKg : 4.20;
    }
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const lastAgeW = getAgeInWeeks(last.date, meta.birthDateStr);
    if (meta.targetAdultKg > 0 && lastAgeW < getAdultThresholdWeeks(meta.targetAdultKg)) {
      return meta.targetAdultKg;
    }
    if (lastAgeW >= getAdultThresholdWeeks(last.weight)) {
      return Math.min(90.0, Math.max(0.8, last.weight));
    }
    const lastFrac = getFediafGrowthFraction(Math.max(1, lastAgeW));
    const rawAdult = last.weight / lastFrac;
    const maxCap = rawAdult <= 10.0 ? 10.0 : 90.0;
    const baseAdult = Math.min(maxCap, Math.max(2.5, rawAdult));
    const { paceFactor } = analyzeGrowthTrend(sorted, meta.birthDateStr);
    const est = last.weight + (baseAdult * (1.0 - lastFrac)) * paceFactor;
    return Math.min(maxCap, Math.max(2.5, est));
  }

  /**
   * Spojitá projekce hmotnosti pro libovolný věk v týdnech (prochází přesně bodem posledního vážení).
   */
  function getProjectedWeightAtWeeks(targetAgeW, weighings, birthDateStr = BIRTH_DATE_STR, dogMeta = null) {
    const meta = dogMeta ? resolveBirthAndMeta({ ...dogMeta, birthDate: birthDateStr }) : resolveBirthAndMeta(birthDateStr);
    const clampedW = Math.max(0.1, targetAgeW);
    const targetFrac = getFediafGrowthFraction(Math.max(1, clampedW));

    if (!weighings || weighings.length === 0) {
      const anchor = meta.targetAdultKg > 0 ? meta.targetAdultKg : 4.20;
      return isAdultDog(clampedW, anchor) ? anchor : anchor * targetFrac;
    }

    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const lastAgeW = getAgeInWeeks(last.date, meta.birthDateStr);
    const adultEst = meta.targetAdultKg > 0 ? meta.targetAdultKg : last.weight;
    if (isAdultDog(lastAgeW, adultEst) || isAdultDog(clampedW, adultEst)) {
      if (lastAgeW >= getAdultThresholdWeeks(adultEst)) {
        return Math.max(0.4, last.weight);
      }
    }

    const lastFrac = getFediafGrowthFraction(Math.max(1, lastAgeW));
    const rawAdultAtLast = last.weight / lastFrac;

    if (clampedW <= lastAgeW) {
      // Přesné ukotvení tak, aby v bodě clampedW === lastAgeW platilo proj === last.weight bez skoku
      return Math.max(0.3, rawAdultAtLast * targetFrac);
    }

    const maxCap = meta.targetAdultKg > 0 ? 90.0 : (rawAdultAtLast <= 10.0 ? 10.0 : 90.0);
    const baseAdult = meta.targetAdultKg > 0
      ? meta.targetAdultKg
      : Math.min(maxCap, Math.max(2.5, rawAdultAtLast));
    const { paceFactor } = analyzeGrowthTrend(sorted, meta.birthDateStr);
    const projected = last.weight + (baseAdult * (targetFrac - lastFrac)) * paceFactor;
    return Math.max(0.3, projected);
  }

  function getProjectedWeight(targetDateStr, weighings, birthDateStr = BIRTH_DATE_STR, dogMeta = null) {
    const meta = dogMeta ? resolveBirthAndMeta({ ...dogMeta, birthDate: birthDateStr }) : resolveBirthAndMeta(birthDateStr);
    const targetAgeW = getAgeInWeeks(targetDateStr, meta.birthDateStr);
    return getProjectedWeightAtWeeks(targetAgeW, weighings, meta.birthDateStr, meta);
  }

  function checkWalthamRapidGain(weighings, birthDateStr = BIRTH_DATE_STR, dogMeta = null) {
    const meta = dogMeta ? resolveBirthAndMeta({ ...dogMeta, birthDate: birthDateStr }) : resolveBirthAndMeta(birthDateStr);
    if (!weighings || weighings.length < 2) return { warning: false, pctIncrease: 0 };
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    if (isAdultDog(getAgeInWeeks(latest.date, meta.birthDateStr), meta.targetAdultKg || latest.weight)) {
      return { warning: false, pctIncrease: 0 };
    }

    for (let i = sorted.length - 2; i >= 0; i--) {
      const prev = sorted[i];
      if (diffCalendarDays(prev.date, latest.date) >= 7) {
        const estPrevAdult = prev.weight / getFediafGrowthFraction(Math.max(1, getAgeInWeeks(prev.date, meta.birthDateStr)));
        const estLatestAdult = latest.weight / getFediafGrowthFraction(Math.max(1, getAgeInWeeks(latest.date, meta.birthDateStr)));
        const pctIncrease = ((estLatestAdult - estPrevAdult) / estPrevAdult) * 100;
        if (pctIncrease > 15.0) {
          return { warning: true, pctIncrease: Math.round(pctIncrease) };
        }
      }
    }
    return { warning: false, pctIncrease: 0 };
  }

  /**
   * Výpočet celodenní potřeby energie (kcal/den) – C0 spojitý přechod pro štěňata i dospělé psy.
   */
  function calculateDailyKcalTarget(todayDateStr, weighings, bcsOffset = 0, boost15 = false, birthDateStr = BIRTH_DATE_STR, dogMeta = null) {
    const meta = dogMeta ? resolveBirthAndMeta({ ...dogMeta, birthDate: birthDateStr }) : resolveBirthAndMeta(birthDateStr);
    const ageWeeks = getAgeInWeeks(todayDateStr, meta.birthDateStr);
    const weightKg = getProjectedWeightAtWeeks(ageWeeks, weighings, meta.birthDateStr, meta);
    const adultKg = estimateAdultWeight(weighings, meta.birthDateStr, meta);
    const mbw = Math.pow(weightKg, 0.75);

    let kcalPerMbw = 110.1;
    if (isAdultDog(ageWeeks, adultKg)) {
      if (meta.activityLevel === 'adult_active') kcalPerMbw = 130.0;
      else if (meta.activityLevel === 'adult_senior') kcalPerMbw = 95.0;
      else kcalPerMbw = 110.1;
    } else {
      const p = Math.min(1.0, weightKg / adultKg);
      // Spojitá kotva přesně ve 14,0. týdnu pro aktuální růstovou trajektorii štěněte (žádný skok!)
      const weightAt14 = getProjectedWeightAtWeeks(14.0, weighings, meta.birthDateStr, meta);
      const pAt14 = Math.min(1.0, weightAt14 / adultKg);
      const anchorAt14 = Math.min(220.0, Math.max(170.0, 254.1 - 135.0 * pAt14));

      if (ageWeeks <= 14.0) {
        kcalPerMbw = Math.min(220.0, Math.max(170.0, 254.1 - 135.0 * p));
      } else if (ageWeeks <= 18.0) {
        const ratio = (ageWeeks - 14.0) / 4.0;
        kcalPerMbw = anchorAt14 + ratio * (159.4 - anchorAt14);
      } else if (ageWeeks <= 22.0) {
        const ratio = (ageWeeks - 18.0) / 4.0;
        kcalPerMbw = 159.4 + ratio * (139.8 - 159.4);
      } else if (ageWeeks <= 26.0) {
        const ratio = (ageWeeks - 22.0) / 4.0;
        kcalPerMbw = 139.8 + ratio * (119.6 - 139.8);
      } else if (ageWeeks <= 52.0) {
        const ratio = (ageWeeks - 26.0) / 26.0;
        kcalPerMbw = 119.6 + ratio * (110.1 - 119.6);
      } else {
        kcalPerMbw = 110.1;
      }
    }

    const boostMultiplier = boost15 ? 1.15 : 1.0;
    return kcalPerMbw * mbw * (1.0 + bcsOffset) * boostMultiplier;
  }

  /* ==========================================================================
   * 3. VÝPOČET DOPLŇKŮ STRAVY PRO VYBRANOU PORCI (SNÍDANĚ / OBĚD / VEČEŘE)
   * ========================================================================== */
  function computeSupplementDailyDose(supp, weightKg) {
    const cfg = supp.dosing;
    if (cfg.mode === 'per_kg') {
      return weightKg * cfg.amountPerKg;
    }
    if (cfg.mode === 'fixed_daily') {
      return cfg.fixedAmount;
    }
    if (cfg.mode === 'weight_brackets' && Array.isArray(cfg.brackets) && cfg.brackets.length > 0) {
      for (const b of cfg.brackets) {
        if (weightKg <= b.maxKg) return b.dose;
      }
      return cfg.brackets[cfg.brackets.length - 1].dose;
    }
    return 0;
  }

  function getSupplementMealShare(mealTiming, mealType, mealCalorieShare, mealSchedule = '2x_60_40') {
    if (mealSchedule === '1x_100') return 1.0;
    if (mealTiming === 'bf') return mealType === 'bf' ? 1.0 : 0.0;
    if (mealTiming === 'dn') return mealType === 'dn' ? 1.0 : 0.0;
    if (mealTiming === 'both_proportional') return mealCalorieShare;
    if (mealTiming === 'both_equal') {
      return mealSchedule === '3x_35_35_30' ? (1.0 / 3.0) : 0.50;
    }
    return 0.0;
  }

  /**
   * Vypočte aktivní doplňky pro zvolené jídlo ('bf' | 'dn') a jejich kompletní nutriční přínos.
   * Podporuje uživatelské přepsání časování (`timingOverrides[suppId] = 'bf' | 'dn' | 'both_equal'`).
   */
  function computeMealSupplements(activeSupplements, weightKg, ageWeeks, mealType, mealCalorieShare, timingOverrides = null, mealSchedule = '2x_60_40') {
    const itemsForThisMeal = [];
    const itemsForOtherMeal = [];
    const ageSkippedItems = [];
    const totals = {
      kcal: 0, caG: 0, pG: 0,
      vitAIu: 0, vitD3Iu: 0, vitEMg: 0, vitCMg: 0, biotinUg: 0,
      znMg: 0, cuMg: 0, feMg: 0, mnMg: 0, iMg: 0, seUg: 0, epaDhaMg: 0
    };

    (activeSupplements || []).forEach(supp => {
      if (supp.minAgeWeeks && ageWeeks < supp.minAgeWeeks) {
        ageSkippedItems.push(supp);
        return;
      }
      if (supp.maxAgeWeeks && ageWeeks > supp.maxAgeWeeks) {
        ageSkippedItems.push(supp);
        return;
      }

      const dailyDose = computeSupplementDailyDose(supp, weightKg);
      if (dailyDose <= 0) return;

      const effectiveTiming = (timingOverrides && timingOverrides[supp.id]) || supp.mealTiming;
      const share = getSupplementMealShare(effectiveTiming, mealType, mealCalorieShare, mealSchedule);
      if (share <= 0) {
        itemsForOtherMeal.push(supp);
        return;
      }

      const mealDose = dailyDose * share;
      const npu = supp.nutrientsPerUnit || {};
      const nutrients = {
        kcal: mealDose * (npu.kcal || 0),
        caG: mealDose * (npu.caG || 0),
        pG: mealDose * (npu.pG || 0),
        vitAIu: mealDose * (npu.vitAIu || 0),
        vitD3Iu: mealDose * (npu.vitD3Iu || 0),
        vitEMg: mealDose * (npu.vitEMg || 0),
        vitCMg: mealDose * (npu.vitCMg || 0),
        biotinUg: mealDose * (npu.biotinUg || 0),
        znMg: mealDose * (npu.znMg || 0),
        cuMg: mealDose * (npu.cuMg || 0),
        feMg: mealDose * (npu.feMg || 0),
        mnMg: mealDose * (npu.mnMg || 0),
        iMg: mealDose * (npu.iMg || 0),
        seUg: mealDose * (npu.seUg || 0),
        epaDhaMg: mealDose * (npu.epaDhaMg || 0)
      };

      Object.keys(totals).forEach(k => {
        totals[k] += nutrients[k];
      });

      itemsForThisMeal.push({
        supplement: supp,
        effectiveTiming,
        dailyDose,
        mealDose,
        doseText: formatDoseCzech(mealDose, supp.dosing.unit, supp.dosing.decimals),
        measureText: formatSupplementMeasure(mealDose, supp.dosing.measure),
        nutrients
      });
    });

    return {
      itemsForThisMeal,
      itemsForOtherMeal,
      ageSkippedItems,
      totals
    };
  }

  /* ==========================================================================
   * 4. MINERÁLNÍ & MIKRONUTRIENTOVÉ NORMY FEDIAF 2025 (TABLE III-3b)
   * ========================================================================== */
  function getFediafPuppyMineralNorms(ageWeeks, adultKg = 4.2) {
    if (isAdultDog(ageWeeks, adultKg)) {
      return {
        isAdult: true,
        isLateGrowth: true,
        stageLabel: 'FEDIAF dospělý pes',
        shortStageLabel: 'FEDIAF dospělý pes',
        minCaPer1000: 1.25,
        maxCaPer1000: 6.25,
        minPPer1000: 1.00,
        fediafMinRatio: 1.00,
        fediafMaxRatio: 2.00,
        safeTargetMinRatio: 1.00,
        safeTargetMaxRatio: 2.00,
        minVitD3Per1000: 138.0
      };
    }
    const isLateGrowth = ageWeeks >= 14.0;
    const isLargeBreed = adultKg > 25;
    return {
      isAdult: false,
      isLateGrowth,
      stageLabel: isLateGrowth ? 'FEDIAF pozdní růst (≥ 14. týden)' : 'FEDIAF raný růst (< 14. týden)',
      shortStageLabel: isLateGrowth ? 'FEDIAF pozdní růst' : 'FEDIAF raný růst',
      minCaPer1000: isLateGrowth ? 2.00 : 2.50,
      maxCaPer1000: isLargeBreed ? 4.00 : (isLateGrowth ? 4.50 : 4.00),
      minPPer1000: isLateGrowth ? 1.75 : 2.25,
      fediafMinRatio: 1.00,
      fediafMaxRatio: isLateGrowth ? 1.80 : 1.60,
      safeTargetMinRatio: 1.10,
      safeTargetMaxRatio: isLateGrowth ? 1.65 : 1.60,
      minVitD3Per1000: 138.0
    };
  }

  /**
   * Kompletní seznam klíčových vitamínů, minerálů a omega-3 dle FEDIAF 2025 (Table III-3b, na 1000 kcal ME).
   */
  function getFediafMicronutrientNorms(ageWeeks, adultKg = 4.2) {
    if (isAdultDog(ageWeeks, adultKg)) {
      return [
        { key: 'caG',      label: 'Vápník (Ca)',       group: 'Makrominerály', unit: 'g',  decimals: 2, min: 1.25, max: 6.25,   role: 'Údržba kostí a zubů dospělého psa' },
        { key: 'pG',       label: 'Fosfor (P)',        group: 'Makrominerály', unit: 'g',  decimals: 2, min: 1.00, max: 4.00,   role: 'Rovnováha s vápníkem' },
        { key: 'vitAIu',   label: 'Vitamín A',         group: 'Vitamíny',      unit: 'IU', decimals: 0, min: 1250, max: 100000, role: 'Zrak, sliznice, kůže a imunita' },
        { key: 'vitD3Iu',  label: 'Vitamín D3',        group: 'Vitamíny',      unit: 'IU', decimals: 0, min: 138,  max: 568,    role: 'Vstřebávání vápníku a fosforu' },
        { key: 'vitEMg',   label: 'Vitamín E',         group: 'Vitamíny',      unit: 'mg', decimals: 1, min: 7.5,  max: null,   role: 'Antioxidant, ochrana buněk a svalů' },
        { key: 'znMg',     label: 'Zinek (Zn)',        group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 15.0, max: 71.0,   role: 'Kůže, srst, imunita a hojení' },
        { key: 'cuMg',     label: 'Měď (Cu)',          group: 'Stopové prvky', unit: 'mg', decimals: 2, min: 1.50, max: 7.10,   role: 'Krvetvorba, pigmentace a kolagen' },
        { key: 'feMg',     label: 'Železo (Fe)',       group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 7.5,  max: 355.0,  role: 'Přenos kyslíku a krvetvorba' },
        { key: 'mnMg',     label: 'Mangan (Mn)',       group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 1.2,  max: 42.6,   role: 'Podpora chrupavek a pojivové tkáně' },
        { key: 'iMg',      label: 'Jód (I)',           group: 'Stopové prvky', unit: 'mg', decimals: 2, min: 0.22, max: 2.80,   role: 'Funkce štítné žlázy' },
        { key: 'seUg',     label: 'Selen (Se)',        group: 'Stopové prvky', unit: 'µg', decimals: 1, min: 45.0, max: 142.0,  role: 'Antioxidační ochrana a imunita' },
        { key: 'epaDhaMg', label: 'Omega-3 EPA+DHA',   group: 'Mastné kyseliny', unit: 'mg', decimals: 0, min: 100, max: 3700,  role: 'Kůže, srst, klouby a srdce' }
      ];
    }
    const isLate = ageWeeks >= 14.0;
    const isLargeBreed = adultKg > 25;
    return [
      { key: 'caG',      label: 'Vápník (Ca)',       group: 'Makrominerály', unit: 'g',  decimals: 2, min: isLate ? 2.00 : 2.50, max: isLargeBreed ? 4.00 : (isLate ? 4.50 : 4.00), role: 'Kosti, zuby a vývoj páteře' },
      { key: 'pG',       label: 'Fosfor (P)',        group: 'Makrominerály', unit: 'g',  decimals: 2, min: isLate ? 1.75 : 2.25, max: 4.00,                 role: 'Mineralizace kostry v rovnováze s Ca' },
      { key: 'vitAIu',   label: 'Vitamín A',         group: 'Vitamíny',      unit: 'IU', decimals: 0, min: 1250,                 max: 100000,               role: 'Zrak, sliznice, kůže a imunita' },
      { key: 'vitD3Iu',  label: 'Vitamín D3',        group: 'Vitamíny',      unit: 'IU', decimals: 0, min: 138,                  max: 568,                  role: 'Vstřebávání vápníku a fosforu' },
      { key: 'vitEMg',   label: 'Vitamín E',         group: 'Vitamíny',      unit: 'mg', decimals: 1, min: 12.5,                 max: null,                 role: 'Antioxidant, ochrana buněk a svalů' },
      { key: 'znMg',     label: 'Zinek (Zn)',        group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 25.0,                 max: 71.0,                 role: 'Kůže, srst, imunita a hojení' },
      { key: 'cuMg',     label: 'Měď (Cu)',          group: 'Stopové prvky', unit: 'mg', decimals: 2, min: 2.75,                 max: 7.10,                 role: 'Krvetvorba, pigmentace a kolagen' },
      { key: 'feMg',     label: 'Železo (Fe)',       group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 22.0,                 max: 355.0,                role: 'Přenos kyslíku a krvetvorba' },
      { key: 'mnMg',     label: 'Mangan (Mn)',       group: 'Stopové prvky', unit: 'mg', decimals: 1, min: 1.4,                  max: 42.6,                 role: 'Vývoj chrupavek a kostní tkáně' },
      { key: 'iMg',      label: 'Jód (I)',           group: 'Stopové prvky', unit: 'mg', decimals: 2, min: 0.38,                 max: 2.80,                 role: 'Funkce štítné žlázy (pozor na přebytek z řas)' },
      { key: 'seUg',     label: 'Selen (Se)',        group: 'Stopové prvky', unit: 'µg', decimals: 1, min: 87.5,                 max: 142.0,                role: 'Antioxidační ochrana a imunita' },
      { key: 'epaDhaMg', label: 'Omega-3 EPA+DHA',   group: 'Mastné kyseliny', unit: 'mg', decimals: 0, min: 130,                max: 3700,                 role: 'Vývoj mozku, zraku a protizánětlivý účinek' }
    ];
  }

  /**
   * Vyhodnotí celodenní bilanci vitamínů, minerálů a omega-3 na 1000 kcal ME
   * ze zvoleného hlavního krmiva, ochucovadla a všech aktivních doplňků stravy.
   */
  function evaluateDailyMicronutrients(mainFood, dailyMainG, topper, dailyTopperG, activeSupplements, weightKg, ageWeeks, adultKg = 4.2) {
    const norms = getFediafMicronutrientNorms(ageWeeks, adultKg);
    const suppDailyTotals = {
      kcal: 0, caG: 0, pG: 0,
      vitAIu: 0, vitD3Iu: 0, vitEMg: 0, vitCMg: 0, biotinUg: 0,
      znMg: 0, cuMg: 0, feMg: 0, mnMg: 0, iMg: 0, seUg: 0, epaDhaMg: 0
    };

    const activeContributingSupps = [];
    (activeSupplements || []).forEach(supp => {
      if (supp.minAgeWeeks && ageWeeks < supp.minAgeWeeks) return;
      if (supp.maxAgeWeeks && ageWeeks > supp.maxAgeWeeks) return;
      const dailyDose = computeSupplementDailyDose(supp, weightKg);
      if (dailyDose <= 0) return;
      activeContributingSupps.push({ supp, dailyDose });
      const npu = supp.nutrientsPerUnit || {};
      Object.keys(suppDailyTotals).forEach(k => {
        suppDailyTotals[k] += dailyDose * (npu[k] || 0);
      });
    });

    const mainKcal = (dailyMainG / 100.0) * mainFood.kcal;
    const topperKcal = (topper && dailyTopperG > 0) ? (dailyTopperG / 100.0) * topper.kcal : 0;
    const totalKcal = Math.max(1.0, mainKcal + topperKcal + suppDailyTotals.kcal);
    const factor1000 = 1000.0 / totalKcal;

    const mainM = mainFood.micronutrientsPerKg || {};
    const topM = (topper && topper.micronutrientsPerKg) || {};

    const rawDaily = {
      caG: (dailyMainG / 100.0) * mainFood.caPct + (topper ? (dailyTopperG / 100.0) * topper.caPct : 0) + suppDailyTotals.caG,
      pG: (dailyMainG / 100.0) * mainFood.pPct + (topper ? (dailyTopperG / 100.0) * topper.pPct : 0) + suppDailyTotals.pG
    };

    ['vitAIu', 'vitD3Iu', 'vitEMg', 'znMg', 'cuMg', 'feMg', 'mnMg', 'iMg', 'seUg', 'epaDhaMg'].forEach(key => {
      const fromMain = (dailyMainG / 1000.0) * (mainM[key] || 0);
      const fromTop = (topper && dailyTopperG > 0) ? (dailyTopperG / 1000.0) * (topM[key] || 0) : 0;
      rawDaily[key] = fromMain + fromTop + (suppDailyTotals[key] || 0);
    });

    const rows = norms.map(n => {
      const per1000 = (rawDaily[n.key] || 0) * factor1000;
      const suppPer1000 = (suppDailyTotals[n.key] || 0) * factor1000;
      let status = 'ok';
      if (n.max !== null && per1000 > n.max) {
        status = 'high';
      } else if (per1000 < n.min) {
        status = 'low';
      } else if (n.max !== null && per1000 > n.max * 0.85) {
        status = 'near_high';
      }
      const pctOfMin = n.min > 0 ? Math.round((per1000 / n.min) * 100) : 100;
      return {
        ...n,
        per1000,
        suppPer1000,
        pctOfMin,
        status
      };
    });

    const alerts = [];
    rows.forEach(r => {
      if (r.status === 'high') {
        alerts.push({
          level: 'danger',
          text: `Překročen limit ${r.label}: ${r.per1000.toFixed(r.decimals).replace('.', ',')} ${r.unit} / 1000 kcal (max. ${r.max.toFixed(r.decimals).replace('.', ',')} ${r.unit}).`
        });
      }
    });

    const lowCount = rows.filter(r => r.status === 'low').length;
    const highCount = rows.filter(r => r.status === 'high').length;

    return {
      totalKcal,
      rows,
      alerts,
      lowCount,
      highCount,
      okCount: rows.length - lowCount - highCount,
      suppDailyTotals
    };
  }

  /**
   * Vypočítá výdrž balení krmiva nebo doplňku ve dnech při aktuální denní spotřebě.
   */
  function computePackDuration(dailyAmount, packSizeUnits) {
    if (!(dailyAmount > 0) || !(packSizeUnits > 0)) {
      return { days: 0, weeks: 0, months: 0, label: '--' };
    }
    const days = Math.floor(packSizeUnits / dailyAmount);
    const weeks = +(days / 7).toFixed(1);
    const months = +(days / 30.4).toFixed(1);
    let label = '';
    if (days < 1) {
      label = 'méně než 1 den';
    } else if (days === 1) {
      label = '1 den';
    } else if (days <= 4) {
      label = `${days} dny`;
    } else if (days < 60) {
      label = `${days} dní`;
    } else {
      label = `${days} dní (≈ ${String(months).replace('.', ',')} měs.)`;
    }
    return { days, weeks, months, label };
  }

  function computeMaxSafeTopperGrams(mainFood, topper, mealTargetKcal, weightKg, ageWeeks, mealShare, suppTotals = { kcal: 0, caG: 0, pG: 0, vitD3Iu: 0 }, adultKg = 4.2) {
    const norms = getFediafPuppyMineralNorms(ageWeeks, adultKg);
    const foodTargetKcal = Math.max(1.0, mealTargetKcal - (suppTotals.kcal || 0));

    if (!topper || topper.category === 'none' || topper.kcal <= 0) {
      const baseG0 = (foodTargetKcal / mainFood.kcal) * 100.0;
      const ca0 = (baseG0 / 100.0) * mainFood.caPct + (suppTotals.caG || 0);
      const p0 = (baseG0 / 100.0) * mainFood.pPct + (suppTotals.pG || 0);
      return {
        maxSafeGrams: 0,
        caToPRatio: (ca0 / Math.max(0.0001, p0)).toFixed(2),
        isLateGrowth: norms.isLateGrowth,
        norms
      };
    }

    // 1. Kalorický strop ochucovadla (10 % u doplňkových krmiv, 20–50 % u vařené stravy dle receptury)
    const maxKcalShare = topper.maxKcalShare ?? 0.10;
    const maxTopperKcalAllowed = foodTargetKcal * maxKcalShare;

    // 2. Fyzický denní limit výrobce rozdělený podle podílu porce (např. 5 g/kg/den paštika, 8 ml/kg/den omáčka)
    const physicalMaxGrams = topper.maxDailyPerKg
      ? Math.floor(topper.maxDailyPerKg * weightKg * mealShare)
      : 9999;

    // Zkontrolujeme, zda samotné hlavní krmivo splňuje normu (u nevyvážené vařené stravy necháme limit jen na kcal/fyzickém stropu a vypíšeme varování v kartě)
    const pureMainG = (foodTargetKcal / mainFood.kcal) * 100.0;
    const pureCaG = (pureMainG / 100.0) * mainFood.caPct + (suppTotals.caG || 0);
    const purePG = (pureMainG / 100.0) * mainFood.pPct + (suppTotals.pG || 0);
    const totalRefKcal = foodTargetKcal + (suppTotals.kcal || 0);
    const pureCaPer1000 = (pureCaG / totalRefKcal) * 1000.0;
    const purePPer1000 = (purePG / totalRefKcal) * 1000.0;
    const pureRatio = pureCaG / Math.max(0.0001, purePG);

    const baseAlreadyOutOfBounds = mainFood.isCooked && (
      pureCaPer1000 < norms.minCaPer1000 ||
      pureCaPer1000 > norms.maxCaPer1000 ||
      purePPer1000 < norms.minPPer1000 ||
      pureRatio < norms.safeTargetMinRatio ||
      pureRatio > norms.safeTargetMaxRatio
    );

    let maxSafeGrams = 0;
    let finalCaToPRatio = pureRatio;

    for (let g = 0; g <= 500; g++) {
      const topperKcal = (g / 100.0) * topper.kcal;
      if (topperKcal > maxTopperKcalAllowed) break;
      if (g > physicalMaxGrams) break;

      const remFoodKcal = Math.max(0, foodTargetKcal - topperKcal);
      const mainG = (remFoodKcal / mainFood.kcal) * 100.0;

      const caG = (mainG / 100.0) * mainFood.caPct + (g / 100.0) * topper.caPct + (suppTotals.caG || 0);
      const pG = (mainG / 100.0) * mainFood.pPct + (g / 100.0) * topper.pPct + (suppTotals.pG || 0);

      const mealKcalTotal = ((mainG / 100.0) * mainFood.kcal) + topperKcal + (suppTotals.kcal || 0);
      const caPer1000 = (caG / Math.max(1, mealKcalTotal)) * 1000.0;
      const pPer1000 = (pG / Math.max(1, mealKcalTotal)) * 1000.0;
      const caToP = caG / Math.max(0.0001, pG);

      if (baseAlreadyOutOfBounds) {
        maxSafeGrams = g;
        finalCaToPRatio = caToP;
      } else if (
        caPer1000 >= norms.minCaPer1000 &&
        caPer1000 <= norms.maxCaPer1000 &&
        pPer1000 >= norms.minPPer1000 &&
        caToP >= norms.safeTargetMinRatio &&
        caToP <= norms.safeTargetMaxRatio
      ) {
        maxSafeGrams = g;
        finalCaToPRatio = caToP;
      } else if (
        g > 0 &&
        (caToP < norms.safeTargetMinRatio || caPer1000 < norms.minCaPer1000 || pPer1000 < norms.minPPer1000)
      ) {
        break;
      }
    }

    return {
      maxSafeGrams,
      caToPRatio: finalCaToPRatio.toFixed(2),
      isLateGrowth: norms.isLateGrowth,
      norms
    };
  }

  /**
   * Detailní nutriční vyhodnocení skutečně naservírované misky (včetně vitamínu D3 a stopových prvků).
   */
  function evaluateServedBowl(mainFood, rawMainG, topper, actualTopperG, suppTotals, ageWeeks, adultKg = 4.2) {
    const norms = getFediafPuppyMineralNorms(ageWeeks, adultKg);
    const mainKcal = (rawMainG / 100.0) * mainFood.kcal;
    const topperKcal = topper ? (actualTopperG / 100.0) * topper.kcal : 0;
    const suppKcal = suppTotals?.kcal || 0;
    const actualMealKcal = Math.max(1.0, mainKcal + topperKcal + suppKcal);

    const actualCaG = (rawMainG / 100.0) * mainFood.caPct +
      (topper ? (actualTopperG / 100.0) * topper.caPct : 0) +
      (suppTotals?.caG || 0);

    const actualPG = (rawMainG / 100.0) * mainFood.pPct +
      (topper ? (actualTopperG / 100.0) * topper.pPct : 0) +
      (suppTotals?.pG || 0);

    const mainVitD3Iu = mainFood.vitD3IuPerKg ? (rawMainG / 1000.0) * mainFood.vitD3IuPerKg : 0;
    const topperVitD3Iu = (topper && topper.vitD3IuPerKg) ? (actualTopperG / 1000.0) * topper.vitD3IuPerKg : 0;
    const suppVitD3Iu = suppTotals?.vitD3Iu || 0;
    const actualVitD3Iu = mainVitD3Iu + topperVitD3Iu + suppVitD3Iu;

    const caPer1000 = (actualCaG / actualMealKcal) * 1000.0;
    const pPer1000 = (actualPG / actualMealKcal) * 1000.0;
    const ratio = actualCaG / Math.max(0.0001, actualPG);
    const vitD3Per1000 = (actualVitD3Iu / actualMealKcal) * 1000.0;

    const mineralIssues = [];
    let isCritical = false;

    if (caPer1000 < norms.minCaPer1000) {
      const missPct = Math.round(((norms.minCaPer1000 - caPer1000) / norms.minCaPer1000) * 100);
      mineralIssues.push(
        `Nízký vápník (Ca): ${caPer1000.toFixed(2)} g / 1000 kcal (chybí ${missPct} % do minima FEDIAF ${norms.minCaPer1000.toFixed(2)} g).`
      );
      isCritical = true;
    } else if (caPer1000 > norms.maxCaPer1000) {
      mineralIssues.push(
        `Nadbytek vápníku (Ca): ${caPer1000.toFixed(2)} g / 1000 kcal (překračuje horní limit FEDIAF ${norms.maxCaPer1000.toFixed(2)} g).`
      );
      isCritical = true;
    }

    if (pPer1000 < norms.minPPer1000) {
      const missPct = Math.round(((norms.minPPer1000 - pPer1000) / norms.minPPer1000) * 100);
      mineralIssues.push(
        `Nízký fosfor (P): ${pPer1000.toFixed(2)} g / 1000 kcal (chybí ${missPct} % do minima FEDIAF ${norms.minPPer1000.toFixed(2)} g).`
      );
      isCritical = true;
    }

    if (ratio < norms.fediafMinRatio || ratio > norms.fediafMaxRatio) {
      mineralIssues.push(
        `Poměr Ca:P mimo limit FEDIAF 2025 (${ratio.toFixed(2)} : 1 vs. povolené rozmezí ${norms.fediafMinRatio.toFixed(2).replace('.', ',')}–${norms.fediafMaxRatio.toFixed(2).replace('.', ',')} : 1).`
      );
      isCritical = true;
    } else if (ratio < norms.safeTargetMinRatio || ratio > norms.safeTargetMaxRatio) {
      mineralIssues.push(
        `Poměr Ca:P na okraji tolerance (${ratio.toFixed(2)} : 1; doporučené pásmo je ${norms.safeTargetMinRatio.toFixed(2).replace('.', ',')}–${norms.safeTargetMaxRatio.toFixed(2).replace('.', ',')} : 1).`
      );
    }

    if (mainFood.highFat && !norms.isAdult) {
      isCritical = true;
    }

    const vitD3DeficitPct = vitD3Per1000 < norms.minVitD3Per1000
      ? Math.round(((norms.minVitD3Per1000 - vitD3Per1000) / norms.minVitD3Per1000) * 100)
      : 0;

    let severity = 'ok';
    if (mainFood.isCooked && !norms.isAdult) {
      severity = isCritical ? 'danger' : 'warn';
    } else if (isCritical) {
      severity = 'danger';
    } else if (mineralIssues.length > 0) {
      severity = 'warn';
    }

    return {
      norms,
      actualMealKcal,
      actualCaG,
      actualPG,
      actualVitD3Iu,
      suppVitD3Iu,
      caPer1000,
      pPer1000,
      ratio,
      ratioFormatted: ratio.toFixed(2),
      vitD3Per1000,
      vitD3DeficitPct,
      mineralIssues,
      isCritical,
      severity
    };
  }

  const WilliamEngine = Object.freeze({
    BIRTH_DATE_STR,
    MEAL_SCHEDULES,
    isAdultDog,
    getAdultThresholdWeeks,
    parseLocalDate,
    getTodayLocalDate,
    diffCalendarDays,
    getAgeInWeeks,
    pluralizeWeeksCzech,
    formatAgeCzech,
    formatScoopFraction,
    formatDoseCzech,
    formatSupplementMeasure,
    getFediafGrowthFraction,
    analyzeGrowthTrend,
    estimateAdultWeight,
    getProjectedWeightAtWeeks,
    getProjectedWeight,
    checkWalthamRapidGain,
    calculateDailyKcalTarget,
    computeSupplementDailyDose,
    getSupplementMealShare,
    computeMealSupplements,
    getFediafPuppyMineralNorms,
    getFediafMicronutrientNorms,
    evaluateDailyMicronutrients,
    computePackDuration,
    computeMaxSafeTopperGrams,
    evaluateServedBowl
  });

  root.WilliamEngine = WilliamEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WilliamEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
