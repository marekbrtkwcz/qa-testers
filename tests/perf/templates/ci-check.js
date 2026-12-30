// CI regression check template: short, modest load, generous thresholds.
// Catches a 10x regression, not capacity. Run in CI on every PR.
// Usage: k6 run --env BASE_URL=$STAGING_URL tests/perf/templates/ci-check.js --summary-export=summary.json
import http from 'k6/http';
import { sleep } from 'k6';

export const options = {
  vus: 10,
  duration: '1m',
  thresholds: {
    http_req_duration: ['p(95)<2000'],  // generous: 4x the SLO, catches order-of-magnitude regressions
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const base = __ENV.BASE_URL || 'http://localhost:3000';
  http.get(`${base}/api/health`, { tags: { name: 'health' } });
  sleep(1);
}
