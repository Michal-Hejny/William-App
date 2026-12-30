/**
 * WILLIAM APP – CLOUD SYNC CLIENT (Firebase Auth + Firestore Enterprise)
 * =======================================================================
 * - Auth: Google Sign-In via signInWithPopup only (with 127.0.0.1 -> localhost guard
 *   and embedded webview fallback link).
 * - Zero unauthenticated Firestore reads and zero localStorage fallback for domain data.
 * - Real-time sync for shared catalog (/catalog_brands, /catalog_foods, /catalog_supplements)
 *   and dog profiles (/dogs + /weighings + /vet_records subcollections).
 */
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  serverTimestamp,
  arrayUnion,
  arrayRemove
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const ADMIN_EMAIL = 'tvormoudre@gmail.com';
const BOOTSTRAP_DOC_ID = 'bootstrap';
const DEFAULT_WILLIAM_ID = 'dog-william';

const standaloneUrl = new URL(window.location.href);
if (standaloneUrl.hostname === '127.0.0.1') {
  standaloneUrl.hostname = 'localhost';
  window.location.replace(standaloneUrl.toString());
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u ? u.uid : null,
      email: u ? u.email : null,
      emailVerified: u ? u.emailVerified : null,
      isAnonymous: u ? u.isAnonymous : null,
      tenantId: u ? u.tenantId : null,
      providerInfo: u && u.providerData
        ? u.providerData.map(p => ({ providerId: p.providerId, email: p.email }))
        : []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const msg = errInfo.error || 'Chyba synchronizace';
  if (typeof window.WilliamApp?.showToast === 'function') {
    window.WilliamApp.showToast(`Chyba ukládání: ${msg.slice(0, 90)}`);
  }
  throw new Error(JSON.stringify(errInfo));
}

function showAuthFallbackBanner(reasonText) {
  const banner = document.getElementById('auth-alert-banner');
  if (!banner) return;
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
  banner.hidden = false;
  banner.style.display = 'flex';
  banner.innerHTML = '';

  const text = document.createElement('span');
  text.textContent = reasonText || 'Pro přihlášení přes Google otevřete aplikaci v novém okně prohlížeče.';

  const link = document.createElement('a');
  link.href = url.toString();
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = 'btn-secondary btn-compact';
  link.textContent = 'Otevřít v prohlížeči pro přihlášení';

  banner.appendChild(text);
  banner.appendChild(link);
}

function hideAuthFallbackBanner() {
  const banner = document.getElementById('auth-alert-banner');
  if (!banner) return;
  banner.hidden = true;
  banner.style.display = 'none';
}

function isEmbeddedFrame() {
  try {
    return window.self !== window.top;
  } catch (_) {
    return true;
  }
}

let currentUser = null;
let initialized = false;
let authReadyResolved = false;
let unsubsCatalog = [];
let unsubsDogs = [];
let unsubsActiveDog = [];

const cloudState = {
  syncStatus: 'signed_out', // 'signed_out' | 'syncing' | 'synced' | 'error'
  brands: new Map(),
  foods: new Map(),
  supplements: new Map(),
  dogsByQuery: {
    publicAll: new Map(),
    member: new Map(),
    invited: new Map()
  },
  dogsList: [],
  activeDogId: null,
  weighings: [],
  vetRecords: { vaccinations: [], dewormings: [], medications: [], vetVisits: [] },
  catalogSettled: { brands: false, foods: false, supplements: false },
  dogsSettled: { publicAll: false, member: false, invited: false },
  pendingInvites: [],
  bootstrapChecked: false,
  joiningIds: new Set()
};

function setSyncStatus(status) {
  cloudState.syncStatus = status;
  if (typeof window.WilliamApp?.onAuthStateUpdated === 'function') {
    window.WilliamApp.onAuthStateUpdated(getAuthSnapshot());
  }
}

function getAuthSnapshot() {
  return {
    user: currentUser
      ? {
          uid: currentUser.uid,
          email: currentUser.email || '',
          displayName: currentUser.displayName || currentUser.email || 'Uživatel',
          emailVerified: Boolean(currentUser.emailVerified),
          isAdmin: isAdminUser()
        }
      : null,
    syncStatus: cloudState.syncStatus,
    authReady: authReadyResolved
  };
}

function isAdminUser() {
  return Boolean(
    currentUser &&
    currentUser.emailVerified === true &&
    typeof currentUser.email === 'string' &&
    currentUser.email.toLowerCase() === ADMIN_EMAIL
  );
}

function cleanArray(val) {
  return Array.isArray(val) ? val : [];
}

function sanitizeId(raw, fallbackPrefix = 'item') {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function generateUniqueId(prefix = 'item') {
  const p = sanitizeId(prefix, 'item').slice(0, 24);
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${p}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function clearUnsubs(list) {
  while (list.length > 0) {
    const fn = list.pop();
    try {
      if (typeof fn === 'function') fn();
    } catch (_) {}
  }
}

function defaultFeedingConfig() {
  return {
    style: 'mixed',
    mealSchedule: '2x_60_40',
    allowedBrands: [],
    baseBrandFilter: 'all',
    topperBrandFilter: 'all',
    selectedBase: 'kibble_kureci',
    selectedTopper: 'none',
    topperMode: 'none',
    mealType: 'bf',
    bcsOffset: 0.0,
    boost15: false,
    enabledSupplements: {},
    suppTiming: {},
    selectedPackSizeByBase: {},
    openContainers: [],
    suppChecks: { date: window.WilliamEngine?.getTodayLocalDate?.() || '', byId: {} }
  };
}

function mergeDogMaps() {
  const merged = new Map();
  ['publicAll', 'member', 'invited'].forEach(key => {
    cloudState.dogsByQuery[key].forEach((docData, id) => {
      merged.set(id, docData);
    });
  });
  const list = Array.from(merged.values()).sort((a, b) => {
    if (a.id === DEFAULT_WILLIAM_ID) return -1;
    if (b.id === DEFAULT_WILLIAM_ID) return 1;
    return String(a.name || '').localeCompare(String(b.name || ''), 'cs');
  });
  cloudState.dogsList = list;
  return list;
}

function pushCatalogToApp() {
  const Catalog = window.WilliamCatalog;
  if (!Catalog || typeof Catalog.syncCloudCatalog !== 'function') return;
  if (!cloudState.catalogSettled.brands || !cloudState.catalogSettled.foods || !cloudState.catalogSettled.supplements) {
    return;
  }
  const brands = Array.from(cloudState.brands.values());
  const foods = Array.from(cloudState.foods.values());
  const supplements = Array.from(cloudState.supplements.values());
  if (brands.length === 0 && foods.length === 0 && supplements.length === 0) {
    return;
  }
  Catalog.syncCloudCatalog({ brands, foods, supplements });
  window.WilliamApp?.onCloudCatalogUpdated?.({ brands, foods, supplements });
}

function isCallerMemberOfDog(dog) {
  if (!currentUser || !dog) return false;
  return dog.ownerId === currentUser.uid || (Array.isArray(dog.memberIds) && dog.memberIds.includes(currentUser.uid));
}

let subcollectionsInitialPromise = null;
let resolveSubcollectionsInitial = null;
let subcollectionsSettled = { dogId: null, weighings: false, vetRecords: false };

function resetSubcollectionsInitial(dogId) {
  subcollectionsSettled = { dogId, weighings: false, vetRecords: false };
  subcollectionsInitialPromise = new Promise(resolve => {
    resolveSubcollectionsInitial = resolve;
  });
}

function markSubcollectionsInitial() {
  if (typeof resolveSubcollectionsInitial === 'function') {
    const fn = resolveSubcollectionsInitial;
    resolveSubcollectionsInitial = null;
    fn();
  }
}

async function autoJoinDogsIfNeeded(dogs) {
  if (!currentUser || !currentUser.emailVerified) return;
  for (const dog of dogs) {
    if (isCallerMemberOfDog(dog)) continue;
    if (cloudState.joiningIds.has(dog.id)) continue;
    // Only auto-join explicitly shared all_authenticated dogs (never silently leak UIDs to invite_only dogs).
    if (dog.joinPolicy !== 'all_authenticated') continue;
    cloudState.joiningIds.add(dog.id);
    try {
      await updateDoc(doc(db, 'dogs', dog.id), {
        memberIds: arrayUnion(currentUser.uid),
        updatedAt: serverTimestamp()
      });
      const updatedMembers = Array.from(new Set([...cleanArray(dog.memberIds), currentUser.uid]));
      dog.memberIds = updatedMembers;
      const pubEntry = cloudState.dogsByQuery.publicAll.get(dog.id);
      if (pubEntry) {
        cloudState.dogsByQuery.publicAll.set(dog.id, { ...pubEntry, memberIds: updatedMembers });
      }
      const listEntry = cloudState.dogsList.find(d => d.id === dog.id);
      if (listEntry) {
        listEntry.memberIds = updatedMembers;
      }
    } catch (err) {
      cloudState.joiningIds.delete(dog.id);
      console.warn('Auto-join retry deferred:', dog.id, err?.message || err);
    }
  }
}

async function acceptDogInvite(dogId) {
  const user = await ensureSignedIn();
  if (!user || !user.emailVerified || !user.email) return false;
  const emailLower = user.email.toLowerCase().trim();
  const inviteId = `${dogId}:${emailLower}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'dogs', dogId), {
      memberIds: arrayUnion(user.uid),
      updatedAt: serverTimestamp()
    });
    batch.delete(doc(db, 'dog_invites', inviteId));
    await batch.commit();
    setActiveDogId(dogId);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dogs/${dogId}`);
  }
}

async function declineDogInvite(dogId) {
  const user = await ensureSignedIn();
  if (!user || !user.emailVerified || !user.email) return false;
  const inviteId = `${dogId}:${user.email.toLowerCase().trim()}`;
  try {
    await deleteDoc(doc(db, 'dog_invites', inviteId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dog_invites/${inviteId}`);
  }
}

function subscribeActiveDogSubcollections(dogId) {
  clearUnsubs(unsubsActiveDog);
  if (!currentUser || !dogId) {
    markSubcollectionsInitial();
    return;
  }
  const activeDog = cloudState.dogsList.find(d => d.id === dogId);
  if (!activeDog || !isCallerMemberOfDog(activeDog)) {
    markSubcollectionsInitial();
    return;
  }

  resetSubcollectionsInitial(dogId);

  const weighPath = `dogs/${dogId}/weighings`;
  const unsubWeigh = onSnapshot(
    collection(db, 'dogs', dogId, 'weighings'),
    snap => {
      if (cloudState.activeDogId !== dogId) return;
      const list = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      cloudState.weighings = list;
      window.WilliamApp?.onCloudWeighingsUpdated?.(dogId, list);
      if (subcollectionsSettled.dogId === dogId) {
        subcollectionsSettled.weighings = true;
        if (subcollectionsSettled.vetRecords) markSubcollectionsInitial();
      }
      setSyncStatus('synced');
    },
    err => {
      markSubcollectionsInitial();
      handleFirestoreError(err, OperationType.LIST, weighPath);
    }
  );

  const recPath = `dogs/${dogId}/vet_records`;
  const unsubRecs = onSnapshot(
    collection(db, 'dogs', dogId, 'vet_records'),
    snap => {
      if (cloudState.activeDogId !== dogId) return;
      const grouped = { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };
      snap.docs.forEach(d => {
        const data = { id: d.id, ...d.data() };
        const t = data.recordType;
        if (grouped[t]) {
          grouped[t].push(mapFirestoreVetRecordToLocal(data));
        }
      });
      cloudState.vetRecords = grouped;
      window.WilliamVetKarta?.setCloudRecords?.(dogId, grouped);
      if (subcollectionsSettled.dogId === dogId) {
        subcollectionsSettled.vetRecords = true;
        if (subcollectionsSettled.weighings) markSubcollectionsInitial();
      }
      setSyncStatus('synced');
    },
    err => {
      markSubcollectionsInitial();
      handleFirestoreError(err, OperationType.LIST, recPath);
    }
  );

  unsubsActiveDog.push(unsubWeigh, unsubRecs);
}

function mapFirestoreVetRecordToLocal(r) {
  if (r.recordType === 'vaccinations') {
    return {
      id: r.id,
      title: r.title || '',
      product: r.product || '',
      date: r.date || '',
      nextDate: r.nextDate || '',
      vetName: r.vetName || '',
      note: r.note || '',
      batch: r.batch || ''
    };
  }
  if (r.recordType === 'dewormings') {
    return {
      id: r.id,
      subtype: r.subtype === 'ectoparasites' ? 'ectoparasites' : 'deworming',
      product: r.product || r.title || '',
      date: r.date || '',
      nextDate: r.nextDate || '',
      note: r.note || ''
    };
  }
  if (r.recordType === 'medications') {
    return {
      id: r.id,
      name: r.title || r.product || '',
      purpose: r.purpose || '',
      dosage: r.dosage || '',
      startDate: r.date || '',
      endDate: r.nextDate || '',
      active: r.active !== false,
      note: r.note || ''
    };
  }
  return {
    id: r.id,
    title: r.title || '',
    date: r.date || '',
    vetName: r.vetName || '',
    weightKg: typeof r.weightKg === 'number' ? r.weightKg : null,
    followUpDate: r.nextDate || '',
    note: r.note || ''
  };
}

function mapLocalVetRecordToFirestore(dogId, recordType, rec, existingCreatedBy = null) {
  const uid = currentUser?.uid || '';
  if (recordType === 'vaccinations') {
    return {
      id: sanitizeId(rec.id, 'vac'),
      dogId,
      recordType,
      title: String(rec.title || '').slice(0, 140),
      product: String(rec.product || '').slice(0, 120),
      subtype: '',
      batch: String(rec.batch || '').slice(0, 40),
      date: String(rec.date || '').slice(0, 10),
      nextDate: String(rec.nextDate || '').slice(0, 10),
      vetName: String(rec.vetName || '').slice(0, 140),
      purpose: '',
      dosage: '',
      weightKg: null,
      active: true,
      note: String(rec.note || '').slice(0, 800),
      createdBy: existingCreatedBy || uid
    };
  }
  if (recordType === 'dewormings') {
    return {
      id: sanitizeId(rec.id, 'dew'),
      dogId,
      recordType,
      title: String(rec.product || '').slice(0, 140),
      product: String(rec.product || '').slice(0, 120),
      subtype: rec.subtype === 'ectoparasites' ? 'ectoparasites' : 'deworming',
      batch: '',
      date: String(rec.date || '').slice(0, 10),
      nextDate: String(rec.nextDate || '').slice(0, 10),
      vetName: '',
      purpose: '',
      dosage: '',
      weightKg: null,
      active: true,
      note: String(rec.note || '').slice(0, 800),
      createdBy: existingCreatedBy || uid
    };
  }
  if (recordType === 'medications') {
    return {
      id: sanitizeId(rec.id, 'med'),
      dogId,
      recordType,
      title: String(rec.name || '').slice(0, 140),
      product: String(rec.name || '').slice(0, 120),
      subtype: '',
      batch: '',
      date: String(rec.startDate || '').slice(0, 10),
      nextDate: String(rec.endDate || '').slice(0, 10),
      vetName: '',
      purpose: String(rec.purpose || '').slice(0, 140),
      dosage: String(rec.dosage || '').slice(0, 120),
      weightKg: null,
      active: rec.active !== false,
      note: String(rec.note || '').slice(0, 800),
      createdBy: existingCreatedBy || uid
    };
  }
  return {
    id: sanitizeId(rec.id, 'vis'),
    dogId,
    recordType: 'vetVisits',
    title: String(rec.title || '').slice(0, 140),
    product: '',
    subtype: '',
    batch: '',
    date: String(rec.date || '').slice(0, 10),
    nextDate: String(rec.followUpDate || '').slice(0, 10),
    vetName: String(rec.vetName || '').slice(0, 120),
    purpose: '',
    dosage: '',
    weightKg: typeof rec.weightKg === 'number' ? rec.weightKg : null,
    active: true,
    note: String(rec.note || '').slice(0, 800),
    createdBy: existingCreatedBy || uid
  };
}

let firstDogsReadyPromise = null;
let resolveFirstDogsReady = null;

function resetFirstDogsReady() {
  firstDogsReadyPromise = new Promise(resolve => {
    resolveFirstDogsReady = resolve;
  });
}

function markFirstDogsReady() {
  if (typeof resolveFirstDogsReady === 'function') {
    const fn = resolveFirstDogsReady;
    resolveFirstDogsReady = null;
    fn();
  }
}

function pushPendingInvitesToApp() {
  const filtered = (cloudState.pendingInvites || []).filter(inv => {
    if (!inv || !inv.dogId) return false;
    const matched = cloudState.dogsList.find(d => d.id === inv.dogId);
    return !matched || !isCallerMemberOfDog(matched);
  });
  window.WilliamApp?.onCloudInvitesUpdated?.(filtered);
}

async function handleDogsSnapshotUpdated() {
  const dogs = mergeDogMaps();
  const allSettled = cloudState.dogsSettled.publicAll && cloudState.dogsSettled.member && cloudState.dogsSettled.invited;

  if (dogs.length > 0) {
    await autoJoinDogsIfNeeded(dogs);
    let nextActive = cloudState.activeDogId;
    if (!nextActive || !dogs.some(d => d.id === nextActive)) {
      nextActive = dogs[0].id;
    }
    const activeChanged = nextActive !== cloudState.activeDogId;
    cloudState.activeDogId = nextActive;

    const mappedProfiles = dogs.map(d => ({
      ...d,
      records: d.id === nextActive ? cloudState.vetRecords : { vaccinations: [], dewormings: [], medications: [], vetVisits: [] }
    }));

    window.WilliamVetKarta?.setCloudProfiles?.(mappedProfiles, nextActive);
    window.WilliamApp?.onCloudDogsUpdated?.(dogs, nextActive);
    pushPendingInvitesToApp();

    const activeDogObj = dogs.find(d => d.id === nextActive);
    if ((activeChanged || unsubsActiveDog.length === 0) && activeDogObj && isCallerMemberOfDog(activeDogObj)) {
      subscribeActiveDogSubcollections(nextActive);
    }
    setSyncStatus('synced');
    markFirstDogsReady();
    return;
  }

  pushPendingInvitesToApp();
  if (allSettled && cloudState.bootstrapChecked) {
    await handleZeroDogsAfterBootstrapCheck();
    markFirstDogsReady();
  }
}

async function seedCatalogIfEmpty() {
  if (!currentUser || !isAdminUser()) return;
  try {
    const yoggiesSnap = await getDoc(doc(db, 'catalog_brands', 'yoggies'));
    if (yoggiesSnap.exists()) return;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'catalog_brands/yoggies');
  }

  const Catalog = window.WilliamCatalog;
  if (!Catalog || typeof Catalog.getBuiltInSeedSnapshot !== 'function') return;
  const seed = Catalog.getBuiltInSeedSnapshot();
  const uid = currentUser.uid;

  const brandWrites = [];
  seed.brands.forEach(b => {
    brandWrites.push({
      ref: doc(db, 'catalog_brands', b.id),
      data: {
        id: b.id,
        kind: b.kind,
        name: String(b.name || '').slice(0, 100),
        country: String(b.country || '').slice(0, 80),
        website: String(b.website || '').slice(0, 300),
        qualityTier: b.qualityTier || (b.kind === 'supplement' ? 'supplement' : 'cold-pressed-natural'),
        qualityLabel: String(b.qualityLabel || '').slice(0, 120),
        enabled: b.enabled !== false,
        creatorId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }
    });
  });

  // Commit brands first so Firestore security rules can verify exists(catalog_brands/$(brandId)) and matching kind.
  for (let i = 0; i < brandWrites.length; i += 400) {
    const batch = writeBatch(db);
    brandWrites.slice(i, i + 400).forEach(w => batch.set(w.ref, w.data));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'catalog_brands_seed');
    }
  }

  const itemWrites = [];
  seed.foods.forEach(f => {
    const foodData = {
      id: f.id,
      brandId: f.brandId,
      role: f.role,
      groupKey: String(f.groupKey || f.category || 'kibble').slice(0, 60),
      groupLabel: String(f.groupLabel || '').slice(0, 120),
      category: String(f.category || f.groupKey || 'kibble').slice(0, 60),
      name: String(f.name || '').slice(0, 160),
      kcal: Number(f.kcal) || 0,
      caPct: Number(f.caPct) || 0,
      pPct: Number(f.pPct) || 0,
      proteinPct: typeof f.proteinPct === 'number' ? f.proteinPct : null,
      fatPct: typeof f.fatPct === 'number' ? f.fatPct : null,
      vitD3IuPerKg: typeof f.vitD3IuPerKg === 'number' ? f.vitD3IuPerKg : 0,
      micronutrientsPerKg: f.micronutrientsPerKg || {},
      packSizesG: Array.isArray(f.packSizesG) ? f.packSizesG : [],
      openShelfLifeHours: typeof f.openShelfLifeHours === 'number' ? f.openShelfLifeHours : null,
      maxKcalShare: typeof f.maxKcalShare === 'number' ? f.maxKcalShare : null,
      maxDailyPerKg: typeof f.maxDailyPerKg === 'number' ? f.maxDailyPerKg : null,
      hasLiveProbiotics: Boolean(f.hasLiveProbiotics),
      hasPuppyTraceMineralNorm: f.hasPuppyTraceMineralNorm !== false,
      isCooked: Boolean(f.isCooked),
      highFat: Boolean(f.highFat),
      minRecommendedAgeWeeks: Number(f.minRecommendedAgeWeeks) || 8,
      notes: String(f.notes || '').slice(0, 600),
      derivedFromBaseId: f.derivedFromBaseId || null,
      creatorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    if (f.shortName) foodData.shortName = String(f.shortName).slice(0, 120);
    if (f.unit) foodData.unit = String(f.unit).slice(0, 16);
    itemWrites.push({
      ref: doc(db, 'catalog_foods', f.id),
      data: foodData
    });
  });

  seed.supplements.forEach(s => {
    const rawDosing = s.dosing || { mode: 'per_kg', amountPerKg: 0, fixedAmount: 0, unit: 'g', decimals: 2 };
    const cleanDosing = {
      ...rawDosing,
      decimals: Math.max(0, Math.min(4, Math.round(Number(rawDosing.decimals ?? 2))))
    };
    const suppData = {
      id: s.id,
      brandId: s.brandId,
      name: String(s.name || '').slice(0, 140),
      roleLabel: String(s.roleLabel || '').slice(0, 120),
      category: String(s.category || 'general').slice(0, 60),
      form: String(s.form || 'powder').slice(0, 60),
      enabledByDefault: s.enabledByDefault === true,
      mealTiming: s.mealTiming || 'bf',
      minAgeWeeks: typeof s.minAgeWeeks === 'number' ? s.minAgeWeeks : 8,
      maxAgeWeeks: typeof s.maxAgeWeeks === 'number' ? s.maxAgeWeeks : null,
      packSizeUnits: typeof s.packSizeUnits === 'number' ? s.packSizeUnits : null,
      packSizeLabel: String(s.packSizeLabel || '').slice(0, 60),
      dosing: cleanDosing,
      nutrientsPerUnit: s.nutrientsPerUnit || {},
      summaryText: String(s.summaryText || '').slice(0, 400),
      administrationNote: String(s.administrationNote || '').slice(0, 300),
      storageNote: String(s.storageNote || '').slice(0, 300),
      creatorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    if (s.legacyCheckKey) suppData.legacyCheckKey = String(s.legacyCheckKey).slice(0, 40);
    itemWrites.push({
      ref: doc(db, 'catalog_supplements', s.id),
      data: suppData
    });
  });

  for (let i = 0; i < itemWrites.length; i += 400) {
    const batch = writeBatch(db);
    itemWrites.slice(i, i + 400).forEach(w => batch.set(w.ref, w.data));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'catalog_seed');
    }
  }
}

let seedingBootstrap = false;
async function handleZeroDogsAfterBootstrapCheck() {
  if (!currentUser || seedingBootstrap) return;
  seedingBootstrap = true;
  try {
    const bootRef = doc(db, 'app_meta', BOOTSTRAP_DOC_ID);
    const bootSnap = await getDoc(bootRef);
    if (!bootSnap.exists() && isAdminUser()) {
      const defWilliam = window.WilliamVetKarta?.createDefaultWilliamProfile
        ? window.WilliamVetKarta.createDefaultWilliamProfile()
        : {
            id: DEFAULT_WILLIAM_ID,
            name: 'William I. Magic Heart von Diamond',
            breed: 'Jezevčík krátkosrstý trpasličí / králičí',
            sex: 'male',
            neutered: false,
            birthDate: '2026-08-31',
            coatColor: '',
            distinguishingMarks: '',
            chipNumber: '',
            chipDate: '',
            chipLocation: '',
            passportNumber: '',
            passportIssuer: '',
            registrationNote: '',
            vet: {},
            vetEdited: false,
            emergencyContacts: [{ name: '', role: '', phone: '' }, { name: '', role: '', phone: '' }],
            careNotes: { allergens: '', reactionNotes: '', dietRestrictions: '', temperament: '' }
          };

      const uid = currentUser.uid;
      const batch = writeBatch(db);
      const dogRef = doc(db, 'dogs', DEFAULT_WILLIAM_ID);
      const { records: _unusedRecords, ...profileWithoutRecords } = defWilliam;
      batch.set(dogRef, {
        ...profileWithoutRecords,
        id: DEFAULT_WILLIAM_ID,
        targetAdultKg: 0,
        activityLevel: 'puppy_standard',
        feeding: defaultFeedingConfig(),
        ownerId: uid,
        memberIds: [uid],
        joinPolicy: 'all_authenticated',
        invitedEmails: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      const initWeighings = [
        { id: 'init-1', date: '2026-11-05', weight: 2.00, note: 'Vážení u veterináře (začátek listopadu)' },
        { id: 'init-2', date: '2026-11-21', weight: 1.98, note: 'Domácí převážení' }
      ];
      initWeighings.forEach(w => {
        batch.set(doc(db, 'dogs', DEFAULT_WILLIAM_ID, 'weighings', w.id), {
          id: w.id,
          dogId: DEFAULT_WILLIAM_ID,
          date: w.date,
          weight: w.weight,
          note: w.note,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });

      batch.set(bootRef, {
        initialized: true,
        creatorId: uid,
        createdAt: serverTimestamp()
      });

      await batch.commit();
      cloudState.activeDogId = DEFAULT_WILLIAM_ID;
    } else if (cloudState.pendingInvites.length === 0) {
      window.WilliamApp?.openFeedingRegimeOnboarding?.({ isNewDog: true, forceOnboarding: true });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_meta/bootstrap');
  } finally {
    seedingBootstrap = false;
  }
}

async function startAuthenticatedSync(user) {
  if (!user.emailVerified) {
    showAuthFallbackBanner('Pro přístup k datům ověřte svou e-mailovou adresu u účtu Google.');
    setSyncStatus('error');
    return;
  }
  setSyncStatus('syncing');
  resetFirstDogsReady();
  cloudState.bootstrapChecked = false;
  cloudState.catalogSettled = { brands: false, foods: false, supplements: false };
  cloudState.dogsSettled = { publicAll: false, member: false, invited: false };
  cloudState.dogsByQuery = { publicAll: new Map(), member: new Map(), invited: new Map() };
  cloudState.pendingInvites = [];
  cloudState.brands.clear();
  cloudState.foods.clear();
  cloudState.supplements.clear();

  try {
    await getDoc(doc(db, 'app_meta', BOOTSTRAP_DOC_ID));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_meta/bootstrap');
  }
  cloudState.bootstrapChecked = true;

  await seedCatalogIfEmpty();

  // Catalog listeners
  clearUnsubs(unsubsCatalog);
  unsubsCatalog.push(
    onSnapshot(
      collection(db, 'catalog_brands'),
      snap => {
        cloudState.brands.clear();
        snap.docs.forEach(d => cloudState.brands.set(d.id, { id: d.id, ...d.data() }));
        cloudState.catalogSettled.brands = true;
        pushCatalogToApp();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'catalog_brands')
    ),
    onSnapshot(
      collection(db, 'catalog_foods'),
      snap => {
        cloudState.foods.clear();
        snap.docs.forEach(d => cloudState.foods.set(d.id, { id: d.id, ...d.data() }));
        cloudState.catalogSettled.foods = true;
        pushCatalogToApp();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'catalog_foods')
    ),
    onSnapshot(
      collection(db, 'catalog_supplements'),
      snap => {
        cloudState.supplements.clear();
        snap.docs.forEach(d => cloudState.supplements.set(d.id, { id: d.id, ...d.data() }));
        cloudState.catalogSettled.supplements = true;
        pushCatalogToApp();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'catalog_supplements')
    )
  );

  // Rule-aligned dogs listeners
  clearUnsubs(unsubsDogs);
  unsubsDogs.push(
    onSnapshot(
      query(collection(db, 'dogs'), where('joinPolicy', '==', 'all_authenticated')),
      snap => {
        cloudState.dogsByQuery.publicAll.clear();
        snap.docs.forEach(d => cloudState.dogsByQuery.publicAll.set(d.id, { id: d.id, ...d.data() }));
        cloudState.dogsSettled.publicAll = true;
        handleDogsSnapshotUpdated();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'dogs?joinPolicy=all_authenticated')
    ),
    onSnapshot(
      query(collection(db, 'dogs'), where('memberIds', 'array-contains', user.uid)),
      snap => {
        cloudState.dogsByQuery.member.clear();
        snap.docs.forEach(d => cloudState.dogsByQuery.member.set(d.id, { id: d.id, ...d.data() }));
        cloudState.dogsSettled.member = true;
        handleDogsSnapshotUpdated();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'dogs?memberIds')
    )
  );

  if (user.emailVerified && user.email) {
    unsubsDogs.push(
      onSnapshot(
        query(collection(db, 'dog_invites'), where('email', '==', user.email.toLowerCase())),
        snap => {
          cloudState.pendingInvites = snap.docs.map(d => ({ id: d.id, ...d.data() }));
          cloudState.dogsSettled.invited = true;
          pushPendingInvitesToApp();
          handleDogsSnapshotUpdated();
        },
        err => handleFirestoreError(err, OperationType.LIST, 'dog_invites?email')
      )
    );
  } else {
    cloudState.dogsSettled.invited = true;
  }
}

function stopAllListeners() {
  clearUnsubs(unsubsCatalog);
  clearUnsubs(unsubsDogs);
  clearUnsubs(unsubsActiveDog);
  firstDogsReadyPromise = null;
  resolveFirstDogsReady = null;
  markSubcollectionsInitial();
  subcollectionsInitialPromise = null;
  subcollectionsSettled = { dogId: null, weighings: false, vetRecords: false };
  cloudState.dogsByQuery = { publicAll: new Map(), member: new Map(), invited: new Map() };
  cloudState.pendingInvites = [];
  cloudState.dogsList = [];
  cloudState.activeDogId = null;
  cloudState.weighings = [];
  cloudState.vetRecords = { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };
  cloudState.joiningIds.clear();
  window.WilliamCatalog?.resetToBuiltInCatalog?.();
  window.WilliamApp?.onCloudSignedOut?.();
  setSyncStatus('signed_out');
}

async function signIn() {
  if (standaloneUrl.hostname === '127.0.0.1') {
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  if (isEmbeddedFrame()) {
    showAuthFallbackBanner('Vložený náhled blokuje vyskakovací okno přihlášení Google.');
  }
  const provider = new GoogleAuthProvider();
  try {
    resetFirstDogsReady();
    const res = await signInWithPopup(auth, provider);
    hideAuthFallbackBanner();
    return res.user;
  } catch (err) {
    markFirstDogsReady();
    const code = err && err.code ? err.code : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      showAuthFallbackBanner('Přihlášení vyžaduje samostatné okno prohlížeče (popup byl zablokován nebo zavřen).');
    } else {
      window.WilliamApp?.showToast?.('Přihlášení se nezdařilo.');
    }
    throw err;
  }
}

async function ensureSignedIn() {
  if (!auth.currentUser) {
    await signIn();
  }
  if (firstDogsReadyPromise) {
    await Promise.race([
      firstDogsReadyPromise,
      new Promise(resolve => setTimeout(resolve, 10000))
    ]);
  }
  if (subcollectionsInitialPromise) {
    await Promise.race([
      subcollectionsInitialPromise,
      new Promise(resolve => setTimeout(resolve, 4000))
    ]);
  }
  return auth.currentUser;
}

async function signOut() {
  await fbSignOut(auth);
  hideAuthFallbackBanner();
}

function setActiveDogId(dogId) {
  if (!dogId || dogId === cloudState.activeDogId) return;
  cloudState.activeDogId = dogId;
  cloudState.weighings = [];
  cloudState.vetRecords = { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };
  const activeDog = cloudState.dogsList.find(d => d.id === dogId);
  if (activeDog && isCallerMemberOfDog(activeDog)) {
    subscribeActiveDogSubcollections(dogId);
  }
  const mappedProfiles = cloudState.dogsList.map(d => ({
    ...d,
    records: d.id === dogId ? cloudState.vetRecords : { vaccinations: [], dewormings: [], medications: [], vetVisits: [] }
  }));
  window.WilliamVetKarta?.setCloudProfiles?.(mappedProfiles, dogId);
  window.WilliamApp?.onCloudDogsUpdated?.(cloudState.dogsList, dogId);
}

async function saveDogProfileAndFeeding(dogId, patch) {
  await ensureSignedIn();
  const targetId = dogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
  const ref = doc(db, 'dogs', targetId);
  const {
    id: _id,
    records: _r,
    ownerId: _o,
    memberIds: _m,
    joinPolicy: _j,
    invitedEmails: _i,
    createdAt: _c,
    ...rawPatch
  } = patch || {};
  const safePatch = {};
  Object.keys(rawPatch).forEach(k => {
    if (rawPatch[k] !== undefined) {
      safePatch[k] = rawPatch[k];
    }
  });
  try {
    await updateDoc(ref, {
      ...safePatch,
      updatedAt: serverTimestamp()
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dogs/${targetId}`);
  }
}

const INVITE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/;

function normalizeInviteEmails(rawList) {
  return Array.from(
    new Set(
      cleanArray(rawList)
        .map(e => String(e || '').trim().toLowerCase())
        .filter(e => e.length >= 3 && e.length <= 120 && INVITE_EMAIL_RE.test(e))
    )
  ).slice(0, 20);
}

async function createDogWithRegime(dogDoc, initialWeighing = null) {
  const user = await ensureSignedIn();
  const requestedId = dogDoc.id ? sanitizeId(dogDoc.id, 'dog') : generateUniqueId('dog');
  const id = (requestedId === DEFAULT_WILLIAM_ID && !isAdminUser()) ? generateUniqueId('dog') : requestedId;
  const allowAllAuth = dogDoc.joinPolicy === 'all_authenticated' && isAdminUser();
  const initialInvites = allowAllAuth ? [] : normalizeInviteEmails(dogDoc.invitedEmails);
  const dogName = String(dogDoc.name || 'Nový pes').slice(0, 100);
  const batch = writeBatch(db);
  const dogRef = doc(db, 'dogs', id);

  batch.set(dogRef, {
    id,
    name: dogName,
    breed: String(dogDoc.breed || '').slice(0, 120),
    sex: dogDoc.sex === 'female' ? 'female' : 'male',
    neutered: Boolean(dogDoc.neutered),
    birthDate: String(dogDoc.birthDate || window.WilliamEngine?.getTodayLocalDate?.() || '2026-01-01').slice(0, 10),
    targetAdultKg: Math.max(0, Math.min(90, Number(dogDoc.targetAdultKg) || 0)),
    activityLevel: ['puppy_standard', 'adult_normal', 'adult_active', 'adult_senior'].includes(dogDoc.activityLevel)
      ? dogDoc.activityLevel
      : 'puppy_standard',
    coatColor: String(dogDoc.coatColor || '').slice(0, 80),
    distinguishingMarks: String(dogDoc.distinguishingMarks || '').slice(0, 180),
    chipNumber: String(dogDoc.chipNumber || '').slice(0, 40),
    chipDate: String(dogDoc.chipDate || '').slice(0, 10),
    chipLocation: String(dogDoc.chipLocation || '').slice(0, 100),
    passportNumber: String(dogDoc.passportNumber || '').slice(0, 60),
    passportIssuer: String(dogDoc.passportIssuer || '').slice(0, 140),
    registrationNote: String(dogDoc.registrationNote || '').slice(0, 180),
    vet: dogDoc.vet || { clinicName: '', doctorName: '', phone: '', address: '', notes: '' },
    vetEdited: Boolean(dogDoc.vetEdited),
    emergencyContacts: Array.isArray(dogDoc.emergencyContacts)
      ? dogDoc.emergencyContacts.slice(0, 2)
      : [{ name: '', role: '', phone: '' }, { name: '', role: '', phone: '' }],
    careNotes: dogDoc.careNotes || { allergens: '', reactionNotes: '', dietRestrictions: '', temperament: '' },
    feeding: { ...defaultFeedingConfig(), ...(dogDoc.feeding || {}) },
    ownerId: user.uid,
    memberIds: [user.uid],
    joinPolicy: allowAllAuth ? 'all_authenticated' : 'invite_only',
    invitedEmails: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  if (initialWeighing && Number(initialWeighing.weight) >= 0.4) {
    const wId = sanitizeId(initialWeighing.id || `w_${Date.now()}`, 'w');
    batch.set(doc(db, 'dogs', id, 'weighings', wId), {
      id: wId,
      dogId: id,
      date: String(initialWeighing.date || window.WilliamEngine?.getTodayLocalDate?.()).slice(0, 10),
      weight: Number(Number(initialWeighing.weight).toFixed(2)),
      note: String(initialWeighing.note || 'Výchozí vážení').slice(0, 140),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  try {
    await batch.commit();
    if (initialInvites.length > 0) {
      const invBatch = writeBatch(db);
      initialInvites.forEach(email => {
        const invId = `${id}:${email}`;
        invBatch.set(doc(db, 'dog_invites', invId), {
          id: invId,
          dogId: id,
          dogName,
          email,
          ownerId: user.uid,
          createdAt: serverTimestamp()
        });
      });
      await invBatch.commit();
    }
    setActiveDogId(id);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `dogs/${id}`);
  }
}

async function listDogInviteDocs(dogId) {
  const user = await ensureSignedIn();
  if (!dogId) return [];
  const q = isAdminUser()
    ? query(collection(db, 'dog_invites'), where('dogId', '==', dogId))
    : query(collection(db, 'dog_invites'), where('ownerId', '==', user.uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ref: d.ref, ...d.data() }))
    .filter(d => d.dogId === dogId);
}

async function listDogInvites(dogId) {
  try {
    const docs = await listDogInviteDocs(dogId);
    return Array.from(new Set(docs.map(d => String(d.email || '').toLowerCase()).filter(Boolean))).sort();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `dog_invites?dogId=${dogId}`);
    return [];
  }
}

async function deleteDog(dogId) {
  await ensureSignedIn();
  try {
    // Delete all private subcollection docs and invite docs before removing the parent dog.
    const subRefs = [];
    for (const subName of ['weighings', 'vet_records']) {
      const snap = await getDocs(collection(db, 'dogs', dogId, subName));
      snap.docs.forEach(d => subRefs.push(d.ref));
    }
    const inviteDocs = await listDogInviteDocs(dogId);
    inviteDocs.forEach(d => subRefs.push(d.ref));
    for (let i = 0; i < subRefs.length; i += 400) {
      const batch = writeBatch(db);
      subRefs.slice(i, i + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'dogs', dogId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dogs/${dogId}`);
  }
}

async function updateDogSharing(dogId, { joinPolicy, invitedEmails, keptMemberIds }) {
  const user = await ensureSignedIn();
  const existingDog = cloudState.dogsList.find(d => d.id === dogId);
  const dogRef = doc(db, 'dogs', dogId);
  const currentDog = existingDog || (await getDoc(dogRef)).data();
  const ownerId = currentDog?.ownerId || user.uid;
  const dogName = String(currentDog?.name || 'Sdílený profil').slice(0, 100);
  const previousPolicy = currentDog?.joinPolicy || 'invite_only';

  const normalizedPolicy = (joinPolicy === 'all_authenticated' && isAdminUser())
    ? 'all_authenticated'
    : 'invite_only';
  const targetEmails = normalizedPolicy === 'invite_only' ? normalizeInviteEmails(invitedEmails) : [];

  const patch = {
    joinPolicy: normalizedPolicy,
    invitedEmails: [],
    updatedAt: serverTimestamp()
  };

  if (normalizedPolicy === 'invite_only' && ownerId) {
    if (previousPolicy === 'all_authenticated') {
      // Rules require memberIds == [ownerId] when narrowing open access to invite_only.
      patch.memberIds = [ownerId];
    } else if (Array.isArray(keptMemberIds)) {
      patch.memberIds = Array.from(new Set([ownerId, ...keptMemberIds.filter(Boolean)]));
    }
  }

  try {
    await updateDoc(dogRef, patch);
    const existingInviteDocs = await listDogInviteDocs(dogId);
    const existingByEmail = new Map();
    existingInviteDocs.forEach(d => {
      if (d.email) existingByEmail.set(String(d.email).toLowerCase(), d);
    });

    const targetSet = new Set(targetEmails);
    const invBatch = writeBatch(db);
    let hasInviteOps = false;
    existingByEmail.forEach((invDoc, email) => {
      if (!targetSet.has(email)) {
        invBatch.delete(invDoc.ref);
        hasInviteOps = true;
      }
    });
    targetEmails.forEach(email => {
      if (!existingByEmail.has(email)) {
        const invId = `${dogId}:${email}`;
        invBatch.set(doc(db, 'dog_invites', invId), {
          id: invId,
          dogId,
          dogName,
          email,
          ownerId,
          createdAt: serverTimestamp()
        });
        hasInviteOps = true;
      }
    });
    if (hasInviteOps) {
      await invBatch.commit();
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dogs/${dogId}`);
  }
}

async function revokeDogMember(dogId, memberUid) {
  await ensureSignedIn();
  if (!dogId || !memberUid) return false;
  const dog = cloudState.dogsList.find(d => d.id === dogId);
  if (dog && dog.ownerId === memberUid) return false;
  try {
    await updateDoc(doc(db, 'dogs', dogId), {
      memberIds: arrayRemove(memberUid),
      updatedAt: serverTimestamp()
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dogs/${dogId}`);
  }
}

async function upsertWeighing(dogId, weighingObj) {
  const user = await ensureSignedIn();
  const targetDogId = dogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
  const wId = sanitizeId(weighingObj.id || `w_${weighingObj.date}`, 'w');
  const path = `dogs/${targetDogId}/weighings/${wId}`;
  const ref = doc(db, 'dogs', targetDogId, 'weighings', wId);
  let existsInDb = targetDogId === cloudState.activeDogId && cloudState.weighings.some(w => w.id === wId);
  if (!existsInDb) {
    try {
      const snap = await getDoc(ref);
      existsInDb = snap.exists();
    } catch (_) {
      existsInDb = false;
    }
  }
  const mutableFields = {
    date: String(weighingObj.date).slice(0, 10),
    weight: Number(Number(weighingObj.weight).toFixed(2)),
    note: String(weighingObj.note || '').slice(0, 140),
    updatedAt: serverTimestamp()
  };
  try {
    if (existsInDb) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        id: wId,
        dogId: targetDogId,
        ...mutableFields,
        createdBy: user.uid,
        createdAt: serverTimestamp()
      });
    }
    return wId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function deleteWeighing(dogId, weighingId) {
  await ensureSignedIn();
  const targetDogId = dogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
  const path = `dogs/${targetDogId}/weighings/${weighingId}`;
  try {
    await deleteDoc(doc(db, 'dogs', targetDogId, 'weighings', weighingId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function upsertVetRecord(dogId, recordType, recordObj) {
  await ensureSignedIn();
  const targetDogId = dogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
  const mapped = mapLocalVetRecordToFirestore(targetDogId, recordType, recordObj, null);
  const path = `dogs/${targetDogId}/vet_records/${mapped.id}`;
  const ref = doc(db, 'dogs', targetDogId, 'vet_records', mapped.id);
  const existingList = cloudState.vetRecords[recordType] || [];
  let existsInDb = targetDogId === cloudState.activeDogId && existingList.some(r => r.id === mapped.id);
  if (!existsInDb) {
    try {
      const snap = await getDoc(ref);
      existsInDb = snap.exists();
    } catch (_) {
      existsInDb = false;
    }
  }
  try {
    if (existsInDb) {
      const { id: _id, dogId: _d, recordType: _rt, createdBy: _cb, ...mutableFields } = mapped;
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        ...mapped,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return mapped.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function deleteVetRecord(dogId, recordId) {
  await ensureSignedIn();
  const targetDogId = dogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
  const path = `dogs/${targetDogId}/vet_records/${recordId}`;
  try {
    await deleteDoc(doc(db, 'dogs', targetDogId, 'vet_records', recordId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function upsertCatalogBrand(brandObj) {
  const user = await ensureSignedIn();
  const isNew = !brandObj.id;
  const id = isNew ? generateUniqueId(brandObj.kind === 'supplement' ? 'supp' : 'brand') : sanitizeId(brandObj.id, 'brand');
  const existing = !isNew && cloudState.brands.get(id);
  const kind = brandObj.kind === 'supplement' ? 'supplement' : 'food';
  const mutableFields = {
    name: String(brandObj.name || '').trim().slice(0, 100),
    country: String(brandObj.country || '').trim().slice(0, 80),
    website: String(brandObj.website || '').trim().slice(0, 300),
    qualityTier: kind === 'supplement' ? 'supplement' : (brandObj.qualityTier || 'holistic-superpremium'),
    qualityLabel: String(brandObj.qualityLabel || '').trim().slice(0, 120),
    enabled: brandObj.enabled !== false,
    updatedAt: serverTimestamp()
  };
  const ref = doc(db, 'catalog_brands', id);
  try {
    if (existing) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        id,
        kind,
        ...mutableFields,
        creatorId: user.uid,
        createdAt: serverTimestamp()
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalog_brands/${id}`);
  }
}

async function deleteCatalogBrand(brandId) {
  await ensureSignedIn();
  try {
    await deleteDoc(doc(db, 'catalog_brands', brandId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `catalog_brands/${brandId}`);
  }
}

async function upsertCatalogFood(foodObj) {
  const user = await ensureSignedIn();
  const role = foodObj.role === 'topper' ? 'topper' : 'base';
  const isNew = !foodObj.id;
  const id = isNew ? generateUniqueId(role === 'topper' ? 'top' : 'food') : sanitizeId(foodObj.id, 'food');
  const existing = !isNew && cloudState.foods.get(id);
  const mutableFields = {
    brandId: String(foodObj.brandId || ''),
    groupKey: String(foodObj.groupKey || foodObj.category || (role === 'topper' ? 'konzerva_cap' : 'kibble')).slice(0, 60),
    groupLabel: String(foodObj.groupLabel || (role === 'topper' ? 'Ochucovadla a konzervy' : 'Hlavní krmivo')).slice(0, 120),
    category: String(foodObj.category || foodObj.groupKey || (role === 'topper' ? 'konzerva_cap' : 'kibble')).slice(0, 60),
    name: String(foodObj.name || '').trim().slice(0, 160),
    kcal: Math.min(1500, Math.max(1, Number(foodObj.kcal) || 100)),
    caPct: Math.min(100, Math.max(0, Number(foodObj.caPct) || 0)),
    pPct: Math.min(100, Math.max(0, Number(foodObj.pPct) || 0)),
    proteinPct: foodObj.proteinPct === '' || foodObj.proteinPct == null ? null : Math.min(100, Math.max(0, Number(foodObj.proteinPct))),
    fatPct: foodObj.fatPct === '' || foodObj.fatPct == null ? null : Math.min(100, Math.max(0, Number(foodObj.fatPct))),
    vitD3IuPerKg: Math.max(0, Number(foodObj.vitD3IuPerKg) || 0),
    micronutrientsPerKg: foodObj.micronutrientsPerKg || {},
    packSizesG: Array.isArray(foodObj.packSizesG) ? foodObj.packSizesG.filter(n => typeof n === 'number' && n > 0).slice(0, 12) : (role === 'topper' ? [200, 400] : [2000, 5000]),
    openShelfLifeHours: foodObj.openShelfLifeHours == null ? (foodObj.isCooked || role === 'topper' ? 48 : null) : Number(foodObj.openShelfLifeHours),
    maxKcalShare: role === 'topper' ? Math.min(1, Math.max(0, Number(foodObj.maxKcalShare) || 0.10)) : null,
    maxDailyPerKg: foodObj.maxDailyPerKg ? Number(foodObj.maxDailyPerKg) : null,
    hasLiveProbiotics: Boolean(foodObj.hasLiveProbiotics),
    hasPuppyTraceMineralNorm: foodObj.hasPuppyTraceMineralNorm !== false,
    isCooked: Boolean(foodObj.isCooked),
    highFat: Boolean(foodObj.highFat),
    minRecommendedAgeWeeks: Number(foodObj.minRecommendedAgeWeeks) || 8,
    notes: String(foodObj.notes || '').slice(0, 600),
    derivedFromBaseId: foodObj.derivedFromBaseId || null,
    updatedAt: serverTimestamp()
  };
  if (foodObj.shortName) mutableFields.shortName = String(foodObj.shortName).slice(0, 120);
  if (foodObj.unit) mutableFields.unit = String(foodObj.unit).slice(0, 16);
  const ref = doc(db, 'catalog_foods', id);
  try {
    if (existing) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        id,
        role,
        ...mutableFields,
        creatorId: user.uid,
        createdAt: serverTimestamp()
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalog_foods/${id}`);
  }
}

async function deleteCatalogFood(foodId) {
  await ensureSignedIn();
  try {
    await deleteDoc(doc(db, 'catalog_foods', foodId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `catalog_foods/${foodId}`);
  }
}

async function upsertCatalogSupplement(suppObj) {
  const user = await ensureSignedIn();
  const isNew = !suppObj.id;
  const id = isNew ? generateUniqueId('supp') : sanitizeId(suppObj.id, 'supp');
  const existing = !isNew && cloudState.supplements.get(id);
  const rawDosing = suppObj.dosing || { mode: 'fixed_daily', amountPerKg: 0, fixedAmount: 1, unit: 'g', decimals: 1 };
  const cleanDosing = {
    ...rawDosing,
    decimals: Math.max(0, Math.min(4, Math.round(Number(rawDosing.decimals ?? 1))))
  };
  const mutableFields = {
    brandId: String(suppObj.brandId || ''),
    name: String(suppObj.name || '').trim().slice(0, 140),
    roleLabel: String(suppObj.roleLabel || '').trim().slice(0, 120),
    category: String(suppObj.category || 'general').slice(0, 60),
    form: String(suppObj.form || 'powder').slice(0, 60),
    enabledByDefault: Boolean(suppObj.enabledByDefault),
    mealTiming: ['bf', 'dn', 'both_equal', 'both_proportional'].includes(suppObj.mealTiming) ? suppObj.mealTiming : 'bf',
    minAgeWeeks: Number(suppObj.minAgeWeeks) || 8,
    maxAgeWeeks: suppObj.maxAgeWeeks ? Number(suppObj.maxAgeWeeks) : null,
    packSizeUnits: suppObj.packSizeUnits ? Number(suppObj.packSizeUnits) : null,
    packSizeLabel: String(suppObj.packSizeLabel || '').slice(0, 60),
    dosing: cleanDosing,
    nutrientsPerUnit: suppObj.nutrientsPerUnit || {},
    summaryText: String(suppObj.summaryText || '').slice(0, 400),
    administrationNote: String(suppObj.administrationNote || '').slice(0, 300),
    storageNote: String(suppObj.storageNote || '').slice(0, 300),
    updatedAt: serverTimestamp()
  };
  if (suppObj.legacyCheckKey) mutableFields.legacyCheckKey = String(suppObj.legacyCheckKey).slice(0, 40);
  const ref = doc(db, 'catalog_supplements', id);
  try {
    if (existing) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        id,
        ...mutableFields,
        creatorId: user.uid,
        createdAt: serverTimestamp()
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalog_supplements/${id}`);
  }
}

async function deleteCatalogSupplement(suppId) {
  await ensureSignedIn();
  try {
    await deleteDoc(doc(db, 'catalog_supplements', suppId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `catalog_supplements/${suppId}`);
  }
}

async function checkDocExists(ref, cachedExists) {
  if (cachedExists) return true;
  try {
    const snap = await getDoc(ref);
    return snap.exists();
  } catch (_) {
    return false;
  }
}

function sanitizeBackupWeighings(list) {
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const out = [];
  cleanArray(list).forEach(w => {
    if (!w || typeof w !== 'object') return;
    const date = String(w.date || '').slice(0, 10);
    const weight = Number(w.weight);
    if (!isoRe.test(date) || !Number.isFinite(weight) || weight < 0.1 || weight > 150) return;
    out.push({
      id: sanitizeId(w.id || `w_${date}`, 'w'),
      date,
      weight: Number(weight.toFixed(2)),
      note: String(w.note || '').slice(0, 140)
    });
  });
  return out;
}

async function importFullBackupToCloud(backupPayload) {
  const user = await ensureSignedIn();
  if (!backupPayload || !Array.isArray(backupPayload.profiles)) return false;

  const ops = [];
  const activeProfileBackupId = backupPayload.activeProfileId || DEFAULT_WILLIAM_ID;
  const clampedBcs = typeof backupPayload.appData?.bcsOffset === 'number' && Number.isFinite(backupPayload.appData.bcsOffset)
    ? Math.max(-0.5, Math.min(0.5, backupPayload.appData.bcsOffset))
    : 0;
  let remappedActiveDogId = sanitizeId(activeProfileBackupId, 'dog');

  for (const p of backupPayload.profiles) {
    const clean = window.WilliamVetKarta?.sanitizeProfile ? window.WilliamVetKarta.sanitizeProfile(p) : p;
    const rawDogId = sanitizeId(clean.id || generateUniqueId('dog'), 'dog');
    const cachedDog = cloudState.dogsList.find(d => d.id === rawDogId);
    const dogId = (!cachedDog && rawDogId === DEFAULT_WILLIAM_ID && !isAdminUser())
      ? generateUniqueId('dog')
      : rawDogId;
    if (rawDogId === sanitizeId(activeProfileBackupId, 'dog')) {
      remappedActiveDogId = dogId;
    }
    const dogRef = doc(db, 'dogs', dogId);
    const dogExists = await checkDocExists(dogRef, Boolean(cachedDog));
    const {
      records,
      id: _id,
      ownerId: _o,
      memberIds: _m,
      joinPolicy: _j,
      invitedEmails: _i,
      feeding: _rawFeeding,
      ...profileMutable
    } = clean;

    const cleanMutable = {};
    Object.keys(profileMutable).forEach(k => {
      if (profileMutable[k] !== undefined) cleanMutable[k] = profileMutable[k];
    });

    const mergedFeeding = {
      ...defaultFeedingConfig(),
      ...(cachedDog?.feeding || {}),
      ...(rawDogId === sanitizeId(activeProfileBackupId, 'dog') && backupPayload.appData
        ? {
            baseBrandFilter: backupPayload.appData.baseBrandFilter || 'all',
            topperBrandFilter: backupPayload.appData.topperBrandFilter || 'all',
            selectedBase: backupPayload.appData.selectedBase || 'kibble_kureci',
            selectedTopper: backupPayload.appData.selectedTopper || 'none',
            topperMode: backupPayload.appData.topperMode || 'none',
            mealType: backupPayload.appData.mealType || 'bf',
            bcsOffset: clampedBcs,
            boost15: Boolean(backupPayload.appData.boost15),
            enabledSupplements: Object.fromEntries(
              Object.entries(backupPayload.appData.enabledSupplements && typeof backupPayload.appData.enabledSupplements === 'object'
                ? backupPayload.appData.enabledSupplements
                : {})
                .slice(0, 25)
                .map(([k, v]) => [k, Boolean(v)])
            )
          }
        : {})
    };

    if (dogExists) {
      ops.push({
        type: 'update',
        ref: dogRef,
        data: {
          ...cleanMutable,
          targetAdultKg: Math.max(0, Math.min(90, Number(clean.targetAdultKg) || 0)),
          activityLevel: clean.activityLevel || 'puppy_standard',
          feeding: mergedFeeding,
          updatedAt: serverTimestamp()
        }
      });
    } else {
      ops.push({
        type: 'set',
        ref: dogRef,
        data: {
          ...cleanMutable,
          id: dogId,
          targetAdultKg: Math.max(0, Math.min(90, Number(clean.targetAdultKg) || 0)),
          activityLevel: clean.activityLevel || 'puppy_standard',
          feeding: mergedFeeding,
          ownerId: user.uid,
          memberIds: [user.uid],
          joinPolicy: 'invite_only',
          invitedEmails: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }
      });
    }

    if (records && typeof records === 'object') {
      const recChecks = [];
      ['vaccinations', 'dewormings', 'medications', 'vetVisits'].forEach(t => {
        cleanArray(records[t]).forEach(rec => {
          const mapped = mapLocalVetRecordToFirestore(dogId, t, rec, user.uid);
          const ref = doc(db, 'dogs', dogId, 'vet_records', mapped.id);
          const cached = dogId === cloudState.activeDogId && (cloudState.vetRecords[t] || []).some(r => r.id === mapped.id);
          recChecks.push({ mapped, ref, cached });
        });
      });
      const recExistsResults = await Promise.all(
        recChecks.map(item => (dogExists ? checkDocExists(item.ref, item.cached) : Promise.resolve(false)))
      );
      recChecks.forEach((item, idx) => {
        if (recExistsResults[idx]) {
          const { id: _rid, dogId: _rd, recordType: _rrt, createdBy: _rcb, ...recMutable } = item.mapped;
          ops.push({
            type: 'update',
            ref: item.ref,
            data: { ...recMutable, updatedAt: serverTimestamp() }
          });
        } else {
          ops.push({
            type: 'set',
            ref: item.ref,
            data: { ...item.mapped, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
          });
        }
      });
    }
  }

  if (backupPayload.appData && Array.isArray(backupPayload.appData.weighings)) {
    const targetDogId = remappedActiveDogId || cloudState.activeDogId || DEFAULT_WILLIAM_ID;
    const cleanWeighings = sanitizeBackupWeighings(backupPayload.appData.weighings);
    const parentInDb = cloudState.dogsList.some(d => d.id === targetDogId);
    const wChecks = cleanWeighings.map(w => ({
      w,
      ref: doc(db, 'dogs', targetDogId, 'weighings', w.id),
      cached: targetDogId === cloudState.activeDogId && cloudState.weighings.some(ew => ew.id === w.id)
    }));
    const wExistsResults = await Promise.all(
      wChecks.map(item => (parentInDb ? checkDocExists(item.ref, item.cached) : Promise.resolve(false)))
    );
    wChecks.forEach((item, idx) => {
      const mutableW = {
        date: item.w.date,
        weight: item.w.weight,
        note: item.w.note,
        updatedAt: serverTimestamp()
      };
      if (wExistsResults[idx]) {
        ops.push({ type: 'update', ref: item.ref, data: mutableW });
      } else {
        ops.push({
          type: 'set',
          ref: item.ref,
          data: {
            id: item.w.id,
            dogId: targetDogId,
            ...mutableW,
            createdBy: user.uid,
            createdAt: serverTimestamp()
          }
        });
      }
    });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach(op => {
      if (op.type === 'update') batch.update(op.ref, op.data);
      else batch.set(op.ref, op.data);
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'backup_import');
    }
  }
  return true;
}

function init() {
  if (initialized) return;
  initialized = true;
  onAuthStateChanged(auth, async user => {
    authReadyResolved = true;
    currentUser = user || null;
    if (!user) {
      stopAllListeners();
      return;
    }
    hideAuthFallbackBanner();
    setSyncStatus('syncing');
    await startAuthenticatedSync(user);
  });
}

window.WilliamCloud = Object.freeze({
  init,
  signIn,
  signOut,
  ensureSignedIn,
  getCurrentUser: () => currentUser,
  getAuthSnapshot,
  isAdminUser,
  isOwnerOrAdmin: dog => Boolean(currentUser && (isAdminUser() || (dog && dog.ownerId === currentUser.uid))),
  isCallerMemberOfDog,
  generateUniqueId,
  getDogs: () => cloudState.dogsList.slice(),
  getActiveDogId: () => cloudState.activeDogId,
  setActiveDogId,
  getCatalogState: () => ({
    brands: Array.from(cloudState.brands.values()),
    foods: Array.from(cloudState.foods.values()),
    supplements: Array.from(cloudState.supplements.values())
  }),
  saveDogProfileAndFeeding,
  createDogWithRegime,
  deleteDog,
  updateDogSharing,
  listDogInvites,
  revokeDogMember,
  acceptDogInvite,
  declineDogInvite,
  upsertWeighing,
  deleteWeighing,
  upsertVetRecord,
  deleteVetRecord,
  upsertCatalogBrand,
  deleteCatalogBrand,
  upsertCatalogFood,
  deleteCatalogFood,
  upsertCatalogSupplement,
  deleteCatalogSupplement,
  importFullBackupToCloud,
  defaultFeedingConfig
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
