// Taps on push notifications. Registered before the messaging script loads,
// so this listener runs first and stops the SDK's own, which would open the
// link for every tap, the „Später" button included.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  if (event.action === 'later') {
    return;
  }
  // The messaging SDK keeps the sent message under FCM_MSG; `data.url` is
  // set by the server (web/lib/push/fcm.ts).
  const sent = event.notification.data && event.notification.data.FCM_MSG;
  const url =
    (sent && sent.data && sent.data.url) ||
    (sent && sent.fcmOptions && sent.fcmOptions.link) ||
    '/';
  event.waitUntil(openOrFocus(url));
});

const openOrFocus = (url) => {
  const target = new URL(url, self.location.origin);
  // Only our own pages: a push never sends anyone elsewhere.
  if (target.origin !== self.location.origin) {
    return Promise.resolve();
  }
  return clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((windows) => {
      const open = windows.find(
        (client) => new URL(client.url).origin === target.origin,
      );
      if (!open) {
        return clients.openWindow(target.href);
      }
      return open
        .focus()
        .then((client) => client.navigate(target.href))
        .catch(() => clients.openWindow(target.href));
    });
};

importScripts(
  'https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js'
);

const urlParams = new URLSearchParams(location.search);
const config = Object.fromEntries(urlParams);

// Local-emulator wiring: the page passes authEmulatorUrl when the app runs
// against the Firebase emulators; without it the worker would sign into the
// REAL project's Auth while the page uses the emulator.
const authEmulatorUrl = config.authEmulatorUrl;
delete config.authEmulatorUrl;

// Initialize the Firebase app in the service worker script.
firebase.initializeApp(config);
if (authEmulatorUrl) {
  firebase.auth().useEmulator(authEmulatorUrl);
}

// Receives pushes and shows them: every message carries a notification, so
// the SDK displays it without code here. Browsers without push (Safari in a
// tab, older engines) and a config without a sender id skip it.
try {
  if (firebase.messaging.isSupported()) {
    firebase.messaging();
  }
} catch (error) {
  // No push on this device; the worker's other jobs go on.
}

/**
 * Returns a promise that resolves with an ID token if available.
 * @return {!Promise<?string>} The promise that resolves with an ID token if
 *     available. Otherwise, the promise resolves with null.
 */
const getIdToken = () => {
  return new Promise((resolve, reject) => {
    const unsubscribe = firebase.auth().onAuthStateChanged((user) => {
      unsubscribe();

      if (user) {
        user.getIdToken().then(
          (idToken) => {
            resolve(idToken);
          },
          (error) => {
            resolve(null);
          }
        );
      } else {
        firebase
          .auth()
          .signInAnonymously()
          .then((res) => {
            resolve(res.user.getIdToken());
          })
          .catch((error) => {
            resolve(null);
          });
      }
    });
  });
};

const getOriginFromUrl = (url) => {
  // https://stackoverflow.com/questions/1420881/how-to-extract-base-url-from-a-string-in-javascript
  const pathArray = url.split('/');
  const protocol = pathArray[0];
  const host = pathArray[2];
  return protocol + '//' + host;
};

// Get underlying body if available. Works for text and json bodies.
const getBodyContent = (req) => {
  return Promise.resolve()
    .then(() => {
      if (req.method !== 'GET') {
        if (req.headers.get('Content-Type').indexOf('json') !== -1) {
          return req.json().then((json) => {
            return JSON.stringify(json);
          });
        } else {
          return req.text();
        }
      }
    })
    .catch((error) => {
      // Ignore error.
    });
};

// Bump the version when offline.html changes.
const OFFLINE_CACHE = 'offline-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('fetch', (event) => {
  /** @type {FetchEvent} */
  const evt = event;

  // Media needs no ID token, and a media request rebuilt below loses what the
  // browser relies on for streaming (range requests, the 'no-cors' mode), so
  // playback can silently fail. Let the browser fetch it natively.
  if (
    evt.request.destination === 'audio' ||
    evt.request.destination === 'video' ||
    evt.request.headers.has('range')
  ) {
    return;
  }

  const requestProcessor = (idToken) => {
    let req = evt.request;
    let processRequestPromise = Promise.resolve();

    // For same origin https requests, append idToken to header.
    if (
      self.location.origin == getOriginFromUrl(evt.request.url) &&
      (self.location.protocol == 'https:' ||
        self.location.hostname == 'localhost') &&
      idToken
    ) {
      // Clone headers as request headers are immutable.
      const headers = new Headers();
      req.headers.forEach((val, key) => {
        headers.append(key, val);
      });
      // Exactly ONE layer owns Authorization: when the page already attached
      // a token (the SSE chat transport does), leave it — appending a second
      // value serializes as "Bearer <a>, Bearer <b>", which fails backend
      // verification and silently downgrades a verified user to anonymous.
      if (!headers.has('Authorization')) {
        headers.append('Authorization', 'Bearer ' + idToken);
      }
      processRequestPromise = getBodyContent(req).then((body) => {
        try {
          req = new Request(req.url, {
            method: req.method,
            headers: headers,
            mode: 'same-origin',
            credentials: req.credentials,
            cache: req.cache,
            redirect: req.redirect,
            referrer: req.referrer,
            body,
            // bodyUsed: req.bodyUsed,
            // context: req.context
          });
        } catch (e) {
          // This will fail for CORS requests. We just continue with the
          // fetch caching logic below and do not pass the ID token.
        }
      });
    }
    return processRequestPromise.then(() => {
      return fetch(req);
    });
  };
  // Fetch the resource after checking for the ID token.
  const response = getIdToken().then(requestProcessor, requestProcessor);
  // A page that cannot load gets the offline page instead of the browser's
  // error, which in the installed app has no address bar to retry from.
  // Nothing else is cached: data and chat answers always come from the net.
  evt.respondWith(
    evt.request.mode === 'navigate'
      ? response.catch(() =>
          caches
            .match(OFFLINE_URL)
            .then((offline) => offline || Response.error()),
        )
      : response,
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;

  switch (data.type) {
    case 'SYNC_ID_TOKEN':
      getIdToken().then((idToken) => {
        event.source.postMessage({ type: 'ID_TOKEN', idToken });
      });
      break;

    // Handle other message types as needed
    default:
      console.warn('Unknown message type:', data.type);
  }
});

self.addEventListener('install', (event) => {
  // A failed precache must not fail the install: the worker's real job is
  // the auth header above, and the offline page is a nicety.
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('offline-') && key !== OFFLINE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => clients.claim()),
  );
});
