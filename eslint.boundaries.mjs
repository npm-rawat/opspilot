/**
 * Module boundaries, enforced by `@nx/enforce-module-boundaries`.
 * Every project carries one `scope:`, one `type:` and one `platform:` tag,
 * and must satisfy the constraint for each of its tags.
 */
const only = (sourceTag, ...onlyDependOnLibsWithTags) => ({
    sourceTag,
    onlyDependOnLibsWithTags,
});

export const depConstraints = [
    // A module imports itself and `shared`, never another module.
    // New module: add one `scope:<name>` line here.
    only('scope:app', '*'),
    only('scope:shared', 'scope:shared'),
    only('scope:triage', 'scope:triage', 'scope:shared'),

    // Layers: nothing depends on an app, contracts stay at the bottom.
    only('type:app', 'type:web', 'type:api', 'type:contracts', 'type:shared'),
    only('type:web', 'type:web', 'type:contracts', 'type:shared'),
    only('type:api', 'type:api', 'type:contracts', 'type:shared'),
    only('type:shared', 'type:shared', 'type:contracts'),
    only('type:contracts', 'type:contracts'),

    // Browser code never imports server code, and the other way round.
    only('platform:web', 'platform:web', 'platform:neutral'),
    only('platform:server', 'platform:server', 'platform:neutral'),
    only('platform:neutral', 'platform:neutral'),
];
