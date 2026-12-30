// Spike test template: sudden surge then recovery.
// The recovery window (final baseline) is the important part — many systems never recover.
// Usage: k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/spike.ts
import http from 'k6/http';
import type { Options } from 'k6/options';

const BASE: string = __ENV.BASE_URL || 'http://localhost:3000';

// Two scenarios so each phase carries its own `phase` tag and the per-phase
// thresholds below actually see samples. A single scenario cannot tag per
// stage, and a submetric threshold with zero samples passes SILENTLY in k6
// (p(95)=0s, exit 0) — which would make the recovery check a no-op.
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
      ],
      exec: 'spikeTraffic',
      tags: { phase: 'spike' },
    },
    recovery: {
      executor: 'constant-arrival-rate',
      rate: 20,
      timeUnit: '1s',
      duration: '4m',          // back at baseline: did it actually recover?
      preAllocatedVUs: 50,
      maxVUs: 200,
      startTime: '5m30s',      // starts exactly when the spike stages end
      exec: 'recoveryTraffic',
      tags: { phase: 'recovery' },
    },
  },
  thresholds: {
    'http_req_duration{phase:spike}': ['p(95)<2000'],
    'http_req_duration{phase:recovery}': ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

export function spikeTraffic(): void {
  http.get(`${BASE}/api/health`, { tags: { name: 'health' } });
}

export function recoveryTraffic(): void {
  http.get(`${BASE}/api/health`, { tags: { name: 'health' } });
}
