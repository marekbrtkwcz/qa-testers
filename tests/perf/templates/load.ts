// Load test template: steady state at expected peak concurrency.
// Usage: k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/load.ts
import http from 'k6/http';
import { check, sleep } from 'k6';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import type { Options } from 'k6/options';

export const options: Options = {
  scenarios: {
    steady: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },   // ramp up
        { duration: '10m', target: 100 },   // steady state — the number that matters
        { duration: '2m', target: 0 },     // ramp down
      ],
    },
  },
  thresholds: {
    checks: ['rate==1'],
    http_req_duration: ['p(95)<500', 'p(99)<1500'],
    http_req_failed: ['rate<0.001'],
  },
};

export default function (): void {
  const base: string = __ENV.BASE_URL || 'http://localhost:3000';
  const res = http.get(`${base}/api/health`, { tags: { name: 'health' } });
  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(randomIntBetween(1, 5));
}
