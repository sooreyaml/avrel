# @avrel/ui

React components for AI agent interfaces: streaming messages, composers, tool calls,
approval cards, plans, artifacts and citations.

```sh
npm install @avrel/ui react react-dom
# Only needed for connected components:
npm install @avrel/adapters
```

To copy component source into your project instead, use the [Avrel CLI](https://www.npmjs.com/package/avrel):

```sh
npx avrel init --yes
npx avrel add approval-card --yes
```

## Usage

Import the stylesheet once in your application entry point:

```ts
import "@avrel/ui/styles.css";
```

Then use a component subpath:

```tsx
import { StreamingMessage } from "@avrel/ui/streaming-message";

export function Example() {
  return <StreamingMessage content="Hello from **Avrel**." />;
}
```

Connected wrappers, such as `@avrel/ui/streaming-message/connected`, read state from
`AvrelProvider` in `@avrel/adapters`.

## Styling

- `@avrel/ui/styles.css`: base tokens and all component styles.
- `@avrel/ui/themes/minimal.css`, `@avrel/ui/themes/studio.css`, `@avrel/ui/themes/terminal.css`: themes.
- `@avrel/ui/tailwind-preset`: Tailwind preset.

This package is ESM-only and supports React 18.2 or later.

## Documentation

- [Documentation](https://avrelkit.com)
- [Storybook](https://storybook.avrelkit.com)
- [Source code](https://github.com/sooreyaml/avrel)

## License

MIT © 2026 Sooreoluwa Okeyode
