import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';

import { AuthService } from '../core/auth/auth.service';

/** No login screen: any entry URL opens (or keeps) the doctor session and lands on Accueil. */
const enterDoctorWorkspace: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.authenticated()) auth.loginAsWorkspaceRole('DOCTOR');
  return inject(Router).parseUrl('/doctor/command');
};

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../core/shell/application-shell').then((component) => component.ApplicationShell),
    children: [
      {
        path: 'doctor',
        loadChildren: () =>
          import('../features/doctor/doctor.routes').then((routes) => routes.DOCTOR_ROUTES),
      },
      {
        path: 'verifier/:ref',
        loadComponent: () =>
          import('../features/verification/artifact-verification-page').then(
            (component) => component.ArtifactVerificationPage,
          ),
        title: 'Vérification d’un document OmniCare',
      },
      { path: '**', canActivate: [enterDoctorWorkspace], children: [] },
    ],
  },
];
