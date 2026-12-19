/**
 * DI tokens. Plain strings instead of classes: this stack has no decorators,
 * and string tokens keep providers serializable and easy to grep.
 */
export const DITokens = {
  /** TypeORM DataSource (core/db). */
  DataSource: "DataSource",
  /** Assembled repository bundle (core/db). */
  Db: "Db",
  /** Individual repositories (core/db). */
  BoardsRepo: "BoardsRepo",
  PostsRepo: "PostsRepo",
  ChatRepo: "ChatRepo",
  MediaRepo: "MediaRepo",
  SettingsRepo: "SettingsRepo",
  ApiQueriesRepo: "ApiQueriesRepo",
  JournalRepo: "JournalRepo",
  /** modules/boards */
  BoardsService: "BoardsService",
  /** modules/chat */
  ChatService: "ChatService",
  /** modules/sync */
  SyncService: "SyncService",
  /** modules/util (health probe + sync change journal read) */
  HealthService: "HealthService",
} as const;
