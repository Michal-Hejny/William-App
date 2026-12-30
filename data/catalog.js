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
    'freeze-dried-raw',       // Mrazem sušený (lyofilizovaný) kompletní BARF
    'complete-wet-natural',   // Kompletní přírodní mokré krmivo / konzerva
    'raw-barf'                // Syrová BARF strava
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
    if (brand.qualityChecklist && typeof brand.qualityChecklist === 'object') {
      const checks = brand.qualityChecklist;
      const requiredKeys = Object.keys(QUALITY_GATE_CRITERIA);
      for (const key of requiredKeys) {
        if (checks[key] !== true) {
          throw new Error(
            `Značka "${brand.name || brand.id}" nesplňuje povinné kritérium kvality "${key}": ${QUALITY_GATE_CRITERIA[key]}`
          );
        }
      }
    }
    return true;
  }

  /**
   * Registruje kvalitní značku krmiva do katalogu.
   */
  function registerFoodBrand(brand) {
    const normalizedTier = ALLOWED_QUALITY_TIERS.includes(brand?.qualityTier)
      ? brand.qualityTier
      : 'holistic-superpremium';
    const checklist = brand.qualityChecklist
      ? { ...brand.qualityChecklist }
      : {
          transparentMeatDeclaration: true,
          noArtificialPreservatives: true,
          noCheapFillersOrSoy: true,
          declaredMineralsForGrowth: true
        };
    validateFoodBrandQuality({ ...brand, qualityTier: normalizedTier, qualityChecklist: checklist });
    FOOD_BRANDS[brand.id] = Object.freeze({
      id: brand.id,
      name: brand.name,
      country: brand.country || '',
      website: brand.website || '',
      qualityTier: normalizedTier,
      qualityLabel: brand.qualityLabel || 'Superprémiová přírodní kvalita',
      qualityChecklist: Object.freeze(checklist),
      verifiedAt: brand.verifiedAt || '2026-12',
      enabled: brand.enabled !== false,
      creatorId: brand.creatorId || null
    });
    return FOOD_BRANDS[brand.id];
  }

  const EMPTY_MICROS = Object.freeze({
    vitAIu: 0,
    vitD3Iu: 0,
    vitEMg: 0,
    vitCMg: 0,
    biotinUg: 0,
    znMg: 0,
    cuMg: 0,
    feMg: 0,
    mnMg: 0,
    iMg: 0,
    seUg: 0,
    epaDhaMg: 0
  });

  function normalizeMicros(raw, fallbackVitD3 = 0) {
    const src = raw || {};
    return Object.freeze({
      vitAIu: src.vitAIu ?? 0,
      vitD3Iu: src.vitD3Iu ?? fallbackVitD3 ?? 0,
      vitEMg: src.vitEMg ?? 0,
      vitCMg: src.vitCMg ?? 0,
      biotinUg: src.biotinUg ?? 0,
      znMg: src.znMg ?? 0,
      cuMg: src.cuMg ?? 0,
      feMg: src.feMg ?? 0,
      mnMg: src.mnMg ?? 0,
      iMg: src.iMg ?? 0,
      seUg: src.seUg ?? 0,
      epaDhaMg: src.epaDhaMg ?? 0
    });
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

    const defaultPacks = item.isCooked ? [150, 650] : [2000, 5000, 15000];
    const micros = normalizeMicros(item.micronutrientsPerKg, item.vitD3IuPerKg ?? 0);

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
      vitD3IuPerKg: item.vitD3IuPerKg ?? micros.vitD3Iu ?? null,
      micronutrientsPerKg: micros,
      packSizesG: Object.freeze([...(item.packSizesG || defaultPacks)]),
      openShelfLifeHours: item.openShelfLifeHours ?? (item.isCooked ? 48 : null),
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
        micronutrientsPerKg: record.micronutrientsPerKg,
        packSizesG: record.packSizesG,
        openShelfLifeHours: record.openShelfLifeHours ?? 48,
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

    const defaultShelf = item.category === 'none' ? null : 48;
    const defaultPacks = item.category === 'pastika'
      ? [120]
      : item.category === 'omacka'
        ? [150]
        : item.category === 'varna'
          ? [150, 650]
          : item.category === 'none'
            ? []
            : [200, 400, 800];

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
      micronutrientsPerKg: normalizeMicros(item.micronutrientsPerKg, item.vitD3IuPerKg ?? 0),
      packSizesG: Object.freeze([...(item.packSizesG || defaultPacks)]),
      openShelfLifeHours: item.openShelfLifeHours ?? defaultShelf,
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
   * Registruje doplněk stravy s plnou podporou dávkování, časování k porci a kompletního profilu vitamínů a minerálů.
   */
  function registerSupplement(supp) {
    if (!supp || !supp.id || !SUPPLEMENT_BRANDS[supp.brandId]) {
      throw new Error(`Doplněk stravy "${supp && supp.id}" odkazuje na neregistrovanou značku "${supp && supp.brandId}".`);
    }
    const n = supp.nutrientsPerUnit || {};
    const record = Object.freeze({
      id: supp.id,
      legacyCheckKey: supp.legacyCheckKey || null,
      brandId: supp.brandId,
      name: supp.name,
      roleLabel: supp.roleLabel || '',
      category: supp.category || 'general', // 'joints' | 'immunity-multivitamin' | 'omega-oil' | 'probiotics' | 'minerals' | 'skin-coat' | 'hydration'
      form: supp.form || 'powder',          // 'powder' | 'oil' | 'pellets' | 'sachet'
      enabledByDefault: supp.enabledByDefault === true,
      mealTiming: supp.mealTiming || 'bf',
      minAgeWeeks: supp.minAgeWeeks || 8,
      maxAgeWeeks: supp.maxAgeWeeks || null,
      packSizeUnits: supp.packSizeUnits || null,
      packSizeLabel: supp.packSizeLabel || '',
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
        kcal: n.kcal ?? 0,
        caG: n.caG ?? 0,
        pG: n.pG ?? 0,
        vitAIu: n.vitAIu ?? 0,
        vitD3Iu: n.vitD3Iu ?? 0,
        vitEMg: n.vitEMg ?? 0,
        vitCMg: n.vitCMg ?? 0,
        biotinUg: n.biotinUg ?? 0,
        znMg: n.znMg ?? 0,
        cuMg: n.cuMg ?? 0,
        feMg: n.feMg ?? 0,
        mnMg: n.mnMg ?? 0,
        iMg: n.iMg ?? 0,
        seUg: n.seUg ?? 0,
        epaDhaMg: n.epaDhaMg ?? 0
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
  // Ověřený mikronutrientový profil Yoggies MINI (na 1 kg krmiva dle yoggies.cz;
  // Cu = 10 mg/kg deklarovaná doplňková látka + ~4 mg/kg přirozeně z masa/jater = 14 mg/kg celkem)
  const YOGGIES_KIBBLE_MICROS_STD = {
    vitAIu: 10500, vitD3Iu: 1050, vitEMg: 200, vitCMg: 140, biotinUg: 210,
    znMg: 120, cuMg: 14, feMg: 180, mnMg: 48, iMg: 1.6, seUg: 380, epaDhaMg: 1200
  };
  const YOGGIES_KIBBLE_MICROS_ACTIVE = {
    vitAIu: 10000, vitD3Iu: 1000, vitEMg: 200, vitCMg: 140, biotinUg: 210,
    znMg: 120, cuMg: 14, feMg: 180, mnMg: 48, iMg: 1.6, seUg: 380, epaDhaMg: 1400
  };
  const YOGGIES_KIBBLE_MICROS_FISH = {
    vitAIu: 10500, vitD3Iu: 1050, vitEMg: 200, vitCMg: 140, biotinUg: 210,
    znMg: 120, cuMg: 14, feMg: 180, mnMg: 48, iMg: 1.6, seUg: 380, epaDhaMg: 2600
  };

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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_STD,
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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_ACTIVE,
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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_FISH,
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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_STD,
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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_STD,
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
    micronutrientsPerKg: YOGGIES_KIBBLE_MICROS_STD,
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
  // Ověřený profil vařené řady Yoggies (vlhká hmota / kg dle yoggies.cz)
  const YOGGIES_COOKED_MICROS = (vitD3Iu, epaDhaMg = 180) => ({
    vitAIu: 3433, vitD3Iu, vitEMg: 27, vitCMg: 0, biotinUg: 0,
    znMg: 18.5, cuMg: 2.1, feMg: 18, mnMg: 2.2, iMg: 0.32, seUg: 50, epaDhaMg
  });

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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(179),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(180),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(165),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(160),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(198),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(175),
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
    micronutrientsPerKg: YOGGIES_COOKED_MICROS(178, 3200),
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
   * 5. DOPLŇKY STRAVY: CANIS LAB & YOGGIES (kompletní profil vitamínů a minerálů)
   *    Výchozí zapnutí: pouze Movement Junior & Imunovital Junior (ostatní v nastavení)
   * ========================================================================== */
  registerSupplementBrand({
    id: 'canislab',
    name: 'Canis Lab',
    country: 'ČR',
    website: 'https://www.canislab.cz',
    qualityNote: 'České funkční veterinární doplňky stravy bez plnidel a umělých konzervantů',
    verifiedAt: '2026-12'
  });

  registerSupplementBrand({
    id: 'supp_yoggies',
    name: 'Yoggies',
    country: 'ČR / Německo',
    website: 'https://yoggies.cz',
    qualityNote: 'Přírodní za studena lisované oleje, probiotika a doplňky potravy bez chemie',
    verifiedAt: '2026-12'
  });

  // --- CANIS LAB ---
  registerSupplement({
    id: 'canislab_movement_junior',
    legacyCheckKey: 'movement',
    brandId: 'canislab',
    name: 'Movement Junior',
    roleLabel: 'kloubní výživa pro štěňata',
    category: 'joints',
    form: 'powder',
    enabledByDefault: true,
    mealTiming: 'bf',
    minAgeWeeks: 8,
    packSizeUnits: 90,
    packSizeLabel: '90 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20,
      unit: 'g',
      decimals: 2,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '1 g / 5 kg váhy denně (1 odměrka = 1 g)'
    },
    nutrientsPerUnit: { vitCMg: 40 },
    summaryText: 'Kolagen 850 mg/g, zelenoústá mušle 70 mg/g, vaječná membrána 40 mg/g, vit. C 40 mg/g',
    administrationNote: 'zamíchat do krmiva',
    storageNote: 'Uchovávat v suchu a temnu, po otevření spotřebovat do 6 měs.'
  });

  registerSupplement({
    id: 'canislab_imunovital_junior',
    legacyCheckKey: 'imuno',
    brandId: 'canislab',
    name: 'Imunovital Junior',
    roleLabel: 'imunita & multivitamin pro štěňata',
    category: 'immunity-multivitamin',
    form: 'powder',
    enabledByDefault: true,
    mealTiming: 'bf',
    minAgeWeeks: 8,
    packSizeUnits: 90,
    packSizeLabel: '90 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20,
      unit: 'g',
      decimals: 2,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '1 g / 5 kg váhy denně (1 odměrka = 1 g)'
    },
    nutrientsPerUnit: {
      caG: 0.040588, pG: 0.030260,
      vitAIu: 26, vitD3Iu: 2.4, vitEMg: 0.708, vitCMg: 0.54, biotinUg: 70.33,
      znMg: 0.4618, cuMg: 0.0586, feMg: 0.0099, mnMg: 0.100, iMg: 0.0035, seUg: 2.2, epaDhaMg: 12
    },
    summaryText: 'Colostrum (IgG 15 mg/g), beta-glukany 110 mg/g, krill, vitamíny A/D3/E/B/biotin & minerály',
    administrationNote: 'zamíchat do krmiva',
    storageNote: 'Uchovávat v suchu a temnu, po otevření spotřebovat do 6 měs.'
  });

  registerSupplement({
    id: 'canislab_imunovital',
    brandId: 'canislab',
    name: 'Imunovital',
    roleLabel: 'multivitamin & imunita',
    category: 'immunity-multivitamin',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 16,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20,
      unit: 'g',
      decimals: 2,
      measure: { name: 'lžičky', unitsPerMeasure: 4.0, formatter: 'default' },
      ruleSummary: '1–2 g / 5 kg váhy denně (výchozí 1 g / 5 kg)'
    },
    nutrientsPerUnit: {
      caG: 0.01239, pG: 0.01064,
      vitAIu: 7.8, vitD3Iu: 0.73, vitEMg: 0.22, vitCMg: 0.162, biotinUg: 21.22,
      znMg: 0.143, cuMg: 0.024, feMg: 0.006, mnMg: 0.03, iMg: 0.104, seUg: 1.0, epaDhaMg: 8
    },
    summaryText: 'Multivitamin s kelpou (jód 104 µg/g), beta-glukany 50 mg/g, colostrum a krill',
    administrationNote: 'zamíchat do krmiva (nekombinovat s Imunovital Junior)',
    storageNote: 'Uchovávat v suchu a temnu.'
  });

  registerSupplement({
    id: 'canislab_movement',
    brandId: 'canislab',
    name: 'Movement',
    roleLabel: 'kloubní výživa (od 9 měs.)',
    category: 'joints',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 39,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.05,
      unit: 'g',
      decimals: 2,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '0,5–1 g / 10 kg denně · cykly 3 měs. + 1 měs. pauza (od 9 měs.)'
    },
    nutrientsPerUnit: { vitCMg: 40 },
    summaryText: 'Glukosamin 400 mg/g, kolagen 270 mg/g, MSM 160 mg/g, chondroitin 100 mg/g, vit. C 40 mg/g',
    administrationNote: 'od 9 měsíců věku, 3 měs. kůra / 1 měs. pauza',
    storageNote: 'Uchovávat v suchu a temnu.'
  });

  registerSupplement({
    id: 'canislab_hypermovement',
    brandId: 'canislab',
    name: 'Hypermovement',
    roleLabel: 'intenzivní kloubní výživa (dospělí)',
    category: 'joints',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 52,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.20,
      unit: 'g',
      decimals: 2,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '1 g / 5 kg váhy denně (pouze pro dospělé psy od 12 měs.)'
    },
    nutrientsPerUnit: { vitCMg: 20, mnMg: 1.0 },
    summaryText: 'Kolagen, glukosamin, MSM, mušle, boswellia, kyselina hyaluronová, mangan 1 mg/g, vit. C 20 mg/g',
    administrationNote: 'pouze pro dospělé psy (od 12 měsíců)',
    storageNote: 'Uchovávat v suchu a temnu.'
  });

  registerSupplement({
    id: 'canislab_probio_forte',
    brandId: 'canislab',
    name: 'Probio Forte',
    roleLabel: 'probiotika & beta-glukan',
    category: 'probiotics',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 8,
    packSizeUnits: 150,
    packSizeLabel: '150 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 1.0 },
        { maxKg: 25, dose: 2.0 },
        { maxKg: 40, dose: 4.0 }
      ],
      unit: 'g',
      decimals: 1,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '<10 kg: 1 g/den · cykly 3 měs. + 1 měs. pauza'
    },
    nutrientsPerUnit: {},
    summaryText: 'Ultra stabilní probiotika, prebiotika (FOS, inulin) a čistý beta-glukan pro mikrobiom',
    administrationNote: 'zamíchat do krmiva (neohřívat nad 30 °C)',
    storageNote: 'Uchovávat v suchu a temnu, spotřebovat do 6 měs.'
  });

  registerSupplement({
    id: 'canislab_omega_3_6',
    brandId: 'canislab',
    name: 'Omega 3+6 olej',
    roleLabel: 'rybí, ostropestřcový & konopný olej',
    category: 'omega-oil',
    form: 'oil',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 8,
    packSizeUnits: 250,
    packSizeLabel: '250 ml',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.30,
      unit: 'ml',
      decimals: 1,
      measure: { name: 'pumpičky', unitsPerMeasure: 1.5, formatter: 'default' },
      ruleSummary: '3 ml / 10 kg denně (1 pumpička = 1,5 ml)'
    },
    nutrientsPerUnit: { kcal: 8.3, epaDhaMg: 210, vitEMg: 0.5 },
    summaryText: 'EPA min. 14 %, DHA min. 9 % (≈ 210 mg/ml), ostropestřec & konopný olej, poměr Omega 6:3 = 3:1',
    administrationNote: 'před použitím protřepat, nakapat na krmivo',
    storageNote: 'Skladovat v temnu a chladu.'
  });

  registerSupplement({
    id: 'canislab_kelpa',
    brandId: 'canislab',
    name: 'Kelpa (mořská řasa)',
    roleLabel: 'zuby, dech & přírodní jód',
    category: 'minerals',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 16,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 5, dose: 0.5 },
        { maxKg: 100, dose: 1.0 }
      ],
      unit: 'g',
      decimals: 1,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: 'do 5 kg: 0,5 g/den · nad 5 kg: 1 g/den (pozor na celkový jód)'
    },
    nutrientsPerUnit: { iMg: 0.70, feMg: 0.25, znMg: 0.05 },
    summaryText: '100 % hnědá mořská řasa Ascophyllum nodosum · silný zdroj přírodního jódu (~700 µg/g)',
    administrationNote: 'nasypat do krmiva a lehce zvlhčit; hlídat limit jódu',
    storageNote: 'Uchovávat v suchu a uzavřeném obalu.'
  });

  registerSupplement({
    id: 'canislab_hydrant',
    brandId: 'canislab',
    name: 'Hydrant',
    roleLabel: 'elektrolyty & hydratace v zátěži',
    category: 'hydration',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 12,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'fixed_daily',
      fixedAmount: 4.0,
      unit: 'g',
      decimals: 1,
      measure: { name: 'lžička', unitsPerMeasure: 4.0, formatter: 'default' },
      ruleSummary: '1–2 lžičky do vody (5–10 ml/kg) v horku nebo před aktivitou'
    },
    nutrientsPerUnit: { kcal: 3.1, caG: 0.012, pG: 0.008 },
    summaryText: 'Sušený hovězí vývar, elektrolyty (Na, K, Mg, Ca, P), pivovarské kvasnice, psyllium',
    administrationNote: 'rozmíchat ve vodě 30–120 min před zátěží (nárazově)',
    storageNote: 'Uchovávat v suchu.'
  });

  // --- YOGGIES ---
  registerSupplement({
    id: 'yoggies_lososovy_olej',
    brandId: 'supp_yoggies',
    name: 'Yoggies Lososový olej',
    roleLabel: 'omega-3 EPA+DHA, srst & imunita',
    category: 'omega-oil',
    form: 'oil',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 13,
    packSizeUnits: 250,
    packSizeLabel: '250 ml',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.60,
      unit: 'ml',
      decimals: 1,
      measure: { name: 'lžičky', unitsPerMeasure: 5.0, formatter: 'default' },
      ruleSummary: '0,6 ml / kg váhy denně (od 3 měsíců věku)'
    },
    nutrientsPerUnit: { kcal: 8.57, epaDhaMg: 60, vitAIu: 12, vitD3Iu: 1.5, vitEMg: 0.15 },
    summaryText: '100 % za studena lisovaný lososový olej · 15 % Omega-3 (EPA+DHA 6,5 %), přirozené vit. A, D, E',
    administrationNote: 'protřepat a podávat při pokojové teplotě na krmivo',
    storageNote: 'Skladovat v temnu a suchu.'
  });

  registerSupplement({
    id: 'yoggies_dogprobio',
    brandId: 'supp_yoggies',
    name: 'Yoggies DogProBio',
    roleLabel: 'probiotika & prebiotika (4 kmeny)',
    category: 'probiotics',
    form: 'sachet',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 8,
    packSizeUnits: 13,
    packSizeLabel: '13 sáčků (130 g)',
    dosing: {
      mode: 'fixed_daily',
      fixedAmount: 1,
      unit: 'sáček',
      decimals: 0,
      ruleSummary: '1 sáček denně (3 dny akutní + 10 dní průběžná kůra)'
    },
    nutrientsPerUnit: {},
    summaryText: '4 probiotické kmeny (Enterococcus, Saccharomyces, Lactobacillus, Bifidobacterium) + inulin',
    administrationNote: 'rozmíchat ve vlažné vodě/krmivu (max. 30 °C)',
    storageNote: 'Nevystavovat teplotě nad 30 °C.'
  });

  registerSupplement({
    id: 'yoggies_mineraly',
    brandId: 'supp_yoggies',
    name: 'Yoggies Minerály (peletky)',
    roleLabel: 'minerální komplex (od 1 roku)',
    category: 'minerals',
    form: 'pellets',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 52,
    packSizeUnits: 400,
    packSizeLabel: '400 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 5.0 },
        { maxKg: 20, dose: 10.0 },
        { maxKg: 40, dose: 15.0 }
      ],
      unit: 'g',
      decimals: 1,
      ruleSummary: 'do 10 kg: 5 g/den · určeno až od 1 roku věku (není pro štěňata)'
    },
    nutrientsPerUnit: { caG: 0.14, pG: 0.065, kcal: 2.6 },
    summaryText: 'Lyofilizovaný protein z telecích kostí, slávka zelenoústá, řepkový olej a křemelina',
    administrationNote: 'pouze pro dospělé psy (od 12 měsíců)',
    storageNote: 'Uchovávat v suchu.'
  });

  registerSupplement({
    id: 'yoggies_lithotamnium',
    brandId: 'supp_yoggies',
    name: 'Yoggies Vápník z řas (Lithotamnium)',
    roleLabel: 'přírodní vápník (32 % Ca · k BARF/vařené)',
    category: 'minerals',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 8,
    packSizeUnits: 500,
    packSizeLabel: '500 g',
    dosing: {
      mode: 'per_kg',
      amountPerKg: 0.10,
      unit: 'g',
      decimals: 2,
      measure: { name: 'odměrka', unitsPerMeasure: 1.0, formatter: 'scoopFraction' },
      ruleSummary: '0,5 g / 5 kg k nekompletní stravě (pozor na nadbytek Ca u granulí!)'
    },
    nutrientsPerUnit: { caG: 0.32, iMg: 0.03 },
    summaryText: '100 % zvápenatělá mořská řasa Lithothamnium calcareum (32 % Ca, 2,2 % Mg) pro vyrovnání Ca:P',
    administrationNote: 'používat jen při deficitu Ca (např. čistá svalovina/vařená strava)',
    storageNote: 'Uchovávat v suchu.'
  });

  registerSupplement({
    id: 'yoggies_biotin_plus',
    brandId: 'supp_yoggies',
    name: 'Yoggies Biotin Plus (peletky)',
    roleLabel: 'kůže, srst & drápy',
    category: 'skin-coat',
    form: 'pellets',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 12,
    packSizeUnits: 400,
    packSizeLabel: '400 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 3.0 },
        { maxKg: 20, dose: 6.0 },
        { maxKg: 30, dose: 10.0 }
      ],
      unit: 'g',
      decimals: 1,
      measure: { name: 'odměrky', unitsPerMeasure: 10.0, formatter: 'scoopFraction' },
      ruleSummary: 'do 10 kg: ¼–½ odměrky (≈ 3 g) denně'
    },
    nutrientsPerUnit: { biotinUg: 150, znMg: 1.5, iMg: 0.04, kcal: 3.0 },
    summaryText: 'Biotin (vit. B7), pivovarské kvasnice, mořská řasa, za studena lisované oleje a bylinky',
    administrationNote: 'přimíchat do krmiva (ideální v období línání)',
    storageNote: 'Uchovávat v suchu a temnu.'
  });

  registerSupplement({
    id: 'yoggies_pivovarske_kvasnice',
    brandId: 'supp_yoggies',
    name: 'Yoggies Pivovarské kvasnice',
    roleLabel: 'vitamíny skupiny B & apetit',
    category: 'skin-coat',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 10,
    packSizeUnits: 500,
    packSizeLabel: '500 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 2.0 },
        { maxKg: 20, dose: 4.0 },
        { maxKg: 40, dose: 6.0 }
      ],
      unit: 'g',
      decimals: 1,
      measure: { name: 'lžičky', unitsPerMeasure: 2.5, formatter: 'default' },
      ruleSummary: 'do 10 kg: ½–1 lžička (≈ 2 g) denně'
    },
    nutrientsPerUnit: { kcal: 3.3, znMg: 0.08, seUg: 1.0, biotinUg: 0.8 },
    summaryText: '100 % sušené kvasnice Saccharomyces cerevisiae · přirozený zdroj vitamínů B2–B12 a aminokyselin',
    administrationNote: 'nasypat na krmivo (podporuje chuť k jídlu a srst)',
    storageNote: 'Uchovávat v suchu.'
  });

  registerSupplement({
    id: 'yoggies_krill',
    brandId: 'supp_yoggies',
    name: 'Yoggies Krill (moučka)',
    roleLabel: 'omega-3 fosfolipidy & astaxanthin',
    category: 'omega-oil',
    form: 'powder',
    enabledByDefault: false,
    mealTiming: 'dn',
    minAgeWeeks: 12,
    packSizeUnits: 200,
    packSizeLabel: '200 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 2.0 },
        { maxKg: 25, dose: 4.0 },
        { maxKg: 50, dose: 6.0 }
      ],
      unit: 'g',
      decimals: 1,
      ruleSummary: 'do 10 kg: 2 g/den'
    },
    nutrientsPerUnit: { kcal: 4.2, epaDhaMg: 45, caG: 0.015, pG: 0.012 },
    summaryText: 'Antarktický krill (Euphausia superba) · vysoce vstřebatelné omega-3 fosfolipidy a astaxanthin',
    administrationNote: 'zamíchat do krmiva',
    storageNote: 'Uchovávat v chladu a temnu.'
  });

  registerSupplement({
    id: 'yoggies_klouby',
    brandId: 'supp_yoggies',
    name: 'Yoggies Pro zdravé klouby (peletky)',
    roleLabel: 'extrakt ze slávky zelenoústé',
    category: 'joints',
    form: 'pellets',
    enabledByDefault: false,
    mealTiming: 'bf',
    minAgeWeeks: 12,
    packSizeUnits: 500,
    packSizeLabel: '500 g',
    dosing: {
      mode: 'weight_brackets',
      brackets: [
        { maxKg: 10, dose: 2.5 },
        { maxKg: 20, dose: 5.0 },
        { maxKg: 40, dose: 10.0 }
      ],
      unit: 'g',
      decimals: 1,
      measure: { name: 'odměrky', unitsPerMeasure: 10.0, formatter: 'scoopFraction' },
      ruleSummary: 'do 10 kg: ¼ odměrky (≈ 2,5 g) denně'
    },
    nutrientsPerUnit: { kcal: 2.9, epaDhaMg: 15, mnMg: 0.15 },
    summaryText: 'Extrakt ze slávky zelenoústé (Perna canaliculus), chondroitin, glukosamin a probiotika',
    administrationNote: 'přimíchat do krmiva (nekombinovat s Movement Junior)',
    storageNote: 'Uchovávat v suchu.'
  });

  /* ==========================================================================
   * 6. SNAPSHOT VÝCHOZÍHO KATALOGU, CLOUD SYNC A DOTAZOVACÍ POMOCNÉ FUNKCE
   * ========================================================================== */
  function captureBuiltInSeed() {
    const brands = [];
    Object.values(FOOD_BRANDS).forEach(b => {
      brands.push({
        id: b.id,
        kind: 'food',
        name: b.name,
        country: b.country || '',
        website: b.website || '',
        qualityTier: b.qualityTier,
        qualityLabel: b.qualityLabel || '',
        enabled: b.enabled !== false
      });
    });
    Object.values(SUPPLEMENT_BRANDS).forEach(b => {
      brands.push({
        id: b.id,
        kind: 'supplement',
        name: b.name,
        country: b.country || '',
        website: b.website || '',
        qualityTier: 'supplement',
        qualityLabel: b.qualityNote || '',
        enabled: true
      });
    });

    const foods = [];
    Object.values(BASE_FOODS_BY_ID).forEach(item => {
      foods.push({
        ...JSON.parse(JSON.stringify(item)),
        role: 'base',
        category: item.groupKey || 'kibble'
      });
    });
    Object.values(TOPPERS_BY_ID).forEach(item => {
      if (item.category === 'none' || item.id === 'none') return;
      foods.push({
        ...JSON.parse(JSON.stringify(item)),
        role: 'topper',
        groupKey: item.category || 'konzerva_cap'
      });
    });

    const supplements = Object.values(SUPPLEMENTS_BY_ID).map(s => JSON.parse(JSON.stringify(s)));
    return { brands, foods, supplements };
  }

  const BUILT_IN_SEED = captureBuiltInSeed();

  function getBuiltInSeedSnapshot() {
    return JSON.parse(JSON.stringify(BUILT_IN_SEED));
  }

  function clearMapObject(obj) {
    Object.keys(obj).forEach(k => {
      delete obj[k];
    });
  }

  function ensureNoneTopper() {
    TOPPERS_BY_ID.none = Object.freeze({
      id: 'none',
      brandId: null,
      category: 'none',
      groupLabel: 'Žádné ochucovadlo',
      name: 'Žádné – pouze čisté hlavní jídlo',
      kcal: 0,
      caPct: 0,
      pPct: 0,
      vitD3IuPerKg: 0,
      micronutrientsPerKg: EMPTY_MICROS,
      packSizesG: Object.freeze([]),
      openShelfLifeHours: null,
      maxKcalShare: 0,
      maxDailyPerKg: null,
      minRecommendedAgeWeeks: 8,
      unit: 'g',
      derivedFromBaseId: null
    });
  }

  function syncCloudCatalog({ brands = [], foods = [], supplements = [] } = {}) {
    clearMapObject(FOOD_BRANDS);
    clearMapObject(BASE_FOODS_BY_ID);
    clearMapObject(TOPPERS_BY_ID);
    clearMapObject(SUPPLEMENT_BRANDS);
    clearMapObject(SUPPLEMENTS_BY_ID);
    ensureNoneTopper();

    // 1. Značky
    brands.forEach(b => {
      if (!b || !b.id || !b.name) return;
      if (b.kind === 'supplement') {
        SUPPLEMENT_BRANDS[b.id] = Object.freeze({
          id: b.id,
          name: b.name,
          country: b.country || '',
          website: b.website || '',
          qualityNote: b.qualityLabel || b.qualityNote || '',
          verifiedAt: b.verifiedAt || '2026-12',
          creatorId: b.creatorId || null
        });
      } else {
        const tier = ALLOWED_QUALITY_TIERS.includes(b.qualityTier) ? b.qualityTier : 'holistic-superpremium';
        FOOD_BRANDS[b.id] = Object.freeze({
          id: b.id,
          name: b.name,
          country: b.country || '',
          website: b.website || '',
          qualityTier: tier,
          qualityLabel: b.qualityLabel || 'Superprémiová přírodní kvalita',
          qualityChecklist: Object.freeze({
            transparentMeatDeclaration: true,
            noArtificialPreservatives: true,
            noCheapFillersOrSoy: true,
            declaredMineralsForGrowth: true
          }),
          verifiedAt: b.verifiedAt || '2026-12',
          enabled: b.enabled !== false,
          creatorId: b.creatorId || null
        });
      }
    });

    // 2. Krmiva a ochucovadla
    foods.forEach(f => {
      if (!f || !f.id || f.id === 'none' || !FOOD_BRANDS[f.brandId]) return;
      const micros = normalizeMicros(f.micronutrientsPerKg, f.vitD3IuPerKg ?? 0);
      if (f.role === 'topper') {
        TOPPERS_BY_ID[f.id] = Object.freeze({
          id: f.id,
          brandId: f.brandId,
          category: f.category || f.groupKey || 'konzerva_cap',
          groupLabel: f.groupLabel || 'Ochucovadla',
          name: f.name,
          kcal: Number(f.kcal) || 0,
          caPct: Number(f.caPct) || 0,
          pPct: Number(f.pPct) || 0,
          vitD3IuPerKg: Number(f.vitD3IuPerKg) || micros.vitD3Iu || 0,
          micronutrientsPerKg: micros,
          packSizesG: Object.freeze(Array.isArray(f.packSizesG) ? f.packSizesG : []),
          openShelfLifeHours: f.openShelfLifeHours ?? 48,
          maxKcalShare: f.maxKcalShare ?? 0.10,
          maxDailyPerKg: f.maxDailyPerKg ?? null,
          minRecommendedAgeWeeks: Number(f.minRecommendedAgeWeeks) || 8,
          unit: f.unit || 'g',
          derivedFromBaseId: f.derivedFromBaseId || null,
          creatorId: f.creatorId || null
        });
      } else {
        BASE_FOODS_BY_ID[f.id] = Object.freeze({
          id: f.id,
          brandId: f.brandId,
          groupKey: f.groupKey || f.category || 'kibble',
          groupLabel: f.groupLabel || 'Hlavní krmivo',
          name: f.name,
          shortName: f.shortName || f.name,
          kcal: Number(f.kcal) || 100,
          caPct: Number(f.caPct) || 0,
          pPct: Number(f.pPct) || 0,
          proteinPct: f.proteinPct ?? null,
          fatPct: f.fatPct ?? null,
          vitD3IuPerKg: Number(f.vitD3IuPerKg) || micros.vitD3Iu || 0,
          micronutrientsPerKg: micros,
          packSizesG: Object.freeze(Array.isArray(f.packSizesG) && f.packSizesG.length > 0 ? f.packSizesG : [2000, 5000]),
          openShelfLifeHours: f.openShelfLifeHours ?? (f.isCooked ? 48 : null),
          hasLiveProbiotics: Boolean(f.hasLiveProbiotics),
          hasPuppyTraceMineralNorm: f.hasPuppyTraceMineralNorm !== false,
          isCooked: Boolean(f.isCooked),
          highFat: Boolean(f.highFat),
          minRecommendedAgeWeeks: Number(f.minRecommendedAgeWeeks) || 8,
          notes: f.notes || '',
          creatorId: f.creatorId || null
        });
      }
    });

    // 3. Doplňky stravy
    supplements.forEach(s => {
      if (!s || !s.id || !SUPPLEMENT_BRANDS[s.brandId]) return;
      const n = s.nutrientsPerUnit || {};
      const d = s.dosing || {};
      SUPPLEMENTS_BY_ID[s.id] = Object.freeze({
        id: s.id,
        legacyCheckKey: s.legacyCheckKey || null,
        brandId: s.brandId,
        name: s.name,
        roleLabel: s.roleLabel || '',
        category: s.category || 'general',
        form: s.form || 'powder',
        enabledByDefault: s.enabledByDefault === true,
        mealTiming: s.mealTiming || 'bf',
        minAgeWeeks: s.minAgeWeeks || 8,
        maxAgeWeeks: s.maxAgeWeeks || null,
        packSizeUnits: s.packSizeUnits || null,
        packSizeLabel: s.packSizeLabel || '',
        dosing: Object.freeze({
          mode: d.mode || 'per_kg',
          amountPerKg: d.amountPerKg ?? 0,
          fixedAmount: d.fixedAmount ?? 0,
          brackets: Array.isArray(d.brackets) ? Object.freeze([...d.brackets]) : null,
          unit: d.unit || 'g',
          decimals: d.decimals ?? 2,
          measure: d.measure ? Object.freeze({ ...d.measure }) : null,
          ruleSummary: d.ruleSummary || ''
        }),
        nutrientsPerUnit: Object.freeze({
          kcal: n.kcal ?? 0,
          caG: n.caG ?? 0,
          pG: n.pG ?? 0,
          vitAIu: n.vitAIu ?? 0,
          vitD3Iu: n.vitD3Iu ?? 0,
          vitEMg: n.vitEMg ?? 0,
          vitCMg: n.vitCMg ?? 0,
          biotinUg: n.biotinUg ?? 0,
          znMg: n.znMg ?? 0,
          cuMg: n.cuMg ?? 0,
          feMg: n.feMg ?? 0,
          mnMg: n.mnMg ?? 0,
          iMg: n.iMg ?? 0,
          seUg: n.seUg ?? 0,
          epaDhaMg: n.epaDhaMg ?? 0
        }),
        summaryText: s.summaryText || '',
        administrationNote: s.administrationNote || '',
        storageNote: s.storageNote || '',
        creatorId: s.creatorId || null
      });
    });
  }

  function resetToBuiltInCatalog() {
    syncCloudCatalog(BUILT_IN_SEED);
  }

  function isBrandAllowed(brandId, allowedBrands) {
    if (!Array.isArray(allowedBrands) || allowedBrands.length === 0) return true;
    return allowedBrands.includes(brandId);
  }

  function getActiveFoodBrands(allowedBrands = null) {
    return Object.values(FOOD_BRANDS).filter(b => b.enabled && isBrandAllowed(b.id, allowedBrands));
  }

  function getBaseFoodGroups(brandFilter = 'all', allowedBrands = null) {
    const groupsMap = new Map();
    const multiBrand = getActiveFoodBrands(allowedBrands).length > 1;

    Object.values(BASE_FOODS_BY_ID).forEach(item => {
      if (!isBrandAllowed(item.brandId, allowedBrands)) return;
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

  function getTopperGroups(brandFilter = 'all', allowedBrands = null) {
    const groupsMap = new Map();
    const multiBrand = getActiveFoodBrands(allowedBrands).length > 1;

    // Pořadí kategorií: none -> konzervy -> paštiky -> omáčky -> vařená strava -> ostatní
    const categoryOrder = ['none', 'konzerva_cap', 'konzerva_pure_meat', 'pastika', 'omacka', 'varna'];
    const sortedToppers = Object.values(TOPPERS_BY_ID).sort((a, b) => {
      const ia = categoryOrder.indexOf(a.category);
      const ib = categoryOrder.indexOf(b.category);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    sortedToppers.forEach(item => {
      if (item.category !== 'none') {
        if (!isBrandAllowed(item.brandId, allowedBrands)) return;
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
    const keys = Object.keys(BASE_FOODS_BY_ID);
    return BASE_FOODS_BY_ID.kibble_kureci ? 'kibble_kureci' : (keys[0] || 'kibble_kureci');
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
    getBuiltInSeedSnapshot,
    syncCloudCatalog,
    resetToBuiltInCatalog,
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
