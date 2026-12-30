// Stress test template: ramp until failure to find the breaking point.
// Use ramping-arrival-rate, NOT ramping-vus — arrival rate keeps pushing as the system slows.
// Usage: k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/stress.ts
import http from 'k6/http';
import type { Options } from 'k6/options';

export const options: Options = {
  scenarios: {
    ramp: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 5000,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '2m', target: 100 },
        { duration: '2m', target: 200 },
        { duration: '2m', target: 400 },
        { duration: '2m', target: 800 },
      ],
    },
  },
  // No pass/fail thresholds: the point is to observe where it breaks.
};

export default function (): void {
  const base: string = __ENV.BASE_URL || 'http://localhost:3000';
  http.get(`${base}/api/health`, { tags: { name: 'health' } });
}
