// 把 src/parts/*.gs 依檔名順序合成 src/Code.gs（GAS Loader 讀的是這個檔）
// 用法：node build.js        → 產生
//       node build.js --check → 檢查 Code.gs 是否和 parts 一致（CI 用）
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'src/parts');
const out = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort()
  .map(f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\s+$/, '') + '\n').join('\n');
new Function(out);   // 語法錯誤會在這裡丟出來
const target = path.join(__dirname, 'src/Code.gs');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target, 'utf8') !== out) { console.error('src/Code.gs 和 src/parts 不一致，請執行 node build.js'); process.exit(1); }
  console.log('OK');
} else { fs.writeFileSync(target, out); console.log('已產生 src/Code.gs（' + out.length + ' 字）'); }
