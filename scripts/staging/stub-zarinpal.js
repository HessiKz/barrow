// Local stand-in for ZarinPal's v4 request.json / verify.json. Staging only.
// Also the API's only way out: a CONNECT proxy limited to the hosts in argv[4].
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const port = Number(process.argv[2] || 18081);
const app = process.argv[3] || 'http://localhost:13000';
const allowed = new Set((process.argv[4] || '').split(',').filter(Boolean));

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (data) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data, errors: [] }));
    };
    console.log(new Date().toISOString(), req.method, req.url);
    // Stand-in for the bank page: choose to pay or cancel.
    const startPay = req.url.match(/^\/pg\/StartPay\/([A-Za-z0-9-]+)$/);
    if (req.method === 'GET' && startPay) {
      const back = (s) => `${app}/payment/callback?Authority=${startPay[1]}&Status=${s}`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<h1>Staging gateway</h1><p><a id="pay" href="${back('OK')}">Pay</a> <a id="cancel" href="${back('NOK')}">Cancel</a></p>`);
    }
    if (req.url.endsWith('/request.json')) {
      return send({ code: 100, message: 'Success', authority: 'S' + crypto.randomBytes(18).toString('hex').slice(0, 35) });
    }
    if (req.url.endsWith('/verify.json')) {
      return send({ code: 100, message: 'Verified', ref_id: crypto.randomInt(10000000, 99999999) });
    }
    res.writeHead(404);
    res.end();
  });
});

server.on('connect', (req, client, head) => {
  const [host, p] = req.url.split(':');
  if (!allowed.has(host) || p !== '443') {
    console.log(new Date().toISOString(), 'BLOCKED', req.url);
    return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  }
  console.log(new Date().toISOString(), 'CONNECT', req.url);
  const upstream = net.connect(443, host, () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  });
  upstream.on('error', () => client.destroy());
  client.on('error', () => upstream.destroy());
});
server.listen(port, '127.0.0.1');
