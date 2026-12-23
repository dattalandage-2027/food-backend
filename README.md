# Food Backends

Backend services and APIs for the food platform.

## Responsibilities

- Authentication and authorization
- Restaurant and menu management
- Cart, order, and delivery workflows
- Database integration and API tests

## Related repositories

- `food-frontend` — customer-facing web application
- `jenkins-pipelines` — CI/CD pipeline definitions
- `k8s-gitops` — Kubernetes deployment configuration
- `devops-engineering-docs` — architecture and operational documentation

## Getting started

Runtime requirements, local setup, database migrations, API documentation, and testing instructions will be added when the backend stack is initialized..

## Stack

- Bun runtime
- Hono HTTP framework
- MongoDB
- Zod request validation
- Bun test runner

## Local development

```bash
cp .env.example .env
bun install
bun run dev
```

The API runs at `http://localhost:3000`. MongoDB is seeded with demo restaurants and menu items when the collections are empty.

## API routes

- `GET /health`
- `GET /api/restaurants`
- `POST /api/contacts` — accepts `{ "name": "...", "email": "..." }` and saves it in MongoDB's `contacts` collection
- `GET /api/restaurants/:id/menu`
- `POST /api/orders`
- `GET /api/orders/:id`
- `POST /api/payments`
- `POST /api/payments/:id/confirm`
- `GET /api/dineout/restaurants`
- `POST /api/dineout/reservations`
- `GET /api/dineout/reservations/:id`

Payment endpoints are intentionally dummy-only and never charge real money.
Set `CORS_ORIGIN=*` to allow browser requests from any origin; the production
GitOps Deployment uses this value.

## Tests

```bash
bun test
bun run typecheck
```

Automated tests use an in-memory store and do not need MongoDB credentials.

## Docker image

`Dockerfile` is the simple single-stage learning version. Environment values are
provided only when the container runs.

```bash
docker build --tag food-backend:local .
docker run --rm \
  --publish 3000:3000 \
  --env USE_IN_MEMORY_DB=true \
  food-backend:local
```

Build the separate multi-stage example with:

```bash
docker build \
  --file Dockerfile.multistage \
  --tag food-backend:multistage \
  .
```

Use a protected runtime secret source for `MONGODB_URI`; never build it into the
image or commit it to Git.
