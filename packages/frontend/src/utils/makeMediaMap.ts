import { EpdsPost } from "@umechan/shared";
import { ImagesGallery, ImagesMapItem } from "@/utils/contexts/imagesOnPage";

export const makeMediaMap = (posts: EpdsPost[]): ImagesGallery => {
  const items: ImagesMapItem[] = [];
  const indexByUrl = new Map<string, number>();

  const walk = (post: EpdsPost): void => {
    for (const item of post.media || []) {
      // Same url can appear on several posts; the modal opens the first occurrence.
      if (!indexByUrl.has(item.urlOrigin)) {
        indexByUrl.set(item.urlOrigin, items.length);
      }
      items.push([item.urlOrigin, post.id, item.mediaType]);
    }
    if (post.replies) {
      for (const reply of post.replies) walk(reply);
    }
  };

  for (const post of posts) walk(post);

  return { items, indexByUrl };
}