import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { moduleManifests } from './module-manifests';

describe('App', () => {
    it('builds the tabs from the module manifests', async () => {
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
        // The tickets module has two tabs, and Settings closes the row.
        expect(Array.from(links, (link) => link.getAttribute('href'))).toEqual([
            '/triage',
            '/triage',
            ...moduleManifests.slice(1).map((module) => `/${module.id}`),
            '/settings',
        ]);
    });
});
