/**
 * Сокращение больших однородных JSON-структур.
 * Порт _compact_json / _truncate_node из Python-скрипта.
 */

function isPlainObject(val: unknown): val is Record<string, unknown> {
    return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) { return false; }
    for (const item of a) {
        if (!b.has(item)) { return false; }
    }
    return true;
}

function countDistinctKeySets(items: Record<string, unknown>[]): number {
    const sets: Set<string>[] = [];
    for (const item of items) {
        const ks = new Set(Object.keys(item));
        let found = false;
        for (const existing of sets) {
            if (setsEqual(ks, existing)) {
                found = true;
                break;
            }
        }
        if (!found) {
            sets.push(ks);
        }
    }
    return sets.length;
}

function truncateNode(node: unknown, threshold: number): unknown {
    if (isPlainObject(node)) {
        const entries = Object.entries(node);
        const vals = entries.map(([, v]) => v);

        if (
            entries.length > threshold &&
            vals.every(v => isPlainObject(v))
        ) {
            const dicts = vals as Record<string, unknown>[];
            if (countDistinctKeySets(dicts) <= 2) {
                const result: Record<string, unknown> = {};
                // первые 2
                result[entries[0][0]] = truncateNode(entries[0][1], threshold);
                result[entries[1][0]] = truncateNode(entries[1][1], threshold);
                // маркер пропуска
                const skipped = entries.length - 3;
                if (skipped > 0) {
                    result[`~~SKIP_DICT:${skipped}~~`] = '...';
                }
                // последний
                const last = entries[entries.length - 1];
                result[last[0]] = truncateNode(last[1], threshold);
                return result;
            }
        }

        const out: Record<string, unknown> = {};
        for (const [k, v] of entries) {
            out[k] = truncateNode(v, threshold);
        }
        return out;
    }

    if (Array.isArray(node)) {
        if (
            node.length > threshold &&
            node.every(it => isPlainObject(it))
        ) {
            const dicts = node as Record<string, unknown>[];
            if (countDistinctKeySets(dicts) <= 2) {
                const skipped = node.length - 3;
                const result: unknown[] = [
                    truncateNode(node[0], threshold),
                    truncateNode(node[1], threshold),
                ];
                if (skipped > 0) {
                    result.push(`~~SKIP_ARRAY:${skipped}~~`);
                }
                result.push(truncateNode(node[node.length - 1], threshold));
                return result;
            }
        }
        return node.map(it => truncateNode(it, threshold));
    }

    return node;
}

/**
 * Принимает сырой JSON-текст, сокращает однородные массивы/объекты,
 * возвращает отформатированный JSON с комментариями.
 */
export function compactJson(raw: string, threshold: number): string {
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        return raw;
    }

    const truncated = truncateNode(data, threshold);
    let output = JSON.stringify(truncated, null, 2);

    // Замена маркеров массивов: "~~SKIP_ARRAY:N~~" → // ... ещё N элементов ...
    output = output.replace(
        /(\s*)"~~SKIP_ARRAY:(\d+)~~",?/g,
        (_match, indent: string, count: string) =>
            `${indent}// ... ещё ${count} элементов ...`
    );

    // Замена маркеров объектов: "~~SKIP_DICT:N~~": "..." → // ... ещё N ключей ...
    output = output.replace(
        /(\s*)"~~SKIP_DICT:(\d+)~~"\s*:\s*"\.\.\."\s*,?/g,
        (_match, indent: string, count: string) =>
            `${indent}// ... ещё ${count} ключей ...`
    );

    return output;
}