// Depois do `expo export`: deixa o app instalável (PWA) — manifesto, ícones, cor da barra e service worker.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'dist', 'index.html');
let html = fs.readFileSync(file, 'utf8');

const tags = `
    <meta name="theme-color" content="#001B3F" />
    <meta name="description" content="Jefin — controle de gastos, planejamento mensal, cartões, metas e patrimônio." />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Jefin" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />`;
const sw = `
    <script>
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
      }
    </script>`;

if (!html.includes('manifest.webmanifest')) {
  html = html.replace(/<title>[^<]*<\/title>/, '<title>Jefin</title>');
  html = html.replace('</head>', `${tags}${sw}\n  </head>`);
  fs.writeFileSync(file, html);
}
console.log('PWA tags injected into dist/index.html');
