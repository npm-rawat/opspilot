import type { Route } from '@angular/router';
import { manifestRoutes } from '@opspilot/shared/ui';
import { Home } from './home/home';
import { moduleManifests } from './module-manifests';

export const appRoutes: Route[] = [
    { path: '', title: 'OpsPilot', component: Home },
    ...manifestRoutes(moduleManifests),
    { path: '**', redirectTo: '' },
];
