import { AppDataSource } from "./dataSource";
import { runMigrations } from "./runMigrations";
import { dbModelApis } from "./repositories/apis";
import { dbModelBoards } from "./repositories/boards";
import { dbModelMedia } from "./repositories/media";
import { dbModelPosts } from "./repositories/posts";
import { dbModelSettings } from "./repositories/settings";
import { dbModelChat } from "./repositories/chat";

export const createDbConnection = async () => {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
    if (process.env.SKIP_MIGRATIONS !== "1") {
      await runMigrations();
    }
    await AppDataSource.query("PRAGMA optimize");
  }

  return {
    dataSource: AppDataSource,
    settings: dbModelSettings(AppDataSource),
    boards: dbModelBoards(AppDataSource),
    media: dbModelMedia(AppDataSource),
    posts: dbModelPosts(AppDataSource),
    apis: dbModelApis(AppDataSource),
    chat: dbModelChat(AppDataSource),
  };
};

export type DbConnection = Awaited<ReturnType<typeof createDbConnection>>;
