/**
 * Строит ASCII-дерево из списка файловых путей.
 */

interface TreeNode {
    [key: string]: TreeNode;
}

function buildTreeFromPaths(paths: string[]): TreeNode {
    const root: TreeNode = {};
    for (const p of paths) {
        const parts = p.split('/');
        let node = root;
        for (const part of parts) {
            if (!node[part]) {
                node[part] = {};
            }
            node = node[part];
        }
    }
    return root;
}

function renderTree(node: TreeNode, prefix: string, lines: string[]): void {
    // сортировка: сначала папки (у которых есть дочерние), потом файлы
    const entries = Object.entries(node).sort((a, b) => {
        const aIsDir = Object.keys(a[1]).length > 0;
        const bIsDir = Object.keys(b[1]).length > 0;
        if (aIsDir !== bIsDir) {
            return aIsDir ? -1 : 1;
        }
        return a[0].localeCompare(b[0]);
    });

    for (let i = 0; i < entries.length; i++) {
        const [name, children] = entries[i];
        const isLast = i === entries.length - 1;
        const connector = isLast ? '└── ' : '├── ';
        lines.push(`${prefix}${connector}${name}`);
        if (Object.keys(children).length > 0) {
            const ext = isLast ? '    ' : '│   ';
            renderTree(children, prefix + ext, lines);
        }
    }
}

/**
 * Строит дерево из собранных файлов (без маркеров директорий)
 */
export function buildCollectedTree(files: string[]): string {
    if (files.length === 0) { return ''; }
    const tree = buildTreeFromPaths(files);
    const lines: string[] = [];
    renderTree(tree, '', lines);
    return lines.join('\n');
}

/**
 * Строит полное дерево проекта.
 * Принимает список всех путей, где директории помечены суффиксом /
 */
export function buildFullTree(entries: string[]): string {
    if (entries.length === 0) { return ''; }

    const root: TreeNode = {};

    for (const entry of entries) {
        const isDir = entry.endsWith('/');
        const clean = isDir ? entry.slice(0, -1) : entry;
        const parts = clean.split('/');
        let node = root;

        if (isDir) {
            for (const part of parts) {
                const key = part + '/';
                if (!node[key]) {
                    node[key] = {};
                }
                node = node[key];
            }
        } else {
            for (let i = 0; i < parts.length - 1; i++) {
                const key = parts[i] + '/';
                if (!node[key]) {
                    node[key] = {};
                }
                node = node[key];
            }
            const fileName = parts[parts.length - 1];
            if (!node[fileName]) {
                node[fileName] = {};
            }
        }
    }

    const lines: string[] = [];
    renderTree(root, '', lines);
    return lines.join('\n');
}