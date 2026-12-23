import type { EpdsJournalQuery } from "@umechan/shared";
import { epochMsToDatetimeLocal } from "@/app/journal/journal.core";
import styles from "./JournalFilters.module.css";

type Props = { query: EpdsJournalQuery };

const LIMIT_OPTIONS = [20, 50, 100, 500];

/**
 * Filter form for the journal page. A plain `<form method="get">` — no client
 * JS, no hydration: the browser navigates to /journal?<filters> and Next SSRs
 * the result. Empty inputs submit as empty strings; the page sanitizes them
 * away before the API call (the backend rejects empty filter values).
 */
export const JournalFilters = ({ query }: Props) => {
  const effectiveLimit = query.limit ?? 50;
  // A hand-typed limit outside the preset list stays selectable so the form
  // never silently resets the user's page size on submit.
  const limitOptions = LIMIT_OPTIONS.includes(effectiveLimit)
    ? LIMIT_OPTIONS
    : [effectiveLimit, ...LIMIT_OPTIONS];

  return (
    <form method="get" action="/journal" className={styles.root}>
      <label className={styles.field}>
        <span>op</span>
        <select name="op" defaultValue={query.op ?? ""}>
          <option value="">все</option>
          <option value="UPDATE">UPDATE</option>
          <option value="DELETE">DELETE</option>
        </select>
      </label>
      <label className={styles.field}>
        <span>таблица</span>
        <input name="table_name" type="text" placeholder="Post" defaultValue={query.tableName ?? ""} maxLength={64} />
      </label>
      <label className={styles.field}>
        <span>record_key</span>
        <input name="record_key" type="text" defaultValue={query.recordKey ?? ""} maxLength={64} />
      </label>
      <label className={styles.field}>
        <span>sync_run_id</span>
        <input name="sync_run_id" type="text" defaultValue={query.syncRunId ?? ""} maxLength={128} />
      </label>
      <label className={styles.field}>
        <span>с</span>
        <input
          name="created_from"
          type="datetime-local"
          defaultValue={query.createdFrom !== undefined ? epochMsToDatetimeLocal(query.createdFrom) : ""}
        />
      </label>
      <label className={styles.field}>
        <span>по</span>
        <input
          name="created_to"
          type="datetime-local"
          defaultValue={query.createdTo !== undefined ? epochMsToDatetimeLocal(query.createdTo) : ""}
        />
      </label>
      <label className={`${styles.field} ${styles.checkboxField}`}>
        <span>updated_at</span>
        <span className={styles.checkboxRow}>
          <input type="hidden" name="exclude_updated_at" value="false" />
          <input
            type="checkbox"
            name="exclude_updated_at"
            value="true"
            defaultChecked={query.excludeUpdatedAt !== false}
          />
          скрывать
        </span>
      </label>
      <label className={styles.field}>
        <span>limit</span>
        <select name="limit" defaultValue={String(effectiveLimit)}>
          {limitOptions.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
      </label>
      <button type="submit" className={styles.submit}>применить</button>
      <a href="/journal" className={styles.reset}>сброс</a>
    </form>
  );
};
