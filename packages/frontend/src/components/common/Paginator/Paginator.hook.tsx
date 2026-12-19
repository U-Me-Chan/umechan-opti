'use client';

import { useState } from "react";
import Link from "next/link";

type Props = {
  limit?: number;
  offset?: number;
  itemsCount: number;
  location: string;
  isUnmod?: boolean;
};

/**
 * Builds relative page hrefs (`/feed?limit=20&offset=40`) with plain
 * URLSearchParams — no `new URL()`, no NEXT_PUBLIC_FRONT_BASEURL dependency.
 * Previously a missing build-time env turned `location` into the string
 * "undefined/feed" and every SSR render threw ERR_INVALID_URL (500).
 */
export const usePaginator = (props: Props) => {
  const [isShowingAllItems, setIsShowingAllItems] = useState(false);
  const { location, limit: limitProp, offset = 0, itemsCount, isUnmod } = props;

  // Defensive default matching .env.example: an unset NEXT_PUBLIC_DEFAULT_LIMIT
  // must not produce NaN pages (an empty paginator).
  const rawLimit = limitProp !== undefined ? limitProp : Number(process.env.NEXT_PUBLIC_DEFAULT_LIMIT);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 20;

  const pages = Math.ceil(itemsCount / limit);

  const [pathname, search] = location.split("?");
  const baseParams = new URLSearchParams(search ?? "");
  baseParams.delete('limit');
  baseParams.delete('offset');

  const pagingItems = [];

  for (let i = 0; i < pages; i++) {
    const params = new URLSearchParams(baseParams);
    params.set('limit', limit.toString());
    params.set('offset', (limit * i).toString());

    if (isUnmod) {
      params.set('unmod', 'true');
    }

    const isCurrentPage = limit * i === offset;

    pagingItems.push(isCurrentPage
      ? <span key={i}>{i}</span>
      : <Link key={i} href={`${pathname}?${params.toString()}`}>{i}</Link>
    );
  }

  const handleShowAll = () => {
    setIsShowingAllItems(_ => !_);
  };

  return { isShowingAllItems, pagingItems, handleShowAll };
}