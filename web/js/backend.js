/* الاتصال بالخادم (Google Apps Script) + خادم محلي بديل عند العمل بدون إنترنت/ربط */
(function () {
  'use strict';
  const T = (window.T = window.T || {});
  const U = T.U;
  const PROTO = 1;

  class ApiError extends Error {
    constructor(code, message) { super(message || code); this.code = code; }
  }

  // ======================= الخادم السحابي =======================
  class RemoteBackend {
    constructor(url) { this.url = url; this.kind = 'remote'; }

    async call(action, data, token, timeoutMs) {
      const body = JSON.stringify(Object.assign({ action, token: token || undefined, v: PROTO }, data || {}));
      let txt;
      try {
        if (window.desktop && window.desktop.post) {
          txt = await window.desktop.post(this.url, body, timeoutMs || 45000);
        } else {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), timeoutMs || 45000);
          try {
            const res = await fetch(this.url, {
              method: 'POST', body, redirect: 'follow', signal: ctrl.signal, cache: 'no-store',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            });
            txt = await res.text(); // المهلة تشمل تنزيل الرد كاملاً (على الهاتف قد يتوقف التنزيل بلا خطأ)
          } finally { clearTimeout(timer); }
        }
      } catch (e) {
        throw new ApiError('network', 'تعذر الاتصال بالخادم');
      }
      let j;
      try { j = JSON.parse(txt); } catch (e) {
        if (/<html|<!DOCTYPE/i.test(txt || '')) throw new ApiError('badurl', 'رابط الخادم غير صحيح أو غير منشور للجميع (Anyone)');
        throw new ApiError('network', 'رد غير مفهوم من الخادم');
      }
      if (!j.ok) throw new ApiError(j.code || 'error', j.error || 'خطأ في الخادم');
      return j;
    }

    ping() { return this.call('ping', {}, null, 20000); }
    login(username, password, device) { return this.call('login', { username: U.latinDigits(username), password: U.normPw(password), device }); }
    logout(token) { return this.call('logout', {}, token).catch(() => null); }
    pull(token, since, limit) { return this.call('pull', { since, limit }, token); }
    push(token, records) { return this.call('push', { records }, token); }
    listUsers(token) { return this.call('users.list', {}, token).then((r) => r.users); }
    saveUser(token, user, password) { return this.call('users.save', { user, password: password ? U.normPw(password) : password }, token); }
    deleteUser(token, username) { return this.call('users.delete', { username }, token); }
    changePassword(token, oldPassword, newPassword) { return this.call('password.change', { oldPassword: U.normPw(oldPassword), newPassword: U.normPw(newPassword) }, token); }
    compact(token) { return this.call('admin.compact', {}, token, 300000); }
    info(token) { return this.call('admin.info', {}, token); }
    buildViews(token, modules, staff) { return this.call('admin.views', { modules, staff }, token, 300000); }
    // مرفقات الدردشة (أجزاء base64)
    mediaPut(token, o) { return this.call('media.put', o, token, 180000); }
    mediaGet(token, id, part) { return this.call('media.get', { id, part }, token, 180000); }
    mediaDel(token, id, parts) { return this.call('media.del', { id, parts }, token); }
  }

  // ======================= الوضع المحلي (بدون خادم) =======================
  const LOCAL_KEY = 'local_users';
  const PUBLIC_FIELDS = ['username', 'name', 'role', 'ws', 'active', 'phone', 'job', 'color', 'rate', 'shop', 'schedule', 'note', 'canClockPhone', 'created'];

  function publicUser(u) {
    const o = {};
    for (const k of PUBLIC_FIELDS) if (u[k] !== undefined) o[k] = u[k];
    return o;
  }

  class LocalBackend {
    constructor() { this.kind = 'local'; }
    users() { return T.db.getMeta(LOCAL_KEY, {}) || {}; }
    saveAll(u) { T.db.setMeta(LOCAL_KEY, u); }
    ensureDefault() {
      const users = this.users();
      if (!Object.keys(users).length) {
        const salt = U.uid();
        users[T.ADMIN_KEY] = { username: T.ADMIN_KEY.toUpperCase(), name: 'المدير', role: 'admin', ws: ['dxn', 'herbs', 'mgr'], active: true, salt, hash: U.hashPassword('123456', salt), created: Date.now(), mustChange: false };
        this.saveAll(users);
        this.writeStaff(users[T.ADMIN_KEY]);
        return;
      }
      // إعادة تسمية الحسابات القديمة (DADER ← BADER) مع الإبقاء على كلمة المرور
      let changed = false;
      for (const [old, key] of Object.entries(T.RENAMED_USERS)) {
        if (!users[old] || users[key]) continue;
        users[key] = Object.assign({}, users[old], { username: key.toUpperCase() });
        delete users[old];
        changed = true;
        this.writeStaff(users[key]);
        T.db.remove('sys.staff:' + old, 'system');
      }
      if (changed) this.saveAll(users);
    }
    writeStaff(u) {
      T.db.put('sys.staff', 'sys.staff:' + U.normalizeUser(u.username), publicUser(u), 'system');
    }
    async login(username, password) {
      this.ensureDefault();
      const key = U.normalizeUser(username);
      const users = this.users();
      const u = users[key];
      const nk = T.RENAMED_USERS[key];
      if (!u && nk && users[nk]) throw new ApiError('badlogin', 'تم تغيير اسم المستخدم إلى ' + nk.toUpperCase() + ' — ادخل به بنفس كلمة المرور');
      if (!u || u.hash !== U.hashPassword(password, u.salt)) throw new ApiError('badlogin', 'اسم المستخدم أو كلمة المرور غير صحيحة');
      if (u.active === false) throw new ApiError('disabled', 'هذا الحساب موقوف — راجع المدير');
      return { ok: true, token: 'local', user: publicUser(u), mustChange: key === T.ADMIN_KEY && U.normPw(password) === '123456' };
    }
    async logout() { return null; }
    async listUsers() { this.ensureDefault(); return Object.values(this.users()).map(publicUser); }
    async saveUser(_t, user, password) {
      const users = this.users();
      const key = U.normalizeUser(user.username);
      if (!/^[a-z0-9_.\-؀-ۿ]{2,32}$/i.test(key)) throw new ApiError('invalid', 'اسم المستخدم غير صالح (حروف وأرقام بدون مسافات)');
      let u = users[key];
      if (!u) {
        if (!password) throw new ApiError('invalid', 'أدخل كلمة مرور للمستخدم الجديد');
        u = { created: Date.now() };
      }
      Object.assign(u, publicUser(user));
      u.username = u.username || user.username;
      if (password) {
        if (String(password).length < 4) throw new ApiError('invalid', 'كلمة المرور قصيرة (4 أحرف على الأقل)');
        u.salt = U.uid();
        u.hash = U.hashPassword(password, u.salt);
      }
      users[key] = u;
      this.guardAdmins(users);
      this.saveAll(users);
      this.writeStaff(u);
      return { ok: true, user: publicUser(u) };
    }
    guardAdmins(users) {
      const admins = Object.values(users).filter((x) => x.role === 'admin' && x.active !== false);
      if (!admins.length) throw new ApiError('invalid', 'يجب أن يبقى مدير عام واحد فعال على الأقل');
    }
    async deleteUser(_t, username) {
      const users = this.users();
      const key = U.normalizeUser(username);
      const copy = Object.assign({}, users);
      delete copy[key];
      this.guardAdmins(copy);
      this.saveAll(copy);
      T.db.remove('sys.staff:' + key, 'system');
      return { ok: true };
    }
    async changePassword(_t, oldPassword, newPassword, username) {
      const users = this.users();
      const u = users[U.normalizeUser(username)];
      if (!u || u.hash !== U.hashPassword(oldPassword, u.salt)) throw new ApiError('badlogin', 'كلمة المرور الحالية غير صحيحة');
      if (String(newPassword).length < 4) throw new ApiError('invalid', 'كلمة المرور الجديدة قصيرة');
      u.salt = U.uid();
      u.hash = U.hashPassword(newPassword, u.salt);
      this.saveAll(users);
      return { ok: true };
    }
  }

  T.ApiError = ApiError;
  T.RemoteBackend = RemoteBackend;
  T.LocalBackend = LocalBackend;
  T.publicUser = publicUser;
})();
