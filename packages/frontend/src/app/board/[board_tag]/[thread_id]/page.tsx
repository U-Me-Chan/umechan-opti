import { Card } from "@/components/layout/Card/Card";
import { epdsApi } from "@/api/epds";
import { getThreadSubject } from "@/utils/formatters/getThreadSubject";
import { ThreadProto } from "@/components/common/ThreadProto/ThreadProto";
import { Layout } from "@/components/layout/Layout/Layout";
import { WithPagination } from "@umechan/shared";
import { makeMediaMap } from "@/utils/makeMediaMap";
import { ImagesOnPageWrapper } from "@/components/providers";
import { notFound } from "next/navigation";

type ThreadPageProps = WithPagination & {
  params: Promise<{
    thread_id: string;
  }>
}

export default async function ThreadPage(props: ThreadPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const threadId = params.thread_id;
  const thread = await epdsApi.threadWithReplies(Number(threadId), searchParams.unmod);
  // Unknown thread (or hidden by moderation): the API answers 200 {item:null};
  // without this guard the page would crash with a 500.
  if (thread.item === null) {
    notFound();
  }
  const gallery = makeMediaMap([thread.item], searchParams.unmod === "true");

  return (
    <Layout unmod={searchParams.unmod}>
      <Card className="pageMainCardWrapper" title={getThreadSubject(thread.item)}>
        <ImagesOnPageWrapper gallery={gallery}>
          <ThreadProto post={thread.item} isFullVersion isUnmod={searchParams.unmod} />
        </ImagesOnPageWrapper>
      </Card>
    </Layout>
  );
}
