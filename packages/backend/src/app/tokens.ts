/**
 * DI tokens. Plain strings instead of classes: this stack has no decorators,
 * and string tokens keep providers serializable and easy to grep.
 */
export const Tokens = {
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
  /** modules/boards */
  BoardsService: "BoardsService",
  /** modules/chat */
  ChatService: "ChatService",
  /** modules/util */
  MetricsService: "MetricsService",
  /** modules/sync */
  SyncService: "SyncService",
  /** modules/health */
  HealthService: "HealthService",
} as const;

export type TokenName = (typeof Tokens)[keyof typeof Tokens];