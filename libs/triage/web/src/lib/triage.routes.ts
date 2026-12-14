import type { Route } from '@angular/router';
import { TicketDetailPage } from './pages/ticket-detail';
import { TicketList } from './pages/ticket-list';

export const triageRoutes: Route[] = [
    // The same ticket on a page of its own, at a link to share.
    {
        path: 'browse/:id',
        title: 'Ticket',
        component: TicketDetailPage,
        data: { full: true },
    },
    {
        path: '',
        component: TicketList,
        // A ticket opens as a panel over the list.
        children: [
            {
                path: 'tickets/:id',
                title: 'Ticket',
                component: TicketDetailPage,
                canDeactivate: [
                    (page: TicketDetailPage, _route, _state, next) =>
                        page.leave(next.url),
                ],
            },
        ],
    },
];
