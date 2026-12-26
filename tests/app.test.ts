import { beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { MemoryFoodStore } from "../src/store";
import type { Contact } from "../src/types";

describe("food backend API", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp(new MemoryFoodStore());
  });

  test("reports service health and lists seeded restaurants", async () => {
    const health = await app.request("/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", service: "food-backend" });

    const response = await app.request("/api/restaurants");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.length).toBeGreaterThanOrEqual(4);
  });

  test("exports low-cardinality route metrics and request IDs", async () => {
    const response = await app.request("/api/restaurants/spice-route");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("traceparent")).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    const metrics = await (await app.request("/metrics")).text();
    expect(metrics).toContain('food_http_requests_total{route="/api/restaurants/:id",method="GET",status="200"}');
    expect(metrics).not.toContain('route="/api/restaurants/spice-route"');
    expect(metrics).not.toContain('client_ip=');
  });

  test("creates an order and completes a dummy payment", async () => {
    const orderResponse = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        customerName: "Test Customer",
        email: "customer@example.com",
        address: "100 Test Street, Bengaluru",
        items: [{ menuItemId: "butter-chicken", quantity: 2 }]
      })
    });
    const orderBody = await orderResponse.json();
    expect(orderResponse.status).toBe(201);
    expect(orderBody.data.total).toBe(680);

    const paymentResponse = await app.request("/api/payments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderId: orderBody.data.id })
    });
    const paymentBody = await paymentResponse.json();
    expect(paymentResponse.status).toBe(201);
    expect(paymentBody.data.status).toBe("created");

    const confirmResponse = await app.request(`/api/payments/${paymentBody.data.id}/confirm`, { method: "POST" });
    expect((await confirmResponse.json()).data.status).toBe("paid");
  });

  test("creates a Dineout reservation and validates unsupported restaurants", async () => {
    const payload = { restaurantId: "spice-route", name: "Guest User", phone: "9999999999", guests: 4, date: "2026-12-01", time: "20:00" };
    const response = await app.request("/api/dineout/reservations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    expect(response.status).toBe(201);
    expect((await response.json()).data.status).toBe("confirmed");

    const invalid = await app.request("/api/dineout/reservations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...payload, restaurantId: "green-bowl" })
    });
    expect(invalid.status).toBe(400);
  });

  test("saves contact details and accepts browser POSTs from any origin", async () => {
    const store = new MemoryFoodStore();
    let saved: Contact | undefined;
    store.createContact = async (contact) => { saved = contact; return contact; };
    const previousOrigin = process.env.CORS_ORIGIN;
    process.env.CORS_ORIGIN = "*";
    try {
      const contactApp = createApp(store);
      const preflight = await contactApp.request("/api/contacts", {
        method: "OPTIONS",
        headers: { origin: "https://example.com", "access-control-request-method": "POST" }
      });
      expect(preflight.headers.get("access-control-allow-origin")).toBe("*");

      const response = await contactApp.request("/api/contacts", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://example.com" },
        body: JSON.stringify({ name: "Test User", email: "test@example.com" })
      });
      expect(response.status).toBe(201);
      expect(saved).toMatchObject({ name: "Test User", email: "test@example.com" });
      expect((await response.json()).data.id).toBe(saved?.id);

      const invalid = await contactApp.request("/api/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "A", email: "invalid" })
      });
      expect(invalid.status).toBe(400);
    } finally {
      if (previousOrigin === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = previousOrigin;
    }
  });
});
