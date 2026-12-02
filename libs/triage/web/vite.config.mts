/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';

export default defineConfig(() => ({
    root: import.meta.dirname,
    cacheDir: '../../../node_modules/.vite/libs/triage/web',
    resolve: {
        tsconfigPaths: true,
    },
    plugins: [angular({ tsconfig: `${import.meta.dirname}/tsconfig.spec.json` })],
    // Uncomment this if you are using workers.
    // worker: {
    //  plugins: [],
    // },
    test: {
        name: 'triage-web',
        watch: false,
        passWithNoTests: true,
        globals: true,
        environment: 'jsdom',
        include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
        setupFiles: ['src/test-setup.ts'],
        reporters: ['default'],
        coverage: {
            reportsDirectory: '../../../coverage/libs/triage/web',
            provider: 'v8' as const,
        },
    },
}));
