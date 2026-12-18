import { MigrationInterface, QueryRunner, Table, TableColumn, TableIndex } from "typeorm";

const REPLICATION_TABLES = [
  "Board",
  "Post",
  "Media",
  "ChatProfile",
  "ChatFolder",
  "ProfileThreadState",
  "ProfileOwnPost",
] as const;

/**
 * Removes the P2P replication subsystem: the SyncChangeLog table and the
 * revision/originNodeId replication columns. The syncId dedupe keys and
 * updatedAt timestamps are kept (they are used by the regular sync path).
 */
export class RemoveP2pReplication1700000000009 implements MigrationInterface {
  name = "RemoveP2pReplication1700000000009";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of REPLICATION_TABLES) {
      if (await queryRunner.hasColumn(table, "originNodeId")) {
        await queryRunner.dropColumn(table, "originNodeId");
      }
      if (await queryRunner.hasColumn(table, "revision")) {
        await queryRunner.dropColumn(table, "revision");
      }
    }

    if (await queryRunner.hasTable("SyncChangeLog")) {
      // dropTable also drops the table's indices (from cached metadata)
      await queryRunner.dropTable("SyncChangeLog", true);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of REPLICATION_TABLES) {
      if (!(await queryRunner.hasColumn(table, "revision"))) {
        await queryRunner.addColumn(
          table,
          new TableColumn({ name: "revision", type: "integer", default: 0, isNullable: false }),
        );
      }
      if (!(await queryRunner.hasColumn(table, "originNodeId"))) {
        await queryRunner.addColumn(
          table,
          new TableColumn({ name: "originNodeId", type: "text", isNullable: true }),
        );
      }
    }

    if (!(await queryRunner.hasTable("SyncChangeLog"))) {
      await queryRunner.createTable(
        new Table({
          name: "SyncChangeLog",
          columns: [
            {
              name: "revision",
              type: "integer",
              isPrimary: true,
              isGenerated: true,
              generationStrategy: "increment",
            },
            { name: "tableName", type: "text", isNullable: false },
            { name: "recordKey", type: "text", isNullable: false },
            { name: "op", type: "text", isNullable: false },
            { name: "originNodeId", type: "text", isNullable: false },
            { name: "updatedAt", type: "integer", isNullable: false },
            { name: "createdAt", type: "integer", isNullable: false },
          ],
        }),
        true,
      );
      await queryRunner.createIndex(
        "SyncChangeLog",
        new TableIndex({ name: "IDX_SyncChangeLog_createdAt", columnNames: ["createdAt"] }),
      );
      await queryRunner.createIndex(
        "SyncChangeLog",
        new TableIndex({ name: "IDX_SyncChangeLog_table_key", columnNames: ["tableName", "recordKey"] }),
      );
    }
  }
}
