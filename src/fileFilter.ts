import * as path from 'path';
import * as fs from 'fs';
import { CollectorConfig } from './config';

/**
 * Простой glob-матчинг (аналог fnmatch из Python).
 * Поддерживает * и ?
 */
function fnmatch(text: string, pattern: string): boolean {
    let regexStr = '^';
    for (let i = 0; i < pattern.length; i++) {
        const ch = pattern[i];
        switch (ch) {
            case '*':
                regexStr += '.*';
                break;
            case '?':
                regexStr += '.';
                break;
            case '.':
            case '(':
            case ')':
            case '[':
            case ']':
            case '{':
            case '}':
            case '+':
            case '^':
            case '$':
            case '|':
            case '\\':
                regexStr += '\\' + ch;
                break;
            default:
                regexStr += ch;
        }
    }
    regexStr += '$';
    return new RegExp(regexStr, 'i').test(text);
}

function matchAny(rel: string, patterns: Set<string>): boolean {
    for (const pattern of patterns) {
        if (fnmatch(rel, pattern)) {
            return true;
        }
    }
    return false;
}

/**
 * Проверяет, похож ли файл на бинарный (ищет \x00 в первых 2048 байтах)
 */
export function looksBinary(filePath: string): boolean {
    try {
        const fd = fs.openSync(filePath, 'r');
        const buf = Buffer.alloc(2048);
        const bytesRead = fs.readSync(fd, buf, 0, 2048, 0);
        fs.closeSync(fd);
        for (let i = 0; i < bytesRead; i++) {
            if (buf[i] === 0) {
                return true;
            }
        }
        return false;
    } catch {
        return true;
    }
}

/**
 * Валидация файла для режима "all" (полный сбор проекта).
 * Проверяет расширение, имя, путь, glob, размер, бинарность.
 */
export function isValidForAllMode(
    filePath: string,
    relPath: string,
    config: CollectorConfig
): boolean {
    // расширение
    const ext = path.extname(filePath).toLowerCase();
    if (!config.extensions.has(ext)) {
        return false;
    }

    // имя файла в skip-листе
    const fileName = path.basename(filePath);
    if (config.skipFiles.has(fileName)) {
        return false;
    }

    // exclude globs
    if (config.excludeGlobs.size > 0 && matchAny(relPath, config.excludeGlobs)) {
        return false;
    }

    // части пути в skip dirs
    const parts = relPath.split('/');
    for (const part of parts) {
        if (config.skipDirectories.has(part)) {
            return false;
        }
    }

    // размер
    try {
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) { return false; }
        if (stat.size <= 0 || stat.size > config.maxFileSize) {
            return false;
        }
    } catch {
        return false;
    }

    // бинарность
    if (looksBinary(filePath)) {
        return false;
    }

    return true;
}

/**
 * Проверяет, не содержит ли путь skip-директории
 */
export function hasSkipDir(relPath: string, skipDirs: Set<string>): boolean {
    const parts = relPath.split('/');
    for (const part of parts) {
        if (skipDirs.has(part)) {
            return true;
        }
    }
    return false;
}