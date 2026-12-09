/** `pnpm db:smoke`: checks a running API on a migrated and seeded database. */
import { DemoLoginResponse } from '@opspilot/shared/contracts';
import { TicketDetail, TicketListResponse } from '@opspilot/triage/contracts';

const API = process.env['API_URL'] || 'http://localhost:3000/api/v1';

async function waitForApi(): Promise<void> {
    for (let attempt = 0; attempt < 60; attempt++) {
        const up = await fetch(`${API}/health`).then(
            (res) => res.ok,
            () => false,
        );
        if (up) return;
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`No API at ${API}`);
}

async function json(path: string, init?: RequestInit): Promise<unknown> {
    const res = await fetch(`${API}${path}`, init);
    if (!res.ok) throw new Error(`${path} answered ${res.status}: ${await res.text()}`);
    return res.json();
}

async function main(): Promise<void> {
    await waitForApi();
    const { token } = DemoLoginResponse.parse(
        await json('/auth/demo', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ role: 'agent' }),
        }),
    );
    const auth = { headers: { authorization: `Bearer ${token}` } };
    const list = TicketListResponse.parse(
        await json('/tickets?sort=-priority&q=a', auth),
    );
    const all = TicketListResponse.parse(await json('/tickets', auth));
    if (all.total !== 500) throw new Error(`Expected 500 tickets, found ${all.total}`);
    const detail = TicketDetail.parse(await json(`/tickets/${list.items[0].id}`, auth));
    console.log(`OK: ${all.total} tickets; opened "${detail.subject}"`);
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
