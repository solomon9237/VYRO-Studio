// Runs before the app, in plain old JavaScript, so that even a browser too old for
// the app shows an explanation instead of a blank page.
(function () {
  function show(title, body) {
    var root = document.getElementById('root');
    // The logo shown while loading does not count as the app having started.
    if (!root || (modern && root.childNodes.length && !root.querySelector('[data-splash]'))) return;
    root.textContent = '';
    var box = document.createElement('div');
    box.style.cssText = 'max-width:420px;margin:18vh auto 0;padding:0 24px;font:16px/1.6 system-ui,sans-serif;color:' + (dark ? '#f1ede4' : '#1a1917');
    var heading = document.createElement('h1');
    heading.style.cssText = 'font-size:22px;margin:0 0 8px';
    heading.appendChild(document.createTextNode(title));
    var text = document.createElement('p');
    text.style.cssText = 'margin:0;color:' + (dark ? '#b0a99b' : '#665f54');
    text.appendChild(document.createTextNode(body));
    box.appendChild(heading);
    box.appendChild(text);
    root.appendChild(box);
  }
  // The editor is dark and the rest is white. This matches the one about to open, so it does not flash.
  var dark = false;
  try {
    dark = Boolean(sessionStorage.getItem('vyro-editing'));
  } catch (error) {
    // Storage can be blocked. The home screen opens then.
  }
  document.documentElement.style.background = dark ? '#1a1a1a' : '#ffffff';

  var modern = false;
  try {
    // The newest features the app is written with. Reading behind in a pattern is the newest of all.
    modern = typeof Array.prototype.toSpliced === 'function' && typeof Object.hasOwn === 'function' &&
      typeof AbortSignal.timeout === 'function' && Boolean(new RegExp('(?<=a)b')) &&
      typeof CanvasRenderingContext2D.prototype.roundRect === 'function';
  } catch (error) {
    modern = false;
  }
  // Tells the app not to start.
  if (!modern) document.documentElement.setAttribute('data-too-old', '');

  window.addEventListener('load', function () {
    if (!modern) {
      show('Your browser is too old for VYRO Studio', 'Update it, or open this page in the newest Chrome, Edge, Firefox or Safari. On an iPhone, updating iOS also updates Safari. It needs iOS 16.4 or newer.');
      return;
    }
    setTimeout(function () {
      show('VYRO Studio did not load', 'Check your connection, then reload this page. If you still see this message, clear this site’s cached files. Do not clear its site data, because that also deletes your projects.');
    }, 15000);
  });
})();
