import type { ReactElement } from "react";

export interface ApprovalCardProps {
  readonly title: string;
}

/** Phase 0 placeholder for the HITL ApprovalCard (implemented in Phase 4). */
export function ApprovalCard({ title }: ApprovalCardProps): ReactElement {
  return <section aria-label={title}>{title}</section>;
}
