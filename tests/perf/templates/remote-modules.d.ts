// k6 supports remote (https) module imports at runtime via esbuild, but TypeScript
// cannot resolve them. Declare them as `any` so `npx tsc --noEmit` passes.
declare module 'https://jslib.k6.io/*';
