import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { RealtimeService } from '../../../core/realtime/realtime.service';

import { normalizeHttpError } from '../../../core/http/app-http-error';
import { ActiveConsultationApiService } from '../active-consultation-api.service';
import { canReadMedicalContext, isExternalOwner, type AccessRequestState, type ActiveConsultation } from '../active-consultation.models';
import { AppointmentApiService } from '../appointment-api.service';
import { ArtifactApiService } from '../artifact-api.service';
import type { ArtifactResponse } from '../artifact.models';
import { ClinicalOrderApiService } from '../clinical-order-api.service';
import { isLabOrderV2, type ClinicalOrder, type ClinicalOrderDefinition } from '../clinical-order.models';
import { ClinicalRecordApiService } from '../clinical-record-api.service';
import { EMPTY_CLINICAL_RECORD, type ClinicalRecordPayload } from '../clinical-record.models';
import type { EssentialInformation } from '../medical-record.models';
import { MedicalRecordStore } from '../medical-record.store';
import { PrescriptionApiService } from '../prescription-api.service';
import type { MedicationDecision, PrescriptionResponse } from '../prescription.models';
import type { LabSearchHit } from '../lab-catalog/lab-catalog-search';
import { LabCatalogStore } from '../lab-catalog/lab-catalog.store';
import type { RxTemplateJson, SigJson } from '../medication-catalog/medication-catalog.models';
import { MedicationCatalogStore } from '../medication-catalog/medication-catalog.store';
import { AutosaveQueue, type AutosaveState } from './model/autosave-queue';
import { consultationErrorMessage, fieldMessage, mapServerFieldErrors } from './model/consultation-errors';
import {
  EMPTY_CERTIFICATE,
  EMPTY_NOTE_FORM,
  certificatePayload,
  isBlankLine,
  isEmptyNote,
  MESSAGES,
  medicationLinesFromContent,
  medicationPath,
  medicationRefKey,
  newMedicationLine,
  noteFormFromPayload,
  notePayload,
  prescriptionPayload,
  prescriptionPayloadV4,
  summaryFormFromUpdate,
  todayInTunis,
  validateCertificate,
  validateNoteForSave,
  validateOrder,
  validatePrescription,
  type CertificateForm,
  type CertificateType,
  type FieldErrors,
  type MedicalSummaryForm,
  type KnownMedicationRef,
  type MedicationLineForm,
  type NoteForm,
  type OrderRowForm,
} from './model/consultation-form';
import { CONSULTATION_RULES, type OrderCategory } from './model/consultation-rules';
import { retryWhileContextPending } from './model/context-pending-retry';
import {
  draftFromSig,
  newPrescribedLine,
  resolveTemplateLine,
  targetRefKey,
  type MedicationTarget,
  type PosologyDraft,
} from './model/medication-line';
import {
  EMPTY_LAB_ORDER,
  LAB_MESSAGES,
  addCodedItem,
  addFreeItem,
  hasLabData,
  labFormFromDefinition,
  labItemIds,
  labOrderRequest,
  matchServerItemIds,
  rebaseLabForm,
  removeLabItem,
  type AddLabItemOutcome,
  type LabOrderForm,
} from './model/lab-order';

export interface OrderRow {
  readonly key: string;
  readonly server: ClinicalOrder | null;
  readonly form: OrderRowForm;
}

export interface CertificateRow {
  readonly server: ArtifactResponse | null;
  readonly form: CertificateForm;
}

export type SaveIndicator =
  | { readonly kind: 'saving'; readonly label: string }
  | { readonly kind: 'saved'; readonly label: string }
  | { readonly kind: 'retrying'; readonly label: string }
  | { readonly kind: 'offline'; readonly label: string }
  | { readonly kind: 'attention'; readonly label: string };

type LoadState = 'loading' | 'ready' | 'error';

/** G-10: result of adding a medicine to a v4 ordonnance. */
export type AddMedicationOutcome = 'added' | 'duplicate' | 'full' | 'locked';

/** G-10: what « Mes ordonnances types » did. */
export interface TemplateApplyResult {
  readonly added: number;
  readonly withdrawn: number;
  readonly duplicates: number;
  readonly full: boolean;
}

const CERTIFICATE_TYPES: readonly CertificateType[] = ['SICK_LEAVE_CERTIFICATE', 'MEDICAL_CERTIFICATE'];

/**
 * The consultation page's state: one draft per resource, held in memory only, each with its own
 * autosave queue (note, prescription, each order, each document). Provided by the page.
 */
@Injectable()
export class ConsultationSessionStore {
  private readonly consultations = inject(ActiveConsultationApiService);
  private readonly appointments = inject(AppointmentApiService);
  private readonly clinicalApi = inject(ClinicalRecordApiService);
  private readonly prescriptionApi = inject(PrescriptionApiService);
  private readonly orderApi = inject(ClinicalOrderApiService);
  private readonly artifactApi = inject(ArtifactApiService);
  readonly medicalRecord = inject(MedicalRecordStore);
  readonly rules = inject(CONSULTATION_RULES);
  private readonly realtime = inject(RealtimeService);
  /** G-6: the lab catalogue on this device (search, « Mes analyses fréquentes »). */
  readonly labCatalog = inject(LabCatalogStore);
  /** G-10: the medication list on this device (search, frequent medicines, usual posologies, templates). */
  readonly medicationCatalog = inject(MedicationCatalogStore);

  private consultationIdValue: string | null = null;
  private noteBase: ClinicalRecordPayload = EMPTY_CLINICAL_RECORD;
  private noteVersionValue = 0;
  private summaryTouched = false;
  private nextRowKey = 0;
  private readonly orderQueues = new Map<string, AutosaveQueue<OrderRowForm>>();
  private readonly certificateQueues = new Map<CertificateType, AutosaveQueue<CertificateForm>>();
  private generation = 0;
  private tick: ReturnType<typeof setInterval> | null = null;

  // --- Consultation ---------------------------------------------------------------------------
  readonly consultation = signal<ActiveConsultation | null>(null);
  readonly consultationError = signal<string | null>(null);
  readonly appointmentStartAt = signal<string | null>(null);
  readonly externalOwner = computed(() => isExternalOwner(this.consultation()));
  readonly canReadContext = computed(() => canReadMedicalContext(this.consultation()));
  /** G-1 D2: the patient revoked the access during this consultation, or it expired. */
  readonly accessRevoked = signal(false);

  // --- Clinical resources ---------------------------------------------------------------------
  readonly loadState = signal<LoadState>('loading');
  readonly note = signal<NoteForm>(EMPTY_NOTE_FORM);
  readonly summaryBaseline = signal<MedicalSummaryForm | null>(null);
  readonly lines = signal<readonly MedicationLineForm[]>([]);
  readonly prescription = signal<PrescriptionResponse | null>(null);
  readonly orders = signal<readonly OrderRow[]>([]);
  readonly ordersRequested = signal(false);
  readonly certificates = signal<Readonly<Record<CertificateType, CertificateRow | null>>>({
    SICK_LEAVE_CERTIFICATE: null,
    MEDICAL_CERTIFICATE: null,
  });
  /** G-6: « La liste des analyses a été mise à jour. Vérifiez votre demande. » after a 409 CATALOG_CHANGED. */
  readonly labNotice = signal<string | null>(null);
  /** G-10: « La liste des médicaments a été mise à jour. Vérifiez l’ordonnance. » after a 409 CATALOG_CHANGED. */
  readonly medicationNotice = signal<string | null>(null);
  /** G-10: per-line errors returned by the prescription finalize (422 MEDICATION_WITHDRAWN). */
  private readonly prescriptionFinalizeErrors = signal<FieldErrors>({});
  /** G-6: per-chip errors returned by an order finalize (422), keyed by row. */
  private readonly orderFinalizeErrors = signal<Readonly<Record<string, FieldErrors>>>({});
  /** Error of a discard or another explicit action, already in French. */
  readonly actionError = signal<string | null>(null);

  // --- Autosave -------------------------------------------------------------------------------
  readonly noteQueue: AutosaveQueue<NoteForm>;
  readonly prescriptionQueue: AutosaveQueue<readonly MedicationLineForm[]>;
  private readonly queueList = signal<readonly AutosaveQueue<unknown>[]>([]);
  readonly online = signal(globalThis.navigator?.onLine ?? true);
  readonly now = signal(Date.now());

  /**
   * G-10: 4 = fast prescribing (catalogue, structured posology, v4 body). A v3 draft or signed v3
   * prescription that has lines stays v3 (edited with the v3 form, sent as v3).
   */
  readonly rxSchema = computed<3 | 4>(() => {
    const current = this.prescription();
    if (current === null || current.status === 'NONE') return 4;
    const schema = current.prescription?.schemaVersion ?? current.schemaVersion;
    if (schema !== null && schema !== undefined && schema >= 4) return 4;
    return (current.prescription?.medications.length ?? 0) > 0 ? 3 : 4;
  });

  /** The summary section exists only for the custodian of an external patient. */
  readonly summaryEditable = computed(() => this.externalOwner() && this.summaryBaseline() !== null);

  readonly queueStates = computed<readonly AutosaveState[]>(() => this.queueList().map((queue) => queue.state()));
  readonly conflict = computed(() => this.queueStates().includes('conflict'));
  readonly finalizedElsewhere = computed(() => this.queueStates().includes('finalized'));

  readonly saveIndicator = computed<SaveIndicator>(() => {
    const states = this.queueStates();
    if (!this.online()) return { kind: 'offline', label: 'Hors ligne' };
    if (states.includes('offline')) return { kind: 'offline', label: 'Hors ligne' };
    if (states.includes('retrying')) return { kind: 'retrying', label: 'Non enregistré — nouvelle tentative…' };
    if (states.includes('conflict') || states.includes('failed') || states.includes('finalized')) {
      return { kind: 'attention', label: 'Non enregistré' };
    }
    if (states.includes('saving') || states.includes('pending')) return { kind: 'saving', label: 'Enregistrement…' };
    if (states.includes('blocked') || states.includes('invalid')) {
      return { kind: 'attention', label: 'Non enregistré · champs à corriger' };
    }
    const last = Math.max(0, ...this.queueList().map((queue) => queue.lastSavedAt() ?? 0));
    if (last === 0) return { kind: 'saved', label: 'Enregistré' };
    return { kind: 'saved', label: `Enregistré · ${elapsed(this.now() - last)}` };
  });

  /** Live client errors (save rules). Finish-only rules live in the finish flow. */
  readonly clientErrors = computed<FieldErrors>(() => {
    const errors: Record<string, string> = {
      ...validateNoteForSave(this.note(), todayInTunis(new Date(this.now())), this.summaryEditable()),
    };
    if (this.note().medicationDecision === 'MEDICATION_PRESCRIBED') {
      Object.assign(errors, validatePrescription(this.lines(), this.rules, this.isKnownMedicationRef()));
    }
    const isKnown = this.isKnownLabCode();
    for (const row of this.orders()) {
      // A validated order cannot change any more: nothing to correct there.
      if (row.server?.status === 'FINALIZED') continue;
      for (const [field, message] of Object.entries(validateOrder(row.form, isKnown))) errors[`order:${row.key}.${field}`] = message;
    }
    for (const type of CERTIFICATE_TYPES) {
      const row = this.certificates()[type];
      if (row === null) continue;
      for (const [field, message] of Object.entries(validateCertificate(type, row.form, this.rules))) {
        errors[`artifact:${type}.${field}`] = message;
      }
    }
    return errors;
  });

  /** Field errors returned by the server on the last save of each resource (always shown). */
  readonly serverErrors = computed<FieldErrors>(() => {
    const errors: Record<string, string> = {};
    for (const queue of this.queueList()) {
      if (queue.state() === 'invalid') Object.assign(errors, queue.fieldErrors());
    }
    for (const rowErrors of Object.values(this.orderFinalizeErrors())) Object.assign(errors, rowErrors);
    Object.assign(errors, this.prescriptionFinalizeErrors());
    return errors;
  });

  /** A failed save that is not a field error (shown by code, never server text). */
  readonly saveFailure = computed<string | null>(() => {
    const failed = this.queueList().find((queue) => queue.state() === 'failed');
    if (!failed) return null;
    // G-10: the prescription's 409 CATALOG_CHANGED speaks of medicines, not lab tests.
    if (failed === (this.prescriptionQueue as AutosaveQueue<unknown>) && failed.error()?.code === 'CATALOG_CHANGED') {
      return MESSAGES.medicationsCatalogChanged;
    }
    return consultationErrorMessage(failed.error());
  });

  constructor() {
    this.noteQueue = new AutosaveQueue<NoteForm>({
      validate: (form) => validateNoteForSave(form, todayInTunis(), this.summaryEditable()),
      isEmpty: (form) => isEmptyNote(this.notePayloadOf(form)),
      send: async (form, key) => {
        const id = this.requireId();
        const saved = await firstValueFrom(this.clinicalApi.save(id, this.noteVersionValue, this.notePayloadOf(form), key));
        this.noteVersionValue = saved.clinicalRecordVersion;
        this.noteBase = saved.clinicalRecord;
      },
      mapFieldErrors: (error) => mapServerFieldErrors(error, { kind: 'note' }, this.rules),
    }, { keyPrefix: 'clinical-save' });

    this.prescriptionQueue = new AutosaveQueue<readonly MedicationLineForm[]>({
      validate: (lines) => validatePrescription(lines, this.rules, this.isKnownMedicationRef()),
      isEmpty: (lines) => lines.every(isBlankLine) || this.prescriptionSigned(),
      send: async (lines, key) => {
        const id = this.requireId();
        const current = this.prescription();
        const base = current?.prescription ?? null;
        // G-10: v4 when every line has a reference (fast prescribing); a v3 draft keeps v3.
        const v4 = this.rxSchema() === 4 && lines.length > 0 && lines.every((line) => line.ref);
        try {
          const saved = await firstValueFrom(this.prescriptionApi.save(
            id, current?.prescriptionVersion ?? 0, v4 ? prescriptionPayloadV4(lines, base) : prescriptionPayload(lines, base), key,
          ));
          this.prescription.set(saved);
        } catch (error: unknown) {
          // §26: outdated device list → reload it once this failure is recorded, then save again.
          if (v4 && normalizeHttpError(error).code === 'CATALOG_CHANGED') {
            setTimeout(() => void this.onMedicationCatalogChanged(), 0);
          }
          throw error;
        }
      },
      mapFieldErrors: (error) => mapServerFieldErrors(error, { kind: 'prescription' }, this.rules),
    }, { keyPrefix: 'prescription-save' });

    this.queueList.set([this.noteQueue, this.prescriptionQueue] as AutosaveQueue<unknown>[]);

    // The patient's current summary is the baseline of the summary section (custodian only).
    effect(() => {
      const workspace = this.medicalRecord.workspace();
      const owner = this.externalOwner();
      untracked(() => {
        const authorized = workspace?.access.sections['ESSENTIAL_INFORMATION'] === 'AUTHORIZED';
        const baseline = owner && authorized && workspace ? summaryFromEssential(workspace.essentialInformation) : null;
        this.summaryBaseline.set(baseline);
        if (baseline !== null && !this.summaryTouched && this.loadState() === 'ready') {
          // Same payload as before (the saved update is carried over), so typed text stays unsaved.
          const clean = !this.noteQueue.hasUnsaved();
          this.note.update((form) => ({ ...form, summary: summaryFormFromUpdate(this.noteBase.medicalSummaryUpdate ?? null, baseline) }));
          if (clean) this.noteQueue.setBaseline(this.note());
          else this.noteQueue.schedule(this.note());
        }
      });
    });

    effect(() => {
      const consultation = this.consultation();
      untracked(() => {
        if (consultation && canReadMedicalContext(consultation)) this.medicalRecord.attach(consultation.consultationId);
        else this.medicalRecord.clear();
      });
    });

    // G-1 D2: the patient's answer, a revoke or an expiry changes the access live (no reload).
    this.realtime.scheduledCareEvents$
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((event) => {
        if (event.eventType === 'CLINICAL_ACCESS_CHANGED' && event.resourceType === 'CONSULTATION'
          && event.resourceId === this.consultationIdValue) {
          void this.refreshAccess();
        }
      });

    const online = (): void => {
      this.online.set(true);
      for (const queue of this.queueList()) queue.resume();
    };
    const offline = (): void => this.online.set(false);
    globalThis.addEventListener?.('online', online);
    globalThis.addEventListener?.('offline', offline);
    this.tick = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      globalThis.removeEventListener?.('online', online);
      globalThis.removeEventListener?.('offline', offline);
      if (this.tick !== null) clearInterval(this.tick);
      this.destroyAllQueues();
      this.medicalRecord.clear();
      this.generation += 1;
    });
  }

  get consultationId(): string | null {
    return this.consultationIdValue;
  }

  get noteVersion(): number {
    return this.noteVersionValue;
  }

  // --- Loading --------------------------------------------------------------------------------

  async load(consultationId: string): Promise<void> {
    this.consultationIdValue = consultationId;
    await this.loadConsultation();
    const consultation = this.consultation();
    if (consultation?.status === 'IN_PROGRESS') {
      // G-6 §7.2: revalidate the lab list when a consultation opens; « Mes analyses fréquentes » once.
      void this.labCatalog.revalidate();
      void this.labCatalog.loadFrequent(consultationId);
      // G-10 §22.1: same for the medication list; frequent medicines and templates once per consultation.
      void this.medicationCatalog.revalidate();
      void this.medicationCatalog.loadPersonal(consultationId);
      await this.loadClinical();
    }
  }

  async loadConsultation(): Promise<void> {
    const id = this.requireId();
    this.consultationError.set(null);
    try {
      const consultation = await firstValueFrom(this.consultations.get(id));
      this.consultation.set(consultation);
      if (consultation.sourceType === 'SCHEDULED_APPOINTMENT' && this.appointmentStartAt() === null) {
        void firstValueFrom(this.appointments.getAppointment(consultation.sourceId))
          .then((appointment) => this.appointmentStartAt.set(appointment.startTime))
          .catch(() => undefined);
      }
    } catch (error: unknown) {
      this.consultationError.set(normalizeHttpError(error).code ?? 'UNKNOWN');
    }
  }

  /**
   * G-1 D2: re-reads the consultation after an access change. Only the access projection and the
   * request state are taken; the clinical drafts are untouched. Losing a readable access while
   * the consultation is in progress is shown as « accès retiré ».
   */
  async refreshAccess(): Promise<void> {
    const before = this.consultation();
    if (!before) return;
    try {
      const fresh = await firstValueFrom(this.consultations.get(before.consultationId));
      const current = this.consultation();
      if (!current || current.consultationId !== fresh.consultationId) return;
      const wasReadable = canReadMedicalContext(current);
      const next: ActiveConsultation = {
        ...current,
        // Request and access changes bump the consultation version: keep it current for finish/abort.
        version: Math.max(current.version, fresh.version),
        access: fresh.access ?? current.access,
        medicalAccessStatus: fresh.medicalAccessStatus,
        accessRequest: fresh.accessRequest ?? null,
      };
      this.consultation.set(next);
      const readable = canReadMedicalContext(next);
      if (readable) this.accessRevoked.set(false);
      else if (wasReadable && next.status === 'IN_PROGRESS') this.accessRevoked.set(true);
    } catch {
      // A failed refresh keeps what is shown; the next event or the medical record read retries.
    }
  }

  /**
   * G-1 D5: re-reads the patient's administrative identity after « Coordonnées » were completed
   * from the consultation. Nothing else is taken.
   */
  async refreshPatient(): Promise<void> {
    const before = this.consultation();
    if (!before) return;
    try {
      const fresh = await firstValueFrom(this.consultations.get(before.consultationId));
      const current = this.consultation();
      if (!current || current.consultationId !== fresh.consultationId) return;
      this.consultation.set({ ...current, patient: fresh.patient ?? current.patient });
    } catch {
      // The warning keeps what is shown; the doctor can still finish.
    }
  }

  /** G-1 D2: a request sent or cancelled from the page. */
  applyAccessRequest(state: AccessRequestState): void {
    this.consultation.update((current) => (current ? { ...current, accessRequest: state } : current));
    // The command bumped the consultation version; re-read it without waiting for the live event.
    void this.refreshAccess();
  }

  /** Re-reads every clinical resource. Drops the in-memory drafts (only after a confirmation). */
  async loadClinical(): Promise<void> {
    const id = this.requireId();
    const generation = ++this.generation;
    this.loadState.set('loading');
    this.actionError.set(null);
    this.labNotice.set(null);
    this.medicationNotice.set(null);
    this.orderFinalizeErrors.set({});
    this.prescriptionFinalizeErrors.set({});
    this.resetQueues();
    try {
      // G-1 D5: right after « Démarrer » MRS may still be receiving the care context (503
      // MRS_CONTEXT_PENDING): keep loading and re-read before showing « indisponible ».
      const [record, prescription, orders, artifacts] = await Promise.all([
        firstValueFrom(this.clinicalApi.read(id).pipe(retryWhileContextPending())),
        firstValueFrom(this.prescriptionApi.read(id).pipe(retryWhileContextPending())),
        firstValueFrom(this.orderApi.list(id).pipe(retryWhileContextPending())),
        firstValueFrom(this.artifactApi.list(id).pipe(retryWhileContextPending())),
      ]);
      if (generation !== this.generation) return;
      this.noteBase = record.clinicalRecord;
      this.noteVersionValue = record.clinicalRecordVersion;
      this.summaryTouched = false;
      const baseline = this.summaryBaseline();
      this.note.set(noteFormFromPayload(record.clinicalRecord, summaryFormFromUpdate(null, baseline ?? EMPTY_NOTE_FORM.summary)));
      this.noteQueue.setBaseline(this.note());

      this.prescription.set(prescription);
      const lines = medicationLinesFromContent(prescription.prescription);
      this.lines.set(lines);
      this.prescriptionQueue.setBaseline(lines);

      const rows = orders.orders.map((order) => this.orderRowFromServer(order));
      this.orders.set(rows);
      this.ordersRequested.set(rows.length > 0);
      for (const row of rows) this.createOrderQueue(row);

      const certificates: Record<CertificateType, CertificateRow | null> = { SICK_LEAVE_CERTIFICATE: null, MEDICAL_CERTIFICATE: null };
      for (const artifact of artifacts.artifacts) {
        if (artifact.artifactType !== 'SICK_LEAVE_CERTIFICATE' && artifact.artifactType !== 'MEDICAL_CERTIFICATE') continue;
        const current = certificates[artifact.artifactType];
        if (current?.server && current.server.updatedAt > artifact.updatedAt) continue;
        certificates[artifact.artifactType] = { server: artifact, form: certificateFormFromServer(artifact) };
      }
      this.certificates.set(certificates);
      for (const type of CERTIFICATE_TYPES) if (certificates[type] !== null) this.createCertificateQueue(type, certificates[type]!.form);

      this.refreshQueueList();
      this.loadState.set('ready');
    } catch {
      if (generation === this.generation) this.loadState.set('error');
    }
  }

  // --- Note -----------------------------------------------------------------------------------

  updateNote(patch: Partial<NoteForm>): void {
    if ('summary' in patch) this.summaryTouched = true;
    this.note.update((form) => ({ ...form, ...patch }));
    this.noteQueue.schedule(this.note());
  }

  // --- Treatment ------------------------------------------------------------------------------

  /** True when switching to « Aucun médicament » would drop typed or saved lines. */
  prescriptionHasData(): boolean {
    return this.lines().some((line) => !isBlankLine(line)) || this.prescription()?.status === 'DRAFT';
  }

  prescriptionSigned(): boolean {
    const current = this.prescription();
    return current !== null && (current.finalized || current.status === 'ACTIVE');
  }

  /**
   * Something is signed or validated (prescription, order or document): the consultation can no
   * longer be cancelled, only finished (CTO decision, G-1 P3a). The server enforces the same rule.
   */
  hasSignedItems(): boolean {
    return this.prescriptionSigned()
      || this.orders().some((row) => row.server !== null && row.server.status !== 'DRAFT')
      || Object.values(this.certificates()).some((row) => row !== null && row.server !== null && row.server.status !== 'DRAFT');
  }

  async setMedicationDecision(decision: MedicationDecision): Promise<boolean> {
    if (decision === 'NO_MEDICATION') {
      const discarded = await this.discardPrescription();
      if (!discarded) return false;
    } else if (this.lines().length === 0 && this.rxSchema() === 3) {
      this.lines.set([newMedicationLine(globalThis.crypto.randomUUID())]);
    }
    this.updateNote({ medicationDecision: decision });
    return true;
  }

  addMedicationLine(): void {
    if (this.lines().length >= this.rules.maxMedications || this.prescriptionSigned()) return;
    this.setLines([...this.lines(), newMedicationLine(globalThis.crypto.randomUUID())]);
  }

  updateMedicationLine(index: number, patch: Partial<MedicationLineForm>): void {
    this.setLines(this.lines().map((line, position) => (position === index ? { ...line, ...patch } : line)));
  }

  // --- G-10 fast prescribing (v4) -------------------------------------------------------------

  /** Adds a medicine (catalogue entry or texte libre) with its posology. The same medicine twice is ignored. */
  addPrescribedMedication(target: MedicationTarget, draft: PosologyDraft): AddMedicationOutcome {
    if (this.prescriptionSigned()) return 'locked';
    const lines = this.lines().filter((line) => !isBlankLine(line));
    const key = targetRefKey(target);
    if (lines.some((line) => medicationRefKey(line) === key)) return 'duplicate';
    if (lines.length >= this.rules.maxMedications) return 'full';
    this.prescriptionFinalizeErrors.set({});
    this.medicationNotice.set(null);
    this.setLines([...lines, newPrescribedLine(globalThis.crypto.randomUUID(), target, draft)]);
    return 'added';
  }

  /** True when this medicine is already on the ordonnance. */
  hasPrescribed(target: MedicationTarget): boolean {
    const key = targetRefKey(target);
    return this.lines().some((line) => !isBlankLine(line) && medicationRefKey(line) === key);
  }

  /** « Mes ordonnances types »: adds every line still on the list; skips withdrawn and duplicates. */
  applyTemplate(template: RxTemplateJson): TemplateApplyResult {
    let added = 0;
    let withdrawn = 0;
    let duplicates = 0;
    let full = false;
    if (this.prescriptionSigned()) return { added, withdrawn, duplicates, full };
    const lines = this.lines().filter((line) => !isBlankLine(line));
    const keys = new Set(lines.map((line) => medicationRefKey(line)));
    for (const templateLine of template.lines ?? []) {
      const resolved = resolveTemplateLine(templateLine, template, (id) => this.medicationCatalog.entry(id), this.medicationCatalog.releaseId());
      if (resolved.kind === 'withdrawn') {
        withdrawn += 1;
        continue;
      }
      const key = targetRefKey(resolved.target);
      if (keys.has(key)) {
        duplicates += 1;
        continue;
      }
      if (lines.length >= this.rules.maxMedications) {
        full = true;
        break;
      }
      keys.add(key);
      lines.push(newPrescribedLine(globalThis.crypto.randomUUID(), resolved.target, draftFromSig(resolved.sig as SigJson, resolved.target)));
      added += 1;
    }
    if (added > 0) {
      this.prescriptionFinalizeErrors.set({});
      this.medicationNotice.set(null);
      this.setLines(lines);
    }
    return { added, withdrawn, duplicates, full };
  }

  /**
   * The prescription finalize failed (« Terminer »). 409 CATALOG_CHANGED → reload the list and keep
   * the lines (banner); 422 on a line → that line shows « Remplacez-le ou écrivez-le en texte libre ».
   */
  async handlePrescriptionFinalizeFailure(raw: unknown): Promise<void> {
    const error = normalizeHttpError(raw);
    if (error.code === 'CATALOG_CHANGED') {
      await this.onMedicationCatalogChanged();
      return;
    }
    if (error.status === 422 || error.status === 400) {
      const mapped: Record<string, string> = { ...mapServerFieldErrors(error, { kind: 'prescription' }, this.rules) };
      // A 422 without paths still names its lines (`itemIndexes`).
      const indexes = Array.isArray((raw as { error?: { itemIndexes?: unknown } })?.error?.itemIndexes)
        ? ((raw as { error: { itemIndexes: unknown[] } }).error.itemIndexes).filter((value): value is number => Number.isInteger(value))
        : [];
      const code = error.code ?? 'INVALID_VALUE';
      for (const index of indexes) {
        const key = medicationPath(index, 'medicationRef');
        mapped[key] ??= fieldMessage(key, code, this.rules);
      }
      this.prescriptionFinalizeErrors.set(mapped);
    }
  }

  /** Reloads the medication list, moves every line still on it to the new release, shows the banner. */
  async onMedicationCatalogChanged(): Promise<void> {
    await this.medicationCatalog.revalidate();
    this.medicationNotice.set(MESSAGES.medicationsCatalogChanged);
    const releaseId = this.medicationCatalog.releaseId();
    if (releaseId === null || this.prescriptionSigned()) return;
    let changed = false;
    const lines = this.lines().map((line) => {
      const ref = line.ref;
      if (!ref || ref.system === 'NONE' || ref.releaseId === releaseId) return line;
      const prefix = ref.system === 'OMNICARE_PRODUCT' ? 'P:' : 'D:';
      if (this.medicationCatalog.entry(`${prefix}${ref.code ?? ''}`) === undefined) return line;
      changed = true;
      return { ...line, ref: { ...ref, releaseId } };
    });
    if (changed) {
      this.lines.set(lines);
      this.prescriptionQueue.schedule(lines);
    }
  }

  dismissMedicationNotice(): void {
    this.medicationNotice.set(null);
  }

  /** With a list on the device, a coded line missing from it must be replaced (« plus sur la liste »). */
  private isKnownMedicationRef(): KnownMedicationRef | undefined {
    const index = this.medicationCatalog.index();
    if (index === null) return undefined;
    return (ref) => index.byId.has(`${ref.system === 'OMNICARE_PRODUCT' ? 'P:' : 'D:'}${ref.code ?? ''}`);
  }

  async removeMedicationLine(index: number): Promise<void> {
    const next = this.lines().filter((_, position) => position !== index);
    if (next.every(isBlankLine) && this.prescription()?.status === 'DRAFT') {
      // The server would keep the old lines: clear the draft instead of saving an empty one.
      if (!(await this.discardPrescription())) return;
    }
    this.setLines(next);
  }

  private setLines(lines: readonly MedicationLineForm[]): void {
    if (this.prescriptionSigned()) return;
    this.prescriptionFinalizeErrors.set({});
    this.lines.set(lines);
    this.prescriptionQueue.schedule(lines);
  }

  private async discardPrescription(): Promise<boolean> {
    await this.prescriptionQueue.settle();
    const current = this.prescription();
    if (current !== null && (current.finalized || current.status === 'ACTIVE')) {
      this.actionError.set('L’ordonnance est déjà signée : elle ne peut plus être retirée.');
      return false;
    }
    if (current?.status === 'DRAFT') {
      try {
        const cleared = await firstValueFrom(this.prescriptionApi.discard(
          this.requireId(), current.prescriptionVersion, `prescription-discard:${globalThis.crypto.randomUUID()}`,
        ));
        this.prescription.set(cleared);
      } catch (error: unknown) {
        if (!isNotFound(error)) {
          this.actionError.set(consultationErrorMessage(normalizeHttpError(error)));
          return false;
        }
      }
    }
    this.actionError.set(null);
    this.lines.set([]);
    this.prescriptionQueue.setBaseline([]);
    return true;
  }

  // --- Orders ---------------------------------------------------------------------------------

  ordersHaveData(): boolean {
    return this.orders().some((row) => row.server !== null || row.form.target.trim() !== ''
      || (row.form.lab !== null && hasLabData(row.form.lab)));
  }

  async setOrdersRequested(requested: boolean): Promise<boolean> {
    if (requested) {
      this.ordersRequested.set(true);
      if (this.orders().length === 0) this.addOrder('LAB');
      return true;
    }
    for (const row of [...this.orders()]) {
      if (!(await this.removeOrder(row.key))) return false;
    }
    this.ordersRequested.set(false);
    return true;
  }

  addOrder(category: OrderCategory): void {
    // G-6: every new LAB request is a v2 order (coded tests + free text).
    const row: OrderRow = { key: this.rowKey(), server: null, form: { category, target: '', lab: category === 'LAB' ? EMPTY_LAB_ORDER : null } };
    this.orders.update((rows) => [...rows, row]);
    this.createOrderQueue(row);
    this.refreshQueueList();
  }

  updateOrder(key: string, patch: Partial<OrderRowForm>): void {
    const row = this.orders().find((value) => value.key === key);
    if (!row || row.server?.status === 'FINALIZED') return;
    // The type is locked after the first successful save: remove the row and add a new one.
    if (row.server !== null && patch.category !== undefined && patch.category !== row.form.category) return;
    let form: OrderRowForm = { ...row.form, ...patch };
    if (patch.category !== undefined && patch.category !== row.form.category) {
      form = { ...form, lab: patch.category === 'LAB' ? (row.form.lab ?? EMPTY_LAB_ORDER) : null };
    }
    this.orders.update((rows) => rows.map((value) => (value.key === key ? { ...value, form } : value)));
    this.orderQueues.get(key)?.schedule(form);
  }

  async removeOrder(key: string): Promise<boolean> {
    const queue = this.orderQueues.get(key);
    await queue?.settle();
    const row = this.orders().find((value) => value.key === key);
    if (!row) return true;
    if (row.server?.status === 'FINALIZED') {
      this.actionError.set('Cette demande d’examen est déjà validée : elle ne peut plus être retirée.');
      return false;
    }
    if (row.server !== null) {
      try {
        await firstValueFrom(this.orderApi.discard(
          this.requireId(), row.server.clinicalOrderId, row.server.clinicalOrderVersion,
          `order-discard:${globalThis.crypto.randomUUID()}`,
        ));
      } catch (error: unknown) {
        if (!isNotFound(error)) {
          this.actionError.set(consultationErrorMessage(normalizeHttpError(error)));
          return false;
        }
      }
    }
    queue?.destroy();
    this.orderQueues.delete(key);
    this.clearFinalizeErrors(key);
    this.orders.update((rows) => rows.filter((value) => value.key !== key));
    this.refreshQueueList();
    this.actionError.set(null);
    return true;
  }

  /** Replaces a row's server copy (after finalization). */
  setOrderServer(key: string, server: ClinicalOrder): void {
    this.orders.update((rows) => rows.map((row) => (row.key === key ? { ...row, server } : row)));
    if (server.status === 'FINALIZED') this.clearFinalizeErrors(key);
  }

  // --- Lab tests (G-6 v2) ---------------------------------------------------------------------

  /** Adds a test chosen from the suggestions or « Mes analyses fréquentes ». Same code twice → `duplicate`. */
  addLabTest(key: string, hit: LabSearchHit): AddLabItemOutcome {
    const lab = this.editableLab(key);
    const releaseId = this.labCatalog.releaseId();
    if (lab === null || releaseId === null) return 'invalid';
    const result = addCodedItem(lab, releaseId, hit);
    if (result.outcome === 'added') this.setLabForm(key, result.form);
    return result.outcome;
  }

  /** « Ajouter « … » (hors nomenclature) ». */
  addLabFreeText(key: string, text: string): AddLabItemOutcome {
    const lab = this.editableLab(key);
    if (lab === null) return 'invalid';
    const result = addFreeItem(lab, text);
    if (result.outcome === 'added') this.setLabForm(key, result.form);
    return result.outcome;
  }

  removeLabTest(key: string, itemId: string): void {
    const lab = this.editableLab(key);
    if (lab !== null) this.setLabForm(key, removeLabItem(lab, itemId));
  }

  /** « Tout retirer »: every chosen test leaves the request (Urgent and the clinical text stay). */
  clearLabTests(key: string): void {
    const lab = this.editableLab(key);
    if (lab !== null && lab.items.length > 0) this.setLabForm(key, { ...lab, items: [] });
  }

  updateLab(key: string, patch: Partial<Pick<LabOrderForm, 'urgent' | 'clinicalInfo'>>): void {
    const lab = this.editableLab(key);
    if (lab !== null) this.setLabForm(key, { ...lab, ...patch });
  }

  /**
   * An order finalize failed (« Terminer »). 409 CATALOG_CHANGED → reload the list and keep the
   * selection; 422 on a test → that chip shows « Remplacez-la ». The caller still reports the failure.
   */
  async handleOrderFinalizeFailure(key: string, raw: unknown): Promise<void> {
    const row = this.orders().find((value) => value.key === key);
    if (!row || row.form.lab === null || row.server === null) return;
    const error = normalizeHttpError(raw);
    if (error.code === 'CATALOG_CHANGED') {
      await this.onCatalogChanged();
      return;
    }
    if (error.status === 422 || error.status === 400) {
      const itemIds = matchServerItemIds(row.form.lab, row.server.definition);
      const mapped = mapServerFieldErrors(error, { kind: 'order', rowKey: key, itemIds }, this.rules);
      this.orderFinalizeErrors.update((value) => ({ ...value, [key]: mapped }));
    }
  }

  /** Reloads the lab list, moves every chosen test still in it to the new release, shows the banner. */
  async onCatalogChanged(): Promise<void> {
    await this.labCatalog.revalidate();
    this.labNotice.set(LAB_MESSAGES.catalogChanged);
    const releaseId = this.labCatalog.releaseId();
    if (releaseId === null) return;
    for (const row of this.orders()) {
      if (row.form.lab === null || row.server?.status === 'FINALIZED') continue;
      const lab = rebaseLabForm(row.form.lab, releaseId, (code) => this.labCatalog.act(code));
      if (lab !== row.form.lab) this.writeLabForm(row.key, lab);
    }
  }

  dismissLabNotice(): void {
    this.labNotice.set(null);
  }

  private editableLab(key: string): LabOrderForm | null {
    const row = this.orders().find((value) => value.key === key);
    if (!row || row.server?.status === 'FINALIZED') return null;
    return row.form.lab;
  }

  /** A doctor's edit: the banner has been seen, the finalize errors are stale. */
  private setLabForm(key: string, lab: LabOrderForm): void {
    this.labNotice.set(null);
    this.clearFinalizeErrors(key);
    this.writeLabForm(key, lab);
  }

  private writeLabForm(key: string, lab: LabOrderForm): void {
    const row = this.orders().find((value) => value.key === key);
    if (!row) return;
    const form: OrderRowForm = { ...row.form, lab };
    this.orders.update((rows) => rows.map((value) => (value.key === key ? { ...value, form } : value)));
    this.orderQueues.get(key)?.schedule(form);
  }

  private clearFinalizeErrors(key: string): void {
    if (!(key in this.orderFinalizeErrors())) return;
    this.orderFinalizeErrors.update((value) => Object.fromEntries(Object.entries(value).filter(([row]) => row !== key)));
  }

  /** With a catalogue on the device, a chosen code missing from it must be replaced. */
  private isKnownLabCode(): ((code: string) => boolean) | undefined {
    const index = this.labCatalog.index();
    return index === null ? undefined : (code) => index.byCode.has(code);
  }

  private createOrderQueue(row: OrderRow): void {
    const key = row.key;
    // Chip ids of the last request: a server error on `items.N` lands on that chip.
    let sentItemIds: readonly string[] | undefined;
    const queue = new AutosaveQueue<OrderRowForm>({
      validate: (form) => prefix(`order:${key}.`, validateOrder(form, this.isKnownLabCode())),
      send: async (form, idempotencyKey) => {
        const id = this.requireId();
        const current = this.orders().find((value) => value.key === key)?.server ?? null;
        const definition = form.lab !== null ? labOrderRequest(form.lab) : orderDefinition(form);
        sentItemIds = form.lab !== null ? labItemIds(form.lab) : undefined;
        try {
          const saved = current === null
            ? await firstValueFrom(this.orderApi.create(id, form.category, definition, idempotencyKey))
            : await firstValueFrom(this.orderApi.update(id, { ...current, category: form.category }, definition, idempotencyKey));
          this.setOrderServer(key, saved);
          this.clearFinalizeErrors(key);
        } catch (error: unknown) {
          // §11: outdated device list → reload it once this failure is recorded, then save again.
          if (form.lab !== null && normalizeHttpError(error).code === 'CATALOG_CHANGED') {
            setTimeout(() => void this.onCatalogChanged(), 0);
          }
          throw error;
        }
      },
      mapFieldErrors: (error) => mapServerFieldErrors(error, { kind: 'order', rowKey: key, itemIds: sentItemIds }, this.rules),
    }, { keyPrefix: 'order-save' });
    if (row.server !== null) queue.setBaseline(row.form);
    this.orderQueues.set(key, queue);
  }

  // --- Documents ------------------------------------------------------------------------------

  certificateHasData(type: CertificateType): boolean {
    const row = this.certificates()[type];
    return row !== null && (row.server !== null || row.form.statement.trim() !== '' || row.form.startDate !== null || row.form.endDate !== null);
  }

  async setCertificateEnabled(type: CertificateType, enabled: boolean): Promise<boolean> {
    if (enabled) {
      if (this.certificates()[type] !== null) return true;
      const form = type === 'SICK_LEAVE_CERTIFICATE'
        ? { ...EMPTY_CERTIFICATE, startDate: todayInTunis() }
        : EMPTY_CERTIFICATE;
      this.certificates.update((value) => ({ ...value, [type]: { server: null, form } }));
      this.createCertificateQueue(type, null);
      this.refreshQueueList();
      return true;
    }
    const queue = this.certificateQueues.get(type);
    await queue?.settle();
    const row = this.certificates()[type];
    if (row?.server?.status === 'FINALIZED') {
      this.actionError.set('Ce document est déjà signé : il ne peut plus être retiré.');
      return false;
    }
    if (row?.server) {
      try {
        await firstValueFrom(this.artifactApi.discard(
          this.requireId(), row.server.artifactId, row.server.artifactVersion,
          `artifact-discard:${globalThis.crypto.randomUUID()}`,
        ));
      } catch (error: unknown) {
        if (!isNotFound(error)) {
          this.actionError.set(consultationErrorMessage(normalizeHttpError(error)));
          return false;
        }
      }
    }
    queue?.destroy();
    this.certificateQueues.delete(type);
    this.certificates.update((value) => ({ ...value, [type]: null }));
    this.refreshQueueList();
    this.actionError.set(null);
    return true;
  }

  updateCertificate(type: CertificateType, patch: Partial<CertificateForm>): void {
    const row = this.certificates()[type];
    if (row === null || row.server?.status === 'FINALIZED') return;
    const form = { ...row.form, ...patch };
    this.certificates.update((value) => ({ ...value, [type]: { ...row, form } }));
    this.certificateQueues.get(type)?.schedule(form);
  }

  setCertificateServer(type: CertificateType, server: ArtifactResponse): void {
    this.certificates.update((value) => {
      const row = value[type];
      return row === null ? value : { ...value, [type]: { ...row, server } };
    });
  }

  private createCertificateQueue(type: CertificateType, baseline: CertificateForm | null): void {
    const queue = new AutosaveQueue<CertificateForm>({
      validate: (form) => prefix(`artifact:${type}.`, validateCertificate(type, form, this.rules)),
      send: async (form, idempotencyKey) => {
        const id = this.requireId();
        const current = this.certificates()[type]?.server ?? null;
        const definition = certificatePayload(type, form);
        const saved = current === null
          ? await firstValueFrom(this.artifactApi.createCertificate(id, type, definition, idempotencyKey))
          : await firstValueFrom(this.artifactApi.update(id, current.artifactId, current.artifactVersion, definition, idempotencyKey));
        this.setCertificateServer(type, saved);
      },
      mapFieldErrors: (error) => mapServerFieldErrors(error, { kind: 'artifact', type }, this.rules),
    }, { keyPrefix: 'artifact-save' });
    if (baseline !== null) queue.setBaseline(baseline);
    this.certificateQueues.set(type, queue);
  }

  // --- Orchestration helpers ------------------------------------------------------------------

  /** Sends every pending change now and waits for all of them. */
  async flushAll(): Promise<void> {
    await Promise.all(this.queueList().map((queue) => queue.flush()));
  }

  /** Something typed is not on the server yet (router guard, beforeunload, Terminer). */
  hasUnsavedChanges(): boolean {
    return this.queueList().some((queue) => queue.hasUnsaved() || queue.isBusy());
  }

  /** Stops autosave once the consultation is closed. */
  stopAutosave(): void {
    this.destroyAllQueues();
  }

  /** Before a reload: row queues are dropped, the note and prescription queues are reset. */
  private resetQueues(): void {
    for (const queue of this.orderQueues.values()) queue.destroy();
    for (const queue of this.certificateQueues.values()) queue.destroy();
    this.orderQueues.clear();
    this.certificateQueues.clear();
    this.noteQueue.setBaseline(this.note());
    this.prescriptionQueue.setBaseline(this.lines());
    this.refreshQueueList();
  }

  private destroyAllQueues(): void {
    this.noteQueue.destroy();
    this.prescriptionQueue.destroy();
    for (const queue of this.orderQueues.values()) queue.destroy();
    for (const queue of this.certificateQueues.values()) queue.destroy();
  }

  private refreshQueueList(): void {
    this.queueList.set([
      this.noteQueue,
      this.prescriptionQueue,
      ...this.orderQueues.values(),
      ...this.certificateQueues.values(),
    ] as AutosaveQueue<unknown>[]);
  }

  private notePayloadOf(form: NoteForm): ClinicalRecordPayload {
    return notePayload(form, this.noteBase, this.summaryEditable() ? this.summaryBaseline() : null);
  }

  private orderRowFromServer(order: ClinicalOrder): OrderRow {
    // G-6: a saved v2 LAB order is edited as v2; a v1 LAB draft stays v1 (no automatic conversion).
    if (order.category === 'LAB' && isLabOrderV2(order.definition)) {
      return { key: this.rowKey(), server: order, form: { category: 'LAB', target: '', lab: labFormFromDefinition(order.definition) } };
    }
    const target = order.category === 'LAB'
      ? order.definition.requestedExamination
      : order.category === 'IMAGING' ? order.definition.requestedStudy : order.definition.targetSpecialty;
    return { key: this.rowKey(), server: order, form: { category: order.category, target: target ?? '', lab: null } };
  }

  private rowKey(): string {
    this.nextRowKey += 1;
    return `r${this.nextRowKey}`;
  }

  requireId(): string {
    if (this.consultationIdValue === null) throw new Error('consultation not attached');
    return this.consultationIdValue;
  }

  /** Every queue, for the finish flow and tests. */
  queues(): readonly AutosaveQueue<unknown>[] {
    return this.queueList();
  }

  orderQueue(key: string): AutosaveQueue<OrderRowForm> | undefined {
    return this.orderQueues.get(key);
  }

  certificateQueue(type: CertificateType): AutosaveQueue<CertificateForm> | undefined {
    return this.certificateQueues.get(type);
  }
}

export function summaryFromEssential(info: EssentialInformation | null): MedicalSummaryForm {
  const allergies = info?.allergies ?? [];
  const conditions = info?.criticalConditions ?? [];
  return {
    allergies: { status: info?.allergiesStatus ?? (allergies.length > 0 ? 'LIST' : 'UNKNOWN'), items: [...allergies] },
    conditions: { status: info?.conditionsStatus ?? (conditions.length > 0 ? 'LIST' : 'UNKNOWN'), items: [...conditions] },
    bloodType: info?.bloodType ?? 'UNKNOWN',
  };
}

function orderDefinition(form: OrderRowForm): ClinicalOrderDefinition {
  const target = form.target.trim();
  return {
    requestedExamination: form.category === 'LAB' ? target : null,
    requestedStudy: form.category === 'IMAGING' ? target : null,
    targetSpecialty: form.category === 'REFERRAL' ? target : null,
  };
}

function certificateFormFromServer(artifact: ArtifactResponse): CertificateForm {
  const certificate = artifact.definition.certificate ?? {};
  return {
    statement: certificate.statement ?? '',
    startDate: certificate.startDate ?? null,
    endDate: certificate.endDate ?? null,
  };
}

function prefix(path: string, errors: FieldErrors): FieldErrors {
  return Object.fromEntries(Object.entries(errors).map(([field, message]) => [`${path}${field}`, message]));
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

function elapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 60) return `il y a ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return `il y a ${minutes} min`;
}
