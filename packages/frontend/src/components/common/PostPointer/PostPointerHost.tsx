'use client';

import { FC, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { EpdsPost, UnmodFlag } from "@umechan/shared";
import { Popover } from "react-tiny-popover";
import { epdsApi } from "@/api/epds";
import styles from "./PostPointer.module.css";

// PostProto (and the textlint markdown parser it pulls in, ~27 KB gzip) is
// only needed while a hover popover is open. Keeping it out of the initial
// client graph removes it from every page load; the async chunk is fetched
// on the first hover instead and shared with the chat bundle.

/**
 * Single delegated host for all `>>` pointers on the page.
 *
 * PostPointer renders a zero-JS span with data attributes; this host listens
 * to document-level mouseover/mouseout and renders ONE popover. A thread with
 * hundreds of reply links therefore hydrates one component instead of
 * hundreds, and the hover cache is a bounded LRU instead of an unbounded
 * module-level object.
 */

const PostProto = lazy(() =>
  import("@/components/common/PostProto/PostProto").then((m) => ({ default: m.PostProto })),
);

const POST_CACHE_LIMIT = 100;
const HIDE_DELAY_MS = 500;

const postCache = new Map<number, EpdsPost>();

const rememberPost = (postId: number, post: EpdsPost): void => {
  postCache.delete(postId);
  postCache.set(postId, post);
  if (postCache.size > POST_CACHE_LIMIT) {
    const oldest = postCache.keys().next().value;
    if (oldest !== undefined) postCache.delete(oldest);
  }
};

const takeCachedPost = (postId: number): EpdsPost | undefined => {
  const post = postCache.get(postId);
  if (post !== undefined) {
    postCache.delete(postId);
    postCache.set(postId, post);
  }
  return post;
};

type HoverState = {
  postId: number;
  unmod: UnmodFlag;
  anchor: { left: number; top: number };
};

const findPointerElement = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>("[data-post-pointer-id]") : null;

export const PostPointerHost: FC = () => {
  const [hover, setHover] = useState<HoverState | null>(null);
  const [post, setPost] = useState<EpdsPost | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);

  const hoverRef = useRef<HoverState | null>(null);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const cancelHide = useCallback(() => {
    if (hideTimerRef.current !== undefined) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = undefined;
    }
  }, []);

  const hideNow = useCallback(() => {
    cancelHide();
    hoverRef.current = null;
    setHover(null);
    setPost(undefined);
    setIsLoading(false);
  }, [cancelHide]);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimerRef.current = window.setTimeout(hideNow, HIDE_DELAY_MS);
  }, [cancelHide, hideNow]);

  const showPost = useCallback((postId: number, unmod: UnmodFlag, anchor: HoverState["anchor"]) => {
    cancelHide();
    const nextHover = { postId, unmod, anchor };
    hoverRef.current = nextHover;
    setHover(nextHover);

    const cached = takeCachedPost(postId);
    if (cached !== undefined) {
      setPost(cached);
      setIsLoading(false);
      return;
    }

    setPost(undefined);
    setIsLoading(true);
    epdsApi.getPost(postId, unmod)
      .then(({ item }) => {
        if (hoverRef.current?.postId !== postId) return; // stale response
        if (item === null) {
          // Unknown post (or hidden by moderation): keep the popover empty
          // instead of caching a null post.
          setPost(undefined);
          return;
        }
        rememberPost(postId, item);
        setPost(item);
      })
      .catch(() => {
        if (hoverRef.current?.postId === postId) setPost(undefined);
      })
      .finally(() => {
        if (hoverRef.current?.postId === postId) setIsLoading(false);
      });
  }, [cancelHide]);

  useEffect(() => {
    const onMouseOver = (event: MouseEvent) => {
      const target = findPointerElement(event.target);
      if (!target) return;

      const postId = Number(target.dataset.postPointerId);
      if (!Number.isFinite(postId) || postId <= 0) return;

      // Already hovering this pointer — keep the current popover as is.
      if (hoverRef.current?.postId === postId) return;

      const unmod: UnmodFlag = target.dataset.postPointerUnmod === "true" ? "true" : "false";
      const rect = target.getBoundingClientRect();
      showPost(postId, unmod, { left: rect.left, top: rect.top });
    };

    const onMouseOut = (event: MouseEvent) => {
      const target = findPointerElement(event.target);
      if (!target) return;

      const related = event.relatedTarget;
      // Moving inside the same pointer or into the popover keeps it open.
      if (related instanceof Node
        && (target.contains(related) || popoverRef.current?.contains(related))) {
        return;
      }

      scheduleHide();
    };

    document.addEventListener("mouseover", onMouseOver);
    document.addEventListener("mouseout", onMouseOut);
    return () => {
      document.removeEventListener("mouseover", onMouseOver);
      document.removeEventListener("mouseout", onMouseOut);
    };
  }, [showPost, scheduleHide]);

  useEffect(() => cancelHide, [cancelHide]);

  if (!hover) return null;

  const popoverContent = isLoading
    ? <>Загрузка...</>
    : post !== undefined
      ? (
        <Suspense fallback={<>Загрузка...</>}>
          <PostProto post={post} disableModal />
        </Suspense>
      )
      : <></>;

  return (
    <span
      aria-hidden
      style={{ position: "fixed", left: hover.anchor.left, top: hover.anchor.top, width: 0, height: 0 }}
    >
      <Popover
        isOpen
        positions={["bottom", "right", "top", "left"]}
        align="start"
        content={
          <div
            ref={popoverRef}
            className={styles.popover}
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            {popoverContent}
          </div>
        }
      >
        <span style={{ display: "inline-block", width: 0, height: 0 }} />
      </Popover>
    </span>
  );
};