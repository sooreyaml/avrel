"use client";

import { forwardRef } from "react";

import { useDerivedSelector } from "../../lib/connected.js";
import { CitationDrawer, type AvrelCitationSource, type CitationDrawerProps } from "./index.js";

export interface ConnectedCitationDrawerProps extends Omit<CitationDrawerProps, "citations"> {
  messageId?: string;
  threadId?: string;
}

export const ConnectedCitationDrawer = forwardRef<HTMLDivElement, ConnectedCitationDrawerProps>(
  function ConnectedCitationDrawer({ messageId, threadId, ...props }, ref) {
    const citations = useDerivedSelector(
      (s, tid) => {
        const list = Object.values(s.citations).filter((c) =>
          messageId !== undefined ? c.messageId === messageId : c.threadId === (threadId ?? tid),
        );
        return [messageId, threadId, ...list];
      },
      (s, tid): AvrelCitationSource[] =>
        Object.values(s.citations)
          .filter((c) =>
            messageId !== undefined ? c.messageId === messageId : c.threadId === (threadId ?? tid),
          )
          .sort((a, b) => a.index - b.index),
    );
    return <CitationDrawer {...props} ref={ref} citations={citations} />;
  },
);
