import type { DataSource } from "typeorm";
import type { HealthCheckResult } from "./util.types";

/**
 * Liveness/readiness check: reports database connectivity. Formerly the
 * health module; merged into the util module.
 */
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
