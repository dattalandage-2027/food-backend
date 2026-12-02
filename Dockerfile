# Single-stage: Bun installs, builds, and runs the backend.

# FROM selects an image containing Bun.
FROM oven/bun:1.4.4-alpine

# WORKDIR selects /app inside the image.
WORKDIR /app

# COPY moves dependency files first so installation can be cached.
COPY package.json bun.lock ./

# RUN installs dependencies exactly as recorded in bun.lock.
RUN bun install --frozen-lockfile

# COPY moves TypeScript source into the image.
COPY src ./src

# RUN performs the real build and creates /app/dist/server.js.
RUN bun run build

# EXPOSE documents port 3000; it does not publish the port.
EXPOSE 3000

# USER prevents the application from running as root.
USER bun

# CMD runs the bundled server artifact.
CMD ["bun", "dist/server.js"]
