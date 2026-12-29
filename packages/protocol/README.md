# @avrel/protocol

The canonical Avrel event protocol: TypeScript types, runtime validators and a JSON Schema.
Avrel is an open-source UI kit for AI agents.

```sh
npm install @avrel/protocol
```

## Usage

```ts
import { AVREL_PROTOCOL_VERSION, safeParseAvrelEvent } from "@avrel/protocol";

declare const input: unknown;
const result = safeParseAvrelEvent(input);
if (result.success) {
  console.log(result.data);
} else {
  console.error(result.error);
}
console.log(AVREL_PROTOCOL_VERSION);
```

`parseAvrelEvent`, `parseAvrelEventJson` and `parseAvrelAction` throw on invalid input.
The corresponding `safeParse` functions return a result instead.

The JSON Schema is available as `@avrel/protocol/schema.json`. The protocol version carried
in events is separate from the npm package version.

This package is ESM-only and requires Node.js 20 or later.

## Documentation

- [Documentation](https://avrelkit.com)
- [Storybook](https://storybook.avrelkit.com)
- [Source code](https://github.com/sooreyaml/avrel)

## License

MIT © 2026 Sooreoluwa Okeyode
