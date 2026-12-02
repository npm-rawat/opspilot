import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { moduleManifests } from '../module-manifests';

@Component({
    selector: 'ops-home',
    imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule],
    templateUrl: './home.html',
    styleUrl: './home.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
    protected readonly modules = moduleManifests;
}
