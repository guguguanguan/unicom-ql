// GitHub Actions 入口：跑 10010.js 查联通余量
// 环境变量由 GitHub Secrets 提供（见 .github/workflows/query.yml）
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = __dirname;
const src = fs.readFileSync(path.join(dir, 'scripts', '10010.js'), 'utf8');
// 让 require 以仓库根解析模块（sendNotify 的 ./ql、iconv-lite、got 等）
const Module = require('module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  try {
    return origResolve.call(this, request, parent, ...rest);
  } catch (e) {
    if (path.isAbsolute(request)) return origResolve.call(this, request, parent, ...rest);
    return origResolve.call(this, path.join(dir, request), parent, ...rest);
  }
};

// 脚本需要的环境变量（Actions 里用 secrets 注入）
const env = {
  ChinaUnicom_10010v4_mobile: process.env.CHINAUNICOM_MOBILE || '',
  ChinaUnicom_10010v4_password: process.env.CHINAUNICOM_PASSWORD || '',
  ChinaUnicom_10010v4_code: process.env.CHINAUNICOM_CODE || '',
  ChinaUnicom_10010v4_appid: process.env.CHINAUNICOM_APPID || '',
  ChinaUnicom_10010v4_title: process.env.CHINAUNICOM_TITLE || '[套餐]',
  ChinaUnicom_10010v4_desc: process.env.CHINAUNICOM_DESC || '',
  // HTTP 超时：脚本 KEY_HTTP_TIMEOUT 的单位是「秒」，got 内部会 ×1000 转毫秒。
  // 海外 runner 访问联通慢，设 90 秒（原来默认 15 秒必超时）。
  ChinaUnicom_10010v4_http_timeout: process.env.ChinaUnicom_10010v4_http_timeout || process.env.CHINAUNICOM_HTTP_TIMEOUT || '90',
  // 钉钉推送（sendNotify.js 读取）
  DD_BOT_TOKEN: process.env.DD_BOT_TOKEN || '',
  DD_BOT_SECRET: process.env.DD_BOT_SECRET || '',
};

const logs = [];
const procShim = {
  env,
  version: process.version,
  hrtime: process.hrtime,
  on: () => {},
  exit: (c) => { logs.push('EXIT:' + c); },
  cwd: () => dir,
};

const ctx = vm.createContext({
  console: {
    log: (...a) => logs.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')),
    warn: (...a) => logs.push('W: ' + a.join(' ')),
    error: (...a) => logs.push('E: ' + a.join(' ')),
  },
  process: procShim,
  require: (m) => require(m),
  module: { exports: {} },
  exports: {},
  Buffer,
  __dirname: dir,
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  setInterval: () => {},
  clearTimeout,
  clearInterval,
  Date,
  Math,
  JSON,
});

try {
  vm.runInContext(src, ctx, { timeout: 60000 });
} catch (e) {
  logs.push('TOP ERROR: ' + e.message);
}

(async () => {
  await new Promise(r => setTimeout(r, 45000));
  const out = logs.join('\n');
  fs.writeFileSync(path.join(dir, 'result.log'), out);
  console.log(out);
  // 结果摘要写进 GITHUB_STEP_SUMMARY（Actions 页面直接看）
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    fs.appendFileSync(summary, '\n## 联通余量查询结果\n\n```\n' + out + '\n```\n');
  }
  process.exit(0); // 强制退出，不等脚本内部残留定时器
})();
