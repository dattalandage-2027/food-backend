import type { MiddlewareHandler } from 'hono';
import { newTrace, recordHttpSpan } from './tracing';

const buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
type Metric = { count: number; sum: number; buckets: number[] };
const metrics = new Map<string, Metric>();

function routeName(path: string) {
  // Prefer Hono's matched route template; never put raw IDs in metric labels.
  return path.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id').replace(/\/\d+/g, '/:id');
}
function escapeLabel(value: string) { return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }

export const observeRequests: MiddlewareHandler = async (c, next) => {
  if (c.req.path === '/metrics') return next();
  const start = performance.now();
  const startTimeUnixNano = BigInt(Date.now()) * 1000000n;
  const requestId = c.req.header('x-request-id') || crypto.randomUUID();
  const trace = newTrace(c.req.header('traceparent'));
  c.header('x-request-id', requestId);
  c.header('traceparent', `00-${trace.traceId}-${trace.spanId}-01`);
  try { await next(); } finally {
    const duration = (performance.now() - start) / 1000;
    const route = routeName(c.req.routePath || c.req.path);
    const method = c.req.method;
    const status = String(c.res.status);
    const key = JSON.stringify([route, method, status]);
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    const ip = c.req.header('x-real-ip') || forwarded || null;
    const ipSource = c.req.header('x-real-ip') ? 'x-real-ip' : forwarded ? 'x-forwarded-for' : null;
    const metric = metrics.get(key) || { count: 0, sum: 0, buckets: buckets.map(() => 0) };
    metric.count++; metric.sum += duration;
    buckets.forEach((bucket, i) => { if (duration <= bucket) metric.buckets[i]++; });
    metrics.set(key, metric);
    recordHttpSpan({ ...trace, route, method, status: Number(status), requestId, clientIp: ip, startTimeUnixNano, endTimeUnixNano: startTimeUnixNano + BigInt(Math.round(duration * 1e9)) });
    console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: status.startsWith('5') ? 'error' : 'info', event: 'http_request', service: 'food-backend', request_id: requestId, trace_id: trace.traceId, method, route, status: Number(status), duration_ms: Number((duration * 1000).toFixed(3)), client_ip: ip, client_ip_source: ipSource }));
  }
};

export function renderMetrics() {
  const lines = [
    '# HELP food_http_requests_total Total HTTP requests by route, method, and status',
    '# TYPE food_http_requests_total counter',
    '# HELP food_http_request_duration_seconds Request latency in seconds',
    '# TYPE food_http_request_duration_seconds histogram'
  ];
  for (const [key, metric] of metrics) {
    const [route, method, status] = JSON.parse(key) as string[];
    const label = `route="${escapeLabel(route)}",method="${escapeLabel(method)}",status="${escapeLabel(status)}"`;
    lines.push(`food_http_requests_total{${label}} ${metric.count}`);
    buckets.forEach((bucket, i) => lines.push(`food_http_request_duration_seconds_bucket{${label},le="${bucket}"} ${metric.buckets[i]}`));
    lines.push(`food_http_request_duration_seconds_bucket{${label},le="+Inf"} ${metric.count}`);
    lines.push(`food_http_request_duration_seconds_sum{${label}} ${metric.sum}`);
    lines.push(`food_http_request_duration_seconds_count{${label}} ${metric.count}`);
  }
  return lines.join('\n') + '\n';
}
