/**
 * KRÁLOVSKÁ KALKULAČKA KRMENÍ – ROZŠIŘITELNÝ KATALOG ZNAČEK, KRMIV A DOPLŇKŮ
 * ============================================================================
 * Tento modul tvoří jediný zdroj pravdy (Single Source of Truth) pro:
 *   1. Registr kvalitních značek krmiv (FOOD_BRANDS) s kontrolou kvality (QUALITY_GATE_CRITERIA)
 *   2. Katalog hlavních krmiv a ochucovadel (FOOD_PRODUCTS) – připravený na více značek
 *   3. Registr značek doplňků stravy (SUPPLEMENT_BRANDS) a katalog doplňků (SUPPLEMENTS_CATALOG)
 *
 * ZÁSADA KVALITY KRMIV:
 * Do katalogu lze registrovat výhradně ověřené superprémiové / holistické / přírodní značky,
 * které splňují všechna kritéria QUALITY_GATE_CRITERIA (jasně deklarované maso, žádná chemická
 * konzervace BHA/BHT, žádné levné náhražky/sója, transparentně deklarovaný vápník a fosfor).
 *
 * AKTUÁLNÍ OBSAH (stav 12/2026):
 *   - Krmiva a ochucovadla: pouze ověřený sortiment značky Yoggies (yoggies.cz)
 *   - Doplňky stravy: pouze aktivní štěněcí režim Canis Lab (Movement Junior, Imunovital Junior)
 *   (Struktura je plně připravena na okamžité přidání dalších kvalitních značek a doplňků.)
 */
(function (root) {
  'use strict';

  const ALLOWED_QUALITY_TIERS = [
    'cold-pressed-natural',   // Za studena lisované přírodní krmivo
    'human-grade-cooked',     // Šetrně vařená strava z potravinářských surovin
    'holistic-superpremium',  // Holistické superprémiové krmivo s vysokým podílem masa
    'freeze-dried-raw'        // Mrazem sušený (lyofilizovaný) kompletní BARF
  ];

  /**
   * Povinná vstupní kritéria pro registraci jakékoliv budoucí značky krmiva.
   */
  const QUALITY_GATE_CRITERIA = Object.freeze({
    transparentMeatDeclaration: 'Přesně deklarovaný druh, původ a % masa (žádné nekonkrétní „vedlejší produkty živočišného původu“).',
    noArtificialPreservatives: '100% bez chemických konzervantů (BHA, BHT, ethoxyquin, sorban draselný), umělých barviv a aromat.',
    noCheapFillersOrSoy: 'Bez pšeničného lepku, sóji, přidaného cukru a levných bílkovinných koncentrátů.',
    declaredMineralsForGrowth: 'Transparentně deklarovaný obsah vápníku (Ca), fosforu (P) a metabolizovatelné energie (kcal/100 g).'
  });

  const FOOD_BRANDS = {};
  const BASE_FOODS_BY_ID = {};
  const TOPPERS_BY_ID = {};

  const SUPPLEMENT_BRANDS = {};
  const SUPPLEMENTS_BY_ID = {};

  // Mapování starších ID z localStorage na aktuální ověřené receptury
  const LEGACY_BASE_ID_MAP = Object.freeze({
    kibble_kureci: 'kibble_kureci',
    kibble_active: 'kibble_active',
    kibble_jehneci: 'kibble_jehneci',
    kibble_kruti: 'kibble_kruti',
    main_varna_kruti: 'main_varna_kruti',
    main_varna_hovezi: 'main_varna_hovezi',
    main_varna_kureci: 'main_varna_kureci',
    main_varna_losos: 'main_varna_losos',
    main_varna_veprova: 'main_varna_veprova'
  });

  const LEGACY_TOPPER_ID_MAP = Object.freeze({
    none: 'none',
    konzerva_hovezi: 'konzerva_hovezi',
    konzerva_kruti_bataty: 'konzerva_kruti_bataty',
    konzerva_kruti_teleci: 'konzerva_kruti_teleci',
    konzerva_kachni: 'konzerva_kachni',
    konzerva_kozi: 'konzerva_kozi',
    konzerva_jehneci: 'konzerva_jehneci',
    konzerva_zverinova: 'konzerva_zverinova',
    konzerva_klokani: 'konzerva_klokani',
    pastika_veprova: 'pastika_veprova',
    pastika_hovezi: 'pastika_hovezi',
    pastika_kureci: 'pastika_kureci',
    pastika_kruti: 'pastika_kruti',
    pastika_losos: 'pastika_losos',
    omacka_kureci: 'omacka_kureci',
    omacka_zverinova: 'omacka_zverinova',
    omacka_hovezi: 'omacka_hovezi',
    omacka_rybi: 'omacka_rybi',
    omacka_zeleninova: 'omacka_zeleninova',
    varna_kruti: 'varna_kruti',
    varna_hovezi: 'varna_hovezi',
    varna_kureci: 'varna_kureci',
    varna_losos: 'varna_losos',
    varna_veprova: 'varna_veprova'
  });

  /**
   * Validuje, zda značka krmiva splňuje přísná kritéria kvality.
   */
  function validateFoodBrandQuality(brand) {
    if (!brand || typeof brand.id !== 'string' || !brand.id.trim()) {
      throw new Error('Značka krmiva musí mít platné textové ID.');
    }
    if (!ALLOWED_QUALITY_TIERS.includes(brand.qualityTier)) {
      throw new Error(
        `Značka "${brand.name || brand.id}" nemá povolenou třídu kvality (${brand.qualityTier}). Povoleny jsou pouze kvalitní třídy: ${ALLOWED_QUALITY_TIERS.join(', ')}.`
      );
    }
    const checks = brand.qualityChecklist || {};
    const requiredKeys = Object.keys(QUALITY_GATE_CRITERIA);
    for (const key of requiredKeys) {
      if (checks[key] !== true) {
        throw new Error(
          `Značka "${brand.name || brand.id}" nesplňuje povinné kritérium kvality "${key}": ${QUALITY_GATE_CRITERIA[key]}`
        );
      }
    }
    return true;
  }

  /**
   * Registruje kvalitní značku krmiva do katalogu.
   */
  function registerFoodBrand(brand) {
    validateFoodBrandQuality(brand);
    FOOD_BRANDS[brand.id] = Object.freeze({
      id: brand.id,
      name: brand.name,
      country: brand.country || '',
      website: brand.website || '',
      qualityTier: brand.qualityTier,
      qualityLabel: brand.qualityLabel || 'Superprémiová přírodní kvalita',
      qualityChecklist: Object.freeze({ ...brand.qualityChecklist }),
      verifiedAt: brand.verifiedAt || '2026-12',
      enabled: brand.enabled !== false
    });
    return FOOD_BRANDS[brand.id];
  }

  /**
   * Registruje hlavní krmivo (granule / kompletní vařenou stravu / kompletní konzervu).
   * Pokud má položka `alsoRegisterAsTopper`, automaticky z ní odvodí i ochucovadlo bez duplicity dat.
   */
  function registerBaseFood(item) {
    if (!item || !item.id || !FOOD_BRANDS[item.brandId]) {
      throw new Error(`Hlavní krmivo "${item && item.id}" odkazuje na neregistrovanou značku "${item && item.brandId}".`);
    }
    if (!(item.kcal > 0) || item.caPct < 0 || item.pPct < 0) {
      throw new Error(`Hlavní krmivo "${item.id}" má neplatné nutriční hodnoty.`);
    }

    const record = Object.freeze({
      id: item.id,
      brandId: item.brandId,
      groupKey: item.groupKey, // 'kibble' | 'cooked' | 'wet_complete' | 'freeze_dried'
      groupLabel: item.groupLabel,
      name: item.name,
      shortName: item.shortName || item.name,
      kcal: item.kcal,          // kcal / 100 g
      caPct: item.caPct,        // g Ca / 100 g (%)
      pPct: item.pPct,          // g P / 100 g (%)
      proteinPct: item.proteinPct ?? null,
      fatPct: item.fatPct ?? null,
      vitD3IuPerKg: item.vitD3IuPerKg ?? null,
      hasLiveProbiotics: Boolean(item.hasLiveProbiotics),
      hasPuppyTraceMineralNorm: item.hasPuppyTraceMineralNorm !== false,
      isCooked: Boolean(item.isCooked),
      highFat: Boolean(item.highFat),
      minRecommendedAgeWeeks: item.minRecommendedAgeWeeks || 8,
      notes: item.notes || ''
    });

    BASE_FOODS_BY_ID[record.id] = record;

    if (item.alsoRegisterAsTopper) {
      const tCfg = item.alsoRegisterAsTopper;
      registerTopper({
        id: tCfg.id,
        brandId: record.brandId,
        category: tCfg.category || 'varna',
        groupLabel: tCfg.groupLabel,
        name: tCfg.name || record.name,
        kcal: record.kcal,
        caPct: record.caPct,
        pPct: record.pPct,
        vitD3IuPerKg: record.vitD3IuPerKg,
        maxKcalShare: tCfg.maxKcalShare ?? 0.50,
        maxDailyPerKg: tCfg.maxDailyPerKg ?? null,
        minRecommendedAgeWeeks: record.minRecommendedAgeWeeks,
        unit: 'g',
        derivedFromBaseId: record.id
      });
    }

    return record;
  }

  /**
   * Registruje ochucovadlo / doplňkové krmivo (konzerva, paštika, omáčka, vařená strava).
   */
  function registerTopper(item) {
    if (!item || !item.id) {
      throw new Error('Ochucovadlo musí mít platné ID.');
    }
    if (item.category !== 'none' && !FOOD_BRANDS[item.brandId]) {
      throw new Error(`Ochucovadlo "${item.id}" odkazuje na neregistrovanou značku "${item.brandId}".`);
    }

    const record = Object.freeze({
      id: item.id,
      brandId: item.brandId || null,
      category: item.category, // 'none' | 'konzerva_cap' | 'konzerva_pure_meat' | 'pastika' | 'omacka' | 'varna'
      groupLabel: item.groupLabel,
      name: item.name,
      kcal: item.kcal,
      caPct: item.caPct,
      pPct: item.pPct,
      vitD3IuPerKg: item.vitD3IuPerKg ?? 0,
      maxKcalShare: item.maxKcalShare ?? 0.10,
      maxDailyPerKg: item.maxDailyPerKg ?? null, // např. 5 g/kg/den pro paštiky, 8 ml/kg/den pro omáčky
      minRecommendedAgeWeeks: item.minRecommendedAgeWeeks || 8,
      unit: item.unit || 'g',
      derivedFromBaseId: item.derivedFromBaseId || null
    });

    TOPPERS_BY_ID[record.id] = record;
    return record;
  }

  /**
   * Registruje značku doplňků stravy.
   */
  function registerSupplementBrand(brand) {
    if (!brand || !brand.id || !brand.name) {
      throw new Error('Značka doplňku stravy musí mít ID a název.');
    }
    SUPPLEMENT_BRANDS[brand.id] = Object.freeze({
      id: brand.id,
      name: brand.name,
      country: brand.country || '',
      website: brand.website || '',
      qualityNote: brand.qualityNote || '',
      verifiedAt: brand.verifiedAt || '2026-12'
    });
    return SUPPLEMENT_BRANDS[brand.id];
  }

  /**
   * Registruje doplněk stravy s plnou podporou dávkování, časování k porci a nutričního přínosu.
   * Podporované režimy dávkování (`dosing.mode`):
   *   - 'per_kg': lineární dávka na kg hmotnosti (např. 0.20 g / kg = 1 g na 5 kg)
   *   - 'fixed_daily': pevná denní dávka (např. 1 kapsle / 1 ml denně)
   *   - 'weight_brackets': tabulka rozmezí hmotnosti [{ maxKg: 5, dose: 0.5 }, ...]
   * Podporované časování (`mealTiming`):
   *   - 'bf' (celá denní dávka ke snídani)
   *   - 'dn' (celá denní dávka k večeři)
   *   - 'both_proportional' (rozděleno 60 % snídaně / 40 % večeře)
   *   - 'both_equal' (rozděleno 50 % snídaně / 50 % večeře)
   */
  function registerSupplement(supp) {
    if (!supp || !supp.id || !SUPPLEMENT_BRANDS[supp.brandId]) {
      throw new Error(`Doplněk stravy "${supp && supp.id}" odkazuje na neregistrovanou značku "${supp && supp.brandId}".`);
    }
    const record = Object.freeze({
      id: supp.id,
      legacyCheckKey: supp.legacyCheckKey || null,
      brandId: supp.brandId,
      name: supp.name,
      roleLabel: supp.roleLabel || '',
      icon: supp.icon || '💊',
      category: supp.category || 'general', // 'joints' | 'immunity-multivitamin' | 'omega-oil' | 'probiotics' | 'minerals'
      form: supp.form || 'powder',          // 'powder' | 'oil' | 'drops' | 'tablet' | 'capsule' | 'paste'
      enabledByDefault: supp.enabledByDefault !== false,
      mealTiming: supp.mealTiming || 'bf',
      minAgeWeeks: supp.minAgeWeeks || 8,
      maxAgeWeeks: supp.maxAgeWeeks || null,
      dosing: Object.freeze({
        mode: supp.dosing.mode || 'per_kg',
        amountPerKg: supp.dosing.amountPerKg ?? 0,
        fixedAmount: supp.dosing.fixedAmount ?? 0,
        brackets: supp.dosing.brackets ? Object.freeze([...supp.dosing.brackets]) : null,
        unit: supp.dosing.unit || 'g',
        decimals: supp.dosing.decimals ?? 2,
        measure: supp.dosing.measure ? Object.freeze({ ...supp.dosing.measure }) : null,
        ruleSummary: supp.dosing.ruleSummary || ''
      }),
      nutrientsPerUnit: Object.freeze({
        kcal: supp.nutrientsPerUnit?.kcal ?? 0,
        caG: supp.nutrientsPerUnit?.caG ?? 0,
        pG: supp.nutrientsPerUnit?.pG ?? 0,
        vitD3Iu: supp.nutrientsPerUnit?.vitD3Iu ?? 0
      }),
      summaryText: supp.summaryText || '',
      administrationNote: supp.administrationNote || '',
      storageNote: supp.storageNote || ''
    });

    SUPPLEMENTS_BY_ID[record.id] = record;
    return record;
  }

  /* ==========================================================================
   * 1. REGISTRACE ZNAČKY KRMIVA: YOGGIES (100% ověřeno dle yoggies.cz 12/2026)
   * ========================================================================== */
  registerFoodBrand({
    id: 'yoggies',
    name: 'Yoggies',
    country: 'ČR / Německo',
    website: 'https://yoggies.cz',
    qualityTier: 'cold-pressed-natural',
    qualityLabel: 'Lisováno za studena s probiotiky / šetrně vařeno 100% bez chemie',
    verifiedAt: '2026-12',
    qualityChecklist: {
      transparentMeatDeclaration: true,
      noArtificialPreservatives: true,
      noCheapFillersOrSoy: true,
      declaredMineralsForGrowth: true
    }
  });

  /* ==========================================================================
   * 2. HLAVNÍ KRMIVA YOGGIES: GRANULE MINI (All Life Stages, s probiotiky)
   * ========================================================================== */
  const KIBBLE_GROUP_LABEL = 'Granule Yoggies MINI (kompletní krmivo s probiotiky)';

  registerBaseFood({
    id: 'kibble_kureci',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Kuřecí & hovězí MINI',
    kcal: 382,
    caPct: 1.25,
    pPct: 0.99,
    proteinPct: 26.0,
    fatPct: 10.0,
    vitD3IuPerKg: 1050,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  registerBaseFood({
    id: 'kibble_active',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Active Kachní & zvěřina MINI',
    kcal: 392,
    caPct: 1.24,
    pPct: 1.01,
    proteinPct: 28.6,
    fatPct: 12.0,
    vitD3IuPerKg: 1000,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  // Opraveno dle oficiální specifikace yoggies.cz: 367 kcal/100 g, Ca 1,30 %, P 1,10 % (dříve chybně 372 / 1,25 / 0,99)
  registerBaseFood({
    id: 'kibble_jehneci',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Jehněčí & bílá ryba MINI',
    kcal: 367,
    caPct: 1.30,
    pPct: 1.10,
    proteinPct: 24.5,
    fatPct: 9.5,
    vitD3IuPerKg: 1050,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  registerBaseFood({
    id: 'kibble_kruti',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Krůtí & jáhly MINI (monoprotein)',
    kcal: 347,
    caPct: 1.35,
    pPct: 1.05,
    proteinPct: 26.0,
    fatPct: 10.0,
    vitD3IuPerKg: 1050,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  // Doplněny zbývající standardní receptury Yoggies MINIgranule ze stejné produktové řady
  registerBaseFood({
    id: 'kibble_iberico',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Ibérico vepřové s jablky MINI (monoprotein)',
    kcal: 392,
    caPct: 1.25,
    pPct: 1.00,
    proteinPct: 24.0,
    fatPct: 9.6,
    vitD3IuPerKg: 1050,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  registerBaseFood({
    id: 'kibble_kozi',
    brandId: 'yoggies',
    groupKey: 'kibble',
    groupLabel: KIBBLE_GROUP_LABEL,
    name: 'Yoggies Kozí maso & zelenina MINI (hypoalergenní)',
    kcal: 340,
    caPct: 1.22,
    pPct: 1.02,
    proteinPct: 24.1,
    fatPct: 10.4,
    vitD3IuPerKg: 1050,
    hasLiveProbiotics: true,
    hasPuppyTraceMineralNorm: true,
    isCooked: false
  });

  /* ==========================================================================
   * 3. VAŘENÁ POTRAVA YOGGIES (všech 7 reálných receptur dle yoggies.cz)
   *    Automaticky se registruje i jako ochucovadlo (kategorie 'varna') bez duplicity!
   * ========================================================================== */
  const COOKED_BASE_GROUP_LABEL = 'Vařená potrava Yoggies (7 ověřených receptur, od 3 měs.)';
  const COOKED_TOPPER_GROUP_LABEL = 'Vařená potrava Yoggies jako ochucovadlo (od 3 měs.)';

  registerBaseFood({
    id: 'main_varna_kureci',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Kuřecí maso s rýží',
    kcal: 191,
    caPct: 0.65,
    pPct: 0.52,
    proteinPct: 18.5,
    fatPct: 10.8,
    vitD3IuPerKg: 179,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_kureci',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.50
    }
  });

  registerBaseFood({
    id: 'main_varna_veprova',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Vepřové maso s rýží',
    kcal: 206,
    caPct: 0.56,
    pPct: 0.42,
    proteinPct: 18.5,
    fatPct: 12.5,
    vitD3IuPerKg: 180,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_veprova',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.50
    }
  });

  registerBaseFood({
    id: 'main_varna_kruti_pohanka',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Krůtí maso s pohankou',
    kcal: 156,
    caPct: 0.66,
    pPct: 0.35,
    proteinPct: 16.1,
    fatPct: 7.95,
    vitD3IuPerKg: 165,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_kruti_pohanka',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.35
    }
  });

  registerBaseFood({
    id: 'main_varna_kruti',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Krůtí a králičí s dýňovými semínky',
    kcal: 152,
    caPct: 0.70,
    pPct: 0.30,
    proteinPct: 15.0,
    fatPct: 8.0,
    vitD3IuPerKg: 160,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_kruti',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.30
    }
  });

  registerBaseFood({
    id: 'main_varna_hovezi',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Hovězí maso s quinoou',
    kcal: 187,
    caPct: 0.40,
    pPct: 0.20,
    proteinPct: 17.0,
    fatPct: 11.0,
    vitD3IuPerKg: 198,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_hovezi',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.35
    }
  });

  registerBaseFood({
    id: 'main_varna_zverina',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Zvěřina s dýní a rakytníkem',
    kcal: 164,
    caPct: 0.40,
    pPct: 0.20,
    proteinPct: 16.0,
    fatPct: 10.0,
    vitD3IuPerKg: 175,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_zverina',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.35
    }
  });

  registerBaseFood({
    id: 'main_varna_losos',
    brandId: 'yoggies',
    groupKey: 'cooked',
    groupLabel: COOKED_BASE_GROUP_LABEL,
    name: 'Vařená – Losos a bílá ryba s chia semínky',
    kcal: 256,
    caPct: 0.18,
    pPct: 0.18,
    proteinPct: 17.0,
    fatPct: 18.7,
    vitD3IuPerKg: 178,
    hasLiveProbiotics: false,
    hasPuppyTraceMineralNorm: false,
    isCooked: true,
    highFat: true,
    minRecommendedAgeWeeks: 13,
    alsoRegisterAsTopper: {
      id: 'varna_losos',
      category: 'varna',
      groupLabel: COOKED_TOPPER_GROUP_LABEL,
      maxKcalShare: 0.20
    }
  });

  /* ==========================================================================
   * 4. OCHUCOVADLA A DOPLŇKOVÁ MOKRÁ KRMIVA YOGGIES (Konzervy, Paštiky, Omáčky)
   * ========================================================================== */
  registerTopper({
    id: 'none',
    brandId: null,
    category: 'none',
    groupLabel: 'Žádné ochucovadlo',
    name: 'Žádné – pouze čisté hlavní jídlo',
    kcal: 0,
    caPct: 0,
    pPct: 0,
    maxKcalShare: 0
  });

  const CANNED_BALANCED_LABEL = 'Konzervy Yoggies s kostí / minerály (doplňkové, max 10 % kcal)';
  const CANNED_PURE_MEAT_LABEL = 'Čistě masové konzervy Yoggies bez kosti (doplňkové, max 10 % kcal)';
  const PATE_LABEL = 'Paštiky Yoggies (max 5 g/kg/den · do 10 % kcal)';
  const SAUCE_LABEL = 'Omáčky Yoggies (praktický limit 8 ml/kg/den · do 10 % kcal)';

  // 10 ověřených konzerv Yoggies se svalovinou s kostí nebo 1 % minerálních látek
  registerTopper({
    id: 'konzerva_hovezi',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Hovězí s karotkou a lněným olejem',
    kcal: 119,
    caPct: 0.25,
    pPct: 0.19,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_hovezi_ostropestrec',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Hovězí s ostropestřcem mariánským',
    kcal: 121,
    caPct: 0.30,
    pPct: 0.25,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_kruti_bataty',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Krůtí s batáty a bodlákovým olejem',
    kcal: 107.2,
    caPct: 0.24,
    pPct: 0.19,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_kruti_teleci',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Krůtí a telecí maso s jablky',
    kcal: 112,
    caPct: 0.30,
    pPct: 0.25,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_kachni',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Kachní s hruškou a jáhlami',
    kcal: 112,
    caPct: 0.30,
    pPct: 0.25,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_kozi',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Kozí s bramborem a mrkví',
    kcal: 68,
    caPct: 0.30,
    pPct: 0.25,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_jeleni',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Jelení s pohankou a brusinkami',
    kcal: 97,
    caPct: 0.30,
    pPct: 0.25,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_jehneci',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Jehněčí s bramborem a karotkou',
    kcal: 102,
    caPct: 0.24,
    pPct: 0.19,
    vitD3IuPerKg: 200,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_drubezi',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Drůbeží se zeleninou a ovesnými vločkami',
    kcal: 100,
    caPct: 0.26,
    pPct: 0.20,
    vitD3IuPerKg: 200,
    maxKcalShare: 0.10
  });

  registerTopper({
    id: 'konzerva_zverinova',
    brandId: 'yoggies',
    category: 'konzerva_cap',
    groupLabel: CANNED_BALANCED_LABEL,
    name: 'Konzerva Zvěřinová s dýní, brusinkami a pupalkovým olejem',
    kcal: 128.8,
    caPct: 0.24,
    pPct: 0.19,
    maxKcalShare: 0.10
  });

  // Klokaní konzerva: čistá svalovina + vnitřnosti + vývar (bez kosti a bez přidaných minerálů), 889 kcal/kg
  registerTopper({
    id: 'konzerva_klokani',
    brandId: 'yoggies',
    category: 'konzerva_pure_meat',
    groupLabel: CANNED_PURE_MEAT_LABEL,
    name: 'Konzerva Klokaní s dýní a topinamburem',
    kcal: 88.9,
    caPct: 0.03,
    pPct: 0.16,
    maxKcalShare: 0.10
  });

  // 5 ověřených paštik Yoggies (doporučení výrobce: 2–4 kg -> 10–20 g/den = max 5 g/kg/den)
  registerTopper({
    id: 'pastika_veprova',
    brandId: 'yoggies',
    category: 'pastika',
    groupLabel: PATE_LABEL,
    name: 'Paštika Vepřová',
    kcal: 73,
    caPct: 0.03,
    pPct: 0.12,
    maxKcalShare: 0.10,
    maxDailyPerKg: 5.0
  });

  registerTopper({
    id: 'pastika_hovezi',
    brandId: 'yoggies',
    category: 'pastika',
    groupLabel: PATE_LABEL,
    name: 'Paštika Hovězí',
    kcal: 73,
    caPct: 0.03,
    pPct: 0.12,
    maxKcalShare: 0.10,
    maxDailyPerKg: 5.0
  });

  registerTopper({
    id: 'pastika_kureci',
    brandId: 'yoggies',
    category: 'pastika',
    groupLabel: PATE_LABEL,
    name: 'Paštika Kuřecí',
    kcal: 73,
    caPct: 0.03,
    pPct: 0.12,
    maxKcalShare: 0.10,
    maxDailyPerKg: 5.0
  });

  registerTopper({
    id: 'pastika_kruti',
    brandId: 'yoggies',
    category: 'pastika',
    groupLabel: PATE_LABEL,
    name: 'Paštika Krůtí',
    kcal: 73,
    caPct: 0.03,
    pPct: 0.12,
    maxKcalShare: 0.10,
    maxDailyPerKg: 5.0
  });

  registerTopper({
    id: 'pastika_losos',
    brandId: 'yoggies',
    category: 'pastika',
    groupLabel: PATE_LABEL,
    name: 'Paštika Losos a bílá ryba',
    kcal: 86,
    caPct: 0.03,
    pPct: 0.14,
    maxKcalShare: 0.10,
    maxDailyPerKg: 5.0
  });

  // 5 ověřených omáček Yoggies (1 ml ≈ 1 g)
  registerTopper({
    id: 'omacka_kureci',
    brandId: 'yoggies',
    category: 'omacka',
    groupLabel: SAUCE_LABEL,
    name: 'Omáčka Kuřecí s batáty',
    kcal: 40,
    caPct: 0.01,
    pPct: 0.03,
    maxKcalShare: 0.10,
    maxDailyPerKg: 8.0,
    unit: 'g'
  });

  registerTopper({
    id: 'omacka_zverinova',
    brandId: 'yoggies',
    category: 'omacka',
    groupLabel: SAUCE_LABEL,
    name: 'Omáčka Zvěřinová s dýní',
    kcal: 40,
    caPct: 0.01,
    pPct: 0.03,
    maxKcalShare: 0.10,
    maxDailyPerKg: 8.0,
    unit: 'g'
  });

  registerTopper({
    id: 'omacka_hovezi',
    brandId: 'yoggies',
    category: 'omacka',
    groupLabel: SAUCE_LABEL,
    name: 'Omáčka Hovězí s červenou řepou',
    kcal: 43,
    caPct: 0.01,
    pPct: 0.03,
    maxKcalShare: 0.10,
    maxDailyPerKg: 8.0,
    unit: 'g'
  });

  registerTopper({
    id: 'omacka_rybi',
    brandId: 'yoggies',
    category: 'omacka',
    groupLabel: SAUCE_LABEL,
    name: 'Omáčka Rybí se zeleninou',
    kcal: 35,
    caPct: 0.01,
    pPct: 0.03,
    maxKcalShare: 0.10,
    maxDailyPerKg: 8.0,
    unit: 'g'
  });

  registerTopper({
    id: 'omacka_zeleninova',
    brandId: 'yoggies',
    category: 'omacka',
    groupLabel: SAUCE_LABEL,
    name: 'Omáčka Zeleninová s prebiotiky',
    kcal: 22.1,
    caPct: 0.01,
    pPct: 0.02,
    maxKcalShare: 0.10,
    maxDailyPerKg: 8.0,
    unit: 'g'
  });

  /* ==========================================================================
   * 5. DOPLŇKY STRAVY: CANIS LAB (Movement Junior & Imunovital Junior)
   *    Ověřeno dle canislab.cz (12/2026) – bez přidávání dalších doplňků navíc.
   * ========================================================================== */
  registerSupplementBrand({
    id: 'canislab',
    name: 'Canis Lab',
    country: 'ČR',
    website: 'https://www.canislab.cz',
    qualityNote: 'České funkční veterinární doplňky stravy bez plnidel a umělých konzervantů',
    verifiedAt: '2026-12'
  });

  registerSupplement({
    id: 'canislab_movement_junior',
    legacyCheckKey: 'movement',
    brandId: 'canislab',
    name: 'Movement Junior',
    roleLabel: 'kloubní výživa',
    icon: '🏆',
    category: 'joints',
    form: 'powder',
    enabledByDefault: true,
    mealTiming: 'bf', // Režim: celá denní dávka 1× denně ke snídani
    minAgeWeeks: 8,
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20, // 1 g na 5 kg tělesné hmotnosti denně
      unit: 'g',
      decimals: 2,
      measure: {
        name: 'odměrka',
        unitsPerMeasure: 1.0, // 1 zarovnaná odměrka = 1 g
        formatter: 'scoopFraction'
      },
      ruleSummary: '1 g / 5 kg váhy denně (1 odměrka = 1 g)'
    },
    nutrientsPerUnit: {
      kcal: 0,
      caG: 0,
      pG: 0,
      vitD3Iu: 0
    },
    summaryText: 'Hydrolyzovaný kolagen (850 mg/g), zelenoústá mušle (70 mg/g), vaječná membrána (40 mg/g), vit. C (40 mg/g)',
    administrationNote: 'nasypat a zamíchat do krmiva',
    storageNote: 'Uchovávat v uzavřeném obalu v chladu, suchu a temnu, po otevření spotřebovat do 6 měs.'
  });

  registerSupplement({
    id: 'canislab_imunovital_junior',
    legacyCheckKey: 'imuno',
    brandId: 'canislab',
    name: 'Imunovital Junior',
    roleLabel: 'imunita & multivitamin',
    icon: '🛡️',
    category: 'immunity-multivitamin',
    form: 'powder',
    enabledByDefault: true,
    mealTiming: 'bf', // Režim: celá denní dávka 1× denně ke snídani
    minAgeWeeks: 8,
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20, // 1 g na 5 kg tělesné hmotnosti denně
      unit: 'g',
      decimals: 2,
      measure: {
        name: 'odměrka',
        unitsPerMeasure: 1.0, // 1 zarovnaná odměrka = 1 g
        formatter: 'scoopFraction'
      },
      ruleSummary: '1 g / 5 kg váhy denně (1 odměrka = 1 g)'
    },
    // Přesné analytické hodnoty na 1 g prášku dle etikety Canis Lab:
    // Ca = 40,588 mg (0,040588 g), P = 30,260 mg (0,030260 g) -> Ca:P 1,34:1, Vit D3 = 2,4 IU/g
    nutrientsPerUnit: {
      kcal: 0,
      caG: 0.040588,
      pG: 0.030260,
      vitD3Iu: 2.4
    },
    summaryText: 'Colostrum (IgG 15 mg/g), beta-glukany (110 mg/g), krill, FOS, vitamíny & minerály (Ca:P 1,34 : 1)',
    administrationNote: 'nasypat a zamíchat do krmiva',
    storageNote: 'Uchovávat v uzavřeném obalu v chladu, suchu a temnu, po otevření spotřebovat do 6 měs.'
  });

  /* ==========================================================================
   * 6. DOTAZOVACÍ POMOCNÉ FUNKCE PRO UI A VÝPOČETNÍ JÁDRO
   * ========================================================================== */
  function getActiveFoodBrands() {
    return Object.values(FOOD_BRANDS).filter(b => b.enabled);
  }

  function getBaseFoodGroups(brandFilter = 'all') {
    const groupsMap = new Map();
    const multiBrand = getActiveFoodBrands().length > 1;

    Object.values(BASE_FOODS_BY_ID).forEach(item => {
      if (brandFilter !== 'all' && item.brandId !== brandFilter) return;
      const brand = FOOD_BRANDS[item.brandId];
      if (!brand || !brand.enabled) return;

      const gKey = multiBrand ? `${item.brandId}__${item.groupKey}` : item.groupKey;
      const gLabel = multiBrand && !item.groupLabel.includes(brand.name)
        ? `${brand.name} – ${item.groupLabel}`
        : item.groupLabel;

      if (!groupsMap.has(gKey)) {
        groupsMap.set(gKey, { groupKey: gKey, brandId: item.brandId, groupLabel: gLabel, items: [] });
      }
      groupsMap.get(gKey).items.push(item);
    });

    return Array.from(groupsMap.values());
  }

  function getTopperGroups(brandFilter = 'all') {
    const groupsMap = new Map();
    const multiBrand = getActiveFoodBrands().length > 1;

    // Pořadí kategorií: none -> konzervy -> paštiky -> omáčky -> vařená strava
    const categoryOrder = ['none', 'konzerva_cap', 'konzerva_pure_meat', 'pastika', 'omacka', 'varna'];
    const sortedToppers = Object.values(TOPPERS_BY_ID).sort((a, b) => {
      return categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category);
    });

    sortedToppers.forEach(item => {
      if (item.category !== 'none') {
        if (brandFilter !== 'all' && item.brandId !== brandFilter) return;
        const brand = FOOD_BRANDS[item.brandId];
        if (!brand || !brand.enabled) return;
      }

      const gKey = (multiBrand && item.brandId) ? `${item.brandId}__${item.category}` : item.category;
      const brand = item.brandId ? FOOD_BRANDS[item.brandId] : null;
      const gLabel = (multiBrand && brand && !item.groupLabel.includes(brand.name))
        ? `${brand.name} – ${item.groupLabel}`
        : item.groupLabel;

      if (!groupsMap.has(gKey)) {
        groupsMap.set(gKey, { groupKey: gKey, brandId: item.brandId, groupLabel: gLabel, items: [] });
      }
      groupsMap.get(gKey).items.push(item);
    });

    return Array.from(groupsMap.values());
  }

  function getActiveSupplements(enabledIdsMap = null) {
    return Object.values(SUPPLEMENTS_BY_ID).filter(supp => {
      if (enabledIdsMap && Object.prototype.hasOwnProperty.call(enabledIdsMap, supp.id)) {
        return Boolean(enabledIdsMap[supp.id]);
      }
      return supp.enabledByDefault;
    });
  }

  function resolveBaseFoodId(id) {
    if (id && BASE_FOODS_BY_ID[id]) return id;
    if (id && LEGACY_BASE_ID_MAP[id] && BASE_FOODS_BY_ID[LEGACY_BASE_ID_MAP[id]]) {
      return LEGACY_BASE_ID_MAP[id];
    }
    return 'kibble_kureci';
  }

  function resolveTopperId(id) {
    if (id && TOPPERS_BY_ID[id]) return id;
    if (id && LEGACY_TOPPER_ID_MAP[id] && TOPPERS_BY_ID[LEGACY_TOPPER_ID_MAP[id]]) {
      return LEGACY_TOPPER_ID_MAP[id];
    }
    return 'none';
  }

  const WilliamCatalog = Object.freeze({
    ALLOWED_QUALITY_TIERS,
    QUALITY_GATE_CRITERIA,
    FOOD_BRANDS,
    BASE_FOODS_BY_ID,
    TOPPERS_BY_ID,
    SUPPLEMENT_BRANDS,
    SUPPLEMENTS_BY_ID,
    validateFoodBrandQuality,
    registerFoodBrand,
    registerBaseFood,
    registerTopper,
    registerSupplementBrand,
    registerSupplement,
    getActiveFoodBrands,
    getBaseFoodGroups,
    getTopperGroups,
    getActiveSupplements,
    resolveBaseFoodId,
    resolveTopperId
  });

  root.WilliamCatalog = WilliamCatalog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WilliamCatalog;
  }
})(typeof window !== 'undefined' ? window : globalThis);
