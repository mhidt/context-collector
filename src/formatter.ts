import * as path from 'path';
import * as fs from 'fs';
import { CollectorConfig } from './config';
import { CollectionResult, getFullTreeInfo } from './collector';
import { buildCollectedTree, buildFullTree } from './treeBuilder';
import { compactJson } from './jsonCompactor';

const SEP = '='.repeat(60);

/**
 * Формирует блок одного файла.
 */
function fileBlock(
    root: string,
    filePath: string,
    index: number,
    total: number,
    config: CollectorConfig
): string[] {
    const ext = path.extname(filePath).toLowerCase();
    const lang = config.langMap[ext] || '';
    const fullPath = path.join(root, filePath);

    let size = 0;
    let content: string;

    try {
        const stat = fs.statSync(fullPath);
        size = stat.size;
        content = fs.readFileSync(fullPath, 'utf-8').trimEnd();
    } catch (e) {
        content = `// ⚠️ Ошибка чтения: ${e}`;
    }

    // сокращение JSON
    if (ext === '.json' && !content.includes('⚠️ Ошибка')) {
        content = compactJson(content, config.jsonTruncateThreshold);
    }

    return [
        '',
        `── [${index}/${total}] ${filePath} (${size} bytes)`,
        '```' + lang,
        content,
        '```',
    ];
}

/**
 * Собирает полный отформатированный вывод.
 */
export function formatOutput(
    root: string,
    result: CollectionResult,
    config: CollectorConfig
): string {
    const { files, mode, missing, skipped } = result;

    if (files.length === 0) {
        return '❌ Подходящие файлы не найдены.';
    }

    const total = files.length;
    const parts: string[] = [];

    // === Заголовок НАЧАЛО КОНТЕКСТА ===
    parts.push(SEP);
    parts.push('// НАЧАЛО КОНТЕКСТА');
    parts.push(SEP);

    // === Секция selected-статистики ===
    if (mode === 'selected') {
        parts.push('');
        parts.push(SEP);
        parts.push('🎯 РЕЖИМ SELECTED');
        parts.push(SEP);
        parts.push('');
        parts.push(`Запрошено: ${result.requestedCount ?? '?'} файлов/папок`);
        parts.push(`Собрано: ${files.length} файлов`);

        if (missing.length > 0) {
            parts.push('');
            parts.push('Не найдены:');
            for (const item of missing) {
                parts.push(`  ${item}`);
            }
        }

        if (skipped.size > 0) {
            parts.push('');
            parts.push('Пропущены:');
            for (const [filePath, reason] of skipped) {
                parts.push(`  ${filePath} — ${reason}`);
            }
        }

        parts.push('');
    }

    // === Полное дерево проекта (только в режиме all, если включено) ===
    if (config.showFullTree && mode === 'all') {
        const treeInfo = getFullTreeInfo(root, config.skipDirectories);

        parts.push(SEP);
        parts.push('📂 ПОЛНАЯ СТРУКТУРА ПРОЕКТА');
        parts.push(`   (скрыты: ${Array.from(config.skipDirectories).sort().join(', ')})`);
        parts.push(SEP);
        parts.push('');
        parts.push(buildFullTree(treeInfo.entries));
        parts.push('');
        parts.push(`Всего: ${treeInfo.dirCount} папок, ${treeInfo.fileCount} файлов`);
        parts.push('');
    }

    // === Дерево собранных файлов (для all и selected) ===
    if (mode !== 'single') {
        parts.push(SEP);
        parts.push('📁 СОБРАННЫЕ ФАЙЛЫ');
        parts.push(SEP);
        parts.push('');
        parts.push(buildCollectedTree(files));
        parts.push('');
        parts.push(`Собрано: ${total} файлов`);
        parts.push('');
    }

    // === Содержимое файлов ===
    parts.push(SEP);
    parts.push('📄 СОДЕРЖИМОЕ ФАЙЛОВ');
    parts.push(SEP);

    for (let i = 0; i < files.length; i++) {
        const block = fileBlock(root, files[i], i + 1, total, config);
        parts.push(...block);
    }

    // === Завершение ===
    parts.push('');
    parts.push(SEP);
    parts.push('// КОНЕЦ КОНТЕКСТА');
    parts.push(SEP);

    return parts.join('\n');
}