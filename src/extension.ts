import * as vscode from 'vscode';
import * as path from 'path';
import { getConfig, getConfigForProject, getProjectConfigPath, ensureProjectConfigDir, buildProjectConfigTemplate } from './config';
import { collectAll, collectFromPaths, collectSingleFile } from './collector';
import { formatOutput } from './formatter';

export function activate(context: vscode.ExtensionContext): void {

    // ─── Кнопка в статус-баре: экспорт всего проекта ───
    const statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        100
    );
    statusBarItem.text = '$(package) Экспорт проекта';
    statusBarItem.command = 'contextCollector.copyProjectAll';
    statusBarItem.tooltip = '🚀 Скопировать весь проект в буфер обмена (Ctrl+Alt+Shift+E)';
    statusBarItem.show();

    const configBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        99
    );
    configBarItem.text = '$(gear)';
    configBarItem.command = 'contextCollector.editProjectConfig';
    configBarItem.tooltip = '⚙️ Настройки экспорта: игнорируемые папки, файлы, расширения';
    configBarItem.show();

    context.subscriptions.push(statusBarItem, configBarItem);

    // ─── Команда 1: Копировать текущий открытый файл ───
    const copyCurrentFile = vscode.commands.registerCommand(
        'contextCollector.copyCurrentFile',
        async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showWarningMessage('📄 Нет открытого файла.');
                return;
            }

            const fileUri = editor.document.uri;
            if (fileUri.scheme !== 'file') {
                vscode.window.showWarningMessage('📄 Можно копировать только локальные файлы.');
                return;
            }

            const filePath = fileUri.fsPath;
            // определяем корень: workspace folder или директория файла
            const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);
            const root = workspaceFolder
                ? workspaceFolder.uri.fsPath
                : path.dirname(filePath);

            const config = getConfigForProject(root);
            const result = collectSingleFile(filePath, root);
            const output = formatOutput(root, result, config);

            await vscode.env.clipboard.writeText(output);
            vscode.window.showInformationMessage(
                `✅ Файл скопирован (${output.length} символов)`
            );
        }
    );

    // ─── Команда 2: Копировать выбранные файлы/папки из Explorer ───
    const copySelected = vscode.commands.registerCommand(
        'contextCollector.copySelected',
        async (uri: vscode.Uri | undefined, selectedUris: vscode.Uri[] | undefined) => {
            // собираем все URI
            let uris: vscode.Uri[] = [];
            if (selectedUris && selectedUris.length > 0) {
                uris = selectedUris;
            } else if (uri) {
                uris = [uri];
            } else {
                vscode.window.showWarningMessage('📦 Ничего не выбрано в проводнике.');
                return;
            }

            // определяем корень проекта
            const firstUri = uris[0];
            const workspaceFolder = vscode.workspace.getWorkspaceFolder(firstUri);
            if (!workspaceFolder) {
                vscode.window.showWarningMessage(
                    '📦 Не удалось определить корень проекта. Откройте папку в VS Code.'
                );
                return;
            }
            const root = workspaceFolder.uri.fsPath;

            // конвертируем URI → относительные пути
            const relativePaths = uris.map(u =>
                path.relative(root, u.fsPath).replace(/\\/g, '/')
            );

            const config = getConfigForProject(root);

            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: '📦 Сбор выбранных файлов...',
                    cancellable: false,
                },
                async () => {
                    const result = collectFromPaths(relativePaths, root, config);
                    const output = formatOutput(root, result, config);

                    await vscode.env.clipboard.writeText(output);
                    vscode.window.showInformationMessage(
                        `✅ Экспорт: ${result.files.length} файлов (${output.length} символов)`
                    );
                }
            );
        }
    );

    // ─── Команда 3: Копировать весь проект ───
    const copyProjectAll = vscode.commands.registerCommand(
        'contextCollector.copyProjectAll',
        async () => {
            const workspaceFolders = vscode.workspace.workspaceFolders;
            if (!workspaceFolders || workspaceFolders.length === 0) {
                vscode.window.showWarningMessage('🚀 Откройте папку проекта в VS Code.');
                return;
            }

            // если несколько workspace folders
            let root: string;
            if (workspaceFolders.length === 1) {
                root = workspaceFolders[0].uri.fsPath;
            } else {
                const picked = await vscode.window.showQuickPick(
                    workspaceFolders.map(f => ({
                        label: f.name,
                        description: f.uri.fsPath,
                        folder: f,
                    })),
                    { placeHolder: '🚀 Выберите корень проекта' }
                );
                if (!picked) { return; }
                root = picked.folder.uri.fsPath;
            }

            const config = getConfigForProject(root);

            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: '🚀 Сбор всего проекта...',
                    cancellable: false,
                },
                async () => {
                    const result = collectAll(root, config);
                    const output = formatOutput(root, result, config);

                    await vscode.env.clipboard.writeText(output);
                    vscode.window.showInformationMessage(
                        `✅ Проект экспортирован: ${result.files.length} файлов (${output.length} символов)`
                    );
                }
            );
        }
    );

    // ─── Команда 4: Создать/открыть конфиг проекта ───
    const editProjectConfig = vscode.commands.registerCommand(
        'contextCollector.editProjectConfig',
        async () => {
            const workspaceFolders = vscode.workspace.workspaceFolders;
            if (!workspaceFolders || workspaceFolders.length === 0) {
                vscode.window.showWarningMessage('⚙️ Откройте папку проекта в VS Code.');
                return;
            }

            const root = workspaceFolders[0].uri.fsPath;
            const configPath = getProjectConfigPath(root);
            const configUri = vscode.Uri.file(configPath);

            const fs = await import('fs');
            if (!fs.existsSync(configPath)) {
                ensureProjectConfigDir(root);
                const template = buildProjectConfigTemplate(getConfig());
                fs.writeFileSync(configPath, template, 'utf-8');
                vscode.window.showInformationMessage('⚙️ Создан .contextcollector.json');
            }

            await vscode.window.showTextDocument(configUri);
        }
    );

    context.subscriptions.push(copyCurrentFile, copySelected, copyProjectAll, editProjectConfig);
}

export function deactivate(): void {
    // cleanup if needed
}