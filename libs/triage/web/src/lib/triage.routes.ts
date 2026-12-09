import type { Route } from '@angular/router';
import { TicketDetailPage } from './pages/ticket-detail';
import { TicketList } from './pages/ticket-list';

export const triageRoutes: Route[] = [
    { path: '', component: TicketList },
    { path: 'tickets/:id', title: 'Ticket', component: TicketDetailPage },
];
