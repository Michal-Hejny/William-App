'use strict';

const assert = require('assert');
const http = require('http');
const path = require('path');

const Catalog = require(path.join(__dirname, '..', 'data', 'catalog.js'));
const Engine = require(path.join(__dirname, '..', 'js', 'nutrition-engine.js'));
const app = require(path.join(__dirname, '..', 'server.js'));

function httpGet(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET' }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function runTests() {
  console.log('1. Baseline William catalog & nutrition checks...');
  const allSupps = Object.values(Catalog.SUPPLEMENTS_BY_ID);
  assert.strictEqual(allSupps.length, 17, `Expected 17 supplements, got ${allSupps.length}`);

  const defaultActive = Catalog.getActiveSupplements({});
  assert.strictEqual(defaultActive.length, 2, 'Only 2 Junior supplements should be enabled by default');

  const williamWeighings = [
    { id: 'init-1', date: '2026-11-05', weight: 2.00 },
    { id: 'init-2', date: '2026-11-21', weight: 1.98 }
  ];
  const todayStr = '2026-12-25';
  const ageWeeks = Engine.getAgeInWeeks(todayStr, Engine.BIRTH_DATE_STR);
  const weightKg = Engine.getProjectedWeight(todayStr, williamWeighings, Engine.BIRTH_DATE_STR);
  const kcal = Engine.calculateDailyKcalTarget(todayStr, williamWeighings, 0, false, Engine.BIRTH_DATE_STR);
  const kibble = Catalog.BASE_FOODS_BY_ID.kibble_kureci;
  const dailyMainG = (kcal / kibble.kcal) * 100.0;

  const kibbleMicros = Engine.evaluateDailyMicronutrients(kibble, dailyMainG, Catalog.TOPPERS_BY_ID.none, 0, defaultActive, weightKg, ageWeeks);
  assert.strictEqual(kibbleMicros.highCount, 0, 'Kibble should have 0 micronutrients above max');
  assert.strictEqual(kibbleMicros.okCount, 12, `Expected 12/12 micronutrients in norm on kibble, got ${kibbleMicros.okCount}/12 (low=${kibbleMicros.lowCount})`);

  const cooked = Catalog.BASE_FOODS_BY_ID.main_varna_kureci;
  const cookedMicros = Engine.evaluateDailyMicronutrients(cooked, (kcal / cooked.kcal) * 100.0, Catalog.TOPPERS_BY_ID.none, 0, defaultActive, weightKg, ageWeeks);
  assert.ok(cookedMicros.lowCount >= 7, `Expected cooked food to have several low micronutrients, got ${cookedMicros.lowCount}`);

  // 2 kg pack duration check (~23 days at ~86 g/day or similar)
  const pack2kg = Engine.computePackDuration(86, 2000);
  assert.strictEqual(pack2kg.days, 23, `Expected 2000g / 86g = 23 days, got ${pack2kg.days}`);

  console.log('2. Multi-schedule, large-breed puppy, and adult dog checks...');
  assert.strictEqual(Engine.MEAL_SCHEDULES['1x_100'].length, 1);
  assert.strictEqual(Engine.MEAL_SCHEDULES['2x_50_50'].length, 2);
  assert.strictEqual(Engine.MEAL_SCHEDULES['3x_35_35_30'].length, 3);
  assert.strictEqual(Engine.getSupplementMealShare('bf', 'dn', 0.4, '1x_100'), 1.0);
  assert.ok(Math.abs(Engine.getSupplementMealShare('both_equal', 'lunch', 0.35, '3x_35_35_30') - (1 / 3)) < 1e-6);

  const largeMeta = { birthDate: '2026-09-01', targetAdultKg: 30, activityLevel: 'puppy_standard' };
  const largeAdultEst = Engine.estimateAdultWeight([{ id: 'w1', date: '2026-12-01', weight: 10 }], largeMeta.birthDate, largeMeta);
  assert.strictEqual(largeAdultEst, 30, 'Large-breed puppy should anchor to targetAdultKg=30');
  const largeNorms = Engine.getFediafPuppyMineralNorms(20, 30);
  assert.strictEqual(largeNorms.maxCaPer1000, 4.00, 'Large breed growth max Ca should tighten to 4.00 g/1000 kcal');

  const adultMeta = { birthDate: '2022-05-01', targetAdultKg: 12, activityLevel: 'adult_active' };
  const adultKcal = Engine.calculateDailyKcalTarget('2026-12-25', [{ id: 'wa', date: '2026-12-01', weight: 12 }], 0, false, adultMeta.birthDate, adultMeta);
  assert.ok(adultKcal > 800 && adultKcal < 900, `Expected active 12kg adult MER ~838 kcal, got ${adultKcal}`);
  const adultNorms = Engine.getFediafPuppyMineralNorms(200, 12);
  assert.strictEqual(adultNorms.isAdult, true);
  assert.strictEqual(adultNorms.minCaPer1000, 1.25);

  console.log('3. Cloud catalog snapshot, syncCloudCatalog, and allowedBrands filter checks...');
  const seed = Catalog.getBuiltInSeedSnapshot();
  assert.ok(seed.brands.length >= 3, 'Seed should include food and supplement brands');
  assert.ok(seed.foods.length > 20, 'Seed should include base foods and toppers');
  assert.strictEqual(seed.supplements.length, 17, 'Seed should include 17 supplements');
  const brandIds = seed.brands.map(b => b.id);
  assert.strictEqual(new Set(brandIds).size, brandIds.length, 'Catalog seed brand IDs must be unique (no food/supplement collision)');
  assert.ok(!seed.foods.some(f => f.id === 'none'), 'Local none topper must not be seeded to Firestore');

  const customSeed = {
    brands: [
      ...seed.brands,
      { id: 'brand_test', kind: 'food', name: 'Test Brand', country: 'DE', qualityTier: 'holistic-superpremium', enabled: true }
    ],
    foods: [
      ...seed.foods,
      { id: 'food_test_kibble', brandId: 'brand_test', role: 'base', groupKey: 'kibble', groupLabel: 'Granule', name: 'Test Kibble', kcal: 390, caPct: 1.2, pPct: 0.9 }
    ],
    supplements: seed.supplements
  };
  Catalog.syncCloudCatalog(customSeed);
  assert.strictEqual(Catalog.getActiveFoodBrands().length, 2, 'Should show 2 food brands after sync');
  assert.strictEqual(Object.keys(Catalog.BASE_FOODS_BY_ID).length >= 13, true, 'All Yoggies base foods + test food must survive cloud sync');
  assert.strictEqual(Object.keys(Catalog.TOPPERS_BY_ID).length >= 20, true, 'All Yoggies toppers + none must survive cloud sync');
  assert.strictEqual(Object.keys(Catalog.SUPPLEMENTS_BY_ID).length, 17, 'All 17 supplements must survive cloud sync');
  assert.strictEqual(Catalog.getActiveFoodBrands(['brand_test']).length, 1, 'allowedBrands should filter to selected brand');
  assert.strictEqual(Catalog.getBaseFoodGroups('all', ['brand_test']).length, 1, 'Base food groups should respect allowedBrands');
  assert.ok(Catalog.TOPPERS_BY_ID.none, 'none topper must remain available after sync');
  Catalog.resetToBuiltInCatalog();
  assert.strictEqual(Catalog.getActiveFoodBrands().length, 1, 'resetToBuiltInCatalog should restore Yoggies only');

  console.log('4. Express server HTTP & security checks...');
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = server.address().port;
    const okPaths = ['/', '/styles.css', '/dist/cloud-client.js', '/healthz', '/data/catalog.js', '/js/app.js'];
    for (const p of okPaths) {
      const res = await httpGet(port, p);
      assert.strictEqual(res.status, 200, `Expected HTTP 200 for ${p}, got ${res.status}`);
    }
    const blockedPaths = ['/firestore.rules', '/.firebaserc', '/server.js', '/package.json', '/firebase-blueprint.json'];
    for (const p of blockedPaths) {
      const res = await httpGet(port, p);
      assert.ok(res.status === 404 || res.status === 403, `Expected 404/403 for ${p}, got ${res.status}`);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }

  console.log('ALL TESTS PASSED');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
