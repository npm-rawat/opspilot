import { TestBed } from '@angular/core/testing';
import { TriageHome } from './triage-home';

describe('TriageHome', () => {
    it('renders the module heading', async () => {
        const fixture = TestBed.createComponent(TriageHome);
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain(
            'Triage',
        );
    });
});
