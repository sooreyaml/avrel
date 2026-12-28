import { permanentRedirect } from "next/navigation";

export default function LegacyProtocolRedirect() {
  permanentRedirect("/docs/protocol");
}
