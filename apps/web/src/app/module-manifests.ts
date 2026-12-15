import type { ModuleManifest } from '@opspilot/shared/ui';
import { TRIAGE_MODULE_ID } from '@opspilot/triage/contracts/module-id';

/** Adding a module means adding one entry here. Feature code stays lazy-loaded. */
export const moduleManifests: readonly ModuleManifest[] = [
    {
        id: TRIAGE_MODULE_ID,
        title: 'Triage',
        icon: 'support_agent',
        roles: ['agent', 'admin'],
        loadChildren: () => import('@opspilot/triage/web').then((m) => m.triageRoutes),
    },
    {
        id: 'dashboard',
        title: 'Dashboard',
        icon: 'bar_chart',
        roles: ['agent', 'admin'],
        loadChildren: () => import('@opspilot/triage/web').then((m) => m.dashboardRoutes),
    },
];
