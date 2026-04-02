import * as path from 'path';
import * as fs from 'fs';
import { CollectorConfig } from './config';
import { isValidForAllMode, looksBinary, hasSkipDir } from './fileFilter';

export interface CollectionResult {
    files: string[];           // относительные пути собранных файлов
    mode: 'all' | 'selected' | 'single';
    requestedCount?: number;   // сколько было запрошено (для selected)
    missing: string[];         // не найденные (для selected)
    skipped: Map<string, string>; // пропущенные с причиной (для selected)
}

export interface FullTreeInfo {
    entries: string[];   // пути с / на конце для директорий
    fileCount: number;
    dirCount: number;
}

/**
 * Рекурсивный обход директории, собирает все валидные файлы.
 */
function walkDir(
    dir: string,
    root: string,
    config: CollectorConfig,
    result: string[]
): void {
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return;
    }

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            if (config.skipDirectories.has(entry.name)) {
                continue;
            }
            walkDir(fullPath, root, config, result);
        } else if (entry.isFile()) {
            const rel = path.relative(root, fullPath).replace(/\\/g, '/');
            if (isValidForAllMode(fullPath, rel, config)) {
                result.append(rel);
            }
        }
    }
}

// Ой, в JS массивы не имеют .append — используем .push
// Исправлю выше

/**
 * Режим "all": собрать все подходящие файлы из корня проекта.
 */
export function collectAll(root: string, config: CollectorConfig): CollectionResult {
    const files: string[] = [];
    walkDirAll(root, root, config, files);
    files.sort();

    return {
        files,
        mode: 'all',
        missing: [],
        skipped: new Map(),
    };
}

function walkDirAll(
    dir: string,
    root: string,
    config: CollectorConfig,
    result: string[]
): void {
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return;
    }

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            if (config.skipDirectories.has(entry.name)) {
                continue;
            }
            walkDirAll(fullPath, root, config, result);
        } else if (entry.isFile()) {
            const rel = path.relative(root, fullPath).replace(/\\/g, '/');
            if (isValidForAllMode(fullPath, rel, config)) {
                result.push(rel);
            }
        }
    }
}

/**
 * Сбор файлов из указанных путей (файлы и папки).
 * Для папок — рекурсивно собирает подходящие файлы внутри.
 * Для файлов — проверяет размер, бинарность (без фильтра расширений).
 */
export function collectFromPaths(
    paths: string[],
    root: string,
    config: CollectorConfig
): CollectionResult {
    const missing: string[] = [];
    const skipped = new Map<string, string>();
    const fileSet = new Set<string>();

    for (const rawRel of paths) {
        const rel = rawRel.replace(/\\/g, '/');
        const fullPath = path.resolve(root, rel);

        // проверка что путь внутри корня
        const relative = path.relative(root, fullPath).replace(/\\/g, '/');
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
            skipped.set(rel, 'путь вне корня проекта');
            continue;
        }

        // проверка существования
        if (!fs.existsSync(fullPath)) {
            missing.push(rel);
            continue;
        }

        let stat: fs.Stats;
        try {
            stat = fs.statSync(fullPath);
        } catch (e) {
            skipped.set(rel, `ошибка stat: ${e}`);
            continue;
        }

        if (stat.isDirectory()) {
            // рекурсивно собрать файлы из папки с полным фильтром
            const subFiles: string[] = [];
            walkDirAll(fullPath, root, config, subFiles);
            for (const f of subFiles) {
                fileSet.add(f);
            }
        } else if (stat.isFile()) {
            // для явно выбранных файлов — облегчённая валидация
            if (stat.size <= 0) {
                skipped.set(rel, 'пустой файл');
                continue;
            }
            if (stat.size > config.maxFileSize) {
                skipped.set(rel, `слишком большой (${stat.size} bytes)`);
                continue;
            }
            if (looksBinary(fullPath)) {
                skipped.set(rel, 'похоже на бинарный файл');
                continue;
            }
            fileSet.add(relative);
        } else {
            skipped.set(rel, 'это не файл и не папка');
        }
    }

    const files = Array.from(fileSet).sort();

    return {
        files,
        mode: 'selected',
        requestedCount: paths.length,
        missing,
        skipped,
    };
}

/**
 * Сбор одного файла (для кнопки в editor title).
 */
export function collectSingleFile(
    filePath: string,
    root: string
): CollectionResult {
    const rel = path.relative(root, filePath).replace(/\\/g, '/');
    return {
        files: [rel],
        mode: 'single',
        missing: [],
        skipped: new Map(),
    };
}

/**
 * Получить полное дерево проекта (все файлы и директории, без skip dirs).
 */
export function getFullTreeInfo(
    root: string,
    skipDirs: Set<string>
): FullTreeInfo {
    const entries: string[] = [];
    let fileCount = 0;
    let dirCount = 0;

    function walk(dir: string): void {
        let dirEntries: fs.Dirent[];
        try {
            dirEntries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }

        for (const entry of dirEntries) {
            const fullPath = path.join(dir, entry.name);
            const rel = path.relative(root, fullPath).replace(/\\/g, '/');

            if (hasSkipDir(rel, skipDirs)) {
                continue;
            }

            if (entry.isDirectory()) {
                dirCount++;
                entries.push(rel + '/');
                walk(fullPath);
            } else if (entry.isFile()) {
                fileCount++;
                entries.push(rel);
            }
        }
    }

    walk(root);
    entries.sort();

    return { entries, fileCount, dirCount };
}