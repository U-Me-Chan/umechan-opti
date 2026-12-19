import { PropsWithChildren } from "react";
import { UnmodFlag } from "@umechan/shared";

import styles from "./PostPointer.module.css";

type Props = PropsWithChildren<{ postId: number; isUnmod: UnmodFlag }>;

/**
 * Zero-JS pointer: hover behaviour lives in the single delegated
 * PostPointerHost (document-level mouseover/mouseout + one shared popover),
 * so a thread with hundreds of `>>` links hydrates no per-link components.
 * The data attributes are the delegation contract — do not rename them
 * without updating PostPointerHost.
 */
export const PostPointer = ({ children, postId, isUnmod }: Props) => {
  return (
    <div className={styles.root}>
      <span
        className={styles.text}
        data-post-pointer-id={postId}
        data-post-pointer-unmod={isUnmod}
      >
        {children}
      </span>
    </div>
  );
};