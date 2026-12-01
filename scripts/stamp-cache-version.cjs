// Автоверсия кэша для Netlify.
// При каждой публикации (main, develop, превью PR) Netlify запускает этот скрипт перед выкладкой:
// он ставит одну и ту же новую версию в SW_VERSION (public/sw.js) и во все ?v=… (public/index.html).
// Телефоны видят новую версию и обновляют файлы. Вручную номер в PR больше не меняем —
// поэтому нет и конфликтов в строке SW_VERSION.
// Локально (без переменной NETLIFY) скрипт ничего не меняет, чтобы не трогать файлы в репозитории.
const fs = require('node:fs');
const path = require('node:path');

if (process.env.NETLIFY !== 'true' && !process.argv.includes('--force')) {
  console.log('[stamp] не Netlify — файлы не меняю (для проверки: --force)');
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const ref = String(process.env.COMMIT_REF || '').slice(0, 8) || Date.now().toString(36);
const version = `1.0.25-${ref}`;

function stamp(file, re, replacement) {
  const full = path.join(root, file);
  const before = fs.readFileSync(full, 'utf8');
  const after = before.replace(re, replacement);
  const count = (before.match(re) || []).length;
  if (!count) throw new Error(`[stamp] в ${file} не найдено, что заменить`);
  fs.writeFileSync(full, after);
  console.log(`[stamp] ${file}: заменено ${count}`);
}

stamp('public/sw.js', /const SW_VERSION = '[^']*';/g, `const SW_VERSION = '${version}';`);
stamp('public/index.html', /\?v=1\.0\.25-[0-9A-Za-z-]+/g, `?v=${version}`);
console.log(`[stamp] версия кэша: ${version}`);
