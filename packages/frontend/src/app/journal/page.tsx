import { epdsApi } from "@/api/epds";
import { Layout } from "@/components/layout/Layout/Layout";
import { Card } from "@/components/layout/Card/Card";
import { Box } from "@/components/layout/Box/Box";
import { Hr } from "@/components/common/Hr/Hr";
import { Paginator } from "@/components/common/Paginator/Paginator";
import { JournalFilters } from "@/components/common/JournalFilters/JournalFilters";
import { JournalEntries } from "@/components/common/JournalEntries/JournalEntries";
import { buildJournalLocation, hasActiveFilters, sanitizeJournalQuery } from "./journal.core";

type JournalPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Public sync change journal viewer (intentional backdoor, like unmod).
 * The backend journal API still requires JOURNAL_SECRET; SSR sends it.
 * Filters are sanitized (journal.core) so a hand-typed URL can never crash
 * the page or hit the backend's strict querystring validation. By default
 * bump-only `updatedAt` rows are hidden. The journal read is dynamic (no ISR).
 */
export default async function JournalPage(props: JournalPageProps) {
  const searchParams = await props.searchParams;
  const query = sanitizeJournalQuery(searchParams);

  let items: Awaited<ReturnType<typeof epdsApi.journal>>["items"] = [];
  let count = 0;
  let unavailable = false;
  try {
    const journal = await epdsApi.journal(query);
    items = journal.items;
    count = journal.count;
  } catch {
    unavailable = true;
  }

  if (unavailable) {
    return (
      <Layout unmod="false">
        <Card className="pageMainCardWrapper" title="Журнал синхронизаций">
          <Box flexDirection="column" gap="12px" style={{ width: "100%" }}>
            <span>Журнал недоступен</span>
          </Box>
        </Card>
      </Layout>
    );
  }

  const paginator = (
    <Paginator
      limit={query.limit}
      offset={query.offset ?? 0}
      itemsCount={count}
      location={buildJournalLocation(query)}
    />
  );

  return (
    <Layout unmod="false">
      <Card className="pageMainCardWrapper" title="Журнал синхронизаций">
        <Box flexDirection="column" gap="12px" style={{ width: "100%" }}>
          <JournalFilters query={query} />

          <Box gap="8px" style={{ flexWrap: "wrap", alignItems: "baseline" }}>
            <span>Всего записей: {count}</span>
            {paginator}
          </Box>

          <Hr />

          <JournalEntries
            items={items}
            emptyText={hasActiveFilters(query) ? "Ничего не найдено по фильтрам" : "Журнал пуст"}
          />

          <Hr />

          {paginator}
        </Box>
      </Card>
    </Layout>
  );
}
