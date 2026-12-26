type Span = Record<string, unknown>;
const queue: Span[] = [];
let flushing = false;
let dropped = 0;

function attribute(key: string, value: string | number) {
  return { key, value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value } };
}

export function newTrace(parent: string | undefined) {
  const parts = parent?.match(/^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/i);
  const traceId = parts?.[1] || crypto.randomUUID().replaceAll('-', '');
  const parentSpanId = parts?.[2];
  const spanId = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  return { traceId, parentSpanId, spanId };
}

export function recordHttpSpan(input: { traceId: string; parentSpanId?: string; spanId: string; route: string; method: string; status: number; requestId: string; clientIp: string | null; startTimeUnixNano: bigint; endTimeUnixNano: bigint }) {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  if (queue.length >= 1000) { dropped++; return; }
  queue.push({
    traceId: input.traceId, spanId: input.spanId,
    ...(input.parentSpanId ? { parentSpanId: input.parentSpanId } : {}),
    name: `${input.method} ${input.route}`, kind: 2,
    startTimeUnixNano: String(input.startTimeUnixNano), endTimeUnixNano: String(input.endTimeUnixNano),
    attributes: [attribute('http.route', input.route), attribute('http.request.method', input.method), attribute('http.response.status_code', input.status), attribute('app.request_id', input.requestId), ...(input.clientIp ? [attribute('app.observed_ip', input.clientIp)] : [])],
    status: { code: input.status >= 500 ? 2 : 1 }
  });
  if (queue.length >= 50) void flushTraces();
}

export async function flushTraces() {
  if (flushing || !queue.length || !process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  flushing = true;
  const spans = queue.splice(0, 100);
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT.replace(/\/$/, '') + '/v1/traces';
  const payload = { resourceSpans: [{ resource: { attributes: [attribute('service.name', 'food-backend'), attribute('service.namespace', 'hipal-main')] }, scopeSpans: [{ scope: { name: 'food-backend-http' }, spans }] }] };
  try {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'trace_export_failed', error: String(error), count: spans.length, dropped }));
  } finally { flushing = false; if (queue.length) void flushTraces(); }
}

if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) setInterval(() => { void flushTraces(); }, 2000);
