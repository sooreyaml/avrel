import { permanentRedirect } from "next/navigation";

export default function LegacyWorkspaceRedirect() {
  permanentRedirect("/demo");
}
