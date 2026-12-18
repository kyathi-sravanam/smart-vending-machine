// One place for all calls to the backend. Adds the token and turns errors into exceptions.
// Usage: const machines = await api.get('/machines');
const api = {
  async request(method, url, body) {
    const headers = { 'Content-Type': 'application/json' };
    const token = auth.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`/api${url}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));

    // Token missing/expired -> back to login (except when the login itself failed).
    if (res.status === 401 && url !== '/auth/login') {
      auth.logout();
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  },

  // Downloads a file (e.g. CSV). A normal <a href> link cannot send our Authorization
  // header, so we fetch the file with the token, then save it via a temporary blob URL.
  async download(url) {
    const res = await fetch(`/api${url}`, { headers: { Authorization: `Bearer ${auth.getToken()}` } });
    if (res.status === 401) auth.logout();
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Download failed (${res.status})`);
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'download';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000); // free the memory once the download started
    return name;
  },

  get: (url) => api.request('GET', url),
  post: (url, body) => api.request('POST', url, body),
  put: (url, body) => api.request('PUT', url, body),
  patch: (url, body) => api.request('PATCH', url, body),
  delete: (url) => api.request('DELETE', url),
};
