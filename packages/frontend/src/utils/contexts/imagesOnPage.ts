import { createContext } from "react";
import { EpdsPostMediaType } from "@umechan/shared";

export type ImagesMapItem = [mediaUrl: string, postId: number, type: EpdsPostMediaType];
export type ImagesMap = Array<ImagesMapItem>;
/** Page-level media gallery: ordered items + O(1) url -> first-index lookup. */
export type ImagesGallery = {
  items: ImagesMap;
  indexByUrl: Map<string, number>;
};
export type ImagesOnPageContextType = {
  gallery: ImagesGallery;
}

export const imagesOnPageContextDefaultValue = {
  gallery: { items: [], indexByUrl: new Map<string, number>() },
};

export const imagesOnPageContext = createContext<ImagesOnPageContextType>(imagesOnPageContextDefaultValue);
