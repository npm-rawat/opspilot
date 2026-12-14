import { TestBed } from '@angular/core/testing';
import { ConfidenceFilter, type ConfidenceRange } from './confidence-filter';

describe('ConfidenceFilter', () => {
    const scores = Array<number>(101).fill(0);
    scores[60] = 2;
    scores[95] = 3;

    it('counts a quick range and picks it', async () => {
        const fixture = TestBed.createComponent(ConfidenceFilter);
        fixture.componentRef.setInput('scores', scores);
        const picked: ConfidenceRange[] = [];
        fixture.componentInstance.rangeChange.subscribe((r) => picked.push(r));
        await fixture.whenStable();
        const element = fixture.nativeElement as HTMLElement;
        const sure = [...element.querySelectorAll('button')].find((b) =>
            b.textContent!.includes('Sure'),
        )!;

        expect(element.querySelector('p')!.textContent).toContain('5');
        expect(sure.textContent).toContain('3');
        sure.click();
        const bars = element.querySelectorAll<HTMLButtonElement>('.bars button');
        expect(bars[0].disabled).toBe(true);
        bars[12].click();
        expect(picked).toEqual([
            { min: 90, max: 100 },
            { min: 60, max: 64 },
        ]);
    });
});
