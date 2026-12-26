// Shows the signed-in first name on the Sign in link of the static pages (the account page leaves the hint).
try { var h = JSON.parse(localStorage.getItem('meegroup-hint') || 'null'); if (h && h.name) document.querySelectorAll('[data-acct]').forEach(function (a) { a.textContent = h.name.split(' ')[0] }) } catch (e) {}
