import { build } from 'esbuild';
import { readdir, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicRoot = new URL('../public/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.ico': 'image/vnd.microsoft.icon',
};

async function getAssets(directory = publicRoot, prefix = '') {
  const assets = {};
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of entries) {
    const pathname = prefix + '/' + entry.name;
    const url = new URL(encodeURIComponent(entry.name) + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) {
      Object.assign(assets, await getAssets(url, pathname));
      continue;
    }
    const type = types[extname(entry.name)];
    if (entry.isFile() && type) assets[pathname] = [type, (await readFile(url)).toString('base64')];
  }
  return assets;
}

await build({
  entryPoints: [fileURLToPath(new URL('../cloud/index.js', import.meta.url))],
  outfile: fileURLToPath(new URL('../dist/server/index.js', import.meta.url)),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'neutral',
  external: ['node:*'],
  plugins: [{
    name: 'site-assets',
    setup(plugin) {
      plugin.onResolve({ filter: /^site-assets$/ }, () => ({ path: 'site-assets', namespace: 'site-assets' }));
      plugin.onLoad({ filter: /.*/, namespace: 'site-assets' }, async () => ({
        contents: 'export default ' + JSON.stringify(await getAssets()),
        loader: 'js',
      }));
    },
  }],
});
