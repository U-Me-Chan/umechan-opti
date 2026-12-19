const FILESTORE_BASE_URL = String(process.env.NEXT_PUBLIC_PISSYKAKA_API).replace("/api", "");
const PISSYKAKA_BASE_URL = String(process.env.NEXT_PUBLIC_PISSYKAKA_API);

export type PissykakaCreatePostPayload = {
  poster?: string;
  subject?: string;
  message: string;
  sage?: string;
  parentId?: number;
  tag?: string;
};

export type PissykakaCreatePostResponse = {
  payload: {
    post_id?: number;
    password?: string;
    [key: string]: unknown;
  };
};

/** id созданного поста из ответа pisscord (поля различаются для POST треда и PUT ответа) */
export const parsePissykakaCreatedPostId = (response: PissykakaCreatePostResponse): number | null => {
  const payload = response?.payload;
  if (!payload || typeof payload !== "object") return null;
  const candidates = [
    payload.post_id,
    payload.postId,
    payload.id,
    payload.reply_id,
    payload.replyId,
  ];
  for (const raw of candidates) {
    const id = Number(raw);
    if (Number.isFinite(id) && id > 0) return id;
  }
  return null;
};

export const pissykakaApi = {
  uploadImage: async (image: File) => {
    const form = new FormData();
    form.append("image", image);

    const response = await fetch(`${FILESTORE_BASE_URL}/filestore`, {
      method: "POST",
      body: form,
    });

    if (!response.ok) {
      throw new Error(`Filestore upload failed: ${response.status}`);
    }

    const { original_file: originalUrl, thumbnail_file: thumbUrl } =
      (await response.json()) as { original_file: string; thumbnail_file: string };

    return `[![](${thumbUrl})](${originalUrl})`;
  },
  sendPost: async (post: PissykakaCreatePostPayload) => {
    const isReply = post.parentId !== undefined;
    const url = isReply ? `${PISSYKAKA_BASE_URL}/v2/post/${post.parentId}` : `${PISSYKAKA_BASE_URL}/v2/post`;

    const response = await fetch(url, {
      method: isReply ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: post.message,
        poster: post.poster,
        subject: post.subject,
        sage: post.sage,
        parent_id: post.parentId,
        tag: post.tag,
      }),
    });

    if (!response.ok) {
      throw new Error(`Pissykaka post failed: ${response.status}`);
    }

    return (await response.json()) as PissykakaCreatePostResponse;
  },
};