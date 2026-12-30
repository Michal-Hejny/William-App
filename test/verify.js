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

  console.log('5. Multi-device real-time cloud sync & non-clobber simulation...');
  let esbuild = null;
  try {
    esbuild = require('esbuild');
  } catch (_) {}
  if (esbuild) {
    const vm = require('vm');
    const mockDb = new Map();
    const listeners = new Set();

    const cloneVal = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
    const nowTs = () => new Date().toISOString();

    function applySentinel(val, prevVal) {
      if (val && typeof val === 'object' && val.__op === 'serverTimestamp') return nowTs();
      if (val && typeof val === 'object' && val.__op === 'arrayUnion') {
        const base = Array.isArray(prevVal) ? [...prevVal] : [];
        val.items.forEach(item => { if (!base.includes(item)) base.push(item); });
        return base;
      }
      if (val && typeof val === 'object' && val.__op === 'arrayRemove') {
        const base = Array.isArray(prevVal) ? [...prevVal] : [];
        return base.filter(x => !val.items.includes(x));
      }
      if (Array.isArray(val)) return val.map(item => applySentinel(item, undefined));
      if (val && typeof val === 'object') {
        const out = {};
        Object.keys(val).forEach(k => {
          out[k] = applySentinel(val[k], prevVal && typeof prevVal === 'object' ? prevVal[k] : undefined);
        });
        return out;
      }
      return val;
    }

    function matchesQuery(ref, data) {
      if (ref.kind === 'col') {
        const docCol = ref.path.split('/').slice(0, -1).join('/');
        if (docCol !== ref.colPath) return false;
      }
      if (ref.filters) {
        for (const f of ref.filters) {
          const v = data[f.field];
          if (f.op === '==' && v !== f.val) return false;
          if (f.op === 'array-contains' && (!Array.isArray(v) || !v.includes(f.val))) return false;
        }
      }
      return true;
    }

    function makeSnap(target) {
      if (target.kind === 'doc') {
        const d = mockDb.get(target.path);
        return {
          id: target.path.split('/').pop(),
          ref: target,
          exists: () => Boolean(d),
          data: () => (d ? cloneVal(d) : undefined)
        };
      }
      const docs = [];
      mockDb.forEach((data, p) => {
        const docCol = p.split('/').slice(0, -1).join('/');
        if (docCol === target.colPath && matchesQuery({ ...target, path: p }, data)) {
          const ref = { kind: 'doc', path: p };
          docs.push({ id: p.split('/').pop(), ref, exists: () => true, data: () => cloneVal(data) });
        }
      });
      return { docs, empty: docs.length === 0, size: docs.length };
    }

    function notifyAll() {
      Array.from(listeners).forEach(sub => {
        sub.cb(makeSnap(sub.target));
      });
    }

    const fbStubPlugin = {
      name: 'mock-firebase',
      setup(build) {
        build.onResolve({ filter: /^firebase\/(app|auth|firestore)$/ }, args => ({ path: args.path, namespace: 'mock-fb' }));
        build.onLoad({ filter: /.*/, namespace: 'mock-fb' }, args => {
          if (args.path === 'firebase/app') {
            return { contents: 'export const initializeApp = cfg => ({ cfg });', loader: 'js' };
          }
          if (args.path === 'firebase/auth') {
            return {
              contents: `
                export const getAuth = () => globalThis.__MOCK_AUTH__;
                export class GoogleAuthProvider {}
                export const signInWithPopup = async () => ({ user: globalThis.__MOCK_AUTH__._triggerSignIn() });
                export const signOut = async () => globalThis.__MOCK_AUTH__._triggerSignOut();
                export const onAuthStateChanged = (auth, cb) => { auth._cb = cb; return () => { auth._cb = null; }; };
              `,
              loader: 'js'
            };
          }
          return {
            contents: `
              const fs = globalThis.__MOCK_FS__;
              export const getFirestore = () => fs;
              export const collection = (_db, ...segs) => ({ kind: 'col', colPath: segs.join('/'), filters: [] });
              export const doc = (_db, ...segs) => ({ kind: 'doc', path: segs.join('/') });
              export const query = (col, ...filters) => ({ ...col, filters: [...(col.filters || []), ...filters] });
              export const where = (field, op, val) => ({ field, op, val });
              export const serverTimestamp = () => ({ __op: 'serverTimestamp' });
              export const arrayUnion = (...items) => ({ __op: 'arrayUnion', items });
              export const arrayRemove = (...items) => ({ __op: 'arrayRemove', items });
              export const getDoc = async ref => fs.getDoc(ref);
              export const getDocs = async q => fs.getDocs(q);
              export const setDoc = async (ref, data) => fs.setDoc(ref, data);
              export const updateDoc = async (ref, patch) => fs.updateDoc(ref, patch);
              export const deleteDoc = async ref => fs.deleteDoc(ref);
              export const onSnapshot = (target, cb) => fs.onSnapshot(target, cb);
              export const writeBatch = () => fs.writeBatch();
            `,
            loader: 'js'
          };
        });
      }
    };

    const built = await esbuild.build({
      entryPoints: [path.join(__dirname, '..', 'js', 'cloud-client.js')],
      bundle: true,
      format: 'iife',
      target: 'es2020',
      write: false,
      plugins: [fbStubPlugin]
    });
    const clientBundle = built.outputFiles[0].text;

    const fsApi = {
      getDoc: ref => makeSnap(ref),
      getDocs: q => makeSnap(q),
      setDoc: (ref, data) => {
        mockDb.set(ref.path, applySentinel(data, undefined));
        notifyAll();
      },
      updateDoc: (ref, patch) => {
        const prev = mockDb.get(ref.path) || {};
        const next = { ...prev };
        Object.keys(patch).forEach(k => { next[k] = applySentinel(patch[k], prev[k]); });
        mockDb.set(ref.path, next);
        notifyAll();
      },
      deleteDoc: ref => {
        mockDb.delete(ref.path);
        notifyAll();
      },
      onSnapshot: (target, cb) => {
        const sub = { target, cb };
        listeners.add(sub);
        Promise.resolve().then(() => { if (listeners.has(sub)) cb(makeSnap(target)); });
        return () => listeners.delete(sub);
      },
      writeBatch: () => {
        const ops = [];
        return {
          set: (ref, data) => ops.push(() => mockDb.set(ref.path, applySentinel(data, undefined))),
          update: (ref, patch) => ops.push(() => {
            const prev = mockDb.get(ref.path) || {};
            const next = { ...prev };
            Object.keys(patch).forEach(k => { next[k] = applySentinel(patch[k], prev[k]); });
            mockDb.set(ref.path, next);
          }),
          delete: ref => ops.push(() => mockDb.delete(ref.path)),
          commit: async () => { ops.forEach(fn => fn()); notifyAll(); }
        };
      }
    };

    function createDevice(userObj) {
      const state = { dogs: [], activeId: null, weighings: [], records: {}, invites: [], catalogTick: 0 };
      const authApi = {
        currentUser: null,
        _cb: null,
        _triggerSignIn() { this.currentUser = userObj; this._cb?.(userObj); return userObj; },
        _triggerSignOut() { this.currentUser = null; this._cb?.(null); }
      };
      const catalogClone = {
        getBuiltInSeedSnapshot: () => Catalog.getBuiltInSeedSnapshot(),
        syncCloudCatalog: () => { state.catalogTick += 1; },
        resetToBuiltInCatalog: () => {}
      };
      const ctx = {
        URL,
        console,
        setTimeout,
        clearTimeout,
        crypto: require('crypto').webcrypto,
        document: { readyState: 'loading', addEventListener: () => {}, getElementById: () => null },
        location: { href: 'https://michal-hejny.github.io/William-App/' },
        __MOCK_AUTH__: authApi,
        __MOCK_FS__: fsApi,
        WilliamCatalog: catalogClone,
        WilliamEngine: Engine,
        WilliamVetKarta: {
          createDefaultWilliamProfile: () => ({ id: 'dog-william', name: 'William I. Magic Heart von Diamond', breed: 'Jezevčík', sex: 'male', neutered: false, birthDate: '2026-08-31', vet: {}, vetEdited: false, emergencyContacts: [{ name: '', role: '', phone: '' }, { name: '', role: '', phone: '' }], careNotes: { allergens: '', reactionNotes: '', dietRestrictions: '', temperament: '' } }),
          sanitizeProfile: p => p,
          setCloudProfiles: (list, activeId) => { state.dogs = list; state.activeId = activeId; },
          setCloudRecords: (dogId, grp) => { state.records[dogId] = grp; }
        },
        WilliamApp: {
          showToast: () => {},
          onAuthStateUpdated: () => {},
          onCloudCatalogUpdated: () => {},
          onCloudDogsUpdated: (list, activeId) => { state.dogs = list; state.activeId = activeId; },
          onCloudInvitesUpdated: invs => { state.invites = invs; },
          onCloudWeighingsUpdated: (_dogId, list) => { state.weighings = list; },
          onCloudSignedOut: () => { state.dogs = []; state.weighings = []; state.records = {}; },
          openFeedingRegimeOnboarding: () => {}
        }
      };
      ctx.window = ctx;
      ctx.self = ctx;
      ctx.top = ctx;
      ctx.globalThis = ctx;
      vm.runInNewContext(clientBundle, ctx);
      ctx.window.WilliamCloud.init();
      return { cloud: ctx.window.WilliamCloud, state, authApi };
    }

    const flush = () => new Promise(r => setTimeout(r, 30));
    const devA = createDevice({ uid: 'uid-admin', email: 'tvormoudre@gmail.com', emailVerified: true, displayName: 'Michal', providerData: [] });
    const devB = createDevice({ uid: 'uid-friend', email: 'kamarad@example.cz', emailVerified: true, displayName: 'Kamarád', providerData: [] });

    await devA.cloud.ensureSignedIn();
    await flush();
    assert.ok(mockDb.has('app_meta/bootstrap'), 'Admin sign-in must bootstrap app_meta/bootstrap');
    assert.ok(mockDb.has('dogs/dog-william'), 'Admin sign-in must bootstrap dog-william');
    assert.ok(mockDb.has('catalog_brands/yoggies') && mockDb.has('catalog_brands/supp_yoggies'), 'Catalog brands must be seeded without collision');

    // Device B signs in -> auto-joins William in-memory synchronously and subscribes to subcollections
    await devB.cloud.ensureSignedIn();
    await flush();
    assert.ok(devB.state.dogs.some(d => d.id === 'dog-william'), 'Device B must see dog-william');
    assert.ok(mockDb.get('dogs/dog-william').memberIds.includes('uid-friend'), 'Device B must auto-join dog-william memberIds');
    assert.strictEqual(devB.state.weighings.length, 2, 'Device B must immediately receive initial weighings after auto-join');

    // Device A writes feeding regime + chipNumber + vet phone
    await devA.cloud.saveDogProfileAndFeeding('dog-william', {
      chipNumber: '900111222333444',
      vet: { clinicName: 'Vet Praha', doctorName: 'MVDr. Test', phone: '+420123456789', address: 'Ulice 1', notes: '' },
      feeding: {
        ...devA.cloud.defaultFeedingConfig(),
        selectedBase: 'main_varna_kureci',
        selectedTopper: 'pastika_losos',
        topperMode: 'half',
        mealSchedule: '3x_35_35_30',
        mealType: 'lunch',
        bcsOffset: 0.1,
        boost15: true,
        enabledSupplements: { yoggies_lososovy_olej: true },
        suppTiming: { yoggies_lososovy_olej: 'dn' },
        selectedPackSizeByBase: { main_varna_kureci: 650 },
        openContainers: [{ id: 'oc-1', name: 'Paštika losos', openedAtMs: Date.now(), shelfLifeHours: 48 }],
        suppChecks: { date: '2026-12-30', byId: { canislab_movement_junior: true } }
      }
    });
    await flush();
    const wOnB = devB.state.dogs.find(d => d.id === 'dog-william');
    assert.strictEqual(wOnB.feeding.selectedBase, 'main_varna_kureci', 'Feeding change must propagate to Device B');
    assert.strictEqual(wOnB.feeding.mealSchedule, '3x_35_35_30', 'Meal schedule must propagate to Device B');
    assert.strictEqual(wOnB.feeding.suppChecks.byId.canislab_movement_junior, true, 'Supplement check must propagate to Device B');

    // Device B patches ONLY careNotes (must NOT clobber chipNumber, vet, or feeding!)
    await devB.cloud.saveDogProfileAndFeeding('dog-william', {
      careNotes: { allergens: 'Kuřecí kůže', reactionNotes: '', dietRestrictions: '', temperament: '' }
    });
    await flush();
    const wOnA = devA.state.dogs.find(d => d.id === 'dog-william');
    assert.strictEqual(wOnA.careNotes.allergens, 'Kuřecí kůže', 'Allergens edit on Device B must propagate to Device A');
    assert.strictEqual(wOnA.chipNumber, '900111222333444', 'Partial patch must preserve chipNumber');
    assert.strictEqual(wOnA.vet.phone, '+420123456789', 'Partial patch must preserve vet.phone');
    assert.strictEqual(wOnA.feeding.selectedBase, 'main_varna_kureci', 'Partial patch must preserve feeding.selectedBase');

    // Weighings & all 4 VetKarta record types propagate bidirectionally
    await devB.cloud.upsertWeighing('dog-william', { id: 'w_2026-12-30', date: '2026-12-30', weight: 2.35, note: 'Z mobilu' });
    await devB.cloud.upsertVetRecord('dog-william', 'vaccinations', { id: 'vac-1', title: 'Vzteklina', date: '2026-12-10', nextDate: '2027-12-10' });
    await devA.cloud.upsertVetRecord('dog-william', 'dewormings', { id: 'dew-1', subtype: 'deworming', product: 'Milbemax', date: '2026-12-01' });
    await devB.cloud.upsertVetRecord('dog-william', 'medications', { id: 'med-1', name: 'Probican', startDate: '2026-12-15', active: true });
    await devA.cloud.upsertVetRecord('dog-william', 'vetVisits', { id: 'vis-1', title: 'Kontrola', date: '2026-12-20', weightKg: 2.3 });
    await flush();
    assert.strictEqual(devA.state.weighings.length, 3, 'Weighing added on Device B must appear on Device A');
    assert.strictEqual(devA.state.records['dog-william'].vaccinations.length, 1, 'Vaccination must propagate to Device A');
    assert.strictEqual(devB.state.records['dog-william'].dewormings.length, 1, 'Deworming must propagate to Device B');
    assert.strictEqual(devA.state.records['dog-william'].medications.length, 1, 'Medication must propagate to Device A');
    assert.strictEqual(devB.state.records['dog-william'].vetVisits.length, 1, 'Vet visit must propagate to Device B');
    await devA.cloud.deleteWeighing('dog-william', 'w_2026-12-30');
    await flush();
    assert.strictEqual(devB.state.weighings.length, 2, 'Weighing delete on Device A must propagate to Device B');

    // Catalog expansion propagates to both devices
    const tickBefore = devB.state.catalogTick;
    await devA.cloud.upsertCatalogBrand({ name: 'Brit Care', kind: 'food', country: 'ČR', qualityTier: 'holistic-superpremium' });
    await flush();
    assert.ok(devB.state.catalogTick > tickBefore, 'Catalog brand addition must propagate to Device B');

    // Multi-dog invite_only + ':'-delimited /dog_invites + atomic acceptDogInvite
    const rexId = await devA.cloud.createDogWithRegime({ name: 'Rex', birthDate: '2025-05-01', joinPolicy: 'invite_only' }, { date: '2026-12-30', weight: 14.5 });
    await devA.cloud.updateDogSharing(rexId, { joinPolicy: 'invite_only', invitedEmails: ['kamarad@example.cz'] });
    await flush();
    assert.ok(mockDb.has(`dog_invites/${rexId}:kamarad@example.cz`), 'Invite must use ":" delimiter');
    assert.strictEqual(devB.state.invites.length, 1, 'Device B must receive pending invite');
    await devB.cloud.acceptDogInvite(rexId);
    await flush();
    assert.ok(!mockDb.has(`dog_invites/${rexId}:kamarad@example.cz`), 'Invite doc must be consumed atomically on accept');
    assert.ok(devB.state.dogs.some(d => d.id === rexId), 'Device B must now see shared invite_only dog Rex');

    // Revocation: switching William to invite_only removes Device B from memberIds
    await devA.cloud.updateDogSharing('dog-william', { joinPolicy: 'invite_only', invitedEmails: [] });
    await flush();
    const williamMembersAfter = mockDb.get('dogs/dog-william').memberIds;
    assert.deepStrictEqual([...williamMembersAfter], ['uid-admin'], 'Switching to invite_only must revoke prior open-access members');
    assert.ok(!devB.state.dogs.some(d => d.id === 'dog-william'), 'Revoked Device B must no longer see dog-william');
  } else {
    console.log('  (skipped VM bundle build — esbuild not installed)');
  }

  console.log('ALL TESTS PASSED');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
