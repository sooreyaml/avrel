# @avrel/adapters

Client store, event reducer and Server-Sent Events (SSE) and WebSocket transports for
[Avrel](https://avrelkit.com), with React hooks. The SSE transport resumes with `Last-Event-ID`.

```sh
npm install @avrel/adapters @avrel/protocol react react-dom
```

## Usage

```tsx
import { AvrelProvider } from "@avrel/adapters";
import { ConnectedStreamingMessage } from "@avrel/ui/streaming-message/connected";

export function Agent({ messageId }: { messageId: string }) {
  return (
    <AvrelProvider baseUrl="http://localhost:8000" transport="sse">
      <ConnectedStreamingMessage messageId={messageId} />
    </AvrelProvider>
  );
}
```

Use `transport="ws"` for WebSockets. For non-React state management, use `createAvrelStore`.

## Testing

`@avrel/adapters/testing` provides `createReplayTransport`, `createMockTransport` and
`parseJsonlEvents` for replaying recorded events without a backend.

This package is ESM-only. It requires React 18.2 or later within React 18, or React 19.

## Documentation

- [Documentation](https://avrelkit.com)
- [Storybook](https://storybook.avrelkit.com)
- [Source code](https://github.com/sooreyaml/avrel)

## License

MIT © 2026 Sooreoluwa Okeyode
