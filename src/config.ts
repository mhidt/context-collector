import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

const PROJECT_CONFIG_DIR = '.vscode';
const PROJECT_CONFIG_FILE = '.vscode/contextcollector.json';

export interface ProjectOverrides {
  skipDirectories?: string[];
  skipFiles?: string[];
  extensions?: string[];
  excludeGlobs?: string[];
  maxFileSize?: number;
}

export interface CollectorConfig {
  extensions: Set<string>;
  skipDirectories: Set<string>;
  skipFiles: Set<string>;
  excludeGlobs: Set<string>;
  maxFileSize: number;
  jsonTruncateThreshold: number;
  showFullTree: boolean;
  langMap: Record<string, string>;
}

export function getConfig(): CollectorConfig {
  const cfg = vscode.workspace.getConfiguration('contextCollector');

  return {
    extensions: new Set(cfg.get<string[]>('extensions', ['.html', '.js', '.json', '.vue', '.css', '.ts', '.py'])),
    skipDirectories: new Set(cfg.get<string[]>('skipDirectories', ['.wxt', '.output', '.git', 'dist', 'node_modules', '__pycache__', '.idea', '.vscode', 'img', 'icons', '.venv', 'migrations'])),
    skipFiles: new Set(cfg.get<string[]>('skipFiles', ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'])),
    excludeGlobs: new Set(cfg.get<string[]>('excludeGlobs', ['package-lock.json'])),
    maxFileSize: cfg.get<number>('maxFileSize', 100_000),
    jsonTruncateThreshold: cfg.get<number>('jsonTruncateThreshold', 4),
    showFullTree: cfg.get<boolean>('showFullTree', false),
    langMap: cfg.get<Record<string, string>>('langMap', {
      '.html': 'html',
      '.js': 'javascript',
      '.json': 'json',
      '.vue': 'vue',
      '.css': 'css',
      '.ts': 'typescript',
      '.py': 'python',
    }),
  };
}

/**
 * Читает .contextcollector.json из корня проекта (если есть).
 */
function readProjectOverrides(root: string): ProjectOverrides {
  const filePath = path.join(root, PROJECT_CONFIG_FILE);
  if (!fs.existsSync(filePath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as ProjectOverrides;
  } catch {
    return {};
  }
}

/**
 * Мержит глобальный конфиг с проектным .contextcollector.json.
 * Проектные значения добавляются к глобальным (для skip-списков)
 * или перезаписывают их (для maxFileSize, extensions).
 */
export function getConfigForProject(root: string): CollectorConfig {
  const config = getConfig();
  const overrides = readProjectOverrides(root);

  if (overrides.skipDirectories) {
    for (const dir of overrides.skipDirectories) {
      config.skipDirectories.add(dir);
    }
  }

  if (overrides.skipFiles) {
    for (const file of overrides.skipFiles) {
      config.skipFiles.add(file);
    }
  }

  if (overrides.excludeGlobs) {
    for (const glob of overrides.excludeGlobs) {
      config.excludeGlobs.add(glob);
    }
  }

    if (overrides.extensions && overrides.extensions.length > 0) {
        config.extensions = new Set(
            overrides.extensions.map(ext => 
                ext.startsWith('.') ? ext.toLowerCase() : '.' + ext.toLowerCase()
            )
        );
    }

  if (overrides.maxFileSize !== undefined) {
    config.maxFileSize = overrides.maxFileSize;
  }

  return config;
}

export function getProjectConfigPath(root: string): string {
    return path.join(root, PROJECT_CONFIG_FILE);
}

export function ensureProjectConfigDir(root: string): void {
    const dir = path.join(root, PROJECT_CONFIG_DIR);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

export function buildProjectConfigTemplate(config: CollectorConfig): string {
    return JSON.stringify(
        {
            skipDirectories: Array.from(config.skipDirectories).sort(),
            skipFiles: Array.from(config.skipFiles).sort(),
            excludeGlobs: Array.from(config.excludeGlobs).sort(),
            extensions: Array.from(config.extensions).sort(),
            maxFileSize: config.maxFileSize,
        },
        null,
        2
    ) + '\n';
}
