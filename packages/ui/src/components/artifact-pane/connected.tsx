"use client";

import { useAvrelArtifacts, useAvrelContext } from "@avrel/adapters";
import { forwardRef } from "react";

import { ArtifactPane, type ArtifactPaneProps } from "./index.js";

export interface ConnectedArtifactPaneProps extends Omit<ArtifactPaneProps, "artifacts"> {
  threadId?: string;
}

export const ConnectedArtifactPane = forwardRef<HTMLElement, ConnectedArtifactPaneProps>(
  function ConnectedArtifactPane({ threadId, ...props }, ref) {
    const context = useAvrelContext();
    const artifacts = useAvrelArtifacts(threadId ?? context.threadId);
    return <ArtifactPane {...props} ref={ref} artifacts={artifacts} />;
  },
);
