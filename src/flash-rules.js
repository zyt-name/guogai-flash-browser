'use strict';

/**
 * Flash 判定规则（纯函数）：URL 静态预测、站点归一化、高敏站识别。
 * 主进程和自测共用，不依赖 Electron。
 */

// 已知高频 Flash 页游主域（按注册域匹配，子域自动命中）
const FLASH_SITES = [
  '4399.com',
  '4399api.com',
  '4399.net',
  '7k7k.com',
  '2144.cn',
  '17yy.com',
  '3366.com',
  '37.com',
  '100bt.com',
  '61.com',
  'taomee.com',
  'aola.com',
  '51seer.com',
  'huanhuan.com'
];

// 常见双段公共后缀：siteOfHost 需要多取一段，否则 www.sina.com.cn 会被归一成 com.cn
const MULTI_SUFFIX = [
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'ac.cn',
  'com.hk',
  'com.tw',
  'com.mo',
  'co.jp',
  'ne.jp',
  'co.uk',
  'org.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'com.br',
  'co.kr',
  'co.in'
];

// 网银 / 支付 / 邮箱 / 账号中心：命中 Flash 也禁止自动降级、禁止自动记忆
const SENSITIVE_DOMAINS = [
  'alipay.com',
  'taobao.com',
  'tmall.com',
  'jd.com',
  'paypal.com',
  'stripe.com',
  'icbc.com.cn',
  'ccb.com',
  'abchina.com',
  'boc.cn',
  'bankcomm.com',
  'cmbchina.com',
  'psbc.com',
  'cebbank.com',
  'cib.com.cn',
  'citicbank.com',
  'spdb.com.cn',
  'gmail.com',
  'outlook.com',
  'outlook.live.com',
  'mail.163.com',
  'mail.126.com',
  'mail.qq.com',
  'weixin.qq.com',
  'wx.qq.com',
  'accounts.google.com',
  'login.microsoftonline.com',
  'appleid.apple.com'
];

const HOST_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

function hostnameOf(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      return new URL(raw).hostname.toLowerCase().replace(/\.$/, '');
    } catch (err) {
      return '';
    }
  }
  try {
    return new URL('http://' + raw.replace(/^\/+/, '')).hostname.toLowerCase().replace(/\.$/, '');
  } catch (err) {
    return '';
  }
}

function normalizeHost(value) {
  let host = hostnameOf(value);
  if (!host) return '';
  host = host.replace(/^www\./, '');
  if (host.length > 100 || host.indexOf('..') >= 0) return '';
  if (!HOST_RE.test(host)) return '';
  return host;
}

function isIpHost(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function siteOfHost(host) {
  const name = normalizeHost(host);
  if (!name) return '';
  if (isIpHost(name)) return name;
  const parts = name.split('.');
  if (parts.length <= 2) return name;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_SUFFIX.indexOf(lastTwo) >= 0) return parts.slice(-3).join('.');
  return lastTwo;
}

function isSwfUrl(url) {
  return /\.swf(?:[?#]|$)/i.test(String(url || ''));
}

function isSwfContentType(value) {
  const ct = String(value || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return ct === 'application/x-shockwave-flash' || ct === 'application/futuresplash';
}

function matchesDomainList(host, list) {
  if (!host) return false;
  for (let i = 0; i < list.length; i += 1) {
    const d = list[i];
    if (host === d || host.endsWith('.' + d)) return true;
  }
  return false;
}

function isFlashSite(value) {
  const host = hostnameOf(value) || normalizeHost(value);
  if (!host) return false;
  if (isIpHost(host)) return false;
  const site = siteOfHost(host);
  return matchesDomainList(host, FLASH_SITES) || FLASH_SITES.indexOf(site) >= 0;
}

function isHighSensitivityHost(value) {
  const host = hostnameOf(value) || normalizeHost(value);
  if (!host) return false;
  if (matchesDomainList(host, SENSITIVE_DOMAINS)) return true;
  // 页游站自己的 passport/login 子域不算高敏，避免正常登录被当成网银
  if (isFlashSite(host)) return false;
  return /(^|\.)(bank|ebank|onlinebank|pay|payment|wallet|alipay|tenpay|mail|webmail|email|sso|oauth|passport|login|accounts?)(\.|$)/i.test(
    host
  );
}

/**
 * 静态预测：命中返回 { reason, url, host, site, sensitive }，未命中返回 null。
 * 第一层规则：已知 Flash 域名 / .swf 直链 / 自带演示页。
 */
function predictUrl(url, options) {
  const opts = options || {};
  const raw = String(url == null ? '' : url).trim();
  if (!raw) return null;
  const includeDemo = opts.includeDemo !== false;

  if (/^file:/i.test(raw)) {
    if (!includeDemo) return null;
    try {
      const p = decodeURIComponent(new URL(raw).pathname).replace(/\\/g, '/');
      if (/\/demo\/flash-demo\.html$/i.test(p)) {
        return { reason: 'demo', url: raw, host: '', site: '', sensitive: false };
      }
    } catch (err) {
      /* ignore */
    }
    return null;
  }

  if (!/^https?:/i.test(raw)) return null;
  const host = hostnameOf(raw);
  if (!host) return null;
  const site = siteOfHost(host);
  const sensitive = isHighSensitivityHost(host);

  if (isSwfUrl(raw)) {
    return { reason: 'swf', url: raw, host, site, sensitive };
  }
  if (isFlashSite(host)) {
    return { reason: 'site', url: raw, host, site, sensitive };
  }
  return null;
}

module.exports = {
  FLASH_SITES,
  MULTI_SUFFIX,
  SENSITIVE_DOMAINS,
  hostnameOf,
  normalizeHost,
  siteOfHost,
  isSwfUrl,
  isSwfContentType,
  isFlashSite,
  isHighSensitivityHost,
  predictUrl
};
