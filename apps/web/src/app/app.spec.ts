import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { moduleManifests } from './module-manifests';

describe('App', () => {
    it('builds the nav from the module manifests', async () => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        const fixture = TestBed.createComponent(App);
        await fixture.whenStable();
        const links = (fixture.nativeElement as HTMLElement).querySelectorAll('nav a');
        expect(links.length).toBe(moduleManifests.length);
        expect(links[0].getAttribute('href')).toBe('/triage');
    });
});
