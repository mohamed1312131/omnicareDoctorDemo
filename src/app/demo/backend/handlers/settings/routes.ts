import { iso, nowMs, DAY } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { badRequest, conflict, DemoHttpError, DemoReply, notFound, type DemoRequest, type DemoRouter } from '../../core/http';
import { blobToDataUrl } from '../../core/files';
import { COLLECTIONS, type DemoDoctor, type DemoLocation } from '../../seed/model';
import {
  AVATAR_URL, activeCabinets, CERTIFICATIONS, coverageKey, DEFAULT_SECRETARY_PERMISSIONS, type CodesState,
  type CoverageState, type DeviceRow, EDUCATION, EQUIPMENT_CATALOG, equipmentKey, KEY_MOBILE_EQUIPMENT,
  KEY_PREFS, KEY_PROFILE, KEY_SECURITY, KEY_SERVICES, localeCompare, locationsOf, newId, NOTIFICATION_CATEGORIES,
  type PreferenceRow, type ProfileState, PUSH_REQUIRED, SECRETARIES, type SecretaryRow, type SecurityState,
  type ServicesState, stateConflict, type CareCapability, type Acceptance, doctorOf,
} from './store';

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const strList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const MAX_MEDIA = 10;
const MAX_LOCATIONS = 10;

export function registerSettingsRoutes(router: DemoRouter, db: DemoDb): void {
  profileRoutes(router, db);
  qualificationRoutes(router, db);
  locationRoutes(router, db);
  serviceRoutes(router, db);
  notificationRoutes(router, db);
  securityRoutes(router, db);
  secretaryRoutes(router, db);
}

/* ------------------------------------------------------------------------------- profile */

function profileResponse(db: DemoDb) {
  const doctor = doctorOf(db);
  const profile = db.doc<ProfileState>(KEY_PROFILE);
  return {
    userId: doctor.id,
    firstName: doctor.firstName,
    lastName: doctor.lastName,
    displayName: doctor.displayName,
    photoUrl: profile.photoUrl,
    professionalLicenseNumber: doctor.licenseNumber,
    specialty: doctor.specialty,
    governorate: doctor.governorate,
    affiliatedClinicId: null,
    affiliatedClinicName: null,
    alsoIndependent: true,
    verifiedAt: doctor.createdAt,
    mfaMethod: 'TOTP',
    consultationPriceTnd: profile.consultationPriceTnd,
    experienceYears: profile.experienceYears,
    practiceLatitude: 36.8466,
    practiceLongitude: 10.1745,
    practiceCity: doctor.city,
    acceptingNewPatients: profile.acceptingNewPatients,
    subSpecialties: profile.subSpecialties,
    languages: profile.languages,
    areasOfCare: profile.areasOfCare,
    expertise: profile.expertise,
    visitReasons: profile.visitReasons,
    patientAgeGroups: profile.patientAgeGroups,
    consultationTypes: profile.consultationTypes,
    biography: profile.biography,
    updatedAt: profile.updatedAt,
    revision: profile.revision,
  };
}

function profileRoutes(router: DemoRouter, db: DemoDb): void {
  router.get('/me/professional-profile', () => profileResponse(db));

  router.patch('/me/professional-profile', (request) => {
    const body = asRecord(request.body);
    const profile = db.doc<ProfileState>(KEY_PROFILE);
    const next: ProfileState = { ...profile };
    const lists = ['subSpecialties', 'languages', 'areasOfCare', 'expertise', 'visitReasons', 'patientAgeGroups', 'consultationTypes'] as const;
    for (const key of lists) if (key in body) next[key] = strList(body[key]);
    if ('biography' in body) next.biography = str(body['biography']);
    if ('acceptingNewPatients' in body) next.acceptingNewPatients = body['acceptingNewPatients'] === true;
    if ('consultationPriceTnd' in body) {
      const price = num(body['consultationPriceTnd']);
      if (price === null || price < 0) throw badRequest('VALIDATION_FAILED', 'Tarif invalide.');
      next.consultationPriceTnd = price;
    }
    if ('experienceYears' in body) {
      const years = num(body['experienceYears']);
      if (years === null || years < 0) throw badRequest('VALIDATION_FAILED', 'Expérience invalide.');
      next.experienceYears = Math.round(years);
    }
    next.updatedAt = iso(nowMs());
    next.revision = profile.revision + 1;
    db.setDoc(KEY_PROFILE, next);
    const doctor = doctorOf(db);
    const specialty = 'specialty' in body && str(body['specialty']).trim() !== '' ? str(body['specialty']).trim() : doctor.specialty;
    if (specialty !== doctor.specialty || next.consultationPriceTnd !== doctor.consultationPriceTnd) {
      db.setDoc<DemoDoctor>('doctor', { ...doctor, specialty, consultationPriceTnd: next.consultationPriceTnd });
    }
    return profileResponse(db);
  });

  const savePhoto = async (request: DemoRequest) => {
    const file = fileOf(request);
    if (file === null) throw badRequest('INVALID_PROFILE_PHOTO', 'Fichier manquant.');
    const url = await imageToDataUrl(file, 480);
    const profile = db.doc<ProfileState>(KEY_PROFILE);
    db.setDoc(KEY_PROFILE, { ...profile, photoUrl: url, revision: profile.revision + 1, updatedAt: iso(nowMs()) });
    return profileResponse(db);
  };
  router.post('/me/professional-profile/photo', savePhoto);
  router.put('/me/professional-profile/photo', savePhoto);
  router.delete('/me/professional-profile/photo', () => {
    const profile = db.doc<ProfileState>(KEY_PROFILE);
    db.setDoc(KEY_PROFILE, { ...profile, photoUrl: AVATAR_URL, revision: profile.revision + 1 });
    return profileResponse(db);
  });

  router.get('/me/professional-readiness', () => {
    const profile = db.doc<ProfileState>(KEY_PROFILE);
    const services = db.doc<ServicesState>(KEY_SERVICES);
    const cabinets = activeCabinets(db);
    const capabilityEnabled = services.capabilities.includes('CABINET');
    const blocking: string[] = [];
    if (!profile.acceptingNewPatients) blocking.push('NOT_ACCEPTING_NEW_PATIENTS');
    const cabinetBlocking: string[] = [...blocking];
    if (!capabilityEnabled) cabinetBlocking.push('CABINET_CAPABILITY_DISABLED');
    if (cabinets.length === 0) cabinetBlocking.push('NO_ACTIVE_CABINET');
    return {
      publicDirectory: { discoverable: blocking.length === 0, blockingReasons: blocking },
      cabinet: { discoverable: cabinetBlocking.length === 0, blockingReasons: cabinetBlocking, capabilityEnabled, activeCabinetCount: cabinets.length },
      acceptingNewPatients: profile.acceptingNewPatients,
      professionalVerification: { verified: true, verifiedAt: doctorOf(db).createdAt },
      evaluatedAt: iso(nowMs()),
    };
  });
}

/* ---------------------------------------------------------------------- qualifications */

interface QualificationRow { readonly id: string; revision: number; displayOrder: number; createdAt: string; updatedAt: string }

function sortedRows<T extends QualificationRow>(db: DemoDb, collection: string): T[] {
  return db.all<T>(collection).sort((a, b) => a.displayOrder - b.displayOrder || localeCompare(a.id, b.id));
}

function qualificationRoutes(router: DemoRouter, db: DemoDb): void {
  const defs = [
    { path: 'education', collection: EDUCATION, required: ['institution', 'qualification'] as const },
    { path: 'certifications', collection: CERTIFICATIONS, required: ['name'] as const },
  ];
  for (const def of defs) {
    const base = `/me/professional-profile/${def.path}`;
    router.get(base, () => sortedRows(db, def.collection));
    router.post(base, (request) => {
      const body = asRecord(request.body);
      for (const field of def.required) {
        if (str(body[field]).trim() === '') throw badRequest('VALIDATION_FAILED', 'Champ obligatoire manquant.', { fieldErrors: { [field]: 'Obligatoire' } });
      }
      const now = iso(nowMs());
      const row = { ...body, id: newId(), revision: 1, createdAt: now, updatedAt: now, displayOrder: num(body['displayOrder']) ?? 0 };
      return new DemoReply(201, db.put(def.collection, row as QualificationRow));
    });
    router.patch(`${base}/:id`, (request) => {
      const current = db.require<QualificationRow>(def.collection, request.params['id'], 'Entrée introuvable.');
      const body = asRecord(request.body);
      const next: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(body)) {
        if (key === 'expectedRevision') continue;
        // The client sends '' for a cleared optional text field.
        next[key] = value === '' ? null : value;
      }
      for (const field of def.required) if (next[field] === null || next[field] === undefined) next[field] = (current as unknown as Record<string, unknown>)[field];
      next['revision'] = current.revision + 1;
      next['updatedAt'] = iso(nowMs());
      return db.put(def.collection, next as unknown as QualificationRow);
    });
    router.delete(`${base}/:id`, (request) => {
      db.require(def.collection, request.params['id'], 'Entrée introuvable.');
      db.remove(def.collection, request.params['id'] ?? '');
      return undefined;
    });
  }
}

/* ------------------------------------------------------------------------- locations */

function locationResponse(location: DemoLocation) {
  const { consultationPriceTnd: _price, ...wire } = location;
  void _price;
  return { ...wire, gallery: [...location.gallery].sort((a, b) => a.displayOrder - b.displayOrder) };
}

function assertCabinetStillAvailable(db: DemoDb, remainingActive: number): void {
  const services = db.doc<ServicesState>(KEY_SERVICES);
  const needs = services.capabilities.some((c) => c === 'CABINET' || c === 'URGENT_CABINET');
  if (needs && remainingActive === 0) {
    throw new DemoHttpError(409, 'CARE_CAPABILITY_REQUIRES_ACTIVE_CABINET', 'Un cabinet actif est nécessaire tant que la consultation au cabinet est activée.');
  }
}

function locationRoutes(router: DemoRouter, db: DemoDb): void {
  const clearOtherPrimaries = (keepId: string) => {
    for (const other of locationsOf(db)) {
      if (other.id !== keepId && other.primary) {
        db.put(COLLECTIONS.locations, { ...other, primary: false, revision: other.revision + 1, updatedAt: iso(nowMs()) });
      }
    }
  };

  const validate = (body: Record<string, unknown>) => {
    const errors: Record<string, string> = {};
    for (const field of ['name', 'governorate', 'city', 'address']) if (str(body[field]).trim() === '') errors[field] = 'Obligatoire';
    if (Object.keys(errors).length > 0) throw badRequest('VALIDATION_FAILED', 'Informations du cabinet invalides.', { fieldErrors: errors });
    if (body['primary'] === true && body['active'] === false) {
      throw badRequest('VALIDATION_FAILED', 'Le cabinet principal doit être actif.');
    }
  };

  router.get('/me/practice-locations', () => locationsOf(db).map(locationResponse));
  router.get('/me/practice-locations/:id', (request) => locationResponse(db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.')));

  router.post('/me/practice-locations', (request) => {
    const body = asRecord(request.body);
    validate(body);
    if (locationsOf(db).length >= MAX_LOCATIONS) {
      throw new DemoHttpError(409, 'PRACTICE_LOCATION_LIMIT_REACHED', 'Nombre maximal de cabinets atteint.');
    }
    const now = iso(nowMs());
    const first = locationsOf(db).length === 0;
    const location: DemoLocation = {
      id: newId(),
      type: 'CABINET',
      name: str(body['name']).trim(),
      governorate: str(body['governorate']).trim(),
      city: str(body['city']).trim(),
      address: str(body['address']).trim(),
      latitude: num(body['latitude']) ?? 36.8065,
      longitude: num(body['longitude']) ?? 10.1815,
      publicPhone: str(body['publicPhone']).trim() || null,
      wheelchairAccessible: body['wheelchairAccessible'] === true,
      patientInstructions: str(body['patientInstructions']).trim() || null,
      primary: body['primary'] === true || first,
      active: body['active'] !== false,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      gallery: [],
      consultationPriceTnd: db.doc<ProfileState>(KEY_PROFILE).consultationPriceTnd,
    };
    if (location.primary) clearOtherPrimaries(location.id);
    db.put(COLLECTIONS.locations, location);
    return new DemoReply(201, locationResponse(location));
  });

  router.patch('/me/practice-locations/:id', (request) => {
    const current = db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.');
    const body = asRecord(request.body);
    validate({ ...current, ...body });
    const active = 'active' in body ? body['active'] === true : current.active;
    if (!active && current.active) {
      assertCabinetStillAvailable(db, activeCabinets(db).filter((l) => l.id !== current.id).length);
    }
    const primary = 'primary' in body ? body['primary'] === true : current.primary;
    if (!primary && current.primary && locationsOf(db).length > 1 && !locationsOf(db).some((l) => l.id !== current.id && l.primary) && 'primary' in body) {
      // The only primary cabinet cannot be demoted without another one: keep it primary.
    }
    const next: DemoLocation = {
      ...current,
      name: 'name' in body ? str(body['name']).trim() : current.name,
      governorate: 'governorate' in body ? str(body['governorate']).trim() : current.governorate,
      city: 'city' in body ? str(body['city']).trim() : current.city,
      address: 'address' in body ? str(body['address']).trim() : current.address,
      latitude: num(body['latitude']) ?? current.latitude,
      longitude: num(body['longitude']) ?? current.longitude,
      publicPhone: 'publicPhone' in body ? str(body['publicPhone']).trim() || null : current.publicPhone,
      wheelchairAccessible: 'wheelchairAccessible' in body ? body['wheelchairAccessible'] === true : current.wheelchairAccessible,
      patientInstructions: 'patientInstructions' in body ? str(body['patientInstructions']).trim() || null : current.patientInstructions,
      active,
      primary: primary || (current.primary && !locationsOf(db).some((l) => l.id !== current.id && l.primary)),
      revision: current.revision + 1,
      updatedAt: iso(nowMs()),
    };
    if (next.primary) clearOtherPrimaries(next.id);
    db.put(COLLECTIONS.locations, next);
    return locationResponse(next);
  });

  router.delete('/me/practice-locations/:id', (request) => {
    const current = db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.');
    if (current.active) assertCabinetStillAvailable(db, activeCabinets(db).filter((l) => l.id !== current.id).length);
    db.remove(COLLECTIONS.locations, current.id);
    if (current.primary) {
      const heir = locationsOf(db).find((l) => l.active) ?? locationsOf(db)[0];
      if (heir !== undefined) db.put(COLLECTIONS.locations, { ...heir, primary: true, revision: heir.revision + 1 });
    }
    // Secretaries lose access to a removed cabinet.
    for (const row of db.all<SecretaryRow>(SECRETARIES)) {
      if (row.practiceLocationIds.includes(current.id)) {
        db.put(SECRETARIES, { ...row, practiceLocationIds: row.practiceLocationIds.filter((id) => id !== current.id) });
      }
    }
    return undefined;
  });

  router.post('/me/practice-locations/:id/media', async (request) => {
    const current = db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.');
    const file = fileOf(request);
    if (file === null || file.size === 0) throw badRequest('INVALID_PRACTICE_MEDIA', 'Fichier image manquant.');
    if (!['image/jpeg', 'image/png'].includes(file.type)) throw badRequest('INVALID_PRACTICE_MEDIA', 'Seuls les formats JPEG et PNG sont acceptés.');
    if (file.size > 8 * 1024 * 1024) throw badRequest('INVALID_PRACTICE_MEDIA', 'La photo dépasse 8 Mo.');
    if (current.gallery.length >= MAX_MEDIA) throw new DemoHttpError(409, 'PRACTICE_MEDIA_LIMIT_REACHED', 'Nombre maximal de photos atteint.');
    const url = await imageToDataUrl(file, 960);
    const media = {
      id: newId(),
      url,
      displayOrder: num(request.query.get('displayOrder')) ?? current.gallery.length,
      createdAt: iso(nowMs()),
    };
    const fresh = db.require<DemoLocation>(COLLECTIONS.locations, current.id);
    db.put(COLLECTIONS.locations, { ...fresh, gallery: [...fresh.gallery, media] });
    return new DemoReply(201, media);
  });

  router.delete('/me/practice-locations/:id/media/:mediaId', (request) => {
    const current = db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.');
    if (!current.gallery.some((m) => m.id === request.params['mediaId'])) {
      throw new DemoHttpError(404, 'PRACTICE_MEDIA_NOT_FOUND', 'Photo introuvable.');
    }
    db.put(COLLECTIONS.locations, { ...current, gallery: current.gallery.filter((m) => m.id !== request.params['mediaId']) });
    return undefined;
  });
}

function fileOf(request: DemoRequest): File | Blob | null {
  const body = request.rawBody;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const file = body.get('file');
    return file instanceof Blob ? file : null;
  }
  return body instanceof Blob ? body : null;
}

/** Downscales a photo so the doctor's saved changes stay small in localStorage. */
async function imageToDataUrl(file: Blob, maxSide: number): Promise<string> {
  const original = await blobToDataUrl(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('image'));
      element.src = original;
    });
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (context === null) return original;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return original;
  }
}

/* -------------------------------------------------------------------------- services */

type Mode = { capabilityEnabled: boolean; configurationReady: boolean; runtimeAvailabilityIntent: boolean; effectiveCurrentEligibility: boolean; blockingReasons: string[] };

function urgentConfigResponse(services: ServicesState) {
  return {
    revision: services.revision,
    home: {
      consultationFeeTnd: services.homeFeeTnd,
      feeConfigured: services.homeFeeTnd !== null,
      maxTravelKm: services.maxHomeTravelKm,
      maxTravelDistanceConfigured: services.maxHomeTravelKm !== null,
    },
    cabinet: { consultationFeeTnd: services.cabinetFeeTnd, feeConfigured: services.cabinetFeeTnd !== null },
  };
}

function readinessResponse(db: DemoDb) {
  const services = db.doc<ServicesState>(KEY_SERVICES);
  const hasCabinet = activeCabinets(db).length > 0;
  const mode = (kind: 'home' | 'cabinet'): Mode => {
    const enabled = services.capabilities.includes(kind === 'home' ? 'URGENT_HOME' : 'URGENT_CABINET');
    const reasons: string[] = [];
    if (!enabled) reasons.push('CAPABILITY_DISABLED');
    if (kind === 'home') {
      if (services.homeFeeTnd === null) reasons.push('HOME_FEE_NOT_CONFIGURED');
      if (services.maxHomeTravelKm === null) reasons.push('HOME_TRAVEL_DISTANCE_NOT_CONFIGURED');
    } else {
      if (services.cabinetFeeTnd === null) reasons.push('CABINET_FEE_NOT_CONFIGURED');
      if (!hasCabinet) reasons.push('NO_ACTIVE_CABINET');
    }
    const ready = reasons.length === 0;
    return { capabilityEnabled: enabled, configurationReady: ready, runtimeAvailabilityIntent: ready, effectiveCurrentEligibility: ready, blockingReasons: reasons };
  };
  return {
    revision: services.revision,
    professionalEligible: true,
    home: mode('home'),
    cabinet: mode('cabinet'),
    completeLiveMatchingEligibilityEvaluated: true,
    evaluatedAt: iso(nowMs()),
  };
}

const definition = (code: string) => {
  const found = EQUIPMENT_CATALOG.find((item) => item.code === code);
  if (found === undefined) throw new DemoHttpError(404, 'EQUIPMENT_NOT_FOUND', 'Équipement inconnu.');
  return { ...found };
};
const equipmentList = (codes: readonly string[]) => codes.map(definition);

const equipmentState = (db: DemoDb, locationId: string) =>
  db.doc<CodesState>(equipmentKey(locationId), () => ({ revision: 0, codes: [] }));
const coverageState = (db: DemoDb, locationId: string) =>
  db.doc<CoverageState>(coverageKey(locationId), () => ({ revision: 0, selfPay: 'NOT_DECLARED', cnam: 'NOT_DECLARED', privateInsurance: 'NOT_DECLARED' }));

const claim = (acceptance: Acceptance) => ({
  acceptance,
  provenance: acceptance === 'NOT_DECLARED' ? null : ('DECLARED' as const),
  verified: false,
});

function serviceRoutes(router: DemoRouter, db: DemoDb): void {
  const capabilityResponse = () => {
    const services = db.doc<ServicesState>(KEY_SERVICES);
    return { revision: services.revision, capabilities: services.capabilities };
  };
  router.get('/me/care-capabilities', capabilityResponse);
  router.put('/me/care-capabilities', (request) => {
    const body = asRecord(request.body);
    const allowed: CareCapability[] = ['CABINET', 'HOME_VISIT', 'URGENT_HOME', 'URGENT_CABINET'];
    const capabilities = [...new Set(strList(body['capabilities']))].filter((c): c is CareCapability => (allowed as string[]).includes(c));
    if ((capabilities.includes('CABINET') || capabilities.includes('URGENT_CABINET')) && activeCabinets(db).length === 0) {
      throw new DemoHttpError(409, 'CARE_CAPABILITY_REQUIRES_ACTIVE_CABINET', 'Un cabinet actif est nécessaire pour cette activité.');
    }
    const services = db.doc<ServicesState>(KEY_SERVICES);
    db.setDoc(KEY_SERVICES, { ...services, capabilities, revision: services.revision + 1 });
    return capabilityResponse();
  });

  router.get('/me/care-capabilities/urgent-configuration', () => urgentConfigResponse(db.doc<ServicesState>(KEY_SERVICES)));
  router.put('/me/care-capabilities/urgent-configuration', (request) => {
    const body = asRecord(request.body);
    const fee = (key: string): number | null => {
      const value = num(body[key]);
      if (value !== null && value < 0) throw badRequest('INVALID_URGENT_FEE', 'Tarif invalide.');
      return value;
    };
    const homeFee = fee('homeFeeTnd');
    const cabinetFee = fee('cabinetFeeTnd');
    const distance = num(body['maxHomeTravelKm']);
    if (distance !== null && distance <= 0) throw badRequest('INVALID_HOME_TRAVEL_DISTANCE', 'Distance invalide.');
    const services = db.doc<ServicesState>(KEY_SERVICES);
    const next: ServicesState = { ...services, homeFeeTnd: homeFee, cabinetFeeTnd: cabinetFee, maxHomeTravelKm: distance, revision: services.revision + 1 };
    db.setDoc(KEY_SERVICES, next);
    return urgentConfigResponse(next);
  });
  router.get('/me/care-capabilities/urgent-configuration/readiness', () => readinessResponse(db));

  router.get('/me/equipment', () => {
    const mobile = db.doc<CodesState>(KEY_MOBILE_EQUIPMENT);
    return {
      catalog: EQUIPMENT_CATALOG.map((item) => ({ ...item })),
      mobile: { revision: mobile.revision, equipment: equipmentList(mobile.codes) },
    };
  });
  router.put('/me/equipment/mobile', (request) => {
    const codes = [...new Set(strList(asRecord(request.body)['equipmentCodes']))];
    for (const code of codes) {
      if (!definition(code).portable) throw new DemoHttpError(422, 'EQUIPMENT_NOT_PORTABLE', 'Cet équipement n’est pas portable.');
    }
    const mobile = db.doc<CodesState>(KEY_MOBILE_EQUIPMENT);
    const next = { revision: mobile.revision + 1, codes };
    db.setDoc(KEY_MOBILE_EQUIPMENT, next);
    return { revision: next.revision, equipment: equipmentList(codes) };
  });

  const requireLocation = (request: DemoRequest) =>
    db.require<DemoLocation>(COLLECTIONS.locations, request.params['id'], 'Cabinet introuvable.');

  router.get('/me/practice-locations/:id/equipment', (request) => {
    const location = requireLocation(request);
    const state = equipmentState(db, location.id);
    return { practiceLocationId: location.id, revision: state.revision, equipment: equipmentList(state.codes) };
  });
  router.put('/me/practice-locations/:id/equipment', (request) => {
    const location = requireLocation(request);
    const codes = [...new Set(strList(asRecord(request.body)['equipmentCodes']))];
    equipmentList(codes);
    const state = equipmentState(db, location.id);
    db.setDoc(equipmentKey(location.id), { revision: state.revision + 1, codes });
    return { practiceLocationId: location.id, revision: state.revision + 1, equipment: equipmentList(codes) };
  });

  const coverageResponse = (locationId: string) => {
    const state = coverageState(db, locationId);
    return {
      practiceLocationId: locationId,
      revision: state.revision,
      selfPay: claim(state.selfPay),
      cnam: claim(state.cnam),
      privateInsurance: claim(state.privateInsurance),
      specificPrivateInsurerDetailsAvailable: false,
    };
  };
  router.get('/me/practice-locations/:id/coverage', (request) => coverageResponse(requireLocation(request).id));
  router.put('/me/practice-locations/:id/coverage', (request) => {
    const location = requireLocation(request);
    const body = asRecord(request.body);
    const pick = (key: string, fallback: Acceptance): Acceptance => {
      const value = str(body[key]);
      return value === 'ACCEPTED' || value === 'NOT_ACCEPTED' || value === 'NOT_DECLARED' ? value : fallback;
    };
    const state = coverageState(db, location.id);
    db.setDoc(coverageKey(location.id), {
      revision: state.revision + 1,
      selfPay: pick('selfPayAcceptance', state.selfPay),
      cnam: pick('cnamAcceptance', state.cnam),
      privateInsurance: pick('privateInsuranceAcceptance', state.privateInsurance),
    } satisfies CoverageState);
    return coverageResponse(location.id);
  });
}

/* ------------------------------------------------------------------ notifications */

function notificationRoutes(router: DemoRouter, db: DemoDb): void {
  router.get('/notifications/preferences', () => db.doc<PreferenceRow[]>(KEY_PREFS));
  router.put('/notifications/preferences/:category', (request) => {
    const category = request.params['category'] ?? '';
    const rows = db.doc<PreferenceRow[]>(KEY_PREFS);
    if (!(NOTIFICATION_CATEGORIES as readonly string[]).includes(category)) {
      throw badRequest('NOTIFICATION_CATEGORY_UNKNOWN', 'Catégorie de notification inconnue.');
    }
    const body = asRecord(request.body);
    const pushEnabled = body['pushEnabled'] === true;
    if (!pushEnabled && PUSH_REQUIRED.has(category)) {
      throw new DemoHttpError(422, 'NOTIFICATION_PREFERENCE_LOCKED', 'Les notifications push de cette catégorie ne peuvent pas être désactivées.');
    }
    const dndEnabled = body['dndEnabled'] === true;
    const timePattern = /^\d{2}:\d{2}(:\d{2})?$/;
    const start = str(body['dndStart']);
    const end = str(body['dndEnd']);
    if (dndEnabled && (!timePattern.test(start) || !timePattern.test(end))) {
      throw badRequest('VALIDATION_FAILED', 'Plage « Ne pas déranger » invalide.', { fieldErrors: { dndStart: 'Obligatoire', dndEnd: 'Obligatoire' } });
    }
    const pad = (value: string) => (value.length === 5 ? `${value}:00` : value);
    const row: PreferenceRow = {
      category,
      pushEnabled,
      smsEnabled: body['smsEnabled'] === true,
      dndEnabled,
      dndStart: dndEnabled ? pad(start) : null,
      dndEnd: dndEnabled ? pad(end) : null,
    };
    db.setDoc(KEY_PREFS, rows.map((existing) => (existing.category === category ? row : existing)));
    return row;
  });
}

/* ----------------------------------------------------------------------- security */

function securityRoutes(router: DemoRouter, db: DemoDb): void {
  router.get('/me/account-security', () => {
    const security = db.doc<SecurityState>(KEY_SECURITY);
    return {
      accountType: 'DOCTOR',
      email: security.email,
      emailVerified: true,
      phone: security.phone,
      phoneVerified: true,
      hasPassword: true,
      mustChangePassword: false,
      mfaMethod: 'TOTP',
    };
  });
  router.get('/auth/devices', () =>
    db.doc<SecurityState>(KEY_SECURITY).devices
      .filter((device) => device.revokedAt === null)
      .map((device) => ({ ...device })),
  );
  router.post('/auth/password/change', (request) => {
    const body = asRecord(request.body);
    const current = str(body['currentPassword']);
    const next = str(body['newPassword']);
    if (current === '') throw badRequest('VALIDATION_FAILED', 'Saisissez votre mot de passe actuel.');
    if (next.length < 12) throw badRequest('VALIDATION_FAILED', 'Le nouveau mot de passe doit contenir au moins 12 caractères.');
    if (next === current) throw badRequest('VALIDATION_FAILED', 'Le nouveau mot de passe doit être différent de l’actuel.');
    const security = db.doc<SecurityState>(KEY_SECURITY);
    db.setDoc(KEY_SECURITY, { ...security, passwordChangedAt: iso(nowMs()) });
    return undefined;
  });
  router.post('/auth/devices/:deviceId/logout', (request) => {
    const security = db.doc<SecurityState>(KEY_SECURITY);
    const device = security.devices.find((d) => d.deviceId === request.params['deviceId']);
    if (device === undefined) throw notFound('Appareil introuvable.');
    if (device.current) throw conflict('DEVICE_CURRENT', 'Impossible de déconnecter l’appareil actuel.');
    db.setDoc(KEY_SECURITY, {
      ...security,
      devices: security.devices.map((d) => (d === device ? { ...d, revokedAt: iso(nowMs()), activeSessionCount: 0 } : d)),
    });
    return undefined;
  });
  // The demo never ends the visitor's session: other devices are revoked, this one stays open.
  router.post('/auth/logout-all', () => {
    const security = db.doc<SecurityState>(KEY_SECURITY);
    const now = iso(nowMs());
    db.setDoc(KEY_SECURITY, {
      ...security,
      devices: security.devices.map((d): DeviceRow => (d.current || d.revokedAt !== null ? d : { ...d, revokedAt: now, activeSessionCount: 0 })),
    });
    return undefined;
  });
}

/* ----------------------------------------------------------------------- secretaries */

const PERMISSIONS = [
  'VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT', 'VIEW_PATIENT_CONTACT',
  'MANAGE_CHECK_IN', 'CREATE_PATIENT', 'MANAGE_BOOKING_REQUESTS', 'MANAGE_SCHEDULE', 'MANAGE_WAITING_ROOM_SETTINGS', 'VIEW_PRICES',
];

function secretaryRoutes(router: DemoRouter, db: DemoDb): void {
  const wire = (row: SecretaryRow) => {
    const now = nowMs();
    const expires = row.invitationExpiresAt === null ? null : Date.parse(row.invitationExpiresAt);
    const locations = locationsOf(db);
    return {
      membershipId: row.membershipId,
      version: row.version,
      email: row.email,
      firstName: row.firstName,
      lastName: row.lastName,
      status: row.status,
      permissions: row.permissions,
      allPracticeLocations: row.allPracticeLocations,
      practiceLocations: row.allPracticeLocations
        ? []
        : locations.filter((l) => row.practiceLocationIds.includes(l.id)).map((l) => ({ id: l.id, name: l.name })),
      invitedAt: row.invitedAt,
      invitationExpiresAt: row.invitationExpiresAt,
      invitationExpired: row.status === 'INVITED' && expires !== null && expires < now,
      activatedAt: row.activatedAt,
      suspendedAt: row.suspendedAt,
      endedAt: row.endedAt,
    };
  };
  const find = (request: DemoRequest) => db.require<SecretaryRow>(SECRETARIES, request.params['id'], 'Membre introuvable.');
  const rank = { ACTIVE: 0, INVITED: 1, SUSPENDED: 2, ENDED: 3 } as const;
  const checkVersion = (row: SecretaryRow, version: unknown) => {
    if (typeof version === 'number' && version !== row.version) {
      throw new DemoHttpError(409, 'SECRETARY_VERSION_CONFLICT', 'Ce membre a été modifié. Actualisez la page.');
    }
  };
  const checkPermissions = (permissions: string[]) => {
    const unique = [...new Set(permissions)].filter((p) => PERMISSIONS.includes(p));
    if (unique.length === 0 || !unique.includes('VIEW_AGENDA')) throw badRequest('VALIDATION_FAILED', 'L’accès à l’agenda est requis.');
    if (unique.includes('MANAGE_WAITING_ROOM_SETTINGS') && !unique.includes('MANAGE_CHECK_IN')) {
      throw badRequest('VALIDATION_FAILED', 'La salle d’attente nécessite la gestion des arrivées.');
    }
    return unique;
  };
  const locationIds = (body: Record<string, unknown>) =>
    strList(body['practiceLocationIds']).filter((id) => db.find<DemoLocation>(COLLECTIONS.locations, id) !== undefined);
  const touch = (row: SecretaryRow, change: Partial<SecretaryRow>) => db.put(SECRETARIES, { ...row, ...change, version: row.version + 1 });
  const state = (row: SecretaryRow, from: SecretaryRow['status'][], code = 'SECRETARY_STATE_CONFLICT') => {
    if (!from.includes(row.status)) throw new DemoHttpError(409, code, 'Cette action n’est pas possible dans l’état actuel.');
  };

  router.get('/me/secretaries', () =>
    db.all<SecretaryRow>(SECRETARIES)
      .sort((a, b) => rank[a.status] - rank[b.status] || Date.parse(b.invitedAt) - Date.parse(a.invitedAt))
      .map(wire),
  );
  router.get('/me/secretaries/:id', (request) => wire(find(request)));

  router.post('/me/secretaries/invitations', (request) => {
    const body = asRecord(request.body);
    const email = str(body['email']).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('VALIDATION_FAILED', 'Adresse e-mail invalide.', { fieldErrors: { email: 'Invalide' } });
    if (db.all<SecretaryRow>(SECRETARIES).some((row) => row.email === email && row.status !== 'ENDED')) {
      throw new DemoHttpError(409, 'SECRETARY_EMAIL_ALREADY_REGISTERED', 'Cette adresse e-mail est déjà associée à votre équipe.');
    }
    const all = body['allPracticeLocations'] === true;
    const ids = locationIds(body);
    if (!all && ids.length === 0) throw badRequest('VALIDATION_FAILED', 'Choisissez au moins un cabinet.');
    const now = nowMs();
    const id = newId();
    const row: SecretaryRow = {
      id,
      membershipId: id,
      version: 1,
      email,
      firstName: str(body['firstName']).trim() || null,
      lastName: str(body['lastName']).trim() || null,
      status: 'INVITED',
      permissions: checkPermissions(strList(body['permissions']).length > 0 ? strList(body['permissions']) : DEFAULT_SECRETARY_PERMISSIONS),
      allPracticeLocations: all,
      practiceLocationIds: all ? [] : ids,
      invitedAt: iso(now),
      invitationExpiresAt: iso(now + 7 * DAY),
      activatedAt: null,
      suspendedAt: null,
      endedAt: null,
    };
    db.put(SECRETARIES, row);
    return new DemoReply(201, wire(row));
  });

  router.patch('/me/secretaries/:id/permissions', (request) => {
    const row = find(request);
    const body = asRecord(request.body);
    checkVersion(row, body['version']);
    state(row, ['INVITED', 'ACTIVE', 'SUSPENDED']);
    return wire(touch(row, { permissions: checkPermissions(strList(body['permissions'])) }));
  });
  router.patch('/me/secretaries/:id/practice-locations', (request) => {
    const row = find(request);
    const body = asRecord(request.body);
    checkVersion(row, body['version']);
    state(row, ['INVITED', 'ACTIVE', 'SUSPENDED']);
    const all = body['allPracticeLocations'] === true;
    const ids = locationIds(body);
    if (!all && ids.length === 0) throw badRequest('VALIDATION_FAILED', 'Choisissez au moins un cabinet.');
    return wire(touch(row, { allPracticeLocations: all, practiceLocationIds: all ? [] : ids }));
  });
  router.post('/me/secretaries/:id/invitation/resend', (request) => {
    const row = find(request);
    state(row, ['INVITED']);
    const now = nowMs();
    return wire(touch(row, { invitedAt: iso(now), invitationExpiresAt: iso(now + 7 * DAY) }));
  });
  router.post('/me/secretaries/:id/suspension', (request) => {
    const row = find(request);
    state(row, ['ACTIVE']);
    return wire(touch(row, { status: 'SUSPENDED', suspendedAt: iso(nowMs()) }));
  });
  router.post('/me/secretaries/:id/reactivation', (request) => {
    const row = find(request);
    state(row, ['SUSPENDED']);
    return wire(touch(row, { status: 'ACTIVE', suspendedAt: null }));
  });
  router.post('/me/secretaries/:id/end', (request) => {
    const row = find(request);
    state(row, ['INVITED', 'ACTIVE', 'SUSPENDED']);
    return wire(touch(row, { status: 'ENDED', endedAt: iso(nowMs()) }));
  });
}
