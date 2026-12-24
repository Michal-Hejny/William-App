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
    const days = diffCalendarDays(birthDateStr, dateStr);
    return Math.max(0.1, days / 7.0);
  }

  function pluralizeWeeksCzech(weeks) {
    if (weeks === 1) return 'týden';
    if (weeks >= 2 && weeks <= 4) return 'týdny';
    return 'týdnů';
  }

  function formatAgeCzech(dateStr, birthDateStr = BIRTH_DATE_STR) {
    const rawDays = diffCalendarDays(birthDateStr, dateStr);
    if (rawDays < 0) return 'před narozením';
    const weeks = Math.floor(rawDays / 7);
    const remDays = rawDays % 7;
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
    if (!weighings || weighings.length < 2) {
      return { paceFactor: 1.0, stagnated: false };
    }
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    let earlier = null;
    for (let i = sorted.length - 2; i >= 0; i--) {
      if (diffCalendarDays(sorted[i].date, latest.date) >= 5) {
        earlier = sorted[i];
        break;
      }
    }
    if (!earlier) return { paceFactor: 1.0, stagnated: false };

    const earlierFrac = getFediafGrowthFraction(Math.max(1, getAgeInWeeks(earlier.date, birthDateStr)));
    const latestFrac = getFediafGrowthFraction(Math.max(1, getAgeInWeeks(latest.date, birthDateStr)));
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

  function estimateAdultWeight(weighings, birthDateStr = BIRTH_DATE_STR) {
    if (!weighings || weighings.length === 0) return 4.20;
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const lastAgeW = getAgeInWeeks(last.date, birthDateStr);
    const lastFrac = getFediafGrowthFraction(Math.max(1, lastAgeW));
    const rawAdult = last.weight / lastFrac;
    const baseAdult = Math.min(10.0, Math.max(2.5, rawAdult));
    const { paceFactor } = analyzeGrowthTrend(sorted, birthDateStr);
    const est = last.weight + (baseAdult * (1.0 - lastFrac)) * paceFactor;
    return Math.min(10.0, Math.max(2.5, est));
  }

  /**
   * Spojitá projekce hmotnosti pro libovolný věk v týdnech (prochází přesně bodem posledního vážení).
   */
  function getProjectedWeightAtWeeks(targetAgeW, weighings, birthDateStr = BIRTH_DATE_STR) {
    const clampedW = Math.max(0.1, targetAgeW);
    const targetFrac = getFediafGrowthFraction(Math.max(1, clampedW));

    if (!weighings || weighings.length === 0) {
      return 4.20 * targetFrac;
    }

    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const lastAgeW = getAgeInWeeks(last.date, birthDateStr);
    const lastFrac = getFediafGrowthFraction(Math.max(1, lastAgeW));
    const rawAdultAtLast = last.weight / lastFrac;

    if (clampedW <= lastAgeW) {
      // Přesné ukotvení tak, aby v bodě clampedW === lastAgeW platilo proj === last.weight bez skoku
      return Math.max(0.3, rawAdultAtLast * targetFrac);
    }

    const baseAdult = Math.min(10.0, Math.max(2.5, rawAdultAtLast));
    const { paceFactor } = analyzeGrowthTrend(sorted, birthDateStr);
    const projected = last.weight + (baseAdult * (targetFrac - lastFrac)) * paceFactor;
    return Math.max(0.3, projected);
  }

  function getProjectedWeight(targetDateStr, weighings, birthDateStr = BIRTH_DATE_STR) {
    const targetAgeW = getAgeInWeeks(targetDateStr, birthDateStr);
    return getProjectedWeightAtWeeks(targetAgeW, weighings, birthDateStr);
  }

  function checkWalthamRapidGain(weighings, birthDateStr = BIRTH_DATE_STR) {
    if (!weighings || weighings.length < 2) return { warning: false, pctIncrease: 0 };
    const sorted = [...weighings].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];

    for (let i = sorted.length - 2; i >= 0; i--) {
      const prev = sorted[i];
      if (diffCalendarDays(prev.date, latest.date) >= 7) {
        const estPrevAdult = prev.weight / getFediafGrowthFraction(Math.max(1, getAgeInWeeks(prev.date, birthDateStr)));
        const estLatestAdult = latest.weight / getFediafGrowthFraction(Math.max(1, getAgeInWeeks(latest.date, birthDateStr)));
        const pctIncrease = ((estLatestAdult - estPrevAdult) / estPrevAdult) * 100;
        if (pctIncrease > 15.0) {
          return { warning: true, pctIncrease: Math.round(pctIncrease) };
        }
      }
    }
    return { warning: false, pctIncrease: 0 };
  }

  /**
   * Výpočet celodenní potřeby energie (kcal/den) – C0 spojitý přechod:
   *   - <= 14 týdnů: rovnice FEDIAF 2025 pro štěňata (254,1 - 135,0 * p) * BW^0,75 (strop 220 kcal/kg^0,75)
   *   - > 14 týdnů: plynulá lineární interpolace na empirická data malých plemen Bradley et al. (2021, Table 1):
   *       18. týden = 159,4 kcal/kg^0,75 (667,0 kJ)
   *       22. týden = 139,8 kcal/kg^0,75 (585,1 kJ)
   *       26. týden = 119,6 kcal/kg^0,75 (500,3 kJ)
   *       52. týden = 110,1 kcal/kg^0,75 (460,6 kJ)
   */
  function calculateDailyKcalTarget(todayDateStr, weighings, bcsOffset = 0, boost15 = false, birthDateStr = BIRTH_DATE_STR) {
    const ageWeeks = getAgeInWeeks(todayDateStr, birthDateStr);
    const weightKg = getProjectedWeightAtWeeks(ageWeeks, weighings, birthDateStr);
    const adultKg = estimateAdultWeight(weighings, birthDateStr);
    const p = Math.min(1.0, weightKg / adultKg);
    const mbw = Math.pow(weightKg, 0.75);

    // Spojitá kotva přesně ve 14,0. týdnu pro aktuální růstovou trajektorii štěněte (žádný skok!)
    const weightAt14 = getProjectedWeightAtWeeks(14.0, weighings, birthDateStr);
    const pAt14 = Math.min(1.0, weightAt14 / adultKg);
    const anchorAt14 = Math.min(220.0, Math.max(170.0, 254.1 - 135.0 * pAt14));

    let kcalPerMbw = 110.1;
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

    const boostMultiplier = boost15 ? 1.15 : 1.0;
    return kcalPerMbw * mbw * (1.0 + bcsOffset) * boostMultiplier;
  }

  /* ==========================================================================
   * 3. VÝPOČET DOPLŇKŮ STRAVY PRO VYBRANOU PORCI (SNÍDANĚ / VEČEŘE)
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

  function getSupplementMealShare(mealTiming, mealType, mealCalorieShare) {
    if (mealTiming === 'bf') return mealType === 'bf' ? 1.0 : 0.0;
    if (mealTiming === 'dn') return mealType === 'dn' ? 1.0 : 0.0;
    if (mealTiming === 'both_proportional') return mealCalorieShare;
    if (mealTiming === 'both_equal') return 0.50;
    return 0.0;
  }

  /**
   * Vypočte aktivní doplňky pro zvolené jídlo ('bf' | 'dn') a jejich celkový nutriční přínos.
   */
  function computeMealSupplements(activeSupplements, weightKg, ageWeeks, mealType, mealCalorieShare) {
    const itemsForThisMeal = [];
    const itemsForOtherMeal = [];
    const totals = { kcal: 0, caG: 0, pG: 0, vitD3Iu: 0 };

    (activeSupplements || []).forEach(supp => {
      if (supp.minAgeWeeks && ageWeeks < supp.minAgeWeeks) return;
      if (supp.maxAgeWeeks && ageWeeks > supp.maxAgeWeeks) return;

      const dailyDose = computeSupplementDailyDose(supp, weightKg);
      if (dailyDose <= 0) return;

      const share = getSupplementMealShare(supp.mealTiming, mealType, mealCalorieShare);
      if (share <= 0) {
        itemsForOtherMeal.push(supp);
        return;
      }

      const mealDose = dailyDose * share;
      const kcal = mealDose * (supp.nutrientsPerUnit.kcal || 0);
      const caG = mealDose * (supp.nutrientsPerUnit.caG || 0);
      const pG = mealDose * (supp.nutrientsPerUnit.pG || 0);
      const vitD3Iu = mealDose * (supp.nutrientsPerUnit.vitD3Iu || 0);

      totals.kcal += kcal;
      totals.caG += caG;
      totals.pG += pG;
      totals.vitD3Iu += vitD3Iu;

      itemsForThisMeal.push({
        supplement: supp,
        dailyDose,
        mealDose,
        doseText: formatDoseCzech(mealDose, supp.dosing.unit, supp.dosing.decimals),
        measureText: formatSupplementMeasure(mealDose, supp.dosing.measure),
        nutrients: { kcal, caG, pG, vitD3Iu }
      });
    });

    return {
      itemsForThisMeal,
      itemsForOtherMeal,
      totals
    };
  }

  /* ==========================================================================
   * 4. MINERÁLNÍ NORMY FEDIAF 2025 & BEZPEČNOSTNÍ AUTOPILOT OCHUCOVADEL
   * ========================================================================== */
  /**
   * Oficiální normy FEDIAF (září 2025, Table III-3b) na 1000 kcal ME pro štěňata malých plemen (<= 15 kg):
   *   - Raný růst (< 14 týdnů): Ca 2,50–4,00 g, P >= 2,25 g, FEDIAF Ca:P 1,00–1,60 : 1
   *   - Pozdní růst (>= 14 týdnů): Ca 2,00–4,50 g, P >= 1,75 g, FEDIAF Ca:P 1,00–1,80 : 1
   *   - Vitamín D3 (celý růst): min. 138 IU / 1000 kcal ME (552 IU/kg sušiny)
   * Ortopedické cílové pásmo kalkulačky pro míchání s ochucovadly: 1,10 : 1 až 1,60 : 1 (s 10% bezpečnostní rezervou nad FEDIAF minimem 1,00 : 1).
   */
  function getFediafPuppyMineralNorms(ageWeeks) {
    const isLateGrowth = ageWeeks >= 14.0;
    return {
      isLateGrowth,
      stageLabel: isLateGrowth ? 'FEDIAF pozdní růst (≥ 14. týden)' : 'FEDIAF raný růst (< 14. týden)',
      shortStageLabel: isLateGrowth ? 'FEDIAF pozdní růst' : 'FEDIAF raný růst',
      minCaPer1000: isLateGrowth ? 2.00 : 2.50,
      maxCaPer1000: isLateGrowth ? 4.50 : 4.00,
      minPPer1000: isLateGrowth ? 1.75 : 2.25,
      fediafMinRatio: 1.00,
      fediafMaxRatio: isLateGrowth ? 1.80 : 1.60,
      safeTargetMinRatio: 1.10,
      safeTargetMaxRatio: isLateGrowth ? 1.65 : 1.60,
      minVitD3Per1000: 138.0
    };
  }

  function computeMaxSafeTopperGrams(mainFood, topper, mealTargetKcal, weightKg, ageWeeks, mealShare, suppTotals = { kcal: 0, caG: 0, pG: 0, vitD3Iu: 0 }) {
    const norms = getFediafPuppyMineralNorms(ageWeeks);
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
  function evaluateServedBowl(mainFood, rawMainG, topper, actualTopperG, suppTotals, ageWeeks) {
    const norms = getFediafPuppyMineralNorms(ageWeeks);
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
        `Nízký vápník (Ca): ${caPer1000.toFixed(2)} g / 1000 kcal (chybí ${missPct} % do štěněcího minima FEDIAF ${norms.minCaPer1000.toFixed(2)} g).`
      );
      isCritical = true;
    } else if (caPer1000 > norms.maxCaPer1000) {
      mineralIssues.push(
        `Nadbytek vápníku (Ca): ${caPer1000.toFixed(2)} g / 1000 kcal (překračuje horní limit FEDIAF ${norms.maxCaPer1000.toFixed(2)} g pro štěně).`
      );
      isCritical = true;
    }

    if (pPer1000 < norms.minPPer1000) {
      const missPct = Math.round(((norms.minPPer1000 - pPer1000) / norms.minPPer1000) * 100);
      mineralIssues.push(
        `Nízký fosfor (P): ${pPer1000.toFixed(2)} g / 1000 kcal (chybí ${missPct} % do štěněcího minima FEDIAF ${norms.minPPer1000.toFixed(2)} g).`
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
        `Poměr Ca:P na okraji tolerance (${ratio.toFixed(2)} : 1; doporučené ortopedické pásmo je ${norms.safeTargetMinRatio.toFixed(2).replace('.', ',')}–${norms.safeTargetMaxRatio.toFixed(2).replace('.', ',')} : 1).`
      );
    }

    if (mainFood.highFat) {
      isCritical = true;
    }

    const vitD3DeficitPct = vitD3Per1000 < norms.minVitD3Per1000
      ? Math.round(((norms.minVitD3Per1000 - vitD3Per1000) / norms.minVitD3Per1000) * 100)
      : 0;

    let severity = 'ok';
    if (mainFood.isCooked) {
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
    computeMaxSafeTopperGrams,
    evaluateServedBowl
  });

  root.WilliamEngine = WilliamEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WilliamEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
