/**
 * WILLIAM – VETKARTA (100% OFFLINE ZDRAVOTNÍ KARTA A PROFIL PSA)
 * ================================================================
 * Modul pro správu profilu psa, identifikace, termínů, zdravotních záznamů,
 * kontaktů, poznámek k péči, offline .ics připomínek, tisku a JSON zálohy.
 *
 * Architektura připravená na více psů:
 *   - Data se ukládají do `localStorage` jako pole profilů (`wk_profiles_v1`)
 *     plus `wk_activeProfileId`.
 *   - Aktuálně je aktivní 1 výchozí profil (William); přepínač profilů se
 *     automaticky zobrazí při `profiles.length > 1`.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY_PROFILES = 'wk_profiles_v1';
  const STORAGE_KEY_ACTIVE_ID = 'wk_activeProfileId';
  const DEFAULT_PROFILE_ID = 'dog-william';
  const DEFAULT_BIRTH_DATE = '2026-08-31';
  const BACKUP_FORMAT_VERSION = 1;

  const DEFAULT_WILLIAM_VET = Object.freeze({
    clinicName: 'Vinivet – veterinární ordinace Plzeň Vinice',
    doctorName: 'MVDr. Klára Kořínková, MVDr. Martin Kořínek',
    phone: '+420 737 709 370',
    address: 'Hodonínská 1062/63, 323 00 Plzeň – Vinice',
    notes: 'Po–Čt 8:30–12:00, 14:00–16:30 · Pá 8:00–12:00 · vinivet@seznam.cz · vinivet.cz'
  });

  const RECORD_TYPES = ['vaccinations', 'dewormings', 'medications', 'vetVisits'];

  const RECORD_TYPE_LABELS = Object.freeze({
    vaccinations: 'Očkování',
    dewormings: 'Odčervení a antiparazitika',
    medications: 'Léky a dávkování',
    vetVisits: 'Návštěvy veterináře'
  });

  const RECORD_TYPE_SHORT_LABELS = Object.freeze({
    vaccinations: 'Očkování',
    dewormings: 'Odčervení',
    medications: 'Léky',
    vetVisits: 'Návštěvy'
  });

  const ICONS = Object.freeze({
    copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    calendar: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    phone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
    edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
    trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
    plus: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`
  });

  function getEngine() {
    if (root.WilliamEngine) return root.WilliamEngine;
    if (typeof require === 'function') {
      try {
        return require('./nutrition-engine.js');
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  function getVetCatalog() {
    if (root.WilliamVetCatalog) return root.WilliamVetCatalog;
    if (typeof require === 'function') {
      try {
        return require('../data/vet-catalog.js');
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  function normalizeSearchText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  /* ==========================================================================
   * 1. DATUMOVÉ A TEXTOVÉ POMOCNÉ FUNKCE
   * ========================================================================== */
  function isValidIsoDate(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const parts = str.split('-').map(p => parseInt(p, 10));
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return (
      dt.getUTCFullYear() === parts[0] &&
      dt.getUTCMonth() === parts[1] - 1 &&
      dt.getUTCDate() === parts[2]
    );
  }

  function cleanDate(val) {
    return isValidIsoDate(val) ? val : '';
  }

  function cleanStr(val, maxLen = 200) {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
  }

  function cleanMultilineStr(val, maxLen = 1000) {
    if (typeof val !== 'string') return '';
    return val.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
  }

  function cleanPhoneHref(phoneStr) {
    if (typeof phoneStr !== 'string') return '';
    const cleaned = phoneStr.replace(/[^\d+]/g, '');
    return cleaned.length >= 6 ? `tel:${cleaned}` : '';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateCzech(isoDate) {
    if (!isValidIsoDate(isoDate)) return '';
    const parts = isoDate.split('-');
    const day = parseInt(parts[2], 10);
    const month = parseInt(parts[1], 10);
    const year = parts[0];
    return `${day}. ${month}. ${year}`;
  }

  function pluralizeDaysCzech(daysAbs) {
    if (daysAbs === 1) return 'den';
    if (daysAbs >= 2 && daysAbs <= 4) return 'dny';
    return 'dní';
  }

  function formatDaysRelativeCzech(daysDiff) {
    if (daysDiff === 0) return 'Dnes';
    const abs = Math.abs(daysDiff);
    const word = pluralizeDaysCzech(abs);
    if (daysDiff < 0) return `Po termínu o ${abs} ${word}`;
    return `Za ${abs} ${word}`;
  }

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}-${Date.now()}-${rand}`;
  }

  /* ==========================================================================
   * 2. DATOVÝ MODEL PROFILŮ (1 PES NYNÍ, PŘIPRAVENO NA VÍCE PSŮ)
   * ========================================================================== */
  function createDefaultWilliamProfile() {
    return {
      id: DEFAULT_PROFILE_ID,
      name: 'William I. Magic Heart von Diamond',
      breed: 'Jezevčík krátkosrstý trpasličí / králičí',
      sex: 'male',
      neutered: false,
      birthDate: DEFAULT_BIRTH_DATE,
      coatColor: '',
      distinguishingMarks: '',
      chipNumber: '',
      chipDate: '',
      chipLocation: '',
      passportNumber: '',
      passportIssuer: '',
      registrationNote: '',
      vet: { ...DEFAULT_WILLIAM_VET },
      vetEdited: false,
      emergencyContacts: [
        { name: '', role: '', phone: '' },
        { name: '', role: '', phone: '' }
      ],
      careNotes: {
        allergens: '',
        reactionNotes: '',
        dietRestrictions: '',
        temperament: ''
      },
      records: {
        vaccinations: [],
        dewormings: [],
        medications: [],
        vetVisits: []
      }
    };
  }

  function createBlankProfile(overrides = {}) {
    return sanitizeProfile({
      id: overrides.id || generateId('dog'),
      name: overrides.name || 'Nový pes',
      breed: overrides.breed || '',
      sex: overrides.sex === 'female' ? 'female' : 'male',
      neutered: Boolean(overrides.neutered),
      birthDate: isValidIsoDate(overrides.birthDate) ? overrides.birthDate : (getEngine()?.getTodayLocalDate?.() || DEFAULT_BIRTH_DATE),
      coatColor: overrides.coatColor || '',
      distinguishingMarks: overrides.distinguishingMarks || '',
      chipNumber: overrides.chipNumber || '',
      chipDate: overrides.chipDate || '',
      chipLocation: overrides.chipLocation || '',
      passportNumber: overrides.passportNumber || '',
      passportIssuer: overrides.passportIssuer || '',
      registrationNote: overrides.registrationNote || '',
      vet: overrides.vet || {},
      emergencyContacts: overrides.emergencyContacts || [],
      careNotes: overrides.careNotes || {},
      records: overrides.records || {}
    });
  }

  function sanitizeVaccination(raw, idx = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const title = cleanStr(raw.title, 120);
    const date = cleanDate(raw.date);
    if (!title || !date) return null;
    return {
      id: cleanStr(raw.id, 80) || generateId(`vac-${idx}`),
      title,
      product: cleanStr(raw.product, 120),
      date,
      nextDate: cleanDate(raw.nextDate),
      vetName: cleanStr(raw.vetName, 140),
      note: cleanMultilineStr(raw.note, 500)
    };
  }

  function sanitizeDeworming(raw, idx = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const product = cleanStr(raw.product, 120);
    const date = cleanDate(raw.date);
    if (!product || !date) return null;
    return {
      id: cleanStr(raw.id, 80) || generateId(`dew-${idx}`),
      subtype: raw.subtype === 'ectoparasites' ? 'ectoparasites' : 'deworming',
      product,
      date,
      nextDate: cleanDate(raw.nextDate),
      note: cleanMultilineStr(raw.note, 500)
    };
  }

  function sanitizeMedication(raw, idx = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const name = cleanStr(raw.name, 120);
    const startDate = cleanDate(raw.startDate);
    if (!name || !startDate) return null;
    return {
      id: cleanStr(raw.id, 80) || generateId(`med-${idx}`),
      name,
      purpose: cleanStr(raw.purpose, 140),
      dosage: cleanStr(raw.dosage, 120),
      startDate,
      endDate: cleanDate(raw.endDate),
      active: raw.active !== false,
      note: cleanMultilineStr(raw.note, 500)
    };
  }

  function sanitizeVetVisit(raw, idx = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const title = cleanStr(raw.title, 140);
    const date = cleanDate(raw.date);
    if (!title || !date) return null;
    let weightKg = null;
    if (raw.weightKg !== null && raw.weightKg !== undefined && raw.weightKg !== '') {
      const parsed = typeof raw.weightKg === 'number'
        ? raw.weightKg
        : parseFloat(String(raw.weightKg).replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed >= 0.4 && parsed <= 80.0) {
        weightKg = parseFloat(parsed.toFixed(2));
      }
    }
    return {
      id: cleanStr(raw.id, 80) || generateId(`vis-${idx}`),
      title,
      date,
      vetName: cleanStr(raw.vetName, 120),
      weightKg,
      followUpDate: cleanDate(raw.followUpDate),
      note: cleanMultilineStr(raw.note, 800)
    };
  }

  function sanitizeProfile(raw) {
    const base = createDefaultWilliamProfile();
    if (!raw || typeof raw !== 'object') return base;

    const rawVet = raw.vet && typeof raw.vet === 'object' ? raw.vet : {};
    const rawCare = raw.careNotes && typeof raw.careNotes === 'object' ? raw.careNotes : {};
    const rawRec = raw.records && typeof raw.records === 'object' ? raw.records : {};
    const rawEmergency = Array.isArray(raw.emergencyContacts) ? raw.emergencyContacts : [];

    const emergencyContacts = [0, 1].map(idx => {
      const item = rawEmergency[idx] && typeof rawEmergency[idx] === 'object' ? rawEmergency[idx] : {};
      return {
        name: cleanStr(item.name, 100),
        role: cleanStr(item.role, 80),
        phone: cleanStr(item.phone, 40)
      };
    });

    const vaccinations = Array.isArray(rawRec.vaccinations)
      ? rawRec.vaccinations.map(sanitizeVaccination).filter(Boolean)
      : [];
    const dewormings = Array.isArray(rawRec.dewormings)
      ? rawRec.dewormings.map(sanitizeDeworming).filter(Boolean)
      : [];
    const medications = Array.isArray(rawRec.medications)
      ? rawRec.medications.map(sanitizeMedication).filter(Boolean)
      : [];
    const vetVisits = Array.isArray(rawRec.vetVisits)
      ? rawRec.vetVisits.map(sanitizeVetVisit).filter(Boolean)
      : [];

    const id = cleanStr(raw.id, 80) || generateId('dog');
    const name = cleanStr(raw.name, 100) || base.name;
    const birthDate = isValidIsoDate(raw.birthDate) ? raw.birthDate : base.birthDate;
    const parsedTargetAdult = Number(raw.targetAdultKg);
    const targetAdultKg = (!Number.isNaN(parsedTargetAdult) && parsedTargetAdult >= 0 && parsedTargetAdult <= 90)
      ? parseFloat(parsedTargetAdult.toFixed(1))
      : 0;
    const activityLevel = ['puppy_standard', 'adult_normal', 'adult_active', 'adult_senior'].includes(raw.activityLevel)
      ? raw.activityLevel
      : 'puppy_standard';

    return {
      id,
      name,
      breed: cleanStr(raw.breed, 120),
      sex: raw.sex === 'female' ? 'female' : 'male',
      neutered: Boolean(raw.neutered),
      birthDate,
      targetAdultKg,
      activityLevel,
      coatColor: cleanStr(raw.coatColor, 80),
      distinguishingMarks: cleanStr(raw.distinguishingMarks, 180),
      chipNumber: cleanStr(raw.chipNumber, 40),
      chipDate: cleanDate(raw.chipDate),
      chipLocation: cleanStr(raw.chipLocation, 100),
      passportNumber: cleanStr(raw.passportNumber, 60),
      passportIssuer: cleanStr(raw.passportIssuer, 140),
      registrationNote: cleanStr(raw.registrationNote, 180),
      vet: {
        clinicName: cleanStr(rawVet.clinicName, 120),
        doctorName: cleanStr(rawVet.doctorName, 100),
        phone: cleanStr(rawVet.phone, 40),
        address: cleanStr(rawVet.address, 200),
        notes: cleanMultilineStr(rawVet.notes, 400)
      },
      vetEdited: raw.vetEdited === true,
      emergencyContacts,
      careNotes: {
        allergens: cleanMultilineStr(rawCare.allergens, 600),
        reactionNotes: cleanMultilineStr(rawCare.reactionNotes, 600),
        dietRestrictions: cleanMultilineStr(rawCare.dietRestrictions, 600),
        temperament: cleanMultilineStr(rawCare.temperament, 800)
      },
      feeding: (raw.feeding && typeof raw.feeding === 'object') ? { ...raw.feeding } : undefined,
      ownerId: cleanStr(raw.ownerId, 128),
      memberIds: Array.isArray(raw.memberIds) ? raw.memberIds.slice(0, 50) : [],
      joinPolicy: raw.joinPolicy === 'invite_only' ? 'invite_only' : 'all_authenticated',
      invitedEmails: Array.isArray(raw.invitedEmails) ? raw.invitedEmails.slice(0, 50) : [],
      records: {
        vaccinations,
        dewormings,
        medications,
        vetVisits
      }
    };
  }

  function sanitizeProfilesPayload(rawList, preferredActiveId = '') {
    const parsedList = Array.isArray(rawList)
      ? rawList.map(sanitizeProfile).filter(Boolean)
      : [];

    // Odstranění duplicitních ID
    const seen = new Set();
    const profiles = [];
    for (const p of parsedList) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        profiles.push(p);
      }
    }

    if (profiles.length === 0) {
      profiles.push(createDefaultWilliamProfile());
    }

    const activeProfileId = profiles.some(p => p.id === preferredActiveId)
      ? preferredActiveId
      : profiles[0].id;

    return { profiles, activeProfileId };
  }

  /* ==========================================================================
   * 3. TERMÍNY, PŘIPOMÍNKY A OFFLINE .ICS KALENDÁŘ
   * ========================================================================== */
  function computeUpcomingDeadlines(profile, todayStr) {
    const Engine = getEngine();
    const refToday = isValidIsoDate(todayStr)
      ? todayStr
      : (Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE);

    const diffFn = (d1, d2) => {
      if (Engine) return Engine.diffCalendarDays(d1, d2);
      const t1 = Date.UTC(...d1.split('-').map((n, i) => i === 1 ? parseInt(n, 10) - 1 : parseInt(n, 10)));
      const t2 = Date.UTC(...d2.split('-').map((n, i) => i === 1 ? parseInt(n, 10) - 1 : parseInt(n, 10)));
      return Math.round((t2 - t1) / 86400000);
    };

    const deadlines = [];
    const recs = profile?.records || { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };

    function pushDeadline({ recordType, recordId, categoryLabel, title, subtitle, dueDate, warnThreshold }) {
      if (!isValidIsoDate(dueDate)) return;
      const daysDiff = diffFn(refToday, dueDate);
      let status = 'planned';
      if (daysDiff < 0) status = 'overdue';
      else if (daysDiff === 0) status = 'due-today';
      else if (daysDiff <= warnThreshold) status = 'soon';

      deadlines.push({
        id: `${recordType}-${recordId}-${dueDate}`,
        recordType,
        recordId,
        categoryLabel,
        title,
        subtitle: subtitle || '',
        dueDate,
        daysDiff,
        relativeText: formatDaysRelativeCzech(daysDiff),
        status
      });
    }

    (recs.vaccinations || []).forEach(v => {
      if (v.nextDate) {
        pushDeadline({
          recordType: 'vaccinations',
          recordId: v.id,
          categoryLabel: 'Očkování',
          title: v.title,
          subtitle: [v.product, v.vetName].filter(Boolean).join(' · '),
          dueDate: v.nextDate,
          warnThreshold: 30
        });
      }
    });

    (recs.dewormings || []).forEach(d => {
      if (d.nextDate) {
        const label = d.subtype === 'ectoparasites' ? 'Klíšťata a blechy' : 'Odčervení';
        pushDeadline({
          recordType: 'dewormings',
          recordId: d.id,
          categoryLabel: label,
          title: d.product,
          subtitle: d.note ? d.note.split('\n')[0] : '',
          dueDate: d.nextDate,
          warnThreshold: 14
        });
      }
    });

    (recs.vetVisits || []).forEach(vis => {
      if (vis.followUpDate) {
        pushDeadline({
          recordType: 'vetVisits',
          recordId: vis.id,
          categoryLabel: 'Kontrola u veterináře',
          title: vis.title,
          subtitle: vis.vetName || '',
          dueDate: vis.followUpDate,
          warnThreshold: 14
        });
      }
    });

    deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const activeMeds = (recs.medications || []).filter(m => {
      if (!m.active) return false;
      if (m.endDate && m.endDate < refToday) return false;
      return true;
    }).map(m => {
      const daysLeft = m.endDate ? diffFn(refToday, m.endDate) : null;
      return { ...m, daysLeft };
    }).sort((a, b) => {
      if (a.endDate && b.endDate) return a.endDate.localeCompare(b.endDate);
      if (a.endDate) return -1;
      if (b.endDate) return 1;
      return a.name.localeCompare(b.name, 'cs');
    });

    const overdueCount = deadlines.filter(d => d.status === 'overdue').length;
    const dueTodayCount = deadlines.filter(d => d.status === 'due-today').length;
    const soonCount = deadlines.filter(d => d.status === 'soon').length;
    const alertSoonCount = deadlines.filter(d => d.status === 'overdue' || d.status === 'due-today' || d.daysDiff <= 14).length;

    return {
      deadlines,
      activeMeds,
      overdueCount,
      dueTodayCount,
      soonCount,
      alertSoonCount,
      activeMedsCount: activeMeds.length
    };
  }

  function escapeIcsText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  function nextDayCompact(isoDate) {
    const parts = isoDate.split('-').map(n => parseInt(n, 10));
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  }

  function buildIcsContent(eventInfo, dogName = 'Pes') {
    const dueDate = isValidIsoDate(eventInfo?.dueDate) ? eventInfo.dueDate : DEFAULT_BIRTH_DATE;
    const dtStart = dueDate.replace(/-/g, '');
    const dtEnd = nextDayCompact(dueDate);
    const now = new Date();
    const dtStamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const uid = `vetkarta-${eventInfo.id || Date.now()}@william-app.local`;
    const summary = `${dogName}: ${eventInfo.categoryLabel} – ${eventInfo.title}`;
    const descParts = [
      `Připomínka péče (VetKarta) pro: ${dogName}`,
      eventInfo.categoryLabel ? `Kategorie: ${eventInfo.categoryLabel}` : '',
      eventInfo.title ? `Položka: ${eventInfo.title}` : '',
      eventInfo.subtitle ? `Poznámka: ${eventInfo.subtitle}` : ''
    ].filter(Boolean);

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//William App//VetKarta//CS',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(uid)}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(summary)}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
  }

  /* ==========================================================================
   * 4. INTERNÍ STAV A ÚLOŽIŠTĚ
   * ========================================================================== */
  let state = {
    profiles: [createDefaultWilliamProfile()],
    activeProfileId: DEFAULT_PROFILE_ID,
    activeRecordType: 'vaccinations',
    editingRecord: null, // { type, id } | null
    followUpSource: null // { type, id } | null při rychlém zapsání další dávky
  };

  let pendingConfirmAction = null;
  let initialized = false;
  let storageAvailable = true;

  function loadFromStorage() {
    // Cloud-only mode: start with default in-memory preview until Google Sign-In resolves
    state.profiles = [createDefaultWilliamProfile()];
    state.activeProfileId = DEFAULT_PROFILE_ID;
    storageAvailable = true;
  }

  function persistToStorage() {
    return Boolean(root.WilliamCloud?.getCurrentUser?.());
  }

  function setCloudProfiles(profilesList, preferredActiveId = '') {
    const result = sanitizeProfilesPayload(profilesList, preferredActiveId);
    // Preserve existing records for matching dogs when profile doc updates arrive
    const prevRecordsById = new Map(state.profiles.map(p => [p.id, p.records]));
    result.profiles.forEach(p => {
      const hasIncoming = p.records && (
        p.records.vaccinations.length || p.records.dewormings.length ||
        p.records.medications.length || p.records.vetVisits.length
      );
      if (!hasIncoming && prevRecordsById.has(p.id) && p.id === preferredActiveId) {
        p.records = prevRecordsById.get(p.id);
      }
    });
    state.profiles = result.profiles;
    state.activeProfileId = result.activeProfileId;
    if (initialized) {
      renderAll();
    }
  }

  function setCloudRecords(dogId, recordsByType) {
    const idx = state.profiles.findIndex(p => p.id === dogId);
    if (idx < 0) return;
    state.profiles[idx] = {
      ...state.profiles[idx],
      records: {
        vaccinations: Array.isArray(recordsByType?.vaccinations) ? recordsByType.vaccinations : [],
        dewormings: Array.isArray(recordsByType?.dewormings) ? recordsByType.dewormings : [],
        medications: Array.isArray(recordsByType?.medications) ? recordsByType.medications : [],
        vetVisits: Array.isArray(recordsByType?.vetVisits) ? recordsByType.vetVisits : []
      }
    };
    if (initialized && state.activeProfileId === dogId) {
      renderAll();
    }
  }

  function getProfiles() {
    return state.profiles.map(p => JSON.parse(JSON.stringify(p)));
  }

  function getActiveProfile() {
    const found = state.profiles.find(p => p.id === state.activeProfileId);
    return found || state.profiles[0] || createDefaultWilliamProfile();
  }

  function setActiveProfile(profileId) {
    if (!state.profiles.some(p => p.id === profileId)) return false;
    state.activeProfileId = profileId;
    if (root.WilliamCloud?.getCurrentUser?.()) {
      root.WilliamCloud.setActiveDogId(profileId);
    }
    if (initialized) {
      renderAll();
      root.WilliamApp?.onProfileChanged?.(getActiveProfile());
    }
    return true;
  }

  async function saveProfile(profileObj) {
    const clean = sanitizeProfile(profileObj);
    if (root.WilliamCloud) {
      try {
        await root.WilliamCloud.ensureSignedIn();
        const { records: _r, ...profileOnly } = clean;
        await root.WilliamCloud.saveDogProfileAndFeeding(clean.id, profileOnly);
      } catch (_) {
        return null;
      }
    }
    const idx = state.profiles.findIndex(p => p.id === clean.id);
    if (idx >= 0) {
      state.profiles[idx] = clean;
    } else {
      state.profiles.push(clean);
    }
    if (initialized) {
      renderAll();
      root.WilliamApp?.onProfileChanged?.(getActiveProfile());
    }
    return clean;
  }

  async function patchActiveProfile(fieldsPatch) {
    if (root.WilliamCloud) {
      try {
        await root.WilliamCloud.ensureSignedIn();
      } catch (_) {
        return null;
      }
    }
    const current = getActiveProfile();
    const targetId = root.WilliamCloud?.getActiveDogId?.() || current.id;
    const merged = sanitizeProfile({ ...current, ...fieldsPatch, id: targetId });
    const onlyPatched = {};
    Object.keys(fieldsPatch || {}).forEach(k => {
      if (merged[k] !== undefined) onlyPatched[k] = merged[k];
    });
    if (root.WilliamCloud) {
      try {
        await root.WilliamCloud.saveDogProfileAndFeeding(targetId, onlyPatched);
      } catch (_) {
        return null;
      }
    }
    const idx = state.profiles.findIndex(p => p.id === targetId);
    if (idx >= 0) {
      state.profiles[idx] = merged;
    } else {
      state.profiles.push(merged);
    }
    if (initialized) {
      renderAll();
      root.WilliamApp?.onProfileChanged?.(getActiveProfile());
    }
    return merged;
  }

  function getBackupData() {
    return {
      profiles: getProfiles(),
      activeProfileId: state.activeProfileId
    };
  }

  async function restoreProfilesData(rawProfiles, rawActiveId, fullPayload = null) {
    const result = sanitizeProfilesPayload(rawProfiles, rawActiveId);
    if (root.WilliamCloud && fullPayload) {
      try {
        await root.WilliamCloud.importFullBackupToCloud(fullPayload);
      } catch (_) {
        return null;
      }
    }
    state.profiles = result.profiles;
    state.activeProfileId = result.activeProfileId;
    if (initialized) {
      renderAll();
      root.WilliamApp?.onProfileChanged?.(getActiveProfile());
    }
    return result;
  }

  function notifyToast(msg) {
    if (root.WilliamApp?.showToast) {
      root.WilliamApp.showToast(msg);
    }
  }

  /* ==========================================================================
   * 5. KOPÍROVÁNÍ, STAŽENÍ SOUBORŮ A POTVRZOVACÍ DIALOG
   * ========================================================================== */
  async function copyText(text, successMsg) {
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const dummy = document.createElement('input');
        dummy.value = text;
        dummy.setAttribute('readonly', '');
        dummy.style.position = 'fixed';
        dummy.style.opacity = '0';
        document.body.appendChild(dummy);
        dummy.select();
        document.execCommand('copy');
        document.body.removeChild(dummy);
      }
      notifyToast(successMsg || 'Zkopírováno do schránky.');
    } catch (_) {
      notifyToast('Nepodařilo se zkopírovat text.');
    }
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slugifyName(name) {
    return String(name || 'pes')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'pes';
  }

  function downloadDeadlineIcs(deadline) {
    const profile = getActiveProfile();
    const ics = buildIcsContent(deadline, profile.name);
    const safeDog = slugifyName(profile.name.split(' ')[0]);
    const filename = `vetkarta-${safeDog}-${deadline.dueDate}.ics`;
    triggerDownload(filename, ics, 'text/calendar;charset=utf-8');
    notifyToast('Připomínka stažena do kalendáře (.ics).');
  }

  function openConfirmDialog({ title, message, confirmLabel = 'Potvrdit', isDanger = false, onConfirm }) {
    const dlg = document.getElementById('dialog-vet-confirm');
    if (!dlg) return;
    document.getElementById('dialog-vet-confirm-title').textContent = title;
    document.getElementById('dialog-vet-confirm-message').textContent = message;
    const okBtn = document.getElementById('btn-confirm-ok');
    okBtn.textContent = confirmLabel;
    okBtn.className = isDanger ? 'btn-danger' : 'btn-primary';
    pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
    dlg.returnValue = '';
    dlg.showModal();
  }

  /* ==========================================================================
   * 6. VYKRESLOVÁNÍ OBSAHU ZÁLOŽKY VETKARTA
   * ========================================================================== */
  function renderDeadlines() {
    const Engine = getEngine();
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const profile = getActiveProfile();
    const summary = computeUpcomingDeadlines(profile, todayStr);

    // Indikátor na záložce VetKarta
    const tabDot = document.getElementById('vet-tab-dot');
    if (tabDot) {
      if (summary.overdueCount > 0) {
        tabDot.hidden = false;
        tabDot.className = 'tab-alert-dot danger';
        tabDot.title = 'Termín po splatnosti';
      } else if (summary.alertSoonCount > 0) {
        tabDot.hidden = false;
        tabDot.className = 'tab-alert-dot warn';
        tabDot.title = 'Blížící se termín do 14 dnů';
      } else {
        tabDot.hidden = true;
      }
    }

    // Stavový banner
    const banner = document.getElementById('vet-deadlines-banner');
    const bannerText = document.getElementById('vet-deadlines-banner-text');
    if (banner && bannerText) {
      if (summary.overdueCount > 0) {
        banner.className = 'status-banner danger';
        bannerText.textContent = `${summary.overdueCount} ${summary.overdueCount === 1 ? 'termín je po splatnosti' : 'termíny jsou po splatnosti'}${summary.soonCount + summary.dueTodayCount > 0 ? ` · ${summary.soonCount + summary.dueTodayCount} se blíží` : ''}`;
      } else if (summary.dueTodayCount > 0) {
        banner.className = 'status-banner warn';
        bannerText.textContent = `Dnes je termín: ${summary.dueTodayCount} ${summary.dueTodayCount === 1 ? 'úkon' : 'úkony'}`;
      } else if (summary.soonCount > 0) {
        banner.className = 'status-banner warn';
        bannerText.textContent = `Blíží se ${summary.soonCount} ${summary.soonCount === 1 ? 'plánovaný termín' : (summary.soonCount <= 4 ? 'plánované termíny' : 'plánovaných termínů')}`;
      } else if (summary.deadlines.length > 0) {
        banner.className = 'status-banner';
        bannerText.textContent = 'Všechny hlídané termíny jsou v pořádku';
      } else {
        banner.className = 'status-banner neutral';
        bannerText.textContent = 'Zatím nejsou nastaveny žádné hlídané termíny';
      }
    }

    // Aktivní léky
    const medsStrip = document.getElementById('vet-active-meds-strip');
    if (medsStrip) {
      if (summary.activeMeds.length === 0) {
        medsStrip.hidden = true;
        medsStrip.innerHTML = '';
      } else {
        medsStrip.hidden = false;
        const rowsHtml = summary.activeMeds.map(m => {
          const rangeText = m.endDate
            ? `do ${escapeHtml(formatDateCzech(m.endDate))}`
            : `od ${escapeHtml(formatDateCzech(m.startDate))} · průběžně`;
          const doseText = [m.dosage, m.purpose].filter(Boolean).join(' · ');
          return `
            <div class="active-med-row">
              <div class="active-med-info">
                <strong>${escapeHtml(m.name)}</strong>
                <span>${escapeHtml(doseText || 'Aktivní terapie')}</span>
              </div>
              <span class="record-pill pill-ok">${rangeText}</span>
            </div>
          `;
        }).join('');
        medsStrip.innerHTML = `
          <div class="active-meds-label">Aktivní léky (${summary.activeMeds.length})</div>
          <div class="active-meds-list">${rowsHtml}</div>
        `;
      }
    }

    // Chronologický seznam termínů
    const listEl = document.getElementById('vet-deadlines-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (summary.deadlines.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <p>Přidejte očkování, odčervení nebo kontrolu s datem příštího termínu a přehled se zde automaticky seřadí.</p>
      `;
      listEl.appendChild(empty);
      return;
    }

    summary.deadlines.forEach(item => {
      const row = document.createElement('div');
      row.className = 'deadline-row';

      let pillClass = 'pill-neutral';
      if (item.status === 'overdue') pillClass = 'pill-danger';
      else if (item.status === 'due-today' || item.status === 'soon') pillClass = 'pill-warn';
      else pillClass = 'pill-ok';

      const info = document.createElement('div');
      info.className = 'deadline-info';

      const topLine = document.createElement('div');
      topLine.className = 'deadline-top';

      const catTag = document.createElement('span');
      catTag.className = 'meta-tag';
      catTag.textContent = item.categoryLabel;

      const statusPill = document.createElement('span');
      statusPill.className = `record-pill ${pillClass}`;
      statusPill.textContent = item.relativeText;

      topLine.appendChild(catTag);
      topLine.appendChild(statusPill);

      const titleEl = document.createElement('div');
      titleEl.className = 'deadline-title';
      titleEl.textContent = item.title;

      const metaEl = document.createElement('div');
      metaEl.className = 'deadline-meta';
      const metaParts = [`Termín: ${formatDateCzech(item.dueDate)}`];
      if (item.subtitle) metaParts.push(item.subtitle);
      metaEl.textContent = metaParts.join(' · ');

      info.appendChild(topLine);
      info.appendChild(titleEl);
      info.appendChild(metaEl);

      const actions = document.createElement('div');
      actions.className = 'deadline-actions';

      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'btn-secondary btn-compact';
      doneBtn.innerHTML = `${ICONS.check}<span>Zapsat</span>`;
      doneBtn.title = 'Zapsat nové provedení a posunout termín';
      doneBtn.addEventListener('click', () => openFollowUpRecordDialog(item));

      const icsBtn = document.createElement('button');
      icsBtn.type = 'button';
      icsBtn.className = 'btn-icon';
      icsBtn.innerHTML = ICONS.calendar;
      icsBtn.setAttribute('aria-label', `Stáhnout připomínku .ics: ${item.title} (${formatDateCzech(item.dueDate)})`);
      icsBtn.title = 'Přidat do kalendáře (.ics)';
      icsBtn.addEventListener('click', () => downloadDeadlineIcs(item));

      actions.appendChild(doneBtn);
      actions.appendChild(icsBtn);

      row.appendChild(info);
      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  function renderProfileCard() {
    const Engine = getEngine();
    const profile = getActiveProfile();

    // Auto-hidden profile switcher (zobrazí se až při > 1 profilu)
    const switcherWrap = document.getElementById('vet-profile-switcher-wrap');
    const switcherSelect = document.getElementById('vet-profile-select');
    if (switcherWrap && switcherSelect) {
      if (state.profiles.length > 1) {
        switcherWrap.hidden = false;
        switcherSelect.innerHTML = '';
        state.profiles.forEach(p => {
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = p.name;
          switcherSelect.appendChild(opt);
        });
        switcherSelect.value = profile.id;
      } else {
        switcherWrap.hidden = true;
      }
    }

    const container = document.getElementById('vet-profile-summary');
    if (!container) return;

    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const ageText = Engine ? Engine.formatAgeCzech(todayStr, profile.birthDate) : '';
    const weightSummary = root.WilliamApp?.getWeightSummary?.();
    const weightText = weightSummary?.projectedKg
      ? `${weightSummary.projectedKg.toFixed(2).replace('.', ',')} kg`
      : '--';

    const sexBase = profile.sex === 'female' ? 'Fena' : 'Pes';
    const sexText = profile.neutered
      ? `${sexBase} (${profile.sex === 'female' ? 'kastrovaná' : 'kastrovaný'})`
      : `${sexBase} (nekastrovan${profile.sex === 'female' ? 'á' : 'ý'})`;

    const chipRowHtml = profile.chipNumber
      ? `
        <div class="id-code-row">
          <div class="id-code-meta">
            <span class="id-code-label">Číslo mikročipu</span>
            <span class="id-code-value">${escapeHtml(profile.chipNumber)}</span>
            ${(profile.chipDate || profile.chipLocation) ? `<span class="id-code-sub">${escapeHtml([profile.chipDate ? `Čipováno ${formatDateCzech(profile.chipDate)}` : '', profile.chipLocation].filter(Boolean).join(' · '))}</span>` : ''}
          </div>
          <button type="button" class="btn-secondary btn-compact" data-copy-value="${escapeHtml(profile.chipNumber)}" data-copy-msg="Číslo čipu zkopírováno.">
            ${ICONS.copy}<span>Kopírovat</span>
          </button>
        </div>`
      : `
        <div class="id-code-row is-empty">
          <div class="id-code-meta">
            <span class="id-code-label">Číslo mikročipu</span>
            <span class="id-code-placeholder">Nevyplněno — doplňte v úpravě profilu</span>
          </div>
        </div>`;

    const passportRowHtml = profile.passportNumber
      ? `
        <div class="id-code-row">
          <div class="id-code-meta">
            <span class="id-code-label">EU pas / očkovací průkaz</span>
            <span class="id-code-value">${escapeHtml(profile.passportNumber)}</span>
            ${profile.passportIssuer ? `<span class="id-code-sub">${escapeHtml(profile.passportIssuer)}</span>` : ''}
          </div>
          <button type="button" class="btn-secondary btn-compact" data-copy-value="${escapeHtml(profile.passportNumber)}" data-copy-msg="Číslo EU pasu zkopírováno.">
            ${ICONS.copy}<span>Kopírovat</span>
          </button>
        </div>`
      : `
        <div class="id-code-row is-empty">
          <div class="id-code-meta">
            <span class="id-code-label">EU pas / očkovací průkaz</span>
            <span class="id-code-placeholder">Nevyplněno — doplňte číslo pasu</span>
          </div>
        </div>`;

    container.innerHTML = `
      <div class="profile-identity-head">
        <div class="profile-name">${escapeHtml(profile.name)}</div>
        ${profile.breed ? `<div class="profile-breed">${escapeHtml(profile.breed)}</div>` : ''}
      </div>

      <dl class="kv-grid">
        <div class="kv-item">
          <dt>Pohlaví</dt>
          <dd>${escapeHtml(sexText)}</dd>
        </div>
        <div class="kv-item">
          <dt>Datum narození</dt>
          <dd>${escapeHtml(formatDateCzech(profile.birthDate))}</dd>
        </div>
        <div class="kv-item">
          <dt>Aktuální věk</dt>
          <dd>${escapeHtml(ageText || '--')}</dd>
        </div>
        <div class="kv-item">
          <dt>Odhad váhy dnes</dt>
          <dd>${escapeHtml(weightText)}</dd>
        </div>
        ${profile.coatColor ? `
        <div class="kv-item">
          <dt>Barva a typ srsti</dt>
          <dd>${escapeHtml(profile.coatColor)}</dd>
        </div>` : ''}
        ${profile.distinguishingMarks ? `
        <div class="kv-item">
          <dt>Zvláštní znaky</dt>
          <dd>${escapeHtml(profile.distinguishingMarks)}</dd>
        </div>` : ''}
        ${profile.registrationNote ? `
        <div class="kv-item kv-item-full">
          <dt>Známka obce / pojištění / registrace</dt>
          <dd>${escapeHtml(profile.registrationNote)}</dd>
        </div>` : ''}
      </dl>

      <div class="id-codes-stack">
        ${chipRowHtml}
        ${passportRowHtml}
      </div>
    `;

    container.querySelectorAll('[data-copy-value]').forEach(btn => {
      btn.addEventListener('click', () => {
        copyText(btn.getAttribute('data-copy-value'), btn.getAttribute('data-copy-msg'));
      });
    });
  }

  function renderContactsCard() {
    const profile = getActiveProfile();
    const container = document.getElementById('vet-contacts-summary');
    if (!container) return;

    const vet = profile.vet || {};
    const hasVet = Boolean(vet.clinicName || vet.doctorName || vet.phone || vet.address || vet.notes);
    const vetTel = cleanPhoneHref(vet.phone);

    let vetHtml = '';
    if (hasVet) {
      const detailsLines = [
        vet.doctorName ? `Lékař: ${vet.doctorName}` : '',
        vet.address || '',
        vet.notes || ''
      ].filter(Boolean);

      vetHtml = `
        <div class="contact-card-item">
          <div class="contact-main">
            <span class="contact-role-tag">Můj veterinář</span>
            <strong class="contact-name">${escapeHtml(vet.clinicName || vet.doctorName || 'Veterinární ordinace')}</strong>
            ${detailsLines.map(line => `<span class="contact-detail">${escapeHtml(line)}</span>`).join('')}
          </div>
          ${vet.phone ? `
          <div class="contact-actions">
            ${vetTel ? `<a class="btn-call" href="${escapeHtml(vetTel)}">${ICONS.phone}<span>${escapeHtml(vet.phone)}</span></a>` : `<span class="contact-detail">${escapeHtml(vet.phone)}</span>`}
            <button type="button" class="btn-icon" data-copy-phone="${escapeHtml(vet.phone)}" aria-label="Kopírovat telefon veterináře" title="Kopírovat číslo">${ICONS.copy}</button>
          </div>` : ''}
        </div>
      `;
    } else {
      vetHtml = `
        <div class="empty-state-compact">
          <span>Veterinář zatím není vyplněn. Přidejte kliniku a telefon pro rychlé vytočení.</span>
        </div>
      `;
    }

    const filledEmergency = (profile.emergencyContacts || []).filter(c => c.name || c.phone || c.role);
    let emHtml = '';
    if (filledEmergency.length > 0) {
      emHtml = `
        <div class="contacts-subhead">Nouzové kontakty (hlídání / rodina)</div>
        <div class="contacts-list">
          ${filledEmergency.map(c => {
            const href = cleanPhoneHref(c.phone);
            return `
              <div class="contact-card-item">
                <div class="contact-main">
                  ${c.role ? `<span class="contact-role-tag">${escapeHtml(c.role)}</span>` : ''}
                  <strong class="contact-name">${escapeHtml(c.name || 'Nouzový kontakt')}</strong>
                </div>
                ${c.phone ? `
                <div class="contact-actions">
                  ${href ? `<a class="btn-call" href="${escapeHtml(href)}">${ICONS.phone}<span>${escapeHtml(c.phone)}</span></a>` : `<span class="contact-detail">${escapeHtml(c.phone)}</span>`}
                  <button type="button" class="btn-icon" data-copy-phone="${escapeHtml(c.phone)}" aria-label="Kopírovat telefon ${escapeHtml(c.name || '')}" title="Kopírovat číslo">${ICONS.copy}</button>
                </div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      emHtml = `
        <div class="contacts-subhead">Nouzové kontakty</div>
        <div class="empty-state-compact">
          <span>Doplňte až 2 kontakty pro případ hlídání nebo nouzové situace.</span>
        </div>
      `;
    }

    container.innerHTML = `<div class="contacts-stack">${vetHtml}${emHtml}</div>`;
    container.querySelectorAll('[data-copy-phone]').forEach(btn => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy-phone'), 'Telefon zkopírován do schránky.'));
    });
  }

  function renderCareNotesCard() {
    const profile = getActiveProfile();
    const container = document.getElementById('vet-care-summary');
    if (!container) return;

    const c = profile.careNotes || {};
    const blocks = [
      { key: 'allergens', label: 'Alergeny a intolerance', val: c.allergens, isAlert: Boolean(c.allergens) },
      { key: 'reactionNotes', label: 'Projevy reakce / první pomoc', val: c.reactionNotes, isAlert: false },
      { key: 'dietRestrictions', label: 'Jídelní omezení a doporučené krmení', val: c.dietRestrictions, isAlert: false },
      { key: 'temperament', label: 'Povaha, zvyky a režim (pro hlídání)', val: c.temperament, isAlert: false }
    ].filter(b => b.val);

    if (blocks.length === 0) {
      container.innerHTML = `
        <div class="empty-state-compact">
          <span>Zatím bez zápisu. Poznamenejte alergie, intolerance, jídelní omezení nebo zvyky psa pro veterináře a hlídání.</span>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="care-notes-stack">
        ${blocks.map(b => `
          <div class="care-note-block${b.isAlert ? ' is-alert' : ''}">
            <div class="care-note-label">${escapeHtml(b.label)}</div>
            <p class="care-note-text">${escapeHtml(b.val)}</p>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderRecordsSection() {
    const Engine = getEngine();
    const profile = getActiveProfile();
    const recs = profile.records || { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;

    // Aktualizace počtů na přepínači kategorií
    RECORD_TYPES.forEach(type => {
      const badge = document.getElementById(`vet-count-${type}`);
      if (badge) badge.textContent = String((recs[type] || []).length);
    });

    document.querySelectorAll('.vet-subtab-btn').forEach(btn => {
      const isSelected = btn.getAttribute('data-record-type') === state.activeRecordType;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    const listEl = document.getElementById('vet-records-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const type = state.activeRecordType;
    const rawItems = [...(recs[type] || [])];
    const dateKey = type === 'medications' ? 'startDate' : 'date';
    rawItems.sort((a, b) => (b[dateKey] || '').localeCompare(a[dateKey] || ''));

    if (rawItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <p>V kategorii <strong>${escapeHtml(RECORD_TYPE_LABELS[type])}</strong> zatím není žádný záznam.</p>
        <button type="button" class="btn-secondary" id="btn-empty-add-record">${ICONS.plus}<span>Přidat první záznam</span></button>
      `;
      listEl.appendChild(empty);
      empty.querySelector('#btn-empty-add-record')?.addEventListener('click', () => openRecordDialog(type, null));
      return;
    }

    rawItems.forEach(item => {
      const card = document.createElement('article');
      card.className = 'record-card';

      const head = document.createElement('div');
      head.className = 'record-card-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'record-title-wrap';

      const titleEl = document.createElement('h3');
      titleEl.className = 'record-title';

      const metaLine = document.createElement('div');
      metaLine.className = 'record-meta';

      const badgesWrap = document.createElement('div');
      badgesWrap.className = 'record-badges';

      const primaryDate = item[dateKey];
      const ageLabel = (Engine && isValidIsoDate(primaryDate))
        ? Engine.formatAgeCzech(primaryDate, profile.birthDate)
        : '';

      if (type === 'vaccinations') {
        titleEl.textContent = item.title;
        metaLine.textContent = [
          formatDateCzech(item.date),
          ageLabel,
          item.product,
          item.vetName
        ].filter(Boolean).join(' · ');
        if (item.nextDate) {
          const diff = Engine ? Engine.diffCalendarDays(todayStr, item.nextDate) : 99;
          const cls = diff < 0 ? 'pill-danger' : (diff <= 30 ? 'pill-warn' : 'pill-ok');
          badgesWrap.innerHTML += `<span class="record-pill ${cls}">Příště: ${escapeHtml(formatDateCzech(item.nextDate))}</span>`;
        }
      } else if (type === 'dewormings') {
        titleEl.textContent = item.product;
        const subtypeLabel = item.subtype === 'ectoparasites' ? 'Klíšťata a blechy' : 'Odčervení';
        badgesWrap.innerHTML += `<span class="record-pill pill-neutral">${escapeHtml(subtypeLabel)}</span>`;
        metaLine.textContent = [formatDateCzech(item.date), ageLabel].filter(Boolean).join(' · ');
        if (item.nextDate) {
          const diff = Engine ? Engine.diffCalendarDays(todayStr, item.nextDate) : 99;
          const cls = diff < 0 ? 'pill-danger' : (diff <= 14 ? 'pill-warn' : 'pill-ok');
          badgesWrap.innerHTML += `<span class="record-pill ${cls}">Příště: ${escapeHtml(formatDateCzech(item.nextDate))}</span>`;
        }
      } else if (type === 'medications') {
        titleEl.textContent = item.name;
        const isCurrentlyActive = item.active && (!item.endDate || item.endDate >= todayStr);
        badgesWrap.innerHTML += isCurrentlyActive
          ? `<span class="record-pill pill-ok">Aktivní</span>`
          : `<span class="record-pill pill-neutral">Ukončeno</span>`;
        metaLine.textContent = [
          item.dosage,
          item.purpose,
          `Od ${formatDateCzech(item.startDate)}${item.endDate ? ` do ${formatDateCzech(item.endDate)}` : ''}`
        ].filter(Boolean).join(' · ');
      } else if (type === 'vetVisits') {
        titleEl.textContent = item.title;
        metaLine.textContent = [
          formatDateCzech(item.date),
          ageLabel,
          item.vetName
        ].filter(Boolean).join(' · ');
        if (item.weightKg !== null && item.weightKg !== undefined) {
          badgesWrap.innerHTML += `<span class="record-pill pill-neutral">${escapeHtml(item.weightKg.toFixed(2).replace('.', ','))} kg</span>`;
        }
        if (item.followUpDate) {
          const diff = Engine ? Engine.diffCalendarDays(todayStr, item.followUpDate) : 99;
          const cls = diff < 0 ? 'pill-danger' : (diff <= 14 ? 'pill-warn' : 'pill-ok');
          badgesWrap.innerHTML += `<span class="record-pill ${cls}">Kontrola: ${escapeHtml(formatDateCzech(item.followUpDate))}</span>`;
        }
      }

      titleWrap.appendChild(titleEl);
      titleWrap.appendChild(metaLine);
      if (badgesWrap.innerHTML) titleWrap.appendChild(badgesWrap);

      const actions = document.createElement('div');
      actions.className = 'record-actions';

      if (type === 'medications') {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn-secondary btn-compact';
        toggleBtn.textContent = item.active ? 'Ukončit' : 'Obnovit';
        toggleBtn.addEventListener('click', () => toggleMedicationActive(item.id));
        actions.appendChild(toggleBtn);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-icon';
      editBtn.innerHTML = ICONS.edit;
      editBtn.setAttribute('aria-label', `Upravit záznam ${titleEl.textContent}`);
      editBtn.title = 'Upravit';
      editBtn.addEventListener('click', () => openRecordDialog(type, item));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-icon btn-icon-danger';
      delBtn.innerHTML = ICONS.trash;
      delBtn.setAttribute('aria-label', `Odstranit záznam ${titleEl.textContent}`);
      delBtn.title = 'Odstranit';
      delBtn.addEventListener('click', () => confirmDeleteRecord(type, item.id, titleEl.textContent));

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);

      head.appendChild(titleWrap);
      head.appendChild(actions);
      card.appendChild(head);

      if (item.note) {
        const noteEl = document.createElement('p');
        noteEl.className = 'record-note';
        noteEl.textContent = item.note;
        card.appendChild(noteEl);
      }

      listEl.appendChild(card);
    });
  }

  function renderPrintSheet() {
    const printEl = document.getElementById('vet-print-sheet');
    if (!printEl) return;
    const Engine = getEngine();
    const profile = getActiveProfile();
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const ageText = Engine ? Engine.formatAgeCzech(todayStr, profile.birthDate) : '';
    const weightSummary = root.WilliamApp?.getWeightSummary?.();
    const summary = computeUpcomingDeadlines(profile, todayStr);
    const recs = profile.records || { vaccinations: [], dewormings: [], medications: [], vetVisits: [] };

    const latestWeightStr = weightSummary?.latestWeighing
      ? `${weightSummary.latestWeighing.weight.toFixed(2).replace('.', ',')} kg (${formatDateCzech(weightSummary.latestWeighing.date)})`
      : (weightSummary?.projectedKg ? `~${weightSummary.projectedKg.toFixed(2).replace('.', ',')} kg` : '—');

    const sexBase = profile.sex === 'female' ? 'Fena' : 'Pes';
    const sexLabel = profile.neutered
      ? `${sexBase} (${profile.sex === 'female' ? 'kastrovaná' : 'kastrovaný'})`
      : `${sexBase} (nekastrovan${profile.sex === 'female' ? 'á' : 'ý'})`;

    const emergencyList = (profile.emergencyContacts || []).filter(c => c.name || c.phone || c.role);
    const vaccinations = [...(recs.vaccinations || [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
    const dewormings = [...(recs.dewormings || [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
    const recentVisits = [...(recs.vetVisits || [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

    printEl.innerHTML = `
      <div class="print-header">
        <div>
          <div class="print-eyebrow">VetKarta · Přehled pro veterináře a hlídání</div>
          <h1>${escapeHtml(profile.name)}</h1>
          <p class="print-subtitle">${escapeHtml(profile.breed || 'Pes')} · nar. ${escapeHtml(formatDateCzech(profile.birthDate))} (${escapeHtml(ageText)})</p>
        </div>
        <div class="print-date">Vytištěno: ${escapeHtml(formatDateCzech(todayStr))}</div>
      </div>

      <div class="print-grid-2">
        <section class="print-box">
          <h2>Identifikace psa</h2>
          <dl class="print-dl">
            <div><dt>Pohlaví</dt><dd>${escapeHtml(sexLabel)}</dd></div>
            <div><dt>Aktuální váha</dt><dd>${escapeHtml(latestWeightStr)}</dd></div>
            <div><dt>Barva / srst</dt><dd>${escapeHtml(profile.coatColor || '—')}</dd></div>
            <div><dt>Číslo mikročipu</dt><dd><strong>${escapeHtml(profile.chipNumber || '—')}</strong>${profile.chipDate ? ` (${escapeHtml(formatDateCzech(profile.chipDate))})` : ''}</dd></div>
            <div><dt>EU pas / průkaz</dt><dd><strong>${escapeHtml(profile.passportNumber || '—')}</strong>${profile.passportIssuer ? ` (${escapeHtml(profile.passportIssuer)})` : ''}</dd></div>
            ${profile.distinguishingMarks ? `<div><dt>Zvláštní znaky</dt><dd>${escapeHtml(profile.distinguishingMarks)}</dd></div>` : ''}
            ${profile.registrationNote ? `<div><dt>Registrace / známka</dt><dd>${escapeHtml(profile.registrationNote)}</dd></div>` : ''}
          </dl>
        </section>

        <section class="print-box">
          <h2>Veterinář a nouzové kontakty</h2>
          <dl class="print-dl">
            <div><dt>Klinika / veterinář</dt><dd>${escapeHtml([profile.vet?.clinicName, profile.vet?.doctorName].filter(Boolean).join(' · ') || '—')}</dd></div>
            <div><dt>Telefon veterina</dt><dd><strong>${escapeHtml(profile.vet?.phone || '—')}</strong></dd></div>
            ${profile.vet?.address ? `<div><dt>Adresa</dt><dd>${escapeHtml(profile.vet.address)}</dd></div>` : ''}
            ${emergencyList.map((c, i) => `<div><dt>Nouzový kontakt ${i + 1}</dt><dd>${escapeHtml([c.name, c.role ? `(${c.role})` : '', c.phone].filter(Boolean).join(' '))}</dd></div>`).join('')}
          </dl>
        </section>
      </div>

      ${(profile.careNotes?.allergens || profile.careNotes?.reactionNotes || profile.careNotes?.dietRestrictions || profile.careNotes?.temperament) ? `
      <section class="print-box">
        <h2>Alergie, jídelní omezení a povaha</h2>
        <dl class="print-dl">
          ${profile.careNotes.allergens ? `<div><dt>Alergeny</dt><dd><strong>${escapeHtml(profile.careNotes.allergens)}</strong></dd></div>` : ''}
          ${profile.careNotes.reactionNotes ? `<div><dt>Reakce / první pomoc</dt><dd>${escapeHtml(profile.careNotes.reactionNotes)}</dd></div>` : ''}
          ${profile.careNotes.dietRestrictions ? `<div><dt>Jídelní omezení</dt><dd>${escapeHtml(profile.careNotes.dietRestrictions)}</dd></div>` : ''}
          ${profile.careNotes.temperament ? `<div><dt>Povaha a režim</dt><dd>${escapeHtml(profile.careNotes.temperament)}</dd></div>` : ''}
        </dl>
      </section>` : ''}

      ${summary.activeMeds.length > 0 ? `
      <section class="print-box">
        <h2>Aktivní léky a dávkování</h2>
        <table class="print-table">
          <thead><tr><th>Lék</th><th>Dávkování</th><th>Účel</th><th>Období</th></tr></thead>
          <tbody>
            ${summary.activeMeds.map(m => `
              <tr>
                <td><strong>${escapeHtml(m.name)}</strong></td>
                <td>${escapeHtml(m.dosage || '—')}</td>
                <td>${escapeHtml(m.purpose || '—')}</td>
                <td>od ${escapeHtml(formatDateCzech(m.startDate))}${m.endDate ? ` do ${escapeHtml(formatDateCzech(m.endDate))}` : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : ''}

      <section class="print-box">
        <h2>Očkování</h2>
        ${vaccinations.length === 0 ? '<p class="print-empty">Bez záznamů.</p>' : `
        <table class="print-table">
          <thead><tr><th>Očkování</th><th>Vakcína / šarže</th><th>Datum</th><th>Další termín</th><th>Veterinář</th></tr></thead>
          <tbody>
            ${vaccinations.map(v => `
              <tr>
                <td><strong>${escapeHtml(v.title)}</strong></td>
                <td>${escapeHtml(v.product || '—')}</td>
                <td>${escapeHtml(formatDateCzech(v.date))}</td>
                <td>${v.nextDate ? escapeHtml(formatDateCzech(v.nextDate)) : '—'}</td>
                <td>${escapeHtml(v.vetName || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table>`}
      </section>

      <div class="print-grid-2">
        <section class="print-box">
          <h2>Odčervení a antiparazitika</h2>
          ${dewormings.length === 0 ? '<p class="print-empty">Bez záznamů.</p>' : `
          <table class="print-table">
            <thead><tr><th>Typ</th><th>Přípravek</th><th>Datum</th><th>Příště</th></tr></thead>
            <tbody>
              ${dewormings.map(d => `
                <tr>
                  <td>${d.subtype === 'ectoparasites' ? 'Klíšťata/blechy' : 'Odčervení'}</td>
                  <td><strong>${escapeHtml(d.product)}</strong></td>
                  <td>${escapeHtml(formatDateCzech(d.date))}</td>
                  <td>${d.nextDate ? escapeHtml(formatDateCzech(d.nextDate)) : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>`}
        </section>

        <section class="print-box">
          <h2>Poslední návštěvy veterináře</h2>
          ${recentVisits.length === 0 ? '<p class="print-empty">Bez záznamů.</p>' : `
          <table class="print-table">
            <thead><tr><th>Datum</th><th>Důvod</th><th>Váha</th><th>Poznámka</th></tr></thead>
            <tbody>
              ${recentVisits.map(v => `
                <tr>
                  <td>${escapeHtml(formatDateCzech(v.date))}</td>
                  <td><strong>${escapeHtml(v.title)}</strong></td>
                  <td>${v.weightKg ? `${escapeHtml(v.weightKg.toFixed(2).replace('.', ','))} kg` : '—'}</td>
                  <td>${escapeHtml(v.note || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>`}
        </section>
      </div>
    `;
  }

  function renderAll() {
    renderDeadlines();
    renderProfileCard();
    renderContactsCard();
    renderCareNotesCard();
    renderRecordsSection();
    renderPrintSheet();
  }

  /* ==========================================================================
   * 7. DIALOGY PRO ÚPRAVU PROFILU, KONTAKTŮ, POZNÁMEK A ZÁZNAMŮ
   * ========================================================================== */
  function openProfileDialog() {
    const p = getActiveProfile();
    document.getElementById('vp-name').value = p.name;
    document.getElementById('vp-breed').value = p.breed;
    document.getElementById('vp-sex-male').checked = p.sex !== 'female';
    document.getElementById('vp-sex-female').checked = p.sex === 'female';
    document.getElementById('vp-neutered').checked = Boolean(p.neutered);
    const adultKgEl = document.getElementById('vp-adult-kg');
    if (adultKgEl) adultKgEl.value = p.targetAdultKg > 0 ? String(p.targetAdultKg) : '';
    document.getElementById('vp-birthdate').value = p.birthDate;
    document.getElementById('vp-coat').value = p.coatColor;
    document.getElementById('vp-marks').value = p.distinguishingMarks;
    document.getElementById('vp-chip').value = p.chipNumber;
    document.getElementById('vp-chip-date').value = p.chipDate;
    document.getElementById('vp-chip-location').value = p.chipLocation;
    document.getElementById('vp-passport').value = p.passportNumber;
    document.getElementById('vp-passport-issuer').value = p.passportIssuer;
    document.getElementById('vp-registration').value = p.registrationNote;
    const dlg = document.getElementById('dialog-vet-profile');
    dlg.returnValue = '';
    dlg.showModal();
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    const name = document.getElementById('vp-name').value.trim();
    const birthDate = document.getElementById('vp-birthdate').value;
    if (!name) {
      document.getElementById('vp-name').focus();
      notifyToast('Zadejte jméno psa.');
      return;
    }
    if (!isValidIsoDate(birthDate)) {
      document.getElementById('vp-birthdate').focus();
      notifyToast('Zadejte platné datum narození.');
      return;
    }

    const rawAdultKg = document.getElementById('vp-adult-kg')?.value || '';
    const parsedAdult = parseFloat(String(rawAdultKg).replace(',', '.'));
    const targetAdultKg = (!Number.isNaN(parsedAdult) && parsedAdult >= 0 && parsedAdult <= 90) ? parsedAdult : 0;

    const res = await patchActiveProfile({
      name,
      breed: document.getElementById('vp-breed').value.trim(),
      sex: document.getElementById('vp-sex-female').checked ? 'female' : 'male',
      neutered: document.getElementById('vp-neutered').checked,
      targetAdultKg,
      birthDate,
      coatColor: document.getElementById('vp-coat').value.trim(),
      distinguishingMarks: document.getElementById('vp-marks').value.trim(),
      chipNumber: document.getElementById('vp-chip').value.trim(),
      chipDate: document.getElementById('vp-chip-date').value,
      chipLocation: document.getElementById('vp-chip-location').value.trim(),
      passportNumber: document.getElementById('vp-passport').value.trim(),
      passportIssuer: document.getElementById('vp-passport-issuer').value.trim(),
      registrationNote: document.getElementById('vp-registration').value.trim()
    });
    if (!res) return;
    document.getElementById('dialog-vet-profile').close();
    notifyToast('Profil psa uložen.');
  }

  function openContactsDialog() {
    const p = getActiveProfile();
    const v = p.vet || {};
    const em = p.emergencyContacts || [{}, {}];
    document.getElementById('vc-clinic').value = v.clinicName || '';
    document.getElementById('vc-doctor').value = v.doctorName || '';
    document.getElementById('vc-phone').value = v.phone || '';
    document.getElementById('vc-address').value = v.address || '';
    document.getElementById('vc-notes').value = v.notes || '';
    document.getElementById('vc-em1-name').value = em[0]?.name || '';
    document.getElementById('vc-em1-role').value = em[0]?.role || '';
    document.getElementById('vc-em1-phone').value = em[0]?.phone || '';
    document.getElementById('vc-em2-name').value = em[1]?.name || '';
    document.getElementById('vc-em2-role').value = em[1]?.role || '';
    document.getElementById('vc-em2-phone').value = em[1]?.phone || '';
    const dlg = document.getElementById('dialog-vet-contacts');
    dlg.returnValue = '';
    dlg.showModal();
  }

  async function handleSaveContacts(e) {
    e.preventDefault();
    const res = await patchActiveProfile({
      vet: {
        clinicName: document.getElementById('vc-clinic').value.trim(),
        doctorName: document.getElementById('vc-doctor').value.trim(),
        phone: document.getElementById('vc-phone').value.trim(),
        address: document.getElementById('vc-address').value.trim(),
        notes: document.getElementById('vc-notes').value.trim()
      },
      vetEdited: true,
      emergencyContacts: [
        {
          name: document.getElementById('vc-em1-name').value.trim(),
          role: document.getElementById('vc-em1-role').value.trim(),
          phone: document.getElementById('vc-em1-phone').value.trim()
        },
        {
          name: document.getElementById('vc-em2-name').value.trim(),
          role: document.getElementById('vc-em2-role').value.trim(),
          phone: document.getElementById('vc-em2-phone').value.trim()
        }
      ]
    });
    if (!res) return;
    document.getElementById('dialog-vet-contacts').close();
    notifyToast('Kontakty uloženy.');
  }

  function openCareDialog() {
    const p = getActiveProfile();
    const c = p.careNotes || {};
    document.getElementById('vcare-allergens').value = c.allergens || '';
    document.getElementById('vcare-reaction').value = c.reactionNotes || '';
    document.getElementById('vcare-diet').value = c.dietRestrictions || '';
    document.getElementById('vcare-temperament').value = c.temperament || '';
    const dlg = document.getElementById('dialog-vet-care');
    dlg.returnValue = '';
    dlg.showModal();
  }

  async function handleSaveCare(e) {
    e.preventDefault();
    const res = await patchActiveProfile({
      careNotes: {
        allergens: document.getElementById('vcare-allergens').value.trim(),
        reactionNotes: document.getElementById('vcare-reaction').value.trim(),
        dietRestrictions: document.getElementById('vcare-diet').value.trim(),
        temperament: document.getElementById('vcare-temperament').value.trim()
      }
    });
    if (!res) return;
    document.getElementById('dialog-vet-care').close();
    notifyToast('Poznámky k péči uloženy.');
  }

  const PICKER_CUSTOM_ID = '__custom__';
  const PICKER_DOM = Object.freeze({
    vac: {
      trigger: 'vr-vac-trigger',
      triggerText: 'vr-vac-trigger-text',
      panel: 'vr-vac-panel',
      search: 'vr-vac-search',
      tbody: 'vr-vac-tbody',
      customWrap: 'vr-vac-custom-wrap',
      focusOnCustom: 'vr-vac-title',
      placeholder: 'Vyberte vakcínu z rozbalovací tabulky…',
      customLabel: 'Jiná vakcína (vlastní zadání)'
    },
    dew: {
      trigger: 'vr-dew-trigger',
      triggerText: 'vr-dew-trigger-text',
      panel: 'vr-dew-panel',
      search: 'vr-dew-search',
      tbody: 'vr-dew-tbody',
      customWrap: 'vr-dew-custom-wrap',
      focusOnCustom: 'vr-dew-product',
      placeholder: 'Vyberte přípravek z rozbalovací tabulky…',
      customLabel: 'Jiný přípravek (vlastní zadání)'
    },
    med: {
      trigger: 'vr-med-trigger',
      triggerText: 'vr-med-trigger-text',
      panel: 'vr-med-panel',
      search: 'vr-med-search',
      tbody: 'vr-med-tbody',
      customWrap: 'vr-med-custom-wrap',
      focusOnCustom: 'vr-med-name',
      placeholder: 'Vyberte lék z rozbalovací tabulky…',
      customLabel: 'Jiný lék (vlastní zadání)'
    }
  });

  const pickerState = {
    vac: { selectedId: null, item: null, nextManualOverride: false },
    dew: { selectedId: null, item: null, nextManualOverride: false, lastAutoNote: '' },
    med: { selectedId: null, item: null }
  };

  function getCatalogItemsForKey(key) {
    const cat = getVetCatalog();
    if (!cat) return [];
    if (key === 'vac') return cat.VACCINES || [];
    if (key === 'dew') {
      const isEcto = document.getElementById('vr-dew-sub-ectoparasites')?.checked;
      return isEcto ? (cat.ECTOPARASITICS || []) : (cat.DEWORMERS || []);
    }
    if (key === 'med') return cat.MEDICATIONS || [];
    return [];
  }

  function updateDewPickerLabels() {
    const isEcto = document.getElementById('vr-dew-sub-ectoparasites')?.checked;
    const labelEl = document.getElementById('vr-dew-picker-label');
    const searchEl = document.getElementById('vr-dew-search');
    if (labelEl) {
      labelEl.textContent = isEcto
        ? 'Antiparazitikum – klíšťata a blechy (nabídka v ČR) *'
        : 'Odčervení (výběr z nabídky v ČR) *';
    }
    if (searchEl) {
      searchEl.placeholder = isEcto
        ? 'Filtrovat antiparazitika (nepovinné)…'
        : 'Filtrovat odčervení (nepovinné)…';
    }
  }

  function closeCatalogPanel(key) {
    const cfg = PICKER_DOM[key];
    if (!cfg) return;
    const panel = document.getElementById(cfg.panel);
    const trigger = document.getElementById(cfg.trigger);
    if (panel) panel.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function closeAllCatalogPanels(exceptKey = null) {
    ['vac', 'dew', 'med'].forEach(k => {
      if (k !== exceptKey) closeCatalogPanel(k);
    });
  }

  function getOpenCatalogPanelKey() {
    return ['vac', 'dew', 'med'].find(k => {
      const panel = document.getElementById(PICKER_DOM[k].panel);
      return panel && !panel.hidden;
    }) || null;
  }

  function toggleCatalogPanel(key) {
    const cfg = PICKER_DOM[key];
    const panel = document.getElementById(cfg.panel);
    const trigger = document.getElementById(cfg.trigger);
    if (!panel || !trigger) return;
    const willOpen = panel.hidden;
    closeAllCatalogPanels(willOpen ? key : null);
    panel.hidden = !willOpen;
    trigger.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      if (key === 'dew') updateDewPickerLabels();
      const searchEl = document.getElementById(cfg.search);
      if (searchEl) searchEl.value = '';
      renderCatalogTable(key, '');
      const selectedRow = panel.querySelector('.catalog-item-row.is-selected');
      if (selectedRow && typeof selectedRow.scrollIntoView === 'function') {
        selectedRow.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function updatePickerTriggerUI(key) {
    const cfg = PICKER_DOM[key];
    const textEl = document.getElementById(cfg.triggerText);
    const ps = pickerState[key];
    if (!textEl) return;

    if (ps.selectedId === PICKER_CUSTOM_ID) {
      textEl.textContent = cfg.customLabel;
      textEl.classList.remove('is-placeholder');
      return;
    }

    if (ps.item) {
      let display = '';
      if (key === 'vac') display = `${ps.item.product} · ${ps.item.title} (${ps.item.intervalLabel})`;
      else if (key === 'dew') display = `${ps.item.product} (${ps.item.formIntervalLabel})`;
      else if (key === 'med') display = `${ps.item.name} (${ps.item.formLabel})`;
      textEl.textContent = display;
      textEl.classList.remove('is-placeholder');
      return;
    }

    textEl.textContent = cfg.placeholder;
    textEl.classList.add('is-placeholder');
  }

  function syncCustomWrapForKey(key, groupActive) {
    const cfg = PICKER_DOM[key];
    const isCustom = pickerState[key].selectedId === PICKER_CUSTOM_ID;
    const wrap = document.getElementById(cfg.customWrap);
    if (wrap) wrap.hidden = !isCustom;
    const requiredEl = document.getElementById(cfg.focusOnCustom);
    if (requiredEl) requiredEl.required = Boolean(groupActive && isCustom);
  }

  function renderCatalogTable(key, query = '') {
    const cfg = PICKER_DOM[key];
    const tbody = document.getElementById(cfg.tbody);
    if (!tbody) return;
    tbody.innerHTML = '';

    const items = getCatalogItemsForKey(key);
    const normQuery = normalizeSearchText(query);

    const filtered = normQuery
      ? items.filter(it => {
          const hay = normalizeSearchText([
            it.group,
            it.product,
            it.title,
            it.name,
            it.spectrum,
            it.purpose,
            it.intervalLabel,
            it.formIntervalLabel,
            it.formLabel
          ].filter(Boolean).join(' '));
          return hay.includes(normQuery);
        })
      : items;

    const currentSelectedId = pickerState[key].selectedId;
    let lastGroup = '';

    if (filtered.length === 0) {
      const emptyTr = document.createElement('tr');
      emptyTr.className = 'catalog-empty-row';
      emptyTr.innerHTML = `<td colspan="3">Žádný přípravek neodpovídá filtru — můžete zvolit vlastní zadání níže.</td>`;
      tbody.appendChild(emptyTr);
    } else {
      filtered.forEach(item => {
        if (item.group && item.group !== lastGroup) {
          lastGroup = item.group;
          const grpTr = document.createElement('tr');
          grpTr.className = 'catalog-group-row';
          grpTr.innerHTML = `<th colspan="3" scope="colgroup">${escapeHtml(lastGroup)}</th>`;
          tbody.appendChild(grpTr);
        }

        const tr = document.createElement('tr');
        tr.className = `catalog-item-row${item.id === currentSelectedId ? ' is-selected' : ''}`;
        tr.setAttribute('data-catalog-id', item.id);
        tr.tabIndex = 0;

        if (key === 'vac') {
          tr.innerHTML = `
            <td class="col-primary"><strong>${escapeHtml(item.product)}</strong><span class="col-sub">${escapeHtml(item.title)}</span></td>
            <td class="col-secondary">${escapeHtml(item.spectrum)}</td>
            <td class="col-meta"><span class="record-pill pill-neutral">${escapeHtml(item.intervalLabel)}</span></td>
          `;
        } else if (key === 'dew') {
          tr.innerHTML = `
            <td class="col-primary"><strong>${escapeHtml(item.product)}</strong></td>
            <td class="col-secondary">${escapeHtml(item.spectrum)}</td>
            <td class="col-meta"><span class="record-pill pill-neutral">${escapeHtml(item.formIntervalLabel)}</span></td>
          `;
        } else {
          tr.innerHTML = `
            <td class="col-primary"><strong>${escapeHtml(item.name)}</strong></td>
            <td class="col-secondary">${escapeHtml(item.purpose)}</td>
            <td class="col-meta"><span class="record-pill pill-neutral">${escapeHtml(item.formLabel)}</span></td>
          `;
        }

        const activate = () => selectCatalogItem(key, item.id);
        tr.addEventListener('click', activate);
        tr.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });
        tbody.appendChild(tr);
      });
    }

    // Vždy přidat volbu pro vlastní název
    const customTr = document.createElement('tr');
    customTr.className = `catalog-item-row catalog-custom-row${currentSelectedId === PICKER_CUSTOM_ID ? ' is-selected' : ''}`;
    customTr.setAttribute('data-catalog-id', PICKER_CUSTOM_ID);
    customTr.tabIndex = 0;
    customTr.innerHTML = `<td colspan="3"><strong>+ ${escapeHtml(cfg.customLabel)}…</strong></td>`;
    const activateCustom = () => selectCatalogItem(key, PICKER_CUSTOM_ID);
    customTr.addEventListener('click', activateCustom);
    customTr.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activateCustom();
      }
    });
    tbody.appendChild(customTr);
  }

  function applyAutoNextDate(key) {
    const cat = getVetCatalog();
    if (!cat?.computeNextIsoDate) return;
    const ps = pickerState[key];
    if (!ps.item || ps.nextManualOverride) return;
    const baseId = key === 'vac' ? 'vr-vac-date' : 'vr-dew-date';
    const targetId = key === 'vac' ? 'vr-vac-next' : 'vr-dew-next';
    const baseVal = document.getElementById(baseId)?.value || '';
    if (!isValidIsoDate(baseVal)) return;
    const nextVal = cat.computeNextIsoDate(baseVal, ps.item);
    const targetEl = document.getElementById(targetId);
    if (targetEl && nextVal) targetEl.value = nextVal;
  }

  function selectCatalogItem(key, id, { keepFocusInTrigger = true, skipAutoFill = false } = {}) {
    const cfg = PICKER_DOM[key];
    if (id === PICKER_CUSTOM_ID) {
      pickerState[key].selectedId = PICKER_CUSTOM_ID;
      pickerState[key].item = null;
      syncCustomWrapForKey(key, true);
      updatePickerTriggerUI(key);
      closeCatalogPanel(key);
      if (keepFocusInTrigger) {
        document.getElementById(cfg.focusOnCustom)?.focus();
      }
      return;
    }

    const items = getCatalogItemsForKey(key);
    const item = items.find(it => it.id === id) || null;
    pickerState[key].selectedId = item ? item.id : null;
    pickerState[key].item = item;

    syncCustomWrapForKey(key, true);
    updatePickerTriggerUI(key);

    if (item && !skipAutoFill) {
      if (key === 'vac') {
        document.getElementById('vr-vac-title').value = item.title;
        document.getElementById('vr-vac-product').value = item.product;
        pickerState.vac.nextManualOverride = false;
        applyAutoNextDate('vac');
      } else if (key === 'dew') {
        document.getElementById('vr-dew-product').value = item.product;
        pickerState.dew.nextManualOverride = false;
        applyAutoNextDate('dew');
        const noteEl = document.getElementById('vr-dew-note');
        if (noteEl && (!noteEl.value.trim() || noteEl.value.trim() === pickerState.dew.lastAutoNote)) {
          noteEl.value = item.defaultNote || '';
          pickerState.dew.lastAutoNote = item.defaultNote || '';
        }
      } else if (key === 'med') {
        document.getElementById('vr-med-name').value = item.name;
        const purposeEl = document.getElementById('vr-med-purpose');
        const dosageEl = document.getElementById('vr-med-dosage');
        if (purposeEl) purposeEl.value = item.purpose || '';
        if (dosageEl) dosageEl.value = item.defaultDosage || '';
      }
    }

    closeCatalogPanel(key);
    if (keepFocusInTrigger) {
      document.getElementById(cfg.trigger)?.focus();
    }
  }

  function resetPickerState(key) {
    pickerState[key].selectedId = null;
    pickerState[key].item = null;
    if (key === 'vac' || key === 'dew') pickerState[key].nextManualOverride = false;
    if (key === 'dew') pickerState.dew.lastAutoNote = '';
    updatePickerTriggerUI(key);
    closeCatalogPanel(key);
  }

  function splitVaccineBatch(rawProduct) {
    const str = String(rawProduct || '').trim();
    const match = str.match(/^(.*?)\s*\(šarže\s+([^)]+)\)\s*$/i);
    if (!match) return { product: str, batch: '' };
    return { product: match[1].trim(), batch: match[2].trim() };
  }

  function syncRecordDialogGroups(type) {
    closeAllCatalogPanels();
    document.querySelectorAll('[data-vr-group]').forEach(group => {
      const match = group.getAttribute('data-vr-group') === type;
      group.hidden = !match;
      // Disable hidden inputs/controls so native constraint validation ignores them
      group.querySelectorAll('input, textarea, select, button').forEach(el => {
        el.disabled = !match;
      });
    });
    syncCustomWrapForKey('vac', type === 'vaccinations');
    syncCustomWrapForKey('dew', type === 'dewormings');
    syncCustomWrapForKey('med', type === 'medications');
    if (type === 'dewormings') updateDewPickerLabels();
  }

  function clearRecordDialogInputs() {
    const Engine = getEngine();
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const p = getActiveProfile();
    const defaultVet = [p.vet?.doctorName, p.vet?.clinicName].filter(Boolean).join(', ');

    resetPickerState('vac');
    resetPickerState('dew');
    resetPickerState('med');

    document.getElementById('vr-vac-title').value = '';
    document.getElementById('vr-vac-product').value = '';
    document.getElementById('vr-vac-batch').value = '';
    document.getElementById('vr-vac-date').value = todayStr;
    document.getElementById('vr-vac-next').value = '';
    document.getElementById('vr-vac-vet').value = defaultVet;
    document.getElementById('vr-vac-note').value = '';

    document.getElementById('vr-dew-sub-deworming').checked = true;
    document.getElementById('vr-dew-sub-ectoparasites').checked = false;
    updateDewPickerLabels();
    document.getElementById('vr-dew-product').value = '';
    document.getElementById('vr-dew-date').value = todayStr;
    document.getElementById('vr-dew-next').value = '';
    document.getElementById('vr-dew-note').value = '';

    document.getElementById('vr-med-name').value = '';
    document.getElementById('vr-med-purpose').value = '';
    document.getElementById('vr-med-dosage').value = '';
    document.getElementById('vr-med-start').value = todayStr;
    document.getElementById('vr-med-end').value = '';
    document.getElementById('vr-med-active').checked = true;
    document.getElementById('vr-med-note').value = '';

    document.getElementById('vr-vis-title').value = '';
    document.getElementById('vr-vis-date').value = todayStr;
    document.getElementById('vr-vis-vet').value = defaultVet;
    document.getElementById('vr-vis-weight').value = '';
    document.getElementById('vr-vis-sync-weight').checked = true;
    document.getElementById('vr-vis-followup').value = '';
    document.getElementById('vr-vis-note').value = '';
  }

  function preselectVaccinationInPicker(title, rawProduct, { skipAutoFill = true } = {}) {
    const { product, batch } = splitVaccineBatch(rawProduct);
    document.getElementById('vr-vac-batch').value = batch;
    document.getElementById('vr-vac-title').value = title || '';
    document.getElementById('vr-vac-product').value = product || '';

    const items = getCatalogItemsForKey('vac');
    const normProd = normalizeSearchText(product);
    const match = normProd
      ? items.find(it => normalizeSearchText(it.product) === normProd)
      : null;

    if (match) {
      selectCatalogItem('vac', match.id, { keepFocusInTrigger: false, skipAutoFill });
      if (!skipAutoFill) {
        document.getElementById('vr-vac-title').value = match.title;
        document.getElementById('vr-vac-product').value = match.product;
        applyAutoNextDate('vac');
      }
    } else if (title || product) {
      selectCatalogItem('vac', PICKER_CUSTOM_ID, { keepFocusInTrigger: false });
    }
  }

  function preselectDewormingInPicker(product, subtype, { skipAutoFill = true } = {}) {
    document.getElementById('vr-dew-sub-deworming').checked = subtype !== 'ectoparasites';
    document.getElementById('vr-dew-sub-ectoparasites').checked = subtype === 'ectoparasites';
    updateDewPickerLabels();
    document.getElementById('vr-dew-product').value = product || '';

    const items = getCatalogItemsForKey('dew');
    const normProd = normalizeSearchText(product);
    const match = normProd
      ? items.find(it => normalizeSearchText(it.product) === normProd)
      : null;

    if (match) {
      selectCatalogItem('dew', match.id, { keepFocusInTrigger: false, skipAutoFill });
      if (!skipAutoFill) applyAutoNextDate('dew');
    } else if (product) {
      selectCatalogItem('dew', PICKER_CUSTOM_ID, { keepFocusInTrigger: false });
    }
  }

  function preselectMedicationInPicker(name) {
    document.getElementById('vr-med-name').value = name || '';
    const items = getCatalogItemsForKey('med');
    const normName = normalizeSearchText(name);
    const match = normName
      ? items.find(it => normalizeSearchText(it.name) === normName)
      : null;
    if (match) {
      selectCatalogItem('med', match.id, { keepFocusInTrigger: false, skipAutoFill: true });
    } else if (name) {
      selectCatalogItem('med', PICKER_CUSTOM_ID, { keepFocusInTrigger: false });
    }
  }

  function openRecordDialog(type, existingItem = null, followUpSource = null) {
    const safeType = RECORD_TYPES.includes(type) ? type : 'vaccinations';
    state.editingRecord = existingItem ? { type: safeType, id: existingItem.id } : null;
    state.followUpSource = followUpSource || null;

    const typeSelect = document.getElementById('vr-type');
    typeSelect.value = safeType;
    typeSelect.disabled = Boolean(existingItem || followUpSource);

    const titleEl = document.getElementById('dialog-vet-record-title');
    if (existingItem) {
      titleEl.textContent = `Upravit záznam · ${RECORD_TYPE_SHORT_LABELS[safeType]}`;
    } else if (followUpSource) {
      titleEl.textContent = `Zapsat nové provedení · ${RECORD_TYPE_SHORT_LABELS[safeType]}`;
    } else {
      titleEl.textContent = 'Nový zdravotní záznam';
    }

    clearRecordDialogInputs();
    syncRecordDialogGroups(safeType);

    if (existingItem) {
      if (safeType === 'vaccinations') {
        document.getElementById('vr-vac-date').value = existingItem.date || '';
        document.getElementById('vr-vac-next').value = existingItem.nextDate || '';
        document.getElementById('vr-vac-vet').value = existingItem.vetName || '';
        document.getElementById('vr-vac-note').value = existingItem.note || '';
        pickerState.vac.nextManualOverride = true;
        preselectVaccinationInPicker(existingItem.title, existingItem.product, { skipAutoFill: true });
      } else if (safeType === 'dewormings') {
        document.getElementById('vr-dew-date').value = existingItem.date || '';
        document.getElementById('vr-dew-next').value = existingItem.nextDate || '';
        document.getElementById('vr-dew-note').value = existingItem.note || '';
        pickerState.dew.nextManualOverride = true;
        preselectDewormingInPicker(existingItem.product, existingItem.subtype, { skipAutoFill: true });
      } else if (safeType === 'medications') {
        document.getElementById('vr-med-purpose').value = existingItem.purpose || '';
        document.getElementById('vr-med-dosage').value = existingItem.dosage || '';
        document.getElementById('vr-med-start').value = existingItem.startDate || '';
        document.getElementById('vr-med-end').value = existingItem.endDate || '';
        document.getElementById('vr-med-active').checked = Boolean(existingItem.active);
        document.getElementById('vr-med-note').value = existingItem.note || '';
        preselectMedicationInPicker(existingItem.name);
      } else if (safeType === 'vetVisits') {
        document.getElementById('vr-vis-title').value = existingItem.title || '';
        document.getElementById('vr-vis-date').value = existingItem.date || '';
        document.getElementById('vr-vis-vet').value = existingItem.vetName || '';
        document.getElementById('vr-vis-weight').value = existingItem.weightKg != null ? String(existingItem.weightKg) : '';
        document.getElementById('vr-vis-sync-weight').checked = false;
        document.getElementById('vr-vis-followup').value = existingItem.followUpDate || '';
        document.getElementById('vr-vis-note').value = existingItem.note || '';
      }
    }

    const dlg = document.getElementById('dialog-vet-record');
    dlg.returnValue = '';
    dlg.showModal();
  }

  function openFollowUpRecordDialog(deadline) {
    const profile = getActiveProfile();
    const list = profile.records?.[deadline.recordType] || [];
    const orig = list.find(r => r.id === deadline.recordId);
    openRecordDialog(deadline.recordType, null, { type: deadline.recordType, id: deadline.recordId });

    // Předvyplnit název / přípravek z původního záznamu + automaticky vypočítat příští termín
    if (orig) {
      if (deadline.recordType === 'vaccinations') {
        document.getElementById('vr-vac-vet').value = orig.vetName || document.getElementById('vr-vac-vet').value;
        preselectVaccinationInPicker(orig.title, orig.product, { skipAutoFill: false });
        document.getElementById('vr-vac-batch').value = '';
      } else if (deadline.recordType === 'dewormings') {
        preselectDewormingInPicker(orig.product, orig.subtype, { skipAutoFill: false });
      } else if (deadline.recordType === 'vetVisits') {
        document.getElementById('vr-vis-title').value = orig.title || '';
        document.getElementById('vr-vis-vet').value = orig.vetName || document.getElementById('vr-vis-vet').value;
      }
    }
  }

  async function handleSaveRecord(e) {
    e.preventDefault();
    const type = document.getElementById('vr-type').value;
    if (!RECORD_TYPES.includes(type)) return;

    const current = getActiveProfile();
    const updatedRecords = {
      vaccinations: [...(current.records?.vaccinations || [])],
      dewormings: [...(current.records?.dewormings || [])],
      medications: [...(current.records?.medications || [])],
      vetVisits: [...(current.records?.vetVisits || [])]
    };

    const existingId = state.editingRecord?.id || null;
    let newRec = null;
    let weightToSync = null;

    if (type === 'vaccinations') {
      const vacTitle = document.getElementById('vr-vac-title').value.trim();
      let vacProduct = document.getElementById('vr-vac-product').value.trim();
      const vacBatch = document.getElementById('vr-vac-batch').value.trim();
      if (!vacTitle) {
        if (document.getElementById('vr-vac-panel')?.hidden) toggleCatalogPanel('vac');
        document.getElementById('vr-vac-trigger')?.focus();
        notifyToast('Vyberte vakcínu z tabulky nebo zvolte vlastní zadání.');
        return;
      }
      if (vacBatch && !vacProduct.toLowerCase().includes(vacBatch.toLowerCase())) {
        vacProduct = vacProduct ? `${vacProduct} (šarže ${vacBatch})` : `šarže ${vacBatch}`;
      }
      newRec = sanitizeVaccination({
        id: existingId || generateId('vac'),
        title: vacTitle,
        product: vacProduct,
        date: document.getElementById('vr-vac-date').value,
        nextDate: document.getElementById('vr-vac-next').value,
        vetName: document.getElementById('vr-vac-vet').value,
        note: document.getElementById('vr-vac-note').value
      });
      if (!newRec) {
        notifyToast('Vyplňte název očkování a datum aplikace.');
        return;
      }
    } else if (type === 'dewormings') {
      const dewProduct = document.getElementById('vr-dew-product').value.trim();
      if (!dewProduct) {
        if (document.getElementById('vr-dew-panel')?.hidden) toggleCatalogPanel('dew');
        document.getElementById('vr-dew-trigger')?.focus();
        notifyToast('Vyberte přípravek z tabulky nebo zvolte vlastní zadání.');
        return;
      }
      newRec = sanitizeDeworming({
        id: existingId || generateId('dew'),
        subtype: document.getElementById('vr-dew-sub-ectoparasites').checked ? 'ectoparasites' : 'deworming',
        product: dewProduct,
        date: document.getElementById('vr-dew-date').value,
        nextDate: document.getElementById('vr-dew-next').value,
        note: document.getElementById('vr-dew-note').value
      });
      if (!newRec) {
        notifyToast('Vyplňte název přípravku a datum podání.');
        return;
      }
    } else if (type === 'medications') {
      const medName = document.getElementById('vr-med-name').value.trim();
      if (!medName) {
        if (document.getElementById('vr-med-panel')?.hidden) toggleCatalogPanel('med');
        document.getElementById('vr-med-trigger')?.focus();
        notifyToast('Vyberte lék z tabulky nebo zvolte vlastní zadání.');
        return;
      }
      newRec = sanitizeMedication({
        id: existingId || generateId('med'),
        name: medName,
        purpose: document.getElementById('vr-med-purpose').value,
        dosage: document.getElementById('vr-med-dosage').value,
        startDate: document.getElementById('vr-med-start').value,
        endDate: document.getElementById('vr-med-end').value,
        active: document.getElementById('vr-med-active').checked,
        note: document.getElementById('vr-med-note').value
      });
      if (!newRec) {
        notifyToast('Vyplňte název léku a datum zahájení.');
        return;
      }
    } else if (type === 'vetVisits') {
      const rawWeight = document.getElementById('vr-vis-weight').value;
      const shouldSyncWeight = document.getElementById('vr-vis-sync-weight').checked;
      newRec = sanitizeVetVisit({
        id: existingId || generateId('vis'),
        title: document.getElementById('vr-vis-title').value,
        date: document.getElementById('vr-vis-date').value,
        vetName: document.getElementById('vr-vis-vet').value,
        weightKg: rawWeight,
        followUpDate: document.getElementById('vr-vis-followup').value,
        note: document.getElementById('vr-vis-note').value
      });
      if (!newRec) {
        notifyToast('Vyplňte důvod návštěvy a datum.');
        return;
      }
      if (shouldSyncWeight && newRec.weightKg !== null) {
        weightToSync = {
          date: newRec.date,
          weight: newRec.weightKg,
          note: `Veterina: ${newRec.title}`
        };
      }
    }

    // Při zápisu následné dávky / kontroly vyčistíme starý upozorňující termín na původním záznamu
    let clearedSourceRec = null;
    if (state.followUpSource && state.followUpSource.type === type) {
      const srcIdx = updatedRecords[type].findIndex(r => r.id === state.followUpSource.id);
      if (srcIdx >= 0) {
        if (type === 'vetVisits') {
          updatedRecords[type][srcIdx] = { ...updatedRecords[type][srcIdx], followUpDate: '' };
        } else {
          updatedRecords[type][srcIdx] = { ...updatedRecords[type][srcIdx], nextDate: '' };
        }
        clearedSourceRec = updatedRecords[type][srcIdx];
      }
    }

    if (existingId) {
      const idx = updatedRecords[type].findIndex(r => r.id === existingId);
      if (idx >= 0) updatedRecords[type][idx] = newRec;
    } else {
      updatedRecords[type].push(newRec);
    }

    if (root.WilliamCloud) {
      try {
        await root.WilliamCloud.ensureSignedIn();
        if (clearedSourceRec) {
          await root.WilliamCloud.upsertVetRecord(current.id, type, clearedSourceRec);
        }
        await root.WilliamCloud.upsertVetRecord(current.id, type, newRec);
      } catch (_) {
        return;
      }
    }

    state.activeRecordType = type;
    state.editingRecord = null;
    state.followUpSource = null;

    const pIdx = state.profiles.findIndex(p => p.id === current.id);
    if (pIdx >= 0) {
      state.profiles[pIdx] = { ...current, records: updatedRecords };
    }
    renderAll();

    let weightSyncMsg = '';
    if (weightToSync && root.WilliamApp?.upsertWeighing) {
      const syncResult = await root.WilliamApp.upsertWeighing(weightToSync.date, weightToSync.weight, weightToSync.note);
      if (syncResult?.ok) {
        weightSyncMsg = ' Váha přidána do Růstu a vážení.';
      } else if (syncResult?.reason) {
        weightSyncMsg = ` (${syncResult.reason})`;
      }
    }

    closeAllCatalogPanels();
    document.getElementById('dialog-vet-record').close();
    notifyToast((existingId ? 'Záznam upraven.' : 'Záznam uložen.') + weightSyncMsg);
  }

  async function toggleMedicationActive(medId) {
    const Engine = getEngine();
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const current = getActiveProfile();
    let updatedMed = null;
    const medications = (current.records?.medications || []).map(m => {
      if (m.id !== medId) return m;
      const nextActive = !m.active;
      updatedMed = {
        ...m,
        active: nextActive,
        endDate: nextActive ? (m.endDate && m.endDate < todayStr ? '' : m.endDate) : (m.endDate || todayStr)
      };
      return updatedMed;
    });
    if (root.WilliamCloud && updatedMed) {
      try {
        await root.WilliamCloud.ensureSignedIn();
        await root.WilliamCloud.upsertVetRecord(current.id, 'medications', updatedMed);
      } catch (_) {
        return;
      }
    }
    const pIdx = state.profiles.findIndex(p => p.id === current.id);
    if (pIdx >= 0) {
      state.profiles[pIdx] = { ...current, records: { ...current.records, medications } };
    }
    renderAll();
    notifyToast('Stav léku aktualizován.');
  }

  function confirmDeleteRecord(type, id, title) {
    openConfirmDialog({
      title: 'Odstranit záznam?',
      message: `Opravdu chcete trvale odstranit záznam „${title}“?`,
      confirmLabel: 'Odstranit',
      isDanger: true,
      onConfirm: async () => {
        const current = getActiveProfile();
        if (root.WilliamCloud) {
          try {
            await root.WilliamCloud.ensureSignedIn();
            await root.WilliamCloud.deleteVetRecord(current.id, id);
          } catch (_) {
            return;
          }
        }
        const filtered = (current.records?.[type] || []).filter(r => r.id !== id);
        const pIdx = state.profiles.findIndex(p => p.id === current.id);
        if (pIdx >= 0) {
          state.profiles[pIdx] = {
            ...current,
            records: { ...current.records, [type]: filtered }
          };
        }
        renderAll();
        notifyToast('Záznam odstraněn.');
      }
    });
  }

  /* ==========================================================================
   * 8. EXPORT A IMPORT KOMPLETNÍ ZÁLOHY (.JSON)
   * ========================================================================== */
  function buildFullBackupPayload() {
    const nutritionData = root.WilliamApp?.getNutritionAndWeighingsBackup?.() || {};
    return {
      format: 'william-app-backup',
      version: BACKUP_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      profiles: getProfiles(),
      activeProfileId: state.activeProfileId,
      appData: nutritionData
    };
  }

  function handleExportBackup() {
    const payload = buildFullBackupPayload();
    const Engine = getEngine();
    const todayStr = Engine ? Engine.getTodayLocalDate() : DEFAULT_BIRTH_DATE;
    const safeDog = slugifyName(getActiveProfile().name.split(' ')[0]);
    triggerDownload(
      `william-vetkarta-zaloha-${safeDog}-${todayStr}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    notifyToast('Kompletní záloha stažena (.json).');
  }

  function validateBackupPayload(parsed) {
    if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'Soubor neobsahuje platná JSON data.' };
    if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return { ok: false, error: 'V záloze chybí seznam profilů.' };
    }
    return { ok: true };
  }

  function handleImportBackupFile(event) {
    const file = event.target?.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const check = validateBackupPayload(parsed);
        if (!check.ok) {
          notifyToast(check.error);
          return;
        }
        const profileNames = parsed.profiles
          .map(p => (p && typeof p.name === 'string' ? p.name.trim() : ''))
          .filter(Boolean)
          .slice(0, 3)
          .join(', ');
        openConfirmDialog({
          title: 'Obnovit zálohu?',
          message: `Tímto nahrajete profily, zdravotní záznamy i historii vážení ze zálohy (${parsed.profiles.length} ${parsed.profiles.length === 1 ? 'profil' : 'profily'}${profileNames ? `: ${profileNames}` : ''}).`,
          confirmLabel: 'Obnovit data',
          isDanger: false,
          onConfirm: async () => {
            const ok = await restoreProfilesData(parsed.profiles, parsed.activeProfileId || '', parsed);
            if (!ok) return;
            if (parsed.appData && root.WilliamApp?.restoreNutritionAndWeighingsBackup) {
              root.WilliamApp.restoreNutritionAndWeighingsBackup(parsed.appData);
            }
            notifyToast('Záloha byla úspěšně obnovena a synchronizována.');
          }
        });
      } catch (_) {
        notifyToast('Soubor zálohy se nepodařilo načíst (neplatný formát JSON).');
      }
    };
    reader.onerror = () => notifyToast('Chyba při čtení souboru.');
    reader.readAsText(file, 'utf-8');
  }

  /* ==========================================================================
   * 9. LIGHT-DISMISS FALLBACK A NAVÁZÁNÍ UDÁLOSTÍ
   * ========================================================================== */
  function setupDialogFallbacks() {
    const allDialogs = document.querySelectorAll('dialog.vet-dialog');
    allDialogs.forEach(dlg => {
      if (dlg.id === 'dialog-vet-record') {
        dlg.addEventListener('cancel', e => {
          const openKey = getOpenCatalogPanelKey();
          if (openKey) {
            e.preventDefault();
            closeCatalogPanel(openKey);
            document.getElementById(PICKER_DOM[openKey].trigger)?.focus();
          }
        });
      }

      dlg.addEventListener('close', () => {
        if (dlg.id === 'dialog-vet-confirm') {
          const val = dlg.returnValue;
          const action = pendingConfirmAction;
          pendingConfirmAction = null;
          dlg.returnValue = '';
          if (val === 'confirm' && action) action();
        } else {
          dlg.returnValue = '';
          if (dlg.id === 'dialog-vet-record') {
            closeAllCatalogPanels();
            state.editingRecord = null;
            state.followUpSource = null;
          }
        }
      });
    });

    // Fallback pro prohlížeče bez nativní podpory <dialog closedby="any"> (např. Safari)
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog').forEach(dialog => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', e => {
          pressedOutside = dialog.getAttribute('closedby') === 'any' && outside(e, dialog);
        });
        dialog.addEventListener('pointerup', e => {
          if (dialog.getAttribute('closedby') === 'any' && pressedOutside && outside(e, dialog)) {
            dialog.close();
          }
          pressedOutside = false;
        });
      });
    }
  }

  function bindCatalogPickerEvents() {
    ['vac', 'dew', 'med'].forEach(key => {
      const cfg = PICKER_DOM[key];
      const triggerEl = document.getElementById(cfg.trigger);
      const searchEl = document.getElementById(cfg.search);
      const panelEl = document.getElementById(cfg.panel);

      triggerEl?.addEventListener('click', () => toggleCatalogPanel(key));

      searchEl?.addEventListener('input', e => {
        renderCatalogTable(key, e.target.value);
      });

      searchEl?.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const firstRow = panelEl?.querySelector('.catalog-item-row');
          firstRow?.focus();
        }
      });

      panelEl?.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeCatalogPanel(key);
          triggerEl?.focus();
        }
      });
    });

    // Přepínání Odčervení <-> Klíšťata a blechy přepne tabulku přípravků
    ['vr-dew-sub-deworming', 'vr-dew-sub-ectoparasites'].forEach(radioId => {
      document.getElementById(radioId)?.addEventListener('change', () => {
        updateDewPickerLabels();
        const noteEl = document.getElementById('vr-dew-note');
        if (noteEl && noteEl.value.trim() === pickerState.dew.lastAutoNote) {
          noteEl.value = '';
        }
        document.getElementById('vr-dew-product').value = '';
        document.getElementById('vr-dew-next').value = '';
        const panelWasOpen = !document.getElementById('vr-dew-panel')?.hidden;
        resetPickerState('dew');
        syncCustomWrapForKey('dew', true);
        if (panelWasOpen) toggleCatalogPanel('dew');
      });
    });

    // Změna data aplikace přepočítá doporučený další termín (pokud ho uživatel ručně nezměnil)
    document.getElementById('vr-vac-date')?.addEventListener('change', () => applyAutoNextDate('vac'));
    document.getElementById('vr-dew-date')?.addEventListener('change', () => applyAutoNextDate('dew'));
    document.getElementById('vr-vac-next')?.addEventListener('input', () => { pickerState.vac.nextManualOverride = true; });
    document.getElementById('vr-dew-next')?.addEventListener('input', () => { pickerState.dew.nextManualOverride = true; });

    // Rychlé intervalové chipy (+3 týdny, +1 rok, +3 měsíce...)
    document.querySelectorAll('[data-date-offset-target]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = getVetCatalog();
        if (!cat?.computeNextIsoDate) return;
        const targetId = btn.getAttribute('data-date-offset-target');
        const baseId = btn.getAttribute('data-date-base');
        const baseVal = document.getElementById(baseId)?.value || getEngine()?.getTodayLocalDate?.() || '';
        const nextDays = parseInt(btn.getAttribute('data-offset-days') || '0', 10) || 0;
        const nextMonths = parseInt(btn.getAttribute('data-offset-months') || '0', 10) || 0;
        const computed = cat.computeNextIsoDate(baseVal, { nextDays, nextMonths });
        const targetEl = document.getElementById(targetId);
        if (targetEl && computed) {
          targetEl.value = computed;
          if (targetId === 'vr-vac-next') pickerState.vac.nextManualOverride = true;
          if (targetId === 'vr-dew-next') pickerState.dew.nextManualOverride = true;
        }
      });
    });

    // Rychlé chipy dávkování u léků
    document.querySelectorAll('[data-dosage-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const dosageEl = document.getElementById('vr-med-dosage');
        if (dosageEl) {
          dosageEl.value = btn.getAttribute('data-dosage-preset') || '';
          dosageEl.focus();
        }
      });
    });
  }

  function bindEvents() {
    document.getElementById('btn-edit-vet-profile')?.addEventListener('click', openProfileDialog);
    document.getElementById('btn-edit-vet-contacts')?.addEventListener('click', openContactsDialog);
    document.getElementById('btn-edit-vet-care')?.addEventListener('click', openCareDialog);
    document.getElementById('btn-add-vet-record')?.addEventListener('click', () => openRecordDialog(state.activeRecordType, null));

    document.getElementById('vet-profile-select')?.addEventListener('change', e => {
      setActiveProfile(e.target.value);
    });

    document.querySelectorAll('.vet-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeRecordType = btn.getAttribute('data-record-type') || 'vaccinations';
        renderRecordsSection();
      });
    });

    document.getElementById('vr-type')?.addEventListener('change', e => {
      syncRecordDialogGroups(e.target.value);
    });

    document.getElementById('form-vet-profile')?.addEventListener('submit', handleSaveProfile);
    document.getElementById('form-vet-contacts')?.addEventListener('submit', handleSaveContacts);
    document.getElementById('form-vet-care')?.addEventListener('submit', handleSaveCare);
    document.getElementById('form-vet-record')?.addEventListener('submit', handleSaveRecord);

    document.getElementById('btn-vp-cancel')?.addEventListener('click', () => document.getElementById('dialog-vet-profile').close());
    document.getElementById('btn-vc-cancel')?.addEventListener('click', () => document.getElementById('dialog-vet-contacts').close());
    document.getElementById('btn-vcare-cancel')?.addEventListener('click', () => document.getElementById('dialog-vet-care').close());
    document.getElementById('btn-vr-cancel')?.addEventListener('click', () => document.getElementById('dialog-vet-record').close());

    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-close-dialog');
        if (targetId) document.getElementById(targetId)?.close();
      });
    });

    document.getElementById('btn-print-vetkarta')?.addEventListener('click', () => {
      renderPrintSheet();
      window.print();
    });
    document.getElementById('btn-export-backup')?.addEventListener('click', handleExportBackup);
    document.getElementById('btn-import-backup')?.addEventListener('click', () => {
      document.getElementById('input-import-backup')?.click();
    });
    document.getElementById('input-import-backup')?.addEventListener('change', handleImportBackupFile);

    bindCatalogPickerEvents();
    setupDialogFallbacks();
  }

  function init() {
    if (initialized) return;
    if (!root.WilliamCloud?.getCurrentUser?.() && state.profiles.length === 0) {
      loadFromStorage();
    }
    bindEvents();
    initialized = true;
    renderAll();
  }

  const WilliamVetKarta = Object.freeze({
    STORAGE_KEY_PROFILES,
    STORAGE_KEY_ACTIVE_ID,
    DEFAULT_PROFILE_ID,
    RECORD_TYPES,
    formatDateCzech,
    pluralizeDaysCzech,
    formatDaysRelativeCzech,
    createDefaultWilliamProfile,
    createBlankProfile,
    sanitizeProfile,
    sanitizeProfilesPayload,
    computeUpcomingDeadlines,
    buildIcsContent,
    validateBackupPayload,
    setCloudProfiles,
    setCloudRecords,
    getProfiles,
    getActiveProfile,
    setActiveProfile,
    saveProfile,
    getBackupData,
    restoreProfilesData,
    renderAll,
    init
  });

  root.WilliamVetKarta = WilliamVetKarta;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WilliamVetKarta;
  }
})(typeof window !== 'undefined' ? window : globalThis);
