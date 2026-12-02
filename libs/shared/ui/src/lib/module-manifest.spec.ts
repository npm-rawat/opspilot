import { manifestRoutes } from './module-manifest';

describe('manifestRoutes', () => {
    it('turns each manifest into a lazy route', () => {
        const loadChildren = () => Promise.resolve([]);
        const routes = manifestRoutes([
            {
                id: 'demo',
                title: 'Demo',
                icon: 'inbox',
                roles: ['agent'],
                loadChildren,
            },
        ]);
        expect(routes).toEqual([{ path: 'demo', title: 'Demo', loadChildren }]);
    });
});
