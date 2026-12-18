import type { DataSource } from "typeorm";

export type HealthCheckResult = { ok: true; db: "up" } | { ok: false; db: "down" };

/** Liveness/readiness check: reports database connectivity. */
export class HealthService {
  constructor(private readonly dataSource: DataSource) {}

  async check(): Promise<HealthCheckResult> {
    try {
      await this.dataSource.query("SELECT 1");
      return { ok: true, db: "up" };
    } catch {
      return { ok: false, db: "down" };
    }
  }
}