import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const root = resolve(process.cwd());
const outputName = 'MANIFESTO_PROJETO.json';
const ignoredDirectories = new Set([
  '.git',
  '.expo',
  'node_modules',
  'dist',
  'dist-web',
  'dist-android',
  'dist-ios',
]);

async function collectFiles(directory) {
  const entries = await readdir(directory);
  const result = [];

  for (const entry of entries) {
    if (ignoredDirectories.has(entry)) {
      continue;
    }

    const absolutePath = resolve(directory, entry);
    const fileStat = await stat(absolutePath);

    if (fileStat.isDirectory()) {
      result.push(...(await collectFiles(absolutePath)));
      continue;
    }

    const projectPath = relative(root, absolutePath).split(sep).join('/');

    // Delivery patches and root-level UX checklist exports are not application files.
    // Keep all other text files, including legitimate fixtures and documentation.
    if (projectPath === outputName || /\.patch$/i.test(projectPath) || /^UX10[A-Z]\d*-caminhos-esperados\.txt$/i.test(projectPath)) {
      continue;
    }

    const content = await readFile(absolutePath);
    const sha256 = createHash('sha256').update(content).digest('hex');

    result.push({ path: projectPath, size: content.length, sha256 });
  }

  return result;
}

const files = (await collectFiles(root)).sort((a, b) => a.path.localeCompare(b.path));
const manifest = {
  project: 'Finanças em Dia',
  baselineVersion: '1.1.6',
  generatedAt: new Date().toISOString(),
  algorithm: 'SHA-256',
  fileCount: files.length,
  files,
};

await writeFile(resolve(root, outputName), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Manifesto gerado com ${files.length} arquivos.`);
