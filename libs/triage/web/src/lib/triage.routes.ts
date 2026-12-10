import type { Route } from '@angular/router';
import { TicketDetailPage } from './pages/ticket-detail';
import { TicketList } from './pages/ticket-list';

export const triageRoutes: Route[] = [
    {
        path: '',
        component: TicketList,
        // A ticket opens as a panel over the list.
        children: [
            {
                path: 'tickets/:id',
                title: 'Ticket',
                component: TicketDetailPage,
                canDeactivate: [(page: TicketDetailPage) => page.leave()],
            },
        ],
    },
];
