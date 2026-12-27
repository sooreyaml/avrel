import { AvrelProvider, createAvrelStore, useAvrelAgent } from "@avrel/adapters";
import { createReplayTransport } from "@avrel/adapters/testing";
import type { AvrelEvent } from "@avrel/protocol";
import { Button } from "@avrel/ui/primitives";
import { useState, type ReactNode } from "react";

function Controls({ transport }: { transport: ReturnType<typeof createReplayTransport> }) {
  const agent = useAvrelAgent();
  return (
    <div className="storybook-controls">
      <Button onClick={() => transport.step()}>Next event</Button>
      <Button onClick={() => transport.play()}>Play</Button>
      <Button onClick={() => transport.pause()}>Pause</Button>
      <span className="storybook-status" role="status">
        {agent.status} · {transport.position}/{transport.length}
      </span>
    </div>
  );
}

export function ConnectedFixture({
  events,
  count = events.length,
  children,
}: {
  events: readonly AvrelEvent[];
  count?: number;
  children: ReactNode;
}) {
  const [session] = useState(() => {
    const store = createAvrelStore();
    store.applyEvents(events.slice(0, count));
    const transport = createReplayTransport(events.slice(count), { speed: "step" });
    return { store, transport, threadId: events[0]?.thread_id ?? "thread_story" };
  });
  return (
    <AvrelProvider
      store={session.store}
      transportInstance={session.transport}
      threadId={session.threadId}
    >
      <div className="storybook-stack">
        {children}
        {count < events.length ? <Controls transport={session.transport} /> : <Connector />}
      </div>
    </AvrelProvider>
  );
}

function Connector() {
  useAvrelAgent();
  return null;
}
