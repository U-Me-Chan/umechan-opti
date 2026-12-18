import "reflect-metadata";
import cluster from "node:cluster";
import os from "node:os";
import { runApi, runSyncLoop } from "./app/runners";
import {
  handleForceSyncMessage,
  requestForceSyncFromPrimary,
} from "./cluster/ipc";
import { createSyncLock } from "./cluster/syncLock";
import { createSyncService } from "./modules/sync";
import { pissykakaApi } from "./core/config";
import { logger } from "./core/logger";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL environment variable is required!");
  process.exit(1);
}

if (process.argv.includes("--help")) {
  const help = [
    `${process.env.npm_package_name}@${process.env.npm_package_version}`,
    "",
    "Cluster mode: N API workers (one per CPU core) + sync in primary.",
    "",
    "Usage:",
    "",
    "pnpm run start:cluster",
    "CLUSTER_WORKERS=2 pnpm run start:cluster   override worker count",
    "",
    "Flags (primary only):",
    "  --no-full-sync       disable full sync",
    "",
    "For configuration look at .env.example file",
  ];
  console.log(help.join("\n"));
  process.exit(0);
}

const workerCount = Number(process.env.CLUSTER_WORKERS) || os.cpus().length;
const noFullSync = process.argv.includes("--no-full-sync");

const liveWorkers = new Set<number>();
let shutdownStarted = false;
let workersDrainedCheck: (() => void) | null = null;

const forkWorker = () => {
  const worker = cluster.fork({ SKIP_MIGRATIONS: "1" });
  liveWorkers.add(worker.id);
  return worker;
};

const runPrimary = async () => {
  logger.info(`[Cluster] Primary starting with ${workerCount} workers`);

  for (let i = 0; i < workerCount; i++) {
    forkWorker();
  }

  const listeningWorkers = new Set<number>();

  cluster.on("listening", (worker, address) => {
    listeningWorkers.add(worker.id);
    logger.info(`[Cluster] Worker ${worker.process.pid} listening on ${JSON.stringify(address)}`);
  });

  cluster.on("exit", (worker, code, signal) => {
    liveWorkers.delete(worker.id);
    workersDrainedCheck?.();
    // During shutdown we deliberately stop workers; never restart them.
    if (shutdownStarted) {
      return;
    }
    const wasListening = listeningWorkers.delete(worker.id);
    if (signal === "SIGTERM") {
      return;
    }
    if (!wasListening && code === 1) {
      logger.error(`[Cluster] Worker ${worker.process.pid} failed to start, not restarting`);
      return;
    }
    logger.warn(
      `[Cluster] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}), restarting`,
    );
    forkWorker();
  });

  const shutdown = () => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    logger.info("[Cluster] Primary shutting down workers");
    // Exit as soon as every worker has exited; hard fallback after 10s.
    const fallback = setTimeout(() => process.exit(0), 10_000);
    workersDrainedCheck = () => {
      if (liveWorkers.size === 0) {
        clearTimeout(fallback);
        process.exit(0);
      }
    };
    for (const id in cluster.workers) {
      cluster.workers[id]?.kill("SIGTERM");
    }
    workersDrainedCheck();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  const withSyncLock = createSyncLock();
  const syncService = await createSyncService(pissykakaApi);

  cluster.on("message", (worker, msg) => {
    handleForceSyncMessage(worker, msg, syncService, withSyncLock);
  });

  await runSyncLoop({ noFullSync }, syncService, withSyncLock, {
    shouldStop: () => shutdownStarted,
  });
};

const runWorker = async () => {
  logger.info(`[Cluster] Worker ${process.pid} starting API (api-only)`);
  await runApi({ apiOnly: true, requestForceSync: requestForceSyncFromPrimary });
};

if (cluster.isPrimary) {
  runPrimary().catch((err) => {
    logger.error(`[Cluster] Primary failed: ${err}`);
    process.exit(1);
  });
} else {
  runWorker().catch((err) => {
    logger.error(`[Cluster] Worker failed: ${err}`);
    process.exit(1);
  });
}
