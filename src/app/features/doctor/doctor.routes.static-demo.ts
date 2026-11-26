import { Route, Routes } from '@angular/router';

import { authenticatedGuard, roleGuard } from '../../core/auth/auth.guards';
import { unsavedChangesGuard } from './unsaved-changes.guard';
import { URGENT_REQUESTS_DATA_SOURCE } from './urgent-requests/urgent-request-queue.models';
import { UrgentRequestsDemoDataSource } from './urgent-requests/urgent-requests-demo.data-source';

function doctorOnly(route: Route): Route {
  return { ...route, canActivate: [roleGuard('DOCTOR')] };
}

/**
 * Static-demo route composition. It mirrors the production route contract and swaps only the
 * approved Doctor demo surfaces; production never imports demo components or their fixtures.
 */
export const DOCTOR_ROUTES: Routes = [
  {
    path: '',
    canActivate: [authenticatedGuard, roleGuard('DOCTOR', 'SECRETARY')],
    loadComponent: () => import('./doctor-shell').then((c) => c.DoctorShell),
    title: 'Doctor workspace | OmniCare',
    children: [
      {
        path: '',
        redirectTo: 'command',
        pathMatch: 'full',
      },
      doctorOnly({
        path: 'command',
        loadComponent: () =>
          import('./command/command-center-page.static-demo').then((c) => c.CommandCenterPage),
        title: 'Accueil | OmniCare',
      }),
      doctorOnly({
        path: 'team',
        loadComponent: () => import('./secretary/team/team-page').then((c) => c.TeamPage),
        title: 'Mon équipe | OmniCare',
      }),
      doctorOnly({
        path: 'team/:membershipId',
        loadComponent: () =>
          import('./secretary/team/team-detail-page').then((c) => c.TeamDetailPage),
        title: 'Détail du secrétaire | OmniCare',
      }),
      doctorOnly({
        path: 'patients',
        loadComponent: () =>
          import('./patients/patients-page.static-demo').then((c) => c.PatientsPage),
        title: 'Mes Patients | OmniCare',
      }),
      doctorOnly({
        path: 'patient/:id',
        loadComponent: () =>
          import('./patient-chart/patient-chart-page.static-demo').then((c) => c.PatientChartPage),
        title: 'Dossier patient | OmniCare',
      }),
      doctorOnly({
        path: 'calendar',
        loadComponent: () =>
          import('./calendar/calendar-page.static-demo').then((c) => c.CalendarPage),
        title: 'Calendrier | OmniCare',
      }),
      doctorOnly({
        path: 'waiting-room',
        loadComponent: () =>
          import('./waiting-room/waiting-room-page.static-demo').then((c) => c.WaitingRoomPage),
        title: "Salle d'attente | OmniCare",
      }),
      doctorOnly({
        path: 'consultation/:id',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./consultation/consultation-page.static-demo').then((c) => c.ConsultationPage),
        title: 'Consultation | OmniCare',
      }),
      doctorOnly({
        path: 'prescriptions',
        loadComponent: () =>
          import('./prescriptions/prescriptions-page').then((c) => c.PrescriptionsPage),
        title: 'Prescriptions | OmniCare',
      }),
      doctorOnly({
        path: 'documents',
        loadComponent: () =>
          import('./documents/documents-page.static-demo').then((c) => c.DocumentsPage),
        title: 'Documents & modèles | OmniCare',
      }),
      doctorOnly({
        path: 'results',
        loadComponent: () => import('./results/results-page').then((c) => c.ResultsPage),
        title: 'Résultats et suivi | OmniCare',
      }),
      doctorOnly({
        path: 'requests',
        loadComponent: () => import('./requests/requests-page').then((c) => c.RequestsPage),
        title: 'Demandes | OmniCare',
      }),
      doctorOnly({
        path: 'urgent-requests',
        providers: [
          { provide: URGENT_REQUESTS_DATA_SOURCE, useClass: UrgentRequestsDemoDataSource },
        ],
        loadComponent: () =>
          import('./urgent-requests/urgent-requests-page').then((c) => c.UrgentRequestsPage),
        title: 'Demandes urgentes | OmniCare',
      }),
      doctorOnly({
        path: 'urgent-readiness',
        loadComponent: () =>
          import('./urgent-readiness/urgent-readiness-page').then((c) => c.UrgentReadinessPage),
        title: 'Préparation aux urgences | OmniCare',
      }),
      doctorOnly({
        path: 'communication',
        loadComponent: () =>
          import('./communication/communication-page').then((c) => c.CommunicationPage),
        title: 'Communication | OmniCare',
      }),
      doctorOnly({
        path: 'history/:consultationId',
        loadComponent: () =>
          import('./history/completed-consultation-page').then((c) => c.CompletedConsultationPage),
        title: 'Consultation terminée | OmniCare',
      }),
      doctorOnly({
        path: 'history',
        loadComponent: () => import('./history/history-page').then((c) => c.HistoryPage),
        title: 'Historique | OmniCare',
      }),
      doctorOnly({
        path: 'billing',
        loadComponent: () => import('./billing/billing-page').then((c) => c.BillingPage),
        title: 'Facturation | OmniCare',
      }),
      doctorOnly({
        path: 'analytics',
        loadComponent: () => import('./analytics/analytics-page').then((c) => c.AnalyticsPage),
        title: 'Analyses | OmniCare',
      }),
      doctorOnly({
        path: 'settings',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./settings/settings-page').then((c) => c.SettingsPage),
        title: 'Paramètres | OmniCare',
      }),
    ],
  },
];
