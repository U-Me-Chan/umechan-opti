import { MigrationInterface, QueryRunner, Table, TableIndex } from "typeorm";

/**
 * Creates the universal sync change journal.
 *
 * The journal is append-only and table-agnostic: each row stores one record's
 * change as a JSON column-diff (`changes`), so it can record edits to any table
 * and any column without a schema change. It exists because the sync performs
 * blind upserts and would otherwise overwrite old values (a post moved between
 * boards, an edited message, a removed media row) with no trace.
 */
export class SyncChangeJournal1700000000010 implements MigrationInterface {
  name = "SyncChangeJournal1700000000010";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: "SyncChangeJournal",
        columns: [
          { name: "id", type: "integer", isPrimary: true, isGenerated: true, generationStrategy: "increment" },
          { name: "createdAt", type: "integer", isNullable: false },
          { name: "syncRunId", type: "text", isNullable: false },
          { name: "tableName", type: "text", isNullable: false },
          { name: "recordKey", type: "text", isNullable: false },
          { name: "op", type: "text", isNullable: false },
          { name: "changes", type: "text", isNullable: false },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      "SyncChangeJournal",
      new TableIndex({ name: "IDX_SyncChangeJournal_createdAt", columnNames: ["createdAt"] }),
    );
    await queryRunner.createIndex(
      "SyncChangeJournal",
      new TableIndex({ name: "IDX_SyncChangeJournal_table_key", columnNames: ["tableName", "recordKey"] }),
    );
    await queryRunner.createIndex(
      "SyncChangeJournal",
      new TableIndex({ name: "IDX_SyncChangeJournal_syncRunId", columnNames: ["syncRunId"] }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("SyncChangeJournal", true);
  }
}
