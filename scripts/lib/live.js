// `yarn dev` adds this to every page (scripts/dev.mjs): how an open page follows an edit. The page at the top of the tab
// has the connection and passes the news down into its frames, so on a canvas only the edited screen reloads. A page or
// frame that was still loading when a news came gets it when it starts.
/* global window, document, CustomEvent, location, URL, WebSocket, setTimeout */
(() => {
  const PASS = '__labNews';
  const made = Number(document.currentScript.dataset.labNews); // the last news this page was made after
  const heard = [];
  const here = () => {
    const path = decodeURIComponent(location.pathname.slice(1));
    return path.endsWith('/') || !path ? `${path}index.html` : path.endsWith('.html') ? path : `${path}.html`;
  };
  const leaving = new WeakSet();
  const restyle = (styles) => {
    for (const link of document.querySelectorAll('link[rel~="stylesheet"]')) {
      if (leaving.has(link)) continue;
      const at = new URL(link.href);
      const version = at.origin === location.origin && styles[decodeURIComponent(at.pathname.slice(1))];
      if (!version || at.searchParams.get('v') === version) continue;
      at.searchParams.set('v', version);
      const next = link.cloneNode();
      next.href = at.href;
      next.onload = next.onerror = () => link.remove(); // the old one stays until the new one is there: no flash
      leaving.add(link);
      link.after(next);
    }
  };
  const take = (news) => {
    if (news.n > made) {
      heard.push(news);
      if (news.all || news.pages.includes(here())) return location.reload();
      restyle(news.styles);
      window.dispatchEvent(new CustomEvent('lab:news', { detail: news })); // pictures of screens (src/_lab/frame/rest.js)
    }
    for (let i = 0; i < window.length; i++) {
      try {
        window[i][PASS]?.take(news);
      } catch {
        // a frame of another site
      }
    }
  };
  window[PASS] = { take, heard };
  // a news that came before the page's own <link>s did
  document.addEventListener('DOMContentLoaded', () => restyle(Object.assign({}, ...heard.map((news) => news.styles))));

  const above = () => {
    try {
      return window.parent === window ? undefined : window.parent[PASS];
    } catch {
      return undefined; // in a page of another site
    }
  };
  const connect = (again) => {
    const socket = new WebSocket(`${location.protocol.replace('http', 'ws')}//${location.host}/?since=${heard.at(-1)?.n ?? made}`);
    socket.onopen = () => again && location.reload(); // the server was away: what it says now may differ
    socket.onmessage = (e) => take(JSON.parse(e.data));
    socket.onclose = () => setTimeout(connect, 1000, true);
  };
  const top = above();
  if (top) for (const news of [...top.heard]) take(news);
  else if (window.origin !== 'null') connect(false); // a sandboxed frame is nobody's: it may not listen
})();
