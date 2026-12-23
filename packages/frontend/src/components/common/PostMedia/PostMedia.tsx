'use client';

import { EpdsPostMedia, EpdsPostMediaType } from "@umechan/shared";
import { useContext, useMemo } from "react";
import { imagesOnPageContext, type ImagesMapItem } from "@/utils/contexts/imagesOnPage";
import { mediaModalHostContext } from "@/utils/contexts/mediaModalHost";
import { resolveMediaUrl } from "@/utils/safeMediaUrl";

type Props = {
  mediaItem: EpdsPostMedia;
  disableGlobalModal?: boolean;
  unmod?: boolean;
};

const toModalItem = (mediaItem: EpdsPostMedia, unmod: boolean): ImagesMapItem | null => {
  const url = resolveMediaUrl(mediaItem.urlOrigin, unmod);
  if (!url) return null;
  return [url, mediaItem.postId, mediaItem.mediaType];
};

export const PostMedia = (props: Props) => {
  const isLocalModal = Boolean(props.disableGlobalModal);
  const unmod = Boolean(props.unmod);
  const { gallery } = useContext(imagesOnPageContext);
  const { open: openMediaModal } = useContext(mediaModalHostContext);

  const previewUrl = resolveMediaUrl(props.mediaItem.urlPreview, unmod);
  const originUrl = resolveMediaUrl(props.mediaItem.urlOrigin, unmod);
  const localModalItem = useMemo(
    () => toModalItem(props.mediaItem, unmod),
    [props.mediaItem, unmod],
  );

  if (!previewUrl || !originUrl || !localModalItem) {
    return null;
  }

  const isYoutubeVideo = props.mediaItem.mediaType === EpdsPostMediaType.YOUTUBE;
  const globalIndex = isLocalModal
    ? -1
    : gallery.indexByUrl.get(originUrl) ?? -1;

  return (
    <div
      {...(!isLocalModal && globalIndex >= 0 ? { "data-image-index": globalIndex } : {})}
      style={{
        width: isYoutubeVideo ? 168 * 1.5 : "auto",
        height: isYoutubeVideo ? 94 * 1.5 : "auto",
        cursor: "pointer",
      }}
      onClick={() => {
        if (isLocalModal) {
          openMediaModal({ items: [localModalItem], index: 0, navigation: false });
          return;
        }

        if (globalIndex < 0) return;

        openMediaModal({ items: gallery.items, index: globalIndex, navigation: true });
      }}
    >
      <img
        src={isYoutubeVideo ? "https://rkn.gov.ru" : previewUrl}
        loading="lazy"
        decoding="async"
        {...(isYoutubeVideo ? { width: 252, height: 141 } : {})}
        style={{ objectFit: "contain", maxWidth: "100%", maxHeight: "100%" }}
        alt={isYoutubeVideo ? "yt video" : "post media"}
      />
    </div>
  );
};
