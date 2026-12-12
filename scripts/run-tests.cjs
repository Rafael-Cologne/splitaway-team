// Запуск всех автотестов: npm test
// Каждый тест — отдельный node-процесс; в конце сводка, код выхода 1 при любой ошибке.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const files = [
  ...fs.readdirSync(path.join(root, 'scripts')).filter(f => /^test-.*\.cjs$/.test(f)).map(f => path.join('scripts', f)),
  ...(fs.existsSync(path.join(root, 'tests')) ? fs.readdirSync(path.join(root, 'tests')).filter(f => /\.test\.cjs$/.test(f)).map(f => path.join('tests', f)) : [])
].sort();

let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, [file], { cwd: root, encoding: 'utf8', timeout: 60000 });
  if (r.status === 0) console.log('✓ ' + file);
  else {
    failed++;
    console.log('✗ ' + file);
    const out = ((r.stdout || '') + (r.stderr || '')).split('\n').filter(l => !/^\s+at /.test(l)).slice(0, 12).join('\n');
    console.log(out.replace(/^/gm, '    '));
  }
}
console.log(`\n${files.length - failed} из ${files.length} тестов прошли`);
process.exit(failed ? 1 : 0);
