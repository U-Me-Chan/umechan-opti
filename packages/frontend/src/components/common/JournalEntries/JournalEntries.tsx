import type { EpdsJournalEntry } from "@umechan/shared";
import { formatJournalTime, stringifyChangeValue } from "@/app/journal/journal.core";
import styles from "./JournalEntries.module.css";

type Props = {
  items: EpdsJournalEntry[];
  /** Shown when the page has no rows ("журнал пуст" vs "ничего не найдено"). */
  emptyText: string;
};

/**
 * Server-rendered list of journal rows, newest first (the API guarantees the
 * order). Each row: timestamp, op badge, table, record key, sync run id, then
 * the per-column old -> new diff. DELETE rows have no `new` value (the row is
 * gone); UPDATE rows render both sides.
 */
export const JournalEntries = ({ items, emptyText }: Props) => {
  if (items.length === 0) {
    return <p className={styles.empty}>{emptyText}</p>;
  }

  return (
    <div className={styles.list}>
      {items.map((entry) => (
        <article key={entry.id} className={styles.entry}>
          <header className={styles.header}>
            <time className={styles.time}>{formatJournalTime(entry.createdAt)}</time>
            <span className={entry.op === "DELETE" ? styles.badgeDelete : styles.badgeUpdate}>{entry.op}</span>
            <span className={styles.tableName}>{entry.tableName}</span>
            <code className={styles.recordKey}>{entry.recordKey}</code>
            <code className={styles.runId}>{entry.syncRunId}</code>
          </header>
          <div className={styles.changes}>
            {Object.entries(entry.changes).map(([field, change]) => (
              <div key={field} className={styles.changeRow}>
                <span className={styles.fieldName}>{field}</span>
                <span className={styles.oldValue}>{stringifyChangeValue(change.old)}</span>
                {change.new !== undefined ? (
                  <>
                    <span className={styles.arrow}>&rarr;</span>
                    <span className={styles.newValue}>{stringifyChangeValue(change.new)}</span>
                  </>
                ) : (
                  <span className={styles.deletedMark}>(удалено)</span>
                )}
              </div>
            ))}
            {Object.keys(entry.changes).length === 0 && (
              <span className={styles.empty}>нет изменений полей</span>
            )}
          </div>
        </article>
      ))}
    </div>
  );
};
