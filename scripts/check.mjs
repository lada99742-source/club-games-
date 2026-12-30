// Проверка синтаксиса всех файлов: npm run check
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
let failed = 0;
for (const dir of ['src', 'js', 'test', 'scripts']) {
  for (const f of readdirSync(dir).filter((x) => /\.m?js$/.test(x))) {
    try { execFileSync(process.execPath, ['--check', dir + '/' + f], { stdio: 'pipe' }); }
    catch (e) { failed++; console.error(dir + '/' + f + '\n' + e.stderr); }
  }
}
console.log(failed ? 'Ошибок: ' + failed : 'Синтаксис в порядке');
process.exit(failed ? 1 : 0);
