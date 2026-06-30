// Auth helpers used across page modules
const AuthHelpers = {
  getUser() {
    try { return JSON.parse(localStorage.getItem('qs360_user')); }
    catch { return null; }
  },
  hasRole(...roles) {
    const u = this.getUser();
    return u && roles.includes(u.role);
  },
  isAdmin() {
    return this.hasRole('Admin');
  }
};

window.AuthHelpers = AuthHelpers;
