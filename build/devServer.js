const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { spawn } = require('child_process');

const LIVE_RELOAD_PATH = '/__livereload';
const IMAGE_PROXY_PATH = '/__image';
// 公众号图片 CDN 会校验 Referer，localhost 直接请求会被防盗链拦掉。
// 由 dev server 代拉图片并把来源伪装成公众号文章页（校验更严时可换成具体文章 URL）
const FAKE_REFERER = 'https://mp.weixin.qq.com/';
const FAKE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49 NetType/WIFI Language/zh_CN';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

// 只在 HTTP 响应里注入热更新脚本，磁盘上的 demo.html 不写入热更新代码
const RELOAD_SNIPPET = `<script type="text/javascript">
(function () {
  var events = new EventSource('${LIVE_RELOAD_PATH}');
  events.onmessage = function (e) {
    if (e.data === 'reload') window.location.reload();
  };
})();
</script>
`;

// 公众号图片的常见域名；只改写这些外链，其它资源（如 w3.org 命名空间）保持原样
function isImageHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'mp.weixin.qq.com' || host.endsWith('.weixin.qq.com')
    || host.endsWith('.wx.qq.com') || host.endsWith('.qpic.cn') || host.endsWith('.qlogo.cn');
}

// 避免本地服务被当成访问内网 / 本机的跳板
function isSafeTarget(rawUrl, allowRedirect) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0') return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    // 首次请求只放行图片域名；CDN 可能重定向到别的外网域名，重定向时放宽但仍排除内网
    return allowRedirect || isImageHost(host);
  } catch (err) {
    return false;
  }
}

// 模板里大量图片地址把 & 写成 &amp;，代理前要还原成真实 URL
function decodeHtmlEntities(url) {
  return url.replace(/&amp;/gi, '&').replace(/&#38;/gi, '&').replace(/&quot;/gi, '"');
}

function toProxyUrl(rawUrl) {
  // CSS / HTML 里会出现实体引号、协议相对地址（//res.wx.qq.com/...），统一还原成绝对 URL
  let url = decodeHtmlEntities(rawUrl).trim().replace(/^["']|["']$/g, '');
  if (url.startsWith('//')) url = `https:${url}`;
  // srcset 这类多 URL 值（含空格）不是单个图片地址，保持原样
  if (/\s/.test(url) || !isSafeTarget(url, false)) return null;
  return `${IMAGE_PROXY_PATH}?url=${encodeURIComponent(url)}`;
}

// 把外链图片改写成本地代理地址；<script> 内容原样保留
// （里面有 http://www.w3.org/2000/svg 这类命名空间常量，改写会破坏脚本）
function rewriteImageUrls(html) {
  const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi);
  return parts.map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      // 覆盖 src / data-src / data-croporisrc / data-lazy-bgimg / url 等图片属性，但不碰 href / xmlns
      .replace(/\b([\w:-]*(?:src|img|bg|cover|poster|url)[\w:-]*)\s*=\s*(["'])((?:https?:)?\/\/[^"']+)\2/gi,
        (match, attr, quote, url) => {
          const proxied = toProxyUrl(url);
          return proxied ? `${attr}=${quote}${proxied}${quote}` : match;
        })
      // SVG <image href="..."> 里的 href 是图片；<a href> 链接不能改
      .replace(/(<image\b[^>]*?\b(?:xlink:)?href\s*=\s*)(["'])((?:https?:)?\/\/[^"']+)\2/gi,
        (match, prefix, quote, url) => {
          const proxied = toProxyUrl(url);
          return proxied ? `${prefix}${quote}${proxied}${quote}` : match;
        })
      // 内联 style 里常见 url(&quot;https://...&quot;)：引号是 HTML 实体，不能全局解码（会截断属性）
      .replace(/url\(\s*&quot;((?:https?:)?\/\/[^)]*?)&quot;\s*\)/gi,
        (match, url) => {
          const proxied = toProxyUrl(url);
          return proxied ? `url(&quot;${proxied}&quot;)` : match;
        })
      .replace(/url\(\s*(["']?)((?:https?:)?\/\/[^)'"\s]+)\1\s*\)/gi,
        (match, quote, url) => {
          const proxied = toProxyUrl(url);
          return proxied ? `url(${quote}${proxied}${quote})` : match;
        });
  }).join('');
}

function proxyImage(rawUrl, res, hops = 0) {
  if (hops > 4 || !isSafeTarget(rawUrl, hops > 0)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Invalid image url');
    return;
  }
  const parsed = new URL(rawUrl);
  const transport = parsed.protocol === 'https:' ? https : http;
  const upstream = transport.request(parsed, {
    method: 'GET',
    headers: {
      Referer: FAKE_REFERER,
      'User-Agent': FAKE_UA,
      Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
    }
  }, upstreamRes => {
    const status = upstreamRes.statusCode || 502;
    const location = upstreamRes.headers.location;
    if ([301, 302, 303, 307, 308].includes(status) && location) {
      upstreamRes.resume();
      let next;
      try {
        next = new URL(location, rawUrl).toString();
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Invalid redirect');
        return;
      }
      proxyImage(next, res, hops + 1);
      return;
    }
    res.writeHead(status, {
      'Content-Type': upstreamRes.headers['content-type'] || 'image/jpeg',
      'Cache-Control': 'no-store'
    });
    upstreamRes.pipe(res);
  });
  upstream.setTimeout(10000, () => upstream.destroy(new Error('图片上游超时')));
  upstream.on('error', err => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`图片代理失败：${err.message}`);
  });
  upstream.end();
}

function openBrowser(url) {
  const isWin = process.platform === 'win32';
  const command = isWin ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = isWin ? ['/c', 'start', '', url] : [url];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.warn(`[server] 自动打开浏览器失败，请手动访问 ${url}`));
  child.unref();
}

function createDevServer({ root, port, openPath }) {
  const clients = new Set();
  const baseUrl = `http://localhost:${port}`;
  const url = baseUrl + openPath;

  const server = http.createServer((req, res) => {
    let requestUrl;
    let pathname;
    try {
      requestUrl = new URL(req.url, baseUrl);
      pathname = decodeURIComponent(requestUrl.pathname);
    } catch (err) {
      res.writeHead(400).end('Bad Request');
      return;
    }

    // SSE：webpack 产物或模板更新时广播 reload，浏览器收到后刷新页面
    if (pathname === LIVE_RELOAD_PATH) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('retry: 1000\n\n');
      clients.add(res);
      res.on('close', () => clients.delete(res));
      return;
    }

    // 浏览器请求的是本地地址，由服务端带伪造的 Referer 去取 CDN 图片
    if (pathname === IMAGE_PROXY_PATH) {
      const target = requestUrl.searchParams.get('url');
      if (!isSafeTarget(target, false)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Invalid image url');
        return;
      }
      proxyImage(target, res);
      return;
    }

    if (pathname === '/' || pathname === '/test' || pathname === '/test/') pathname = openPath;

    const filePath = path.resolve(root, '.' + pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    fs.stat(filePath, (statErr, stat) => {
      if (statErr || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      };
      // HTML 与外部 CSS 里都有图片直链，都要过一遍代理改写
      if (ext === '.html' || ext === '.css') {
        fs.readFile(filePath, 'utf8', (readErr, content) => {
          if (readErr) {
            res.writeHead(500).end('Internal Server Error');
            return;
          }
          const withProxy = rewriteImageUrls(content);
          let body = withProxy;
          if (ext === '.html') {
            body = /<\/body>/i.test(withProxy)
              ? withProxy.replace(/<\/body>/i, RELOAD_SNIPPET + '</body>')
              : withProxy + RELOAD_SNIPPET;
          }
          res.writeHead(200, { ...headers, 'Content-Length': Buffer.byteLength(body) }).end(body);
        });
        return;
      }
      res.writeHead(200, { ...headers, 'Content-Length': stat.size });
      fs.createReadStream(filePath).on('error', () => res.end()).pipe(res);
    });
  });

  const heartbeat = setInterval(() => {
    clients.forEach(res => {
      try { res.write(': ping\n\n'); } catch (err) { clients.delete(res); }
    });
  }, 25000);

  server.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[server] 端口 ${port} 已被占用，请先释放后重试`);
    } else {
      console.error('[server] 本地服务异常：', err);
    }
    process.exit(1);
  });

  return {
    url,
    listen: () => new Promise(resolve => {
      server.listen(port, () => {
        console.log(`[server] 本地服务已启动：${url}`);
        resolve();
      });
    }),
    broadcast: (data = 'reload') => clients.forEach(res => {
      try { res.write(`data: ${data}\n\n`); } catch (err) { clients.delete(res); }
    }),
    openBrowser: () => openBrowser(url),
    close: () => {
      clearInterval(heartbeat);
      clients.forEach(res => res.end());
      server.close();
    }
  };
}

module.exports = { createDevServer };
