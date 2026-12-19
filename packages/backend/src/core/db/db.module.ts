import { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import { createDbConnection } from "./connection";
import type { DbConnection } from "./db.types";

/**
 * Database module: provides the DataSource, the repository bundle and each
 * repository individually. The connection is created at most once
 * (AppDataSource.initialize is idempotent); repository providers resolve
 * lazily from the same connection, so services can depend on narrow types.
 */
export const registerDbModule = (container: Container): void => {
  let connectionPromise: Promise<DbConnection> | undefined;
  const getConnection = (): Promise<DbConnection> => (connectionPromise ??= createDbConnection());

  container.provide(DITokens.DataSource, async () => (await getConnection()).dataSource);
  container.provide(DITokens.Db, () => getConnection());
  container.provide(DITokens.BoardsRepo, async () => (await getConnection()).boards);
  container.provide(DITokens.PostsRepo, async () => (await getConnection()).posts);
  container.provide(DITokens.ChatRepo, async () => (await getConnection()).chat);
  container.provide(DITokens.MediaRepo, async () => (await getConnection()).media);
  container.provide(DITokens.SettingsRepo, async () => (await getConnection()).settings);
  container.provide(DITokens.ApiQueriesRepo, async () => (await getConnection()).apis);
  container.provide(DITokens.JournalRepo, async () => (await getConnection()).journal);
};
