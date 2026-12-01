import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const target = new URL('.firebase-public/', root);
const files = ['index.html', 'style.css', 'app.mjs', 'modelo.mjs', 'firebase.mjs',
  'dados.mjs', 'relatorios.mjs', 'manifest.webmanifest', 'sw.js', 'icone.png', 'icone-grande.png',
  'identidade.css', 'nika-lab-logo.png', 'nika-lab-logo-sol.png', 'favicon-sol.png', 'calculadora.html',
  'importar-pedidos.mjs', 'modelo-pedidos.csv'];
const expected = files;
mkdirSync(target, { recursive: true });
if (readdirSync(target).some(name => !expected.includes(name))) {
  throw new Error('A pasta .firebase-public contém arquivos inesperados. Revise antes de publicar.');
}
for (const file of files) copyFileSync(new URL('sistema/' + file, root), new URL(file, target));
const index = new URL('index.html', target);
writeFileSync(index, readFileSync(index, 'utf8').replace('<head>', '<head>\n  <meta name="nika-ambiente" content="firebase">' +
  '\n  <link rel="preconnect" href="https://www.gstatic.com" crossorigin>'));
console.log('Arquivos do sistema preparados para o Firebase Hosting.');
