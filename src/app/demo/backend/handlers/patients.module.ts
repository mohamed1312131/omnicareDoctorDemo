import type { DemoDb } from '../core/db';
import { DemoReply, intParam } from '../core/http';
import type { DemoModule } from '../core/module';
import { renderArtifactPdf } from './consultation-artifacts';
import {
  artifactOwner,
  chartDto,
  consultationDetail,
  consultationPage,
  historyDto,
  medicalSummaryDto,
  medications,
} from './patients/chart';
import {
  createPatient,
  duplicateCandidates,
  listDirectory,
  queryFromGet,
  queryFromSearch,
  reconcile,
  updateContact,
} from './patients/directory';
import { documentsDto, previewPage, startPreview, uploadDocument } from './patients/documents';
import { patientDto, requirePatient } from './patients/shared';

const keyOf = (headers: { get(name: string): string | null }): string | null => headers.get('Idempotency-Key');

/** Fake backend area « patients »: directory, patient creation, chart, documents, contact. */
export const patientsModule: DemoModule = {
  name: 'patients',
  routes(router, db: DemoDb) {
    router
      .get('/patients', (request) => listDirectory(db, queryFromGet(request.query)))
      .post('/patients/search', (request) => listDirectory(db, queryFromSearch(request.body)))
      .post('/patients/duplicate-candidates', (request) => duplicateCandidates(db, request.body))
      .post('/patients', (request) => createPatient(db, request.body, keyOf(request.headers)))
      .get('/patients/:id', (request) => patientDto(db, requirePatient(db, request.params['id']!)))
      .post('/patients/:id/mrs-reconciliation', (request) => reconcile(db, request.params['id']!))
      .patch('/patients/:id/contact', (request) => updateContact(db, request.params['id']!, request.body))
      .get('/patients/:id/chart', (request) => chartDto(db, requirePatient(db, request.params['id']!)))
      .get('/patients/:id/chart/medical-summary', (request) => medicalSummaryDto(db, requirePatient(db, request.params['id']!)))
      .get('/patients/:id/chart/medications', (request) =>
        medications(db, requirePatient(db, request.params['id']!), request.query.get('state') === 'past' ? 'past' : 'current'),
      )
      .get('/patients/:id/chart/consultations', (request) =>
        consultationPage(db, requirePatient(db, request.params['id']!), request.query),
      )
      .get('/patients/:id/chart/consultations/:cid', (request) =>
        consultationDetail(db, requirePatient(db, request.params['id']!), request.params['cid']!),
      )
      .get('/patients/:id/chart/consultations/:cid/artifacts/:aid', (request) => {
        artifactOwner(db, requirePatient(db, request.params['id']!), request.params['cid']!, request.params['aid']!);
        return new DemoReply(200, renderArtifactPdf(db, request.params['cid']!, request.params['aid']!));
      })
      .get('/patients/:id/chart/documents', (request) => documentsDto(db, requirePatient(db, request.params['id']!)))
      .post('/patients/:id/chart/documents', (request) => uploadDocument(db, requirePatient(db, request.params['id']!), request.rawBody))
      .post('/patients/:id/chart/documents/:did/preview', (request) =>
        startPreview(db, requirePatient(db, request.params['id']!), request.params['did']!),
      )
      .get('/patients/:id/chart/documents/:did/preview/:sid/pages/:page', async (request) => {
        const blob = await previewPage(
          db,
          requirePatient(db, request.params['id']!),
          request.params['did']!,
          intParam(request.params['page']!, 1),
        );
        return new DemoReply(200, blob);
      })
      .get('/patients/:id/chart/history', (request) => historyDto(db, requirePatient(db, request.params['id']!)));
  },
};
