export type HealthCheckResult = { ok: true; db: "up" } | { ok: false; db: "down" };
