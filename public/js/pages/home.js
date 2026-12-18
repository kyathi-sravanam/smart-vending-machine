const user = layout.init('home');

if (user) {
  document.getElementById('user-name').textContent = user.name;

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
