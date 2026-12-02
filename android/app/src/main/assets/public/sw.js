/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  importScripts("/sw-notifications.js");
  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "sw-notifications.js",
    "revision": "3b0a0abb5ab27735d4a94f14185cfba7"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "8bd184c7e9f1873c27dfa6a5c6522202"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ccf4d112babe312f3616ad598985a334"
  }, {
    "url": "pwa-192x192.png",
    "revision": "02970f1f66cf09c1f3343c32663e7324"
  }, {
    "url": "manifest.webmanifest",
    "revision": "2cc5370e02b611a925d1d3a1aa9226e0"
  }, {
    "url": "index.html",
    "revision": "2ca4bb7d81e4c58ebc0160c4c05ac325"
  }, {
    "url": "icon.svg",
    "revision": "f46c1760990f40762565ecc2a36bf3f9"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f2b5748952278edb7765abb3fc12a3be"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-BrE6oe9d.js",
    "revision": null
  }, {
    "url": "assets/web-Blhc6MHq.js",
    "revision": null
  }, {
    "url": "assets/web-B-t7mJ6x.js",
    "revision": null
  }, {
    "url": "assets/index-Dc40guAj.css",
    "revision": null
  }, {
    "url": "assets/index-DaqdjfTY.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f2b5748952278edb7765abb3fc12a3be"
  }, {
    "url": "icon.svg",
    "revision": "f46c1760990f40762565ecc2a36bf3f9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "02970f1f66cf09c1f3343c32663e7324"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ccf4d112babe312f3616ad598985a334"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "8bd184c7e9f1873c27dfa6a5c6522202"
  }, {
    "url": "sw-notifications.js",
    "revision": "3b0a0abb5ab27735d4a94f14185cfba7"
  }, {
    "url": "manifest.webmanifest",
    "revision": "2cc5370e02b611a925d1d3a1aa9226e0"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/ws$/]
  }));
  workbox.registerRoute(({
    url
  }) => url.pathname.startsWith("/api/") || url.pathname === "/api" || url.pathname === "/ws", new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "quickshare-google-fonts-css",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "quickshare-google-fonts-woff2",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 15,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
