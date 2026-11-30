// The admin panel as its own web page: password login, then the same panel as before (admin.js).
(function () {
  var app = document.getElementById('app');

  function http(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { login(); }
        if (!r.ok) { var e = new Error(j.error || 'error'); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  function login(msg) {
    document.body.className = 'mode-admin web-admin';
    app.innerHTML = '<div class="adm-login"><h1>Archa 🎄 Admin</h1>' +
      '<form id="lf"><input class="input" id="pw" type="password" placeholder="Password" autocomplete="current-password" autofocus>' +
      '<button class="btn" type="submit">Log in</button></form><p class="adm-note" id="lm">' + (msg || '') + '</p></div>';
    document.getElementById('lf').onsubmit = function (ev) {
      ev.preventDefault();
      var pw = document.getElementById('pw').value;
      fetch('/api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) { throw new Error(j.error || 'error'); } return j; }); })
        .then(open)
        .catch(function (e) { document.getElementById('lm').textContent = e.message === 'wrong password' ? 'Wrong password' : e.message; });
    };
  }

  function open() {
    document.body.className = 'mode-admin web-admin';
    window.ArchaAdmin.open({
      http: http,
      lang: function () { return 'uz'; },
      backLabel: 'Log out',
      exit: function () { http('POST', '/api/admin/logout').catch(function () {}).then(function () { login('Logged out'); }); }
    });
  }

  // already logged in? the stats call answers; otherwise it shows the login
  http('GET', '/api/admin/stats').then(open).catch(function (e) { if (e.status !== 401) { login('Could not reach the server, try again'); } });
})();
