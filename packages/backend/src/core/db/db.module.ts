import { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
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

  container.provide(Tokens.DataSource, async () => (await getConnection()).dataSource);
  container.provide(Tokens.Db, () => getConnection());
  container.provide(Tokens.BoardsRepo, async () => (await getConnection()).boards);
  container.provide(Tokens.PostsRepo, async () => (await getConnection()).posts);
  container.provide(Tokens.ChatRepo, async () => (await getConnection()).chat);
  container.provide(Tokens.MediaRepo, async () => (await getConnection()).media);
  container.provide(Tokens.SettingsRepo, async () => (await getConnection()).settings);
  container.provide(Tokens.ApiQueriesRepo, async () => (await getConnection()).apis);
};