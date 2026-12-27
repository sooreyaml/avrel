type Op = { kind: " " | "-" | "+"; line: string };

function lines(text: string): string[] {
  if (text.length === 0) return [];
  const result = text.split("\n");
  if (result[result.length - 1] === "") result.pop();
  return result;
}

function diffLines(a: string[], b: string[]): Op[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const out: Op[] = [];
  for (let i = 0; i < prefix; i += 1) out.push({ kind: " ", line: a[i] ?? "" });
  const left = a.slice(prefix, a.length - suffix);
  const right = b.slice(prefix, b.length - suffix);
  const n = left.length;
  const m = right.length;

  if (n * m > 4_000_000) {
    for (const line of left) out.push({ kind: "-", line });
    for (const line of right) out.push({ kind: "+", line });
  } else {
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        table[i * width + j] =
          left[i] === right[j]
            ? (table[(i + 1) * width + j + 1] ?? 0) + 1
            : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (left[i] === right[j]) {
        out.push({ kind: " ", line: left[i] ?? "" });
        i += 1;
        j += 1;
      } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
        out.push({ kind: "-", line: left[i] ?? "" });
        i += 1;
      } else {
        out.push({ kind: "+", line: right[j] ?? "" });
        j += 1;
      }
    }
    while (i < n) {
      out.push({ kind: "-", line: left[i] ?? "" });
      i += 1;
    }
    while (j < m) {
      out.push({ kind: "+", line: right[j] ?? "" });
      j += 1;
    }
  }
  for (let i = a.length - suffix; i < a.length; i += 1) out.push({ kind: " ", line: a[i] ?? "" });
  return out;
}

/** Unified diff from the local file to the upstream registry version. */
export function unifiedDiff(
  file: string,
  local: string | undefined,
  upstream: string,
  context = 3,
): string {
  if (local === upstream) return "";
  const a = lines(local ?? "");
  const b = lines(upstream);
  const ops = diffLines(a, b);

  // Represent a missing final newline as a distinct change.
  const localNoNewline = local !== undefined && local.length > 0 && !local.endsWith("\n");
  const upstreamNoNewline = upstream.length > 0 && !upstream.endsWith("\n");

  const output = ["--- " + (local === undefined ? "/dev/null" : "a/" + file), "+++ b/" + file];

  const changed: number[] = [];
  ops.forEach((op, index) => {
    if (op.kind !== " ") changed.push(index);
  });
  if (changed.length === 0 && (localNoNewline !== upstreamNoNewline || local === undefined)) {
    if (ops.length > 0) changed.push(ops.length - 1);
  }

  const ranges: Array<[number, number]> = [];
  for (const index of changed) {
    const start = Math.max(0, index - context);
    const end = Math.min(ops.length, index + context + 1);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }

  let oldLine = 1;
  let newLine = 1;
  let cursor = 0;
  for (const [start, end] of ranges) {
    while (cursor < start) {
      const op = ops[cursor];
      if (op && op.kind !== "+") oldLine += 1;
      if (op && op.kind !== "-") newLine += 1;
      cursor += 1;
    }
    let oldCount = 0;
    let newCount = 0;
    const body: string[] = [];
    for (let k = start; k < end; k += 1) {
      const op = ops[k];
      if (!op) continue;
      body.push(op.kind + op.line);
      if (op.kind !== "+") oldCount += 1;
      if (op.kind !== "-") newCount += 1;
    }
    const oldStart = oldCount === 0 ? oldLine - 1 : oldLine;
    const newStart = newCount === 0 ? newLine - 1 : newLine;
    output.push("@@ -" + oldStart + "," + oldCount + " +" + newStart + "," + newCount + " @@");
    output.push(...body);
    oldLine += oldCount;
    newLine += newCount;
    cursor = end;
  }
  if (localNoNewline) output.push("\\ No newline at end of local file");
  if (upstreamNoNewline) output.push("\\ No newline at end of upstream file");
  return output.join("\n") + "\n";
}
