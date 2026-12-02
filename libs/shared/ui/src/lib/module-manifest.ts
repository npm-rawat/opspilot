import type { Route } from '@angular/router';

/** What a feature module gives the shell. The nav and routes are built from this. */
export interface ModuleManifest {
    /** Also the route path. */
    readonly id: string;
    readonly title: string;
    /** Material icon ligature. */
    readonly icon: string;
    readonly roles: readonly ('agent' | 'admin')[];
    readonly loadChildren: NonNullable<Route['loadChildren']>;
}

export function manifestRoutes(manifests: readonly ModuleManifest[]): Route[] {
    return manifests.map(({ id, title, loadChildren }) => ({
        path: id,
        title,
        loadChildren,
    }));
}
