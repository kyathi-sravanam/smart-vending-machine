const user = auth.requireAuth();

if (user) {
  document.getElementById('user-name').textContent = user.name;
  document.getElementById('user-info').textContent = `${user.name} (${user.role})`;
  document.getElementById('logout').addEventListener('click', auth.logout);

  api.get('/health')
    .then((data) => {
      const el = document.getElementById('status');
      el.className = 'alert alert-success';
      el.textContent = `Server and database are running (正常) - ${data.time}`;
    })
    .catch((err) => {
      const el = document.getElementById('status');
      el.className = 'alert alert-error';
      el.textContent = `System problem: ${err.message} (異常)`;
    });
}
