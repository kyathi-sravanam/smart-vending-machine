// Already logged in? Skip the login page.
if (auth.getToken()) {
  window.location.href = auth.homeFor(auth.getUser());
}

const form = document.getElementById('login-form');
const errorBox = document.getElementById('error');
const submitBtn = document.getElementById('submit');

form.addEventListener('submit', async (event) => {
  event.preventDefault(); // stop the browser's default full-page form submit
  errorBox.classList.add('hidden');
  submitBtn.disabled = true;

  try {
    const { token, user } = await api.post('/auth/login', {
      email: document.getElementById('email').value,
      password: document.getElementById('password').value,
    });
    auth.saveSession(token, user);
    window.location.href = auth.homeFor(user); // operators go straight to their route
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
  }
});
