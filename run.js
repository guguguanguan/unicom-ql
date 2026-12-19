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
  // HTTP 超时（毫秒）：KEY_HTTP_TIMEOUT 单位是毫秒（默认 15000=15 秒）。
  // 海外 runner 访问联通慢，设 60 秒。
  ChinaUnicom_10010v4_http_timeout: process.env.ChinaUnicom_10010v4_http_timeout || process.env.CHINAUNICOM_HTTP_TIMEOUT || '60000',
  // 钉钉推送（sendNotify.js 读取）
  DD_BOT_TOKEN: process.env.DD_BOT_TOKEN || '',
  DD_BOT_SECRET: process.env.DD_BOT_SECRET || '',
};

// —— 代理注入：联通 m.client.10010.com 拒收海外 runner 的 IP（521）——
// 脚本 initGotEnv 里 this['got'] = require('got')，拦截 require 换成带代理的实例。
// 代理地址来自 secret CHINAUNICOM_PROXY（如 http://127.0.0.1:7890），不设则直连。
const gotOrig = require('got');
const proxyUrl = process.env.CHINAUNICOM_PROXY || '';
let gotFinal = gotOrig;
if (proxyUrl) {
  const { HttpProxyAgent } = require('http-proxy-agent');
  const { HttpsProxyAgent } = require('https-proxy-agent');
  gotFinal = gotOrig.extend({
    agent: { http: new HttpProxyAgent(proxyUrl), https: new HttpsProxyAgent(proxyUrl) },
  });
}
const logs = [];
if (proxyUrl) logs.push('[proxy] got 已注入代理: ' + proxyUrl);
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
  require: (m) => (m === 'got' ? gotFinal : require(m)),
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
