import { EpdsPost } from "@umechan/shared";
import { ImagesGallery, ImagesMapItem } from "@/utils/contexts/imagesOnPage";
import { resolveMediaUrl } from "@/utils/safeMediaUrl";

export const makeMediaMap = (posts: EpdsPost[], unmod = false): ImagesGallery => {
  const items: ImagesMapItem[] = [];
  const indexByUrl = new Map<string, number>();

  const walk = (post: EpdsPost): void => {
    for (const item of post.media || []) {
      const url = resolveMediaUrl(item.urlOrigin, unmod);
      if (!url) continue;
      // Same url can appear on several posts; the modal opens the first occurrence.
      if (!indexByUrl.has(url)) {
        indexByUrl.set(url, items.length);
      }
      items.push([url, post.id, item.mediaType]);
    }
    if (post.replies) {
      for (const reply of post.replies) walk(reply);
    }
  };

  for (const post of posts) walk(post);

  return { items, indexByUrl };
}