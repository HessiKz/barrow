import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '5s', target: 5 },
    { duration: '10s', target: 20 },
    { duration: '5s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.1'],
  },
};

const BASE_URL = 'http://localhost:3000';

// Use unique phone numbers to avoid rate-limiting
function randomPhone() {
  return '09' + String(10000000 + Math.floor(Math.random() * 90000000));
}

export default function () {
  const phone = randomPhone();
  const payload = JSON.stringify({ phone, purpose: 'registration' });
  const res = http.post(`${BASE_URL}/api/otp/request`, payload, {
    headers: { 'Content-Type': 'application/json' },
  });
  check(res, {
    'status is 200': (r) => r.status === 200,
    'response has success': (r) => r.json('success') === true,
  });
  sleep(0.5);
}
