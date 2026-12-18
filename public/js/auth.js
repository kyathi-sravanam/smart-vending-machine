// Session helpers: the JWT and user info are kept in localStorage after login.
const auth = {
  saveSession(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
  },

  getToken() {
    return localStorage.getItem('token');
  },

  getUser() {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  },

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login.html';
  },

  // Where each role starts after logging in.
  homeFor(user) {
    return user?.role === 'OPERATOR' ? '/pages/operator.html' : '/index.html';
  },

  // Call at the top of every protected page. Redirects if not logged in / wrong role.
  requireAuth(roles) {
    const user = auth.getUser();
    if (!auth.getToken() || !user) {
      window.location.href = '/login.html';
      return null;
    }
    if (roles && !roles.includes(user.role)) {
      window.location.href = auth.homeFor(user);
      return null;
    }
    return user;
  },
};
