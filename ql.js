// 青龙环境辅助模块（sendNotify.js 依赖）
// 本机独立运行时提供降级实现
function getEnvs() {
  // 返回环境变量对象（Node 下用 process.env）
  return process.env;
}
function DisableCk() {
  return false;
}
function getEnvByPtPin() {
  return '';
}
module.exports = { getEnvs, DisableCk, getEnvByPtPin };
