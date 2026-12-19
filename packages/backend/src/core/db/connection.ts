import { skipMigrations } from "@/core/config";
import { AppDataSource } from "./dataSource";
import { runMigrations } from "./runMigrations";
import { dbModelApis } from "./repositories/apis";
import { dbModelBoards } from "./repositories/boards";
import { dbModelMedia } from "./repositories/media";
import { dbModelPosts } from "./repositories/posts";
import { dbModelSettings } from "./repositories/settings";
import { dbModelChat } from "./repositories/chat";
import { dbModelJournal } from "./repositories/journal";

export const createDbConnection = async () => {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
    if (!skipMigrations) {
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
    journal: dbModelJournal(AppDataSource),
  };
};
