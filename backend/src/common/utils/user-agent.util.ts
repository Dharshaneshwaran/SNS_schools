import type { Request } from 'express';

export interface DeviceInfo {
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'app' | 'unknown';
  browser: string;
  os: string;
  ip: string;
  userAgent: string;
}

function detectBrowser(ua: string): string {
  const m =
    /(Edg|EdgA|EdgiOS)\/([\d.]+)/.exec(ua) ||
    /(OPR|Opera)\/([\d.]+)/.exec(ua) ||
    /(SamsungBrowser)\/([\d.]+)/.exec(ua) ||
    /(Firefox|FxiOS)\/([\d.]+)/.exec(ua) ||
    /(Chrome|CriOS)\/([\d.]+)/.exec(ua) ||
    /Version\/([\d.]+).*Safari/.exec(ua);
  if (!m) {
    if (/dart|okhttp|flutter/i.test(ua)) return 'SNS Mobile App';
    return 'Unknown browser';
  }
  const name = m[1];
  const major = (m[2] ?? m[1]).toString().split('.')[0];
  const map: Record<string, string> = {
    Edg: 'Edge',
    EdgA: 'Edge',
    EdgiOS: 'Edge',
    OPR: 'Opera',
    Opera: 'Opera',
    SamsungBrowser: 'Samsung Internet',
    Firefox: 'Firefox',
    FxiOS: 'Firefox',
    Chrome: 'Chrome',
    CriOS: 'Chrome',
  };
  if (map[name]) return `${map[name]} ${major}`;
  return `Safari ${m[1].split('.')[0]}`;
}

function detectOs(ua: string): string {
  if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
  if (/Windows NT/.test(ua)) return 'Windows';
  if (/Android ([\d.]+)/.test(ua)) return `Android ${/Android ([\d.]+)/.exec(ua)![1]}`;
  if (/(iPhone|iPad|iPod).*OS ([\d_]+)/.test(ua)) {
    return `iOS ${/OS ([\d_]+)/.exec(ua)![1].replace(/_/g, '.')}`;
  }
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Unknown OS';
}

export function clientIp(req: Request): string {
  // `trust proxy` is enabled in main.ts, so req.ip is the real client behind Render.
  const ip = req.ip || req.socket?.remoteAddress || '';
  return ip.replace(/^::ffff:/, '');
}

export function parseDevice(req: Request): DeviceInfo {
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 400);
  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  const isApp = /dart|okhttp|flutter/i.test(ua);
  const isTablet = /iPad|Tablet/i.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua));
  const isMobile = /Mobile|iPhone|iPod|Android/i.test(ua);

  const deviceType: DeviceInfo['deviceType'] = !ua
    ? 'unknown'
    : isApp
      ? 'app'
      : isTablet
        ? 'tablet'
        : isMobile
          ? 'mobile'
          : 'desktop';

  return {
    deviceName: `${browser} on ${os}`,
    deviceType,
    browser,
    os,
    ip: clientIp(req),
    userAgent: ua,
  };
}
