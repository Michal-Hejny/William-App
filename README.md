# 👑 Královská kalkulačka krmení – William I. Magic Heart von Diamond

Webová aplikace (PWA) pro přesné denní dávkování krmiva, ochucovadel, doplňků stravy a sledování růstu štěněte jezevčíka krátkosrstého trpasličího / králičího (**nar. 31. 8. 2026**).

## Struktura projektu

- `index.html` – Sémantická a přístupná HTML5 struktura (2 záložky: **🥣 Miska** a **📈 Růst & Vážení**).
- `styles.css` – Královský smaragdově-zlatý motiv optimalizovaný pro mobilní zařízení (PWA, 16px vstupy, klávesnicový `:focus-visible`).
- `data/catalog.js` – **Jediný zdroj pravdy** pro značky krmiv, hlavní jídla, ochucovadla a doplňky stravy včetně vstupního filtru kvality (`QUALITY_GATE_CRITERIA`).
- `js/nutrition-engine.js` – Čisté vědecké výpočetní jádro (alometrická křivka **FEDIAF září 2025**, plynulý energetický útlum **Bradley et al. 2021 / WALTHAM**, kontrola Ca, P, Ca:P a vitamínu D3).
- `js/app.js` – Datově řízený UI řadič, SVG růstový graf, historie vážení a zpětně kompatibilní `localStorage` + sdílení přes URL (`?w=`).

---

## Jak přidat další kvalitní značku krmiva

Aplikace povoluje registraci **výhradně ověřených kvalitních značek** (za studena lisované, šetrně vařené, holistické superprémiové nebo lyofilizovaný BARF), které splňují všechna 4 kritéria `QUALITY_GATE_CRITERIA` (jasně deklarované maso, 0 % chemických konzervantů BHA/BHT, žádné levné náhražky/sója, deklarovaný vápník a fosfor).

Jakmile v `data/catalog.js` zaregistrujete druhou značku, v UI se **automaticky aktivuje výběr značky** u hlavního jídla i ochucovadel:

```js
// V souboru data/catalog.js:
registerFoodBrand({
  id: 'nova_znacka',
  name: 'Název Kvalitní Značky',
  country: 'ČR / Německo',
  website: 'https://example.com',
  qualityTier: 'holistic-superpremium', // 'cold-pressed-natural' | 'human-grade-cooked' | 'holistic-superpremium' | 'freeze-dried-raw'
  qualityLabel: 'Holistické krmivo z čerstvého masa bez obilovin a chemie',
  verifiedAt: '2027-01',
  qualityChecklist: {
    transparentMeatDeclaration: true,
    noArtificialPreservatives: true,
    noCheapFillersOrSoy: true,
    declaredMineralsForGrowth: true
  }
});

registerBaseFood({
  id: 'nova_znacka_puppy_jehneci',
  brandId: 'nova_znacka',
  groupKey: 'kibble',
  groupLabel: 'Granule (kompletní krmivo)',
  name: 'Název Značky Puppy Mini – Jehněčí',
  kcal: 385,
  caPct: 1.30,
  pPct: 1.00,
  proteinPct: 29.0,
  fatPct: 15.0,
  vitD3IuPerKg: 1200,
  hasLiveProbiotics: false,
  hasPuppyTraceMineralNorm: true,
  isCooked: false
});
```

---

## Jak přidat nový doplněk stravy

Katalog doplňků v `data/catalog.js` podporuje prášky s odměrkou, oleje/kapky (ml), tablety i kapsle, přiřazení ke snídani (`'bf'`), večeři (`'dn'`) nebo oběma jídlům (`'both_proportional'` / `'both_equal'`) a automaticky započítává kalorie, vápník, fosfor i vitamín D3 doplňku do celkové bilance porce:

```js
// V souboru data/catalog.js:
registerSupplement({
  id: 'canislab_omega_oil',
  brandId: 'canislab', // nebo nová značka přes registerSupplementBrand(...)
  name: 'Omega-3 olej',
  roleLabel: 'srst & nervová soustava',
  icon: '🐟',
  category: 'omega-oil',
  form: 'oil',
  enabledByDefault: true,
  mealTiming: 'dn', // 'bf' | 'dn' | 'both_proportional' | 'both_equal'
  minAgeWeeks: 8,
  dosing: {
    mode: 'per_kg',      // 'per_kg' | 'fixed_daily' | 'weight_brackets'
    amountPerKg: 0.25,   // např. 0,25 ml / kg denně
    unit: 'ml',
    decimals: 1,
    ruleSummary: '0,25 ml / kg váhy denně'
  },
  nutrientsPerUnit: {
    kcal: 8.3, // kcal na 1 ml – automaticky se odečte z kalorického cíle porce
    caG: 0,
    pG: 0,
    vitD3Iu: 0
  },
  summaryText: 'EPA & DHA z divokých mořských ryb',
  administrationNote: 'nakapat na krmivo',
  storageNote: 'Skladovat v chladu a temnu.'
});
```
