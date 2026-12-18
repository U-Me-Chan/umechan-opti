/**
 * DI tokens. Plain strings instead of classes: this stack has no decorators,
 * and string tokens keep providers serializable and easy to grep.
 */
export const Tokens = {
  /** TypeORM DataSource (core/db). */
  DataSource: "DataSource",
  /** Assembled repository bundle (core/db). */
  Db: "Db",
  /** modules/boards */
  BoardsService: "BoardsService",
  /** modules/chat */
  ChatService: "ChatService",
  /** modules/util */
  MetricsService: "MetricsService",
  /** modules/sync */
  SyncService: "SyncService",
} as const;

export type TokenName = (typeof Tokens)[keyof typeof Tokens];