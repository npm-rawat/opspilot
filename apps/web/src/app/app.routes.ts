import type { Route } from '@angular/router';
import { manifestRoutes, signedIn } from '@opspilot/shared/ui';
import { Home } from './home/home';
import { Login } from './login/login';
import { moduleManifests } from './module-manifests';

export const appRoutes: Route[] = [
    { path: '', title: 'OpsPilot', component: Home },
    { path: 'login', title: 'Sign in', component: Login },
    {
        path: 'settings',
        title: 'Settings',
        canActivate: [signedIn],
        loadComponent: () => import('./settings/settings').then((m) => m.SettingsPage),
    },
    ...manifestRoutes(moduleManifests).map((route) => ({
        ...route,
        canActivate: [signedIn],
    })),
    { path: '**', redirectTo: '' },
];
