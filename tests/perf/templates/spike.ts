// Spike test template: sudden surge then recovery.
// The recovery window (final baseline) is the important part — many systems never recover.
// Usage: k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/spike.ts
import http from 'k6/http';
import type { Options } from 'k6/options';

export const options: Options = {
  scenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 20,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 4000,
      stages: [
        { duration: '2m', target: 20 },     // baseline
        { duration: '30s', target: 600 },  // the campaign email lands
        { duration: '3m', target: 600 },    // sustained spike
        { duration: '1m', target: 20 },    // recovery
        { duration: '3m', target: 20 },     // did it actually recover?
      ],
    },
  },
  thresholds: {
    'http_req_duration{phase:recovery}': ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

export default function (): void {
  const base: string = __ENV.BASE_URL || 'http://localhost:3000';
  http.get(`${base}/api/health`, { tags: { name: 'health' } });
}
