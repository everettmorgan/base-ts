const { existsSync, readFileSync, statSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const PROJECT_ROOT = resolve(__dirname, '..');
const MANIFEST_PATH = resolve(PROJECT_ROOT, 'package.json');

function collectTargets(value) {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value).flatMap(collectTargets);
}

function verifyTargets(projectRoot, manifest) {
  const { main, module, types, exports } = manifest;
  const targets = new Set(collectTargets([main, module, types, exports]));
  for (const target of targets) {
    const filename = resolve(projectRoot, target);
    if (!existsSync(filename) || !statSync(filename).isFile()) {
      throw new Error(`Declared target ${JSON.stringify(target)} is missing or not a file. Run yarn build first.`);
    }
  }
}

function selectEntrypoint(condition, fallback) {
  return (typeof condition === 'string' ? condition : condition?.default) ?? fallback;
}

async function verifyLoad(projectRoot, target, format, load) {
  if (typeof target !== 'string' || !target) {
    throw new Error(`No ${format} entrypoint declared in package.json.`);
  }
  try {
    await load(resolve(projectRoot, target));
  } catch (error) {
    throw new Error(`Could not load ${format} entrypoint ${JSON.stringify(target)}: ${error}`, { cause: error });
  }
}

async function verifyPackage(projectRoot, manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  verifyTargets(projectRoot, manifest);

  // ponytail: select the starter's root conditions, not a general exports resolver.
  const rootExport = manifest.exports?.['.'];
  const esm = selectEntrypoint(rootExport?.import, manifest.module);
  const cjs = selectEntrypoint(rootExport?.require, manifest.main);
  await verifyLoad(projectRoot, esm, 'ESM', (filename) => import(pathToFileURL(filename).href));
  await verifyLoad(projectRoot, cjs, 'CommonJS', (filename) => { require(filename); });
  console.log('Declared package targets exist and both entrypoints load.');
}

verifyPackage(PROJECT_ROOT, MANIFEST_PATH).catch((error) => {
  console.error(`verify-package: ${error.message}`);
  process.exitCode = 1;
});
