// Builds a one-file Parlour Bot (no service worker, no module scripts) from the worktree.
// Usage: node tools/single-file/build.mjs <repo-dir> <out.html>  (run from an empty scratch folder; writes dist-single/ there)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
const WT = process.argv[2], OUT = process.argv[3];
const req = createRequire(join(WT, 'package.json'));
const { build } = await import(req.resolve('vite'));
const pm = await import(req.resolve('@preact/preset-vite')); const preact = typeof pm.default === 'function' ? pm.default : (pm.default?.default ?? pm.preact);
const pkg = JSON.parse(readFileSync(join(WT, 'package.json'), 'utf8'));
const outDir = join(process.cwd(), 'dist-single');
await build({
  root: WT, configFile: false, base: './', logLevel: 'warn',
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version) },
  resolve: { alias: { '@': join(WT, 'src') } },
  plugins: [preact()],
  worker: { format: 'iife' },
  build: {
    outDir, emptyOutDir: true, assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true }, onwarn() {} },
  },
});
const mime = { '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff', '.css': 'text/css', '.webmanifest': 'application/json' };
const files = {};
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files[relative(outDir, p).split('\\').join('/')] = p; } };
walk(outDir);
const html = readFileSync(files['index.html'], 'utf8');
const mainJs = html.match(/<script[^>]*src="\.\/([^"]+)"[^>]*><\/script>/);
const css = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g)].map((m) => m[1]);
const FIX = (t) => t.split('{}.url').join('(typeof document<"u"?document.baseURI:self.location.href)');
const vfs = {};
for (const [k, p] of Object.entries(files)) {
  if (k === 'index.html' || k === mainJs[1] || css.includes(k)) continue;
  const buf = k.endsWith('.js') ? Buffer.from(FIX(readFileSync(p, 'utf8'))) : readFileSync(p);
  vfs[k] = `data:${mime[extname(k).toLowerCase()] || 'application/octet-stream'};base64,${buf.toString('base64')}`;
}
const shim = `(function(){
var V=${JSON.stringify(vfs)};
var dir=document.baseURI.replace(/[?#].*$/,'').replace(/[^/]*$/,'');
function key(u){try{var h=new URL(String(u),document.baseURI).href}catch(e){return null}if(h.indexOf(dir)!==0)return null;var k=decodeURI(h.slice(dir.length).replace(/[?#].*$/,''));return V[k]?k:null}
window.__pbVfs=function(u){var k=key(u);return k?V[k]:null};
var of=window.fetch.bind(window);
window.fetch=function(i,o){var u=typeof i==='string'||i instanceof URL?i:i&&i.url;var d=u&&window.__pbVfs(u);return of(d||i,o)};
var OW=window.Worker;if(OW){var W=function(u,o){var d=window.__pbVfs(u);if(d){var b64=d.slice(d.indexOf(',')+1),bin=atob(b64),a=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);u=URL.createObjectURL(new Blob([a],{type:'text/javascript'}));o=Object.assign({},o||{});delete o.type}return new OW(u,o)};W.prototype=OW.prototype;window.Worker=W}
function patch(P,prop){var ds=Object.getOwnPropertyDescriptor(P,prop);if(!ds||!ds.set)return;Object.defineProperty(P,prop,{configurable:true,enumerable:ds.enumerable,get:ds.get,set:function(v){var d=v&&window.__pbVfs(v);ds.set.call(this,d||v)}})}
patch(HTMLImageElement.prototype,'src');patch(HTMLMediaElement.prototype,'src');patch(HTMLSourceElement.prototype,'src');patch(HTMLLinkElement.prototype,'href');
var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if((n==='src'||n==='href'||n==='xlink:href')&&typeof v==='string'){var d=window.__pbVfs(v);if(d)v=d}return sa.call(this,n,v)};
var CI=window.Image;
})();`;
const esc = (s) => s.replace(/<\/script/gi, '<\\/script');
let out = html
  .replace(/<link rel="manifest"[^>]*>/, '')
  .replace(/<link rel="(icon|apple-touch-icon)"[^>]*href="([^"]+)"[^>]*>/g, (m, rel, href) => { const k = href.replace(/^\.\//, ''); return vfs[k] ? `<link rel="${rel}" href="${vfs[k]}">` : ''; })
  .replace(mainJs[0], () => '')
  .replace(/<link rel="stylesheet"[^>]*>/g, '');
const HEAD = `<style>${css.map((c) => readFileSync(files[c], 'utf8')).join('\n')}</style>\n<script>${esc(shim)}</script>\n</head>`;
out = out.replace('</head>', () => HEAD);
const BODY = `<script>${esc(FIX(readFileSync(files[mainJs[1]], 'utf8')))}</script>\n</body>`;
out = out.replace('</body>', () => BODY);
writeFileSync(OUT, out);
console.log('written', OUT, (out.length / 1e6).toFixed(1) + ' MB', Object.keys(vfs).length, 'embedded files');
