// Soak test template: steady load for hours to detect drift (leaks, unbounded growth).
// Watch for response time or memory climbing over time — invisible in a 20-min run.
// Usage: k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/soak.js
import http from 'k6/http';
import { sleep } from 'k6';

export const options = {
  scenarios: {
    soak: {
      executor: 'constant-vus',
      vus: 50,
      duration: '4h',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.001'],
  },
};

export default function () {
  const base = __ENV.BASE_URL || 'http://localhost:3000';
  http.get(`${base}/api/health`, { tags: { name: 'health' } });
  sleep(1);
}
