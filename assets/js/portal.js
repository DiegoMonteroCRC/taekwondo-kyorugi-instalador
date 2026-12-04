/**
 * TKD Judge Systems - Portal de Clientes y Panel Administrativo de Licencias
 * tkdjudgesystems.com
 */

(() => {
  const SUPABASE_URL = 'https://naepianlfgwgyjnfclzn.supabase.co';
  const SUPABASE_ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hZXBpYW5sZmd3Z3lqbmZjbHpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMTMzMDIsImV4cCI6MjEwODY4OTMwMn0.6qCKLY1M7bhp5PgNgY-vixJndA1oO-6UAEn11-9LCyc';
  const WHATSAPP_NUMBER = '50670812041';
  const GITHUB_REPO = 'DiegoMonteroCRC/taekwondo-kyorugi-instalador';

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // =========================================================================
  // ESTADO GLOBAL DEL PORTAL
  // =========================================================================
  const state = {
    authMode: 'login', // 'login' | 'register'
    isRecoveryMode: false,
    profile: null, // { authenticated, user_id, email, is_admin, server_time_ms }
    currentView: 'client', // 'admin' | 'client'
    adminTab: 'licenses', // 'licenses' | 'trials' | 'audit'
    serverTimeMs: Date.now(),
    licenses: [],
    trials: [],
    auditLogs: [],
    myLicenses: [],
    latestReleaseUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
    latestVersion: '',
  };

  // =========================================================================
  // UTILIDADES
  // =========================================================================
  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const palette = {
      success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100',
      error: 'bg-red-950/95 border-red-500/50 text-red-100',
      warning: 'bg-amber-950/95 border-amber-500/50 text-amber-100',
      info: 'bg-surface-elevated/95 border-primary-light/40 text-white',
    };

    const el = document.createElement('div');
    el.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-2xl text-xs font-medium backdrop-blur transition-all duration-300 ${palette[type] || palette.info}`;
    el.textContent = message;
    container.appendChild(el);

    setTimeout(() => {
      el.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => el.remove(), 300);
    }, 3600);
  }

  async function copyToClipboard(text, successMsg = 'Copiado al portapapeles') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg, 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg, 'success');
    }
  }

  function translateAuthError(rawMessage) {
    const msg = String(rawMessage || '');
    if (/invalid login credentials/i.test(msg)) {
      return 'Correo o contraseña incorrectos. Verifica tus datos e intenta nuevamente.';
    }
    if (/email not confirmed/i.test(msg)) {
      return 'Debes confirmar tu correo electrónico antes de iniciar sesión. Revisa tu bandeja de entrada o spam.';
    }
    if (/user already registered/i.test(msg)) {
      return 'Este correo ya tiene una cuenta registrada. Inicia sesión o recupera tu contraseña.';
    }
    if (/password should be at least/i.test(msg)) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (/rate limit|too many requests|for security purposes/i.test(msg)) {
      return 'Demasiados intentos seguidos. Espera unos segundos e intenta de nuevo.';
    }
    return msg || 'Ocurrió un error de autenticación.';
  }

  function formatDateShort(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('es-CR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-CR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function toDatetimeLocalValue(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatPlanLabel(planType) {
    const map = {
      TRIAL: 'Demo (4h)',
      WEEKLY: 'Semanal',
      MONTHLY: 'Mensual',
      ANNUAL: 'Anual',
    };
    return map[planType] || planType || 'Plan';
  }

  function getPlanBadgeClass(planType) {
    const map = {
      ANNUAL: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      MONTHLY: 'bg-primary-brand/20 text-primary-light border-primary-light/30',
      WEEKLY: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
      TRIAL: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
    };
    return map[planType] || 'bg-surface-elevated text-[#c3c5d9] border-outline-soft';
  }

  /**
   * Calcula estado real y tiempo restante de una licencia
   */
  function analyzeLicense(lic, nowMs = state.serverTimeMs || Date.now()) {
    const rawStatus = String(lic.status || 'ACTIVE').toUpperCase();
    const expiresMs = lic.expires_at ? new Date(lic.expires_at).getTime() : null;
    const activatedMs = lic.activated_at ? new Date(lic.activated_at).getTime() : null;

    if (rawStatus === 'REVOKED') {
      return {
        category: 'BLOCKED',
        label: 'Revocada',
        badgeClass: 'bg-red-500/15 text-red-300 border-red-500/35',
        remainingText: 'Revocada',
        remainingSub: expiresMs ? `Vencía ${formatDateShort(lic.expires_at)}` : 'Bloqueada por admin',
        percentLeft: 0,
      };
    }

    if (rawStatus === 'SUSPENDED') {
      return {
        category: 'BLOCKED',
        label: 'Suspendida',
        badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
        remainingText: 'Suspendida',
        remainingSub: expiresMs ? `Vence ${formatDateShort(lic.expires_at)}` : 'Pausada temporalmente',
        percentLeft: 0,
      };
    }

    if (!expiresMs) {
      return {
        category: 'UNACTIVATED',
        label: 'Sin activar',
        badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
        remainingText: `${lic.duration_days || 30} días disponibles`,
        remainingSub: 'Inicia al activarse en la PC',
        percentLeft: 100,
      };
    }

    const diffMs = expiresMs - nowMs;
    if (diffMs <= 0) {
      const agoDays = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
      return {
        category: 'EXPIRED',
        label: 'Vencida',
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
        remainingText: agoDays > 0 ? `Venció hace ${agoDays}d` : 'Venció hoy',
        remainingSub: formatDateShort(lic.expires_at),
        percentLeft: 0,
      };
    }

    const totalMinutes = Math.ceil(diffMs / (1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    let remainingText = `${days} ${days === 1 ? 'día' : 'días'}`;
    if (diffMs <= 24 * 60 * 60 * 1000) {
      remainingText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes} min`;
    }

    const totalDurationMs =
      activatedMs && expiresMs > activatedMs
        ? expiresMs - activatedMs
        : Math.max(1, lic.duration_days || 30) * 24 * 60 * 60 * 1000;
    const percentLeft = Math.max(2, Math.min(100, Math.round((diffMs / totalDurationMs) * 100)));

    const isExpiringSoon = days <= 7 && lic.plan_type !== 'TRIAL';
    return {
      category: isExpiringSoon ? 'EXPIRING' : 'ACTIVE',
      label: isExpiringSoon ? 'Por vencer' : 'Activa',
      badgeClass: isExpiringSoon
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      remainingText,
      remainingSub:
        lic.plan_type === 'TRIAL'
          ? `Vence ${formatDateTime(lic.expires_at)}`
          : `Vence ${formatDateShort(lic.expires_at)}`,
      percentLeft,
    };
  }

  function generateRandomKey() {
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part = (len) => {
      let out = '';
      for (let i = 0; i < len; i += 1) {
        out += chars[Math.floor(Math.random() * chars.length)];
      }
      return out;
    };
    return `TKD-${year}-${part(4)}-${part(4)}`;
  }

  function buildWhatsappLicenseMessage(lic) {
    const planLabel = formatPlanLabel(lic.plan_type);
    const lines = [
      `Hola ${lic.customer_name || ''}, aquí tienes tu licencia oficial de *TKD Judge Systems*:`,
      '',
      `🔑 *Clave:* ${lic.license_key}`,
      `📋 *Plan:* ${planLabel} (${lic.duration_days} días)`,
      lic.customer_email ? `📧 *Correo vinculado:* ${lic.customer_email}` : null,
      '',
      `⬇️ *Descarga oficial:* https://diegomonterocrc.github.io/taekwondo-kyorugi-instalador/`,
      `👤 *Portal de cliente:* https://diegomonterocrc.github.io/taekwondo-kyorugi-instalador/pages/portal.html`,
      '',
      '¡Gracias por confiar en TKD Judge Systems!',
    ].filter((l) => l !== null);
    return lines.join('\n');
  }

  // =========================================================================
  // DETECCIÓN AUTOMÁTICA DE ÚLTIMO RELEASE EN GITHUB (PARA PORTAL CLIENTE)
  // =========================================================================
  async function loadLatestReleaseInfo() {
    const downloadBtn = document.getElementById('client-download-btn');
    const downloadLabel = document.getElementById('client-download-label');
    if (!downloadBtn) return;

    const CACHE_KEY = 'tkd_latest_release_v1';
    const CACHE_TTL_MS = 10 * 60 * 1000;

    const apply = (info) => {
      if (!info || !info.downloadUrl) return;
      state.latestReleaseUrl = info.downloadUrl;
      state.latestVersion = info.version || '';
      downloadBtn.href = info.downloadUrl;
      if (info.isDirectAsset && info.assetName) {
        downloadBtn.setAttribute('download', info.assetName);
      }
      if (downloadLabel && info.version) {
        downloadLabel.textContent = `Descargar Última Versión (${info.version})`;
      }
    };

    try {
      const cachedRaw = sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.savedAt && Date.now() - cached.savedAt < CACHE_TTL_MS) {
          apply(cached);
          return;
        }
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const preferred =
        assets.find((a) => /\.zip$/i.test(a.name) && /portable/i.test(a.name)) ||
        assets.find((a) => /\.zip$/i.test(a.name)) ||
        assets.find((a) => /\.exe$/i.test(a.name)) ||
        assets[0] ||
        null;

      const info = {
        version: data.tag_name || '',
        downloadUrl: preferred?.browser_download_url || data.html_url || state.latestReleaseUrl,
        assetName: preferred?.name || '',
        isDirectAsset: Boolean(preferred?.browser_download_url),
        savedAt: Date.now(),
      };
      apply(info);
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(info));
      } catch {
        // ignore
      }
    } catch {
      // keep fallback
    }
  }

  // =========================================================================
  // CONTROL DE SECCIONES Y VISTAS
  // =========================================================================
  function showSection(name) {
    const sections = ['loading', 'auth', 'client', 'admin'];
    sections.forEach((s) => {
      const el = document.getElementById(`section-${s}`);
      if (el) el.classList.toggle('hidden', s !== name);
    });

    const isAuthed = name === 'client' || name === 'admin';
    const userBar = document.getElementById('header-user-bar');
    const backBtn = document.getElementById('header-back-btn');
    if (userBar) userBar.classList.toggle('hidden', !isAuthed);
    if (backBtn) backBtn.classList.toggle('hidden', isAuthed);
  }

  function showAuthAlert(message, type = 'error') {
    const box = document.getElementById('auth-alert');
    if (!box) return;
    if (!message) {
      box.classList.add('hidden');
      return;
    }
    const cls = {
      error: 'bg-red-950/60 border-red-500/40 text-red-200',
      success: 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200',
      info: 'bg-primary-brand/15 border-primary-light/40 text-primary-light',
    };
    box.className = `mb-5 p-3.5 rounded-lg text-xs leading-relaxed border ${cls[type] || cls.info}`;
    box.textContent = message;
    box.classList.remove('hidden');
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const confirmGroup = document.getElementById('auth-confirm-group');
    const confirmInput = document.getElementById('auth-password-confirm');
    const submitBtn = document.getElementById('auth-submit-btn');
    const forgotBtn = document.getElementById('btn-forgot-password');
    const passwordInput = document.getElementById('auth-password');

    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      const active = btn.dataset.authMode === mode;
      btn.className = `auth-tab-btn py-2 rounded-md transition-colors ${
        active ? 'bg-primary-brand text-white' : 'text-[#8d90a2] hover:text-white'
      }`;
    });

    if (mode === 'register') {
      confirmGroup.classList.remove('hidden');
      confirmInput.required = true;
      submitBtn.textContent = 'Crear Cuenta';
      forgotBtn.classList.add('hidden');
      passwordInput.autocomplete = 'new-password';
    } else {
      confirmGroup.classList.add('hidden');
      confirmInput.required = false;
      submitBtn.textContent = 'Iniciar Sesión';
      forgotBtn.classList.remove('hidden');
      passwordInput.autocomplete = 'current-password';
    }
    showAuthAlert('');
  }

  function updateViewSwitcherUI() {
    const switcher = document.getElementById('admin-view-switcher');
    if (!switcher) return;
    if (state.profile?.is_admin) {
      switcher.classList.remove('hidden');
      switcher.classList.add('flex');
      switcher.querySelectorAll('.view-switch-btn').forEach((btn) => {
        const active = btn.dataset.switchView === state.currentView;
        btn.className = `view-switch-btn px-2.5 py-1 rounded-md font-semibold transition-colors ${
          active ? 'bg-primary-brand text-white' : 'text-[#8d90a2] hover:text-white'
        }`;
      });
    } else {
      switcher.classList.add('hidden');
      switcher.classList.remove('flex');
    }
  }

  // =========================================================================
  // CARGA DE SESIÓN Y DATOS
  // =========================================================================
  async function loadPortalForCurrentSession() {
    if (state.isRecoveryMode) return;

    showSection('loading');
    const {
      data: { session },
    } = await sb.auth.getSession();

    if (!session) {
      state.profile = null;
      showSection('auth');
      return;
    }

    const { data: profile, error } = await sb.rpc('get_portal_profile');
    if (error || !profile || !profile.authenticated) {
      showSection('auth');
      showAuthAlert(
        'No se pudo cargar tu perfil del portal. Verifica que el script SQL del portal esté instalado en Supabase o vuelve a iniciar sesión.',
        'error'
      );
      return;
    }

    state.profile = profile;
    state.serverTimeMs = Number(profile.server_time_ms) || Date.now();
    state.currentView = profile.is_admin ? 'admin' : 'client';

    // Update header badges
    const emailEl = document.getElementById('header-user-email');
    const roleBadge = document.getElementById('header-role-badge');
    if (emailEl) emailEl.textContent = profile.email;
    if (roleBadge) {
      if (profile.is_admin) {
        roleBadge.textContent = 'ADMIN';
        roleBadge.className =
          'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-gold-accent/20 text-gold-accent border border-gold-accent/40';
      } else {
        roleBadge.textContent = 'CLIENTE';
        roleBadge.className =
          'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-primary-brand/20 text-primary-light border border-primary-light/30';
      }
    }

    updateViewSwitcherUI();

    if (state.currentView === 'admin') {
      await loadAdminDashboard();
      showSection('admin');
    } else {
      await loadClientLicenses();
      showSection('client');
    }
  }

  async function loadClientLicenses() {
    const emailDisplay = document.getElementById('client-email-display');
    if (emailDisplay) emailDisplay.textContent = state.profile?.email || '';

    const { data, error } = await sb.rpc('get_my_tkd_licenses');
    if (error || !data?.success) {
      showToast(data?.message || 'Error al cargar tus licencias.', 'error');
      return;
    }

    state.serverTimeMs = Number(data.server_time_ms) || Date.now();
    state.myLicenses = Array.isArray(data.licenses) ? data.licenses : [];
    renderClientLicenses();
  }

  async function loadAdminDashboard() {
    const { data, error } = await sb.rpc('admin_get_dashboard');
    if (error || !data?.success) {
      showToast(data?.message || 'No se pudo cargar el panel administrativo.', 'error');
      return;
    }

    state.serverTimeMs = Number(data.server_time_ms) || Date.now();
    state.licenses = Array.isArray(data.licenses) ? data.licenses : [];
    state.trials = Array.isArray(data.trials) ? data.trials : [];
    state.auditLogs = Array.isArray(data.audit_logs) ? data.audit_logs : [];

    const syncEl = document.getElementById('admin-last-sync');
    if (syncEl) {
      syncEl.textContent = `Actualizado ${new Date().toLocaleTimeString('es-CR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;
    }

    renderAdminKPIs();
    renderAdminLicensesTable();
    renderAdminTrialsTable();
    renderAdminAuditTable();
  }

  // =========================================================================
  // RENDER: PORTAL DE CLIENTE
  // =========================================================================
  function renderClientLicenses() {
    const container = document.getElementById('client-licenses-container');
    if (!container) return;

    if (state.myLicenses.length === 0) {
      container.innerHTML = `
        <div class="md:col-span-2 bg-surface-card border border-outline-soft rounded-2xl p-8 text-center space-y-4">
          <div class="w-12 h-12 mx-auto rounded-xl bg-primary-brand/15 border border-primary-light/30 flex items-center justify-center text-primary-light">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
          </div>
          <div>
            <h3 class="font-display font-bold text-lg text-white">Aún no tienes licencias vinculadas a este correo</h3>
            <p class="text-xs text-[#8d90a2] max-w-md mx-auto mt-1.5 leading-relaxed">
              Si ya compraste una clave, vincúlala en la casilla de abajo. Si deseas adquirir una suscripción para tu academia o torneo, contáctanos por WhatsApp.
            </p>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
            <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
              `Hola TKD Judge Systems, acabo de crear mi cuenta (${state.profile?.email || ''}) y deseo cotizar una licencia.`
            )}" target="_blank" rel="noopener noreferrer"
              class="px-5 py-2.5 rounded-lg bg-primary-brand hover:bg-[#004ee8] text-white text-xs font-bold uppercase tracking-wider transition-colors">
              Cotizar Licencia por WhatsApp
            </a>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = state.myLicenses
      .map((lic) => {
        const info = analyzeLicense(lic);
        const barColor =
          info.category === 'ACTIVE' || info.category === 'UNACTIVATED'
            ? 'bg-emerald-500'
            : info.category === 'EXPIRING'
            ? 'bg-amber-400'
            : 'bg-rose-500';

        const renewMsg = encodeURIComponent(
          `Hola TKD Judge Systems, deseo renovar mi licencia:\n- Cliente: ${lic.customer_name}\n- Correo: ${state.profile?.email || ''}\n- Clave: ${lic.license_key}\n- Plan: ${formatPlanLabel(lic.plan_type)}`
        );

        const transferMsg = encodeURIComponent(
          `Hola TKD Judge Systems, solicito liberar el equipo vinculado (cambio de PC) para mi licencia:\n- Cliente: ${lic.customer_name}\n- Clave: ${lic.license_key}\n- Equipo actual: ${lic.device_name || 'N/A'}`
        );

        return `
          <article class="bg-surface-card border border-outline-soft rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-lg">
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h3 class="font-display font-bold text-lg text-white leading-tight">${escapeHtml(lic.customer_name)}</h3>
                  <div class="flex flex-wrap items-center gap-2 mt-2">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${getPlanBadgeClass(lic.plan_type)}">
                      ${escapeHtml(formatPlanLabel(lic.plan_type))}
                    </span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${info.badgeClass}">
                      ${escapeHtml(info.label)}
                    </span>
                  </div>
                </div>
                <div class="text-right">
                  <div class="text-sm font-display font-black text-white">${escapeHtml(info.remainingText)}</div>
                  <div class="text-[11px] text-[#8d90a2]">${escapeHtml(info.remainingSub)}</div>
                </div>
              </div>

              <!-- Progress bar -->
              <div class="w-full h-1.5 rounded-full bg-surface-lowest overflow-hidden border border-outline-soft/60">
                <div class="h-full ${barColor} transition-all duration-500" style="width: ${info.percentLeft}%"></div>
              </div>

              <!-- License Key Box -->
              <div class="p-3 rounded-xl bg-surface-lowest border border-outline-soft flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-[10px] font-mono uppercase text-[#8d90a2]">Clave de Licencia</div>
                  <div class="font-mono font-bold text-sm text-primary-light tracking-wider truncate">${escapeHtml(lic.license_key)}</div>
                </div>
                <button type="button" data-copy-key="${escapeHtml(lic.license_key)}"
                  class="px-3 py-1.5 rounded-lg bg-surface-elevated hover:bg-primary-brand border border-outline-soft text-white text-[11px] font-bold transition-colors shrink-0">
                  Copiar
                </button>
              </div>

              <!-- Device info -->
              <div class="grid grid-cols-2 gap-3 text-xs">
                <div class="p-3 rounded-xl bg-surface-lowest/70 border border-outline-soft/60">
                  <div class="text-[10px] font-mono uppercase text-[#8d90a2]">Equipo Vinculado</div>
                  <div class="font-semibold text-white mt-0.5 truncate" title="${escapeHtml(lic.device_name || 'Sin vincular')}">
                    ${lic.device_name ? escapeHtml(lic.device_name) : '<span class="text-sky-300">Disponible</span>'}
                  </div>
                </div>
                <div class="p-3 rounded-xl bg-surface-lowest/70 border border-outline-soft/60">
                  <div class="text-[10px] font-mono uppercase text-[#8d90a2]">Última Verificación</div>
                  <div class="font-semibold text-[#c3c5d9] mt-0.5 truncate">
                    ${lic.last_verified_at ? escapeHtml(formatDateShort(lic.last_verified_at)) : 'Pendiente'}
                  </div>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-outline-soft/70">
              <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${renewMsg}" target="_blank" rel="noopener noreferrer"
                class="flex-1 text-center px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors">
                Renovar Plan
              </a>
              ${
                lic.hwid
                  ? `<a href="https://wa.me/${WHATSAPP_NUMBER}?text=${transferMsg}" target="_blank" rel="noopener noreferrer"
                      class="flex-1 text-center px-3 py-2 rounded-lg bg-surface-elevated hover:bg-outline-soft border border-outline-soft text-[#c3c5d9] hover:text-white text-xs font-semibold transition-colors">
                      Solicitar Cambio de PC
                    </a>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  // =========================================================================
  // RENDER: PANEL ADMINISTRATIVO
  // =========================================================================
  function renderAdminKPIs() {
    let activeCount = 0;
    let unactivatedCount = 0;
    let expiringCount = 0;
    let inactiveCount = 0;

    state.licenses.forEach((lic) => {
      const info = analyzeLicense(lic);
      if (info.category === 'ACTIVE') activeCount += 1;
      else if (info.category === 'UNACTIVATED') {
        activeCount += 1;
        unactivatedCount += 1;
      } else if (info.category === 'EXPIRING') {
        activeCount += 1;
        expiringCount += 1;
      } else {
        inactiveCount += 1;
      }
    });

    document.getElementById('kpi-active').textContent = String(activeCount);
    document.getElementById('kpi-unactivated').textContent = `${unactivatedCount} sin activar aún`;
    document.getElementById('kpi-expiring').textContent = String(expiringCount);
    document.getElementById('kpi-inactive').textContent = String(inactiveCount);
    document.getElementById('kpi-trials').textContent = String(state.trials.length);

    document.getElementById('tab-count-licenses').textContent = String(state.licenses.length);
    document.getElementById('tab-count-trials').textContent = String(state.trials.length);
    document.getElementById('tab-count-audit').textContent = String(state.auditLogs.length);
  }

  function renderAdminLicensesTable() {
    const tbody = document.getElementById('admin-licenses-tbody');
    const emptyEl = document.getElementById('admin-licenses-empty');
    if (!tbody || !emptyEl) return;

    const query = (document.getElementById('filter-search')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('filter-status')?.value || 'ALL';
    const planFilter = document.getElementById('filter-plan')?.value || 'ALL';

    const filtered = state.licenses.filter((lic) => {
      const info = analyzeLicense(lic);

      if (planFilter !== 'ALL' && lic.plan_type !== planFilter) return false;

      if (statusFilter === 'ACTIVE') {
        if (info.category !== 'ACTIVE' && info.category !== 'EXPIRING') return false;
      } else if (statusFilter !== 'ALL' && info.category !== statusFilter) {
        return false;
      }

      if (query) {
        const hay = [
          lic.customer_name,
          lic.customer_email,
          lic.license_key,
          lic.device_name,
          lic.hwid,
          lic.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    tbody.innerHTML = filtered
      .map((lic) => {
        const info = analyzeLicense(lic);
        const isSuspendedOrRevoked = lic.status !== 'ACTIVE';

        return `
          <tr class="hover:bg-surface-elevated/40 transition-colors">
            <td class="py-3.5 px-4 align-top">
              <div class="font-bold text-white">${escapeHtml(lic.customer_name)}</div>
              <div class="text-[11px] text-[#8d90a2] mt-0.5">
                ${lic.customer_email ? escapeHtml(lic.customer_email) : '<span class="italic text-[#64687d]">Sin correo asignado</span>'}
              </div>
              ${
                lic.notes
                  ? `<div class="text-[10px] text-amber-300/80 mt-1 max-w-[220px] truncate" title="${escapeHtml(lic.notes)}">📝 ${escapeHtml(lic.notes)}</div>`
                  : ''
              }
            </td>

            <td class="py-3.5 px-4 align-top">
              <div class="font-mono font-bold text-primary-light tracking-wide">${escapeHtml(lic.license_key)}</div>
              <div class="flex items-center gap-2 mt-1.5">
                <button type="button" data-copy-key="${escapeHtml(lic.license_key)}"
                  class="text-[10px] px-2 py-0.5 rounded bg-surface-lowest hover:bg-primary-brand/30 border border-outline-soft text-[#c3c5d9] hover:text-white transition-colors">
                  Copiar clave
                </button>
                <button type="button" data-copy-wa="${escapeHtml(lic.id)}"
                  class="text-[10px] px-2 py-0.5 rounded bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/30 text-emerald-300 transition-colors">
                  Msg WhatsApp
                </button>
              </div>
            </td>

            <td class="py-3.5 px-4 align-top">
              ${
                lic.hwid
                  ? `<div class="font-semibold text-white">${escapeHtml(lic.device_name || 'PC Vinculada')}</div>
                     <div class="font-mono text-[10px] text-[#8d90a2] mt-0.5" title="${escapeHtml(lic.hwid)}">${escapeHtml(lic.hwid)}</div>
                     <div class="text-[10px] text-[#64687d] mt-0.5">Verif: ${escapeHtml(formatDateShort(lic.last_verified_at))}</div>`
                  : `<span class="inline-block px-2 py-0.5 rounded bg-surface-lowest border border-outline-soft text-[11px] text-[#8d90a2]">Sin equipo aún</span>`
              }
            </td>

            <td class="py-3.5 px-4 align-top">
              <div class="flex flex-col items-start gap-1.5">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${getPlanBadgeClass(lic.plan_type)}">
                  ${escapeHtml(formatPlanLabel(lic.plan_type))} (${lic.duration_days}d)
                </span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${info.badgeClass}">
                  ${escapeHtml(info.label)}
                </span>
              </div>
            </td>

            <td class="py-3.5 px-4 align-top">
              <div class="font-bold text-white">${escapeHtml(info.remainingText)}</div>
              <div class="text-[11px] text-[#8d90a2] mt-0.5">${escapeHtml(info.remainingSub)}</div>
            </td>

            <td class="py-3.5 px-4 align-top text-right">
              <div class="inline-flex flex-wrap justify-end gap-1.5 max-w-[230px]">
                <button type="button" data-action="extend" data-id="${escapeHtml(lic.id)}"
                  class="px-2.5 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] transition-colors">
                  +Días
                </button>
                <button type="button" data-action="edit" data-id="${escapeHtml(lic.id)}"
                  class="px-2.5 py-1 rounded-md bg-surface-elevated hover:bg-primary-brand/30 border border-outline-soft text-white font-semibold text-[11px] transition-colors">
                  Editar
                </button>
                ${
                  lic.hwid
                    ? `<button type="button" data-action="reset-hwid" data-id="${escapeHtml(lic.id)}" title="Desvincular PC actual para activar en otra"
                        class="px-2.5 py-1 rounded-md bg-sky-600/15 hover:bg-sky-600/30 border border-sky-500/35 text-sky-300 font-semibold text-[11px] transition-colors">
                        Liberar PC
                      </button>`
                    : ''
                }
                ${
                  isSuspendedOrRevoked
                    ? `<button type="button" data-action="activate" data-id="${escapeHtml(lic.id)}"
                        class="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 font-semibold text-[11px] transition-colors">
                        Reactivar
                      </button>`
                    : `<button type="button" data-action="suspend" data-id="${escapeHtml(lic.id)}"
                        class="px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 font-semibold text-[11px] transition-colors">
                        Suspender
                      </button>`
                }
                <button type="button" data-action="delete" data-id="${escapeHtml(lic.id)}" title="Eliminar permanentemente"
                  class="px-2 py-1 rounded-md bg-red-950/50 hover:bg-red-900/70 border border-red-500/30 text-red-300 font-semibold text-[11px] transition-colors">
                  Eliminar
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAdminTrialsTable() {
    const tbody = document.getElementById('admin-trials-tbody');
    const emptyEl = document.getElementById('admin-trials-empty');
    if (!tbody || !emptyEl) return;

    if (state.trials.length === 0) {
      tbody.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    tbody.innerHTML = state.trials
      .map((tr) => {
        const expired = tr.trial_expires_at && new Date(tr.trial_expires_at).getTime() <= state.serverTimeMs;
        return `
          <tr class="hover:bg-surface-elevated/40 transition-colors">
            <td class="py-3.5 px-4">
              <div class="font-bold text-white">${escapeHtml(tr.customer_name || 'Usuario Demo')}</div>
            </td>
            <td class="py-3.5 px-4">
              <div class="font-semibold text-white">${escapeHtml(tr.device_name || 'PC')}</div>
              <div class="font-mono text-[10px] text-[#8d90a2] mt-0.5">${escapeHtml(tr.hwid)}</div>
            </td>
            <td class="py-3.5 px-4 font-mono text-purple-300">${escapeHtml(tr.license_key || '—')}</td>
            <td class="py-3.5 px-4">
              <div class="text-[#c3c5d9]">Inicio: ${escapeHtml(formatDateTime(tr.trial_started_at))}</div>
              <div class="mt-0.5 ${expired ? 'text-rose-300' : 'text-emerald-300'} font-semibold">
                ${expired ? 'Venció:' : 'Activa hasta:'} ${escapeHtml(formatDateTime(tr.trial_expires_at))}
              </div>
            </td>
            <td class="py-3.5 px-4 text-right">
              <button type="button" data-reset-trial="${escapeHtml(tr.hwid)}"
                class="px-3 py-1.5 rounded-lg bg-red-950/50 hover:bg-red-900/70 border border-red-500/35 text-red-200 font-semibold text-[11px] transition-colors">
                Resetear en Servidor
              </button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAdminAuditTable() {
    const tbody = document.getElementById('admin-audit-tbody');
    const emptyEl = document.getElementById('admin-audit-empty');
    if (!tbody || !emptyEl) return;

    if (state.auditLogs.length === 0) {
      tbody.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    tbody.innerHTML = state.auditLogs
      .map((log) => {
        const badge = log.success
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
          : 'bg-rose-500/15 text-rose-300 border-rose-500/35';
        return `
          <tr class="hover:bg-surface-elevated/40 transition-colors">
            <td class="py-3 px-4 text-[#c3c5d9] whitespace-nowrap">${escapeHtml(formatDateTime(log.created_at))}</td>
            <td class="py-3 px-4">
              <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${badge}">
                ${log.success ? 'EXITOSO' : 'DENEGADO'}
              </span>
            </td>
            <td class="py-3 px-4 font-mono text-white">${escapeHtml(log.attempted_key || '—')}</td>
            <td class="py-3 px-4 font-mono text-[11px] text-[#8d90a2]">${escapeHtml(log.hwid || '—')}</td>
            <td class="py-3 px-4 font-mono text-[11px] text-[#c3c5d9]">${escapeHtml(log.reason || '—')}</td>
          </tr>
        `;
      })
      .join('');
  }

  // =========================================================================
  // MODALES DE ADMINISTRACIÓN
  // =========================================================================
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  function openCreateLicenseModal() {
    document.getElementById('modal-license-title').textContent = 'Nueva Licencia';
    document.getElementById('lic-id').value = '';
    document.getElementById('lic-customer-name').value = '';
    document.getElementById('lic-customer-email').value = '';
    document.getElementById('lic-key').value = '';
    document.getElementById('lic-plan').value = 'MONTHLY';
    document.getElementById('lic-days').value = '30';
    document.getElementById('lic-activate-now').checked = false;
    document.getElementById('lic-notes').value = '';

    document.getElementById('lic-key-group').classList.remove('hidden');
    document.getElementById('lic-activate-now-group').classList.remove('hidden');
    document.getElementById('lic-edit-only-fields').classList.add('hidden');
    document.getElementById('lic-submit-btn').textContent = 'Crear Licencia';
    openModal('modal-license');
  }

  function openEditLicenseModal(lic) {
    document.getElementById('modal-license-title').textContent = `Editar Licencia (${lic.license_key})`;
    document.getElementById('lic-id').value = lic.id;
    document.getElementById('lic-customer-name').value = lic.customer_name || '';
    document.getElementById('lic-customer-email').value = lic.customer_email || '';
    document.getElementById('lic-plan').value = lic.plan_type || 'MONTHLY';
    document.getElementById('lic-days').value = String(lic.duration_days || 30);
    document.getElementById('lic-status').value = lic.status || 'ACTIVE';
    document.getElementById('lic-expires-at').value = toDatetimeLocalValue(lic.expires_at);
    document.getElementById('lic-notes').value = lic.notes || '';

    document.getElementById('lic-key-group').classList.add('hidden');
    document.getElementById('lic-activate-now-group').classList.add('hidden');
    document.getElementById('lic-edit-only-fields').classList.remove('hidden');
    document.getElementById('lic-submit-btn').textContent = 'Guardar Cambios';
    openModal('modal-license');
  }

  function openExtendLicenseModal(lic) {
    const info = analyzeLicense(lic);
    document.getElementById('extend-lic-id').value = lic.id;
    document.getElementById('extend-lic-customer').textContent = lic.customer_name || 'Cliente';
    document.getElementById('extend-lic-key').textContent = lic.license_key;
    document.getElementById('extend-lic-current').textContent = `Estado actual: ${info.label} • ${info.remainingText} (${info.remainingSub})`;
    document.getElementById('extend-days-input').value =
      lic.plan_type === 'ANNUAL' ? '365' : lic.plan_type === 'WEEKLY' ? '7' : '30';
    openModal('modal-extend');
  }

  // =========================================================================
  // EVENTOS DEL DOM
  // =========================================================================
  function bindEvents() {
    // Auth Tabs
    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
    });

    // Auth Submit (Login / Register)
    const authForm = document.getElementById('auth-form');
    authForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;
      const confirm = document.getElementById('auth-password-confirm').value;
      const btn = document.getElementById('auth-submit-btn');

      if (state.authMode === 'register' && password !== confirm) {
        showAuthAlert('Las contraseñas no coinciden.', 'error');
        return;
      }

      btn.disabled = true;
      showAuthAlert('');

      try {
        if (state.authMode === 'register') {
          const { data, error } = await sb.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
            },
          });
          if (error) {
            showAuthAlert(translateAuthError(error.message), 'error');
          } else if (data?.session) {
            showToast('Cuenta creada e iniciada correctamente.', 'success');
            await loadPortalForCurrentSession();
          } else {
            showAuthAlert(
              '¡Cuenta creada! Te enviamos un correo de confirmación. Haz clic en el enlace de tu correo y luego inicia sesión aquí.',
              'success'
            );
            setAuthMode('login');
          }
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) {
            showAuthAlert(translateAuthError(error.message), 'error');
          } else {
            showToast('Sesión iniciada correctamente.', 'success');
            await loadPortalForCurrentSession();
          }
        }
      } finally {
        btn.disabled = false;
      }
    });

    // Forgot Password
    document.getElementById('btn-forgot-password')?.addEventListener('click', async () => {
      const email = document.getElementById('auth-email').value.trim();
      if (!email) {
        showAuthAlert('Escribe primero tu correo electrónico arriba para enviarte el enlace de recuperación.', 'info');
        return;
      }
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}${window.location.pathname}`,
      });
      if (error) {
        showAuthAlert(translateAuthError(error.message), 'error');
      } else {
        showAuthAlert(
          `Te enviamos un enlace de recuperación a ${email}. Revisa tu bandeja de entrada o carpeta de spam.`,
          'success'
        );
      }
    });

    // Password Recovery Form Submit
    document.getElementById('reset-password-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPassword = document.getElementById('new-password-input').value;
      const btn = document.getElementById('reset-password-submit');
      btn.disabled = true;
      try {
        const { error } = await sb.auth.updateUser({ password: newPassword });
        if (error) {
          showAuthAlert(translateAuthError(error.message), 'error');
        } else {
          state.isRecoveryMode = false;
          document.getElementById('reset-password-form').classList.add('hidden');
          document.getElementById('auth-form').classList.remove('hidden');
          document.getElementById('auth-tabs').classList.remove('hidden');
          showToast('Contraseña actualizada correctamente.', 'success');
          await loadPortalForCurrentSession();
        }
      } finally {
        btn.disabled = false;
      }
    });

    // Logout
    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      await sb.auth.signOut();
      state.profile = null;
      showToast('Sesión cerrada.', 'info');
      showSection('auth');
    });

    // Refresh Portal
    document.getElementById('btn-refresh-portal')?.addEventListener('click', async () => {
      if (state.currentView === 'admin' && state.profile?.is_admin) {
        await loadAdminDashboard();
      } else {
        await loadClientLicenses();
      }
      showToast('Datos actualizados.', 'info');
    });

    // Admin View Switcher (Admin <-> Client Preview)
    document.querySelectorAll('.view-switch-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!state.profile?.is_admin) return;
        const target = btn.dataset.switchView;
        state.currentView = target;
        updateViewSwitcherUI();
        if (target === 'admin') {
          await loadAdminDashboard();
          showSection('admin');
        } else {
          await loadClientLicenses();
          showSection('client');
        }
      });
    });

    // Client Claim Existing License
    document.getElementById('claim-license-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('claim-license-input');
      const btn = document.getElementById('claim-license-btn');
      const key = input.value.trim().toUpperCase();
      if (!key) return;

      btn.disabled = true;
      try {
        const { data, error } = await sb.rpc('claim_my_tkd_license', { p_license_key: key });
        if (error || !data?.success) {
          showToast(data?.message || 'No se pudo vincular la licencia.', 'error');
        } else {
          input.value = '';
          showToast(data.message || 'Licencia vinculada correctamente.', 'success');
          await loadClientLicenses();
        }
      } finally {
        btn.disabled = false;
      }
    });

    // Admin Tabs (Licenses / Trials / Audit)
    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.adminTab;
        state.adminTab = tab;
        document.querySelectorAll('.admin-tab-btn').forEach((b) => {
          const active = b.dataset.adminTab === tab;
          b.className = `admin-tab-btn px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
            active
              ? 'bg-primary-brand text-white'
              : 'bg-surface-card text-[#8d90a2] hover:text-white border border-outline-soft'
          }`;
        });
        ['licenses', 'trials', 'audit'].forEach((t) => {
          document.getElementById(`admin-tab-${t}`)?.classList.toggle('hidden', t !== tab);
        });
      });
    });

    // Admin Search & Filters
    document.getElementById('filter-search')?.addEventListener('input', renderAdminLicensesTable);
    document.getElementById('filter-status')?.addEventListener('change', renderAdminLicensesTable);
    document.getElementById('filter-plan')?.addEventListener('change', renderAdminLicensesTable);

    // Open Create License Modal
    document.getElementById('btn-open-create-modal')?.addEventListener('click', openCreateLicenseModal);

    // Auto-fill days when changing plan in Create mode
    document.getElementById('lic-plan')?.addEventListener('change', (e) => {
      const isCreate = !document.getElementById('lic-id').value;
      if (!isCreate) return;
      const defaults = { TRIAL: 1, WEEKLY: 7, MONTHLY: 30, ANNUAL: 365 };
      const daysInput = document.getElementById('lic-days');
      if (daysInput && defaults[e.target.value]) {
        daysInput.value = String(defaults[e.target.value]);
      }
    });

    // Generate Random Key button
    document.getElementById('btn-generate-key')?.addEventListener('click', () => {
      document.getElementById('lic-key').value = generateRandomKey();
    });

    // Close Modal buttons & Backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    ['modal-license', 'modal-extend'].forEach((modalId) => {
      document.getElementById(modalId)?.addEventListener('click', (e) => {
        if (e.target.id === modalId) closeModal(modalId);
      });
    });

    // Quick Days Buttons in Extend Modal
    document.querySelectorAll('.quick-days-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('extend-days-input').value = btn.dataset.quickDays;
      });
    });

    // Submit Create / Edit License Form
    document.getElementById('license-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('lic-id').value.trim();
      const customerName = document.getElementById('lic-customer-name').value.trim();
      const customerEmail = document.getElementById('lic-customer-email').value.trim();
      const planType = document.getElementById('lic-plan').value;
      const durationDays = parseInt(document.getElementById('lic-days').value, 10) || 30;
      const notes = document.getElementById('lic-notes').value.trim();
      const btn = document.getElementById('lic-submit-btn');

      btn.disabled = true;
      try {
        if (!id) {
          const customKey = document.getElementById('lic-key').value.trim().toUpperCase() || null;
          const activateNow = document.getElementById('lic-activate-now').checked;
          const { data, error } = await sb.rpc('admin_create_license', {
            p_customer_name: customerName,
            p_customer_email: customerEmail || null,
            p_plan_type: planType,
            p_duration_days: durationDays,
            p_license_key: customKey,
            p_notes: notes,
            p_activate_now: activateNow,
          });
          if (error || !data?.success) {
            showToast(data?.message || error?.message || 'Error al crear la licencia.', 'error');
            return;
          }
          closeModal('modal-license');
          const createdKey = data.license?.license_key;
          if (createdKey) {
            await copyToClipboard(createdKey, `Licencia creada y clave copiada: ${createdKey}`);
          } else {
            showToast('Licencia creada correctamente.', 'success');
          }
          await loadAdminDashboard();
        } else {
          const status = document.getElementById('lic-status').value;
          const expiresRaw = document.getElementById('lic-expires-at').value;
          const expiresIso = expiresRaw ? new Date(expiresRaw).toISOString() : null;
          const { data, error } = await sb.rpc('admin_update_license', {
            p_id: id,
            p_customer_name: customerName,
            p_customer_email: customerEmail || null,
            p_plan_type: planType,
            p_duration_days: durationDays,
            p_status: status,
            p_expires_at: expiresIso,
            p_notes: notes,
          });
          if (error || !data?.success) {
            showToast(data?.message || error?.message || 'Error al actualizar la licencia.', 'error');
            return;
          }
          closeModal('modal-license');
          showToast('Licencia actualizada correctamente.', 'success');
          await loadAdminDashboard();
        }
      } finally {
        btn.disabled = false;
      }
    });

    // Submit Extend Form
    document.getElementById('extend-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('extend-lic-id').value;
      const addDays = parseInt(document.getElementById('extend-days-input').value, 10);
      const btn = document.getElementById('extend-submit-btn');

      if (!id || !addDays || addDays <= 0) return;

      btn.disabled = true;
      try {
        const { data, error } = await sb.rpc('admin_extend_license', {
          p_id: id,
          p_add_days: addDays,
        });
        if (error || !data?.success) {
          showToast(data?.message || 'Error al extender la licencia.', 'error');
          return;
        }
        closeModal('modal-extend');
        showToast(data.message || `Se agregaron ${addDays} días.`, 'success');
        await loadAdminDashboard();
      } finally {
        btn.disabled = false;
      }
    });

    // Delegated Click Actions (Copy Key, Copy WhatsApp Msg, Admin Row Actions, Reset Trial)
    document.addEventListener('click', async (e) => {
      const copyKeyBtn = e.target.closest('[data-copy-key]');
      if (copyKeyBtn) {
        await copyToClipboard(copyKeyBtn.dataset.copyKey, `Clave copiada: ${copyKeyBtn.dataset.copyKey}`);
        return;
      }

      const copyWaBtn = e.target.closest('[data-copy-wa]');
      if (copyWaBtn) {
        const lic = state.licenses.find((l) => l.id === copyWaBtn.dataset.copyWa);
        if (lic) {
          await copyToClipboard(buildWhatsappLicenseMessage(lic), 'Mensaje listo para WhatsApp copiado');
        }
        return;
      }

      const resetTrialBtn = e.target.closest('[data-reset-trial]');
      if (resetTrialBtn) {
        const hwid = resetTrialBtn.dataset.resetTrial;
        if (!confirm(`¿Seguro que deseas eliminar el registro de Demo en Supabase para el HWID:\n${hwid}?`)) {
          return;
        }
        const { data, error } = await sb.rpc('admin_reset_trial', { p_hwid: hwid });
        if (error || !data?.success) {
          showToast(data?.message || 'Error al resetear Demo.', 'error');
        } else {
          showToast(data.message || 'Demo reseteada en servidor.', 'success');
          await loadAdminDashboard();
        }
        return;
      }

      const actionBtn = e.target.closest('[data-action][data-id]');
      if (!actionBtn) return;

      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;
      const lic = state.licenses.find((l) => l.id === id);
      if (!lic) return;

      if (action === 'edit') {
        openEditLicenseModal(lic);
      } else if (action === 'extend') {
        openExtendLicenseModal(lic);
      } else if (action === 'reset-hwid') {
        if (
          !confirm(
            `¿Desvincular el equipo "${lic.device_name || lic.hwid}" de la licencia ${lic.license_key}?\n\nEsto permitirá al cliente activar su misma clave en otra computadora.`
          )
        ) {
          return;
        }
        const { data, error } = await sb.rpc('admin_reset_hwid', { p_id: id });
        if (error || !data?.success) {
          showToast(data?.message || 'No se pudo desvincular el equipo.', 'error');
        } else {
          showToast(data.message || 'Equipo liberado.', 'success');
          await loadAdminDashboard();
        }
      } else if (action === 'suspend' || action === 'activate') {
        const newStatus = action === 'suspend' ? 'SUSPENDED' : 'ACTIVE';
        const label = action === 'suspend' ? 'suspender' : 'reactivar';
        if (!confirm(`¿Deseas ${label} la licencia de ${lic.customer_name} (${lic.license_key})?`)) {
          return;
        }
        const { data, error } = await sb.rpc('admin_set_license_status', {
          p_id: id,
          p_status: newStatus,
        });
        if (error || !data?.success) {
          showToast(data?.message || 'Error al cambiar el estado.', 'error');
        } else {
          showToast(data.message || 'Estado actualizado.', 'success');
          await loadAdminDashboard();
        }
      } else if (action === 'delete') {
        if (
          !confirm(
            `⚠️ ELIMINAR PERMANENTEMENTE la licencia ${lic.license_key} (${lic.customer_name})?\n\nEsta acción no se puede deshacer.`
          )
        ) {
          return;
        }
        const { data, error } = await sb.rpc('admin_delete_license', { p_id: id });
        if (error || !data?.success) {
          showToast(data?.message || 'Error al eliminar la licencia.', 'error');
        } else {
          showToast('Licencia eliminada permanentemente.', 'success');
          await loadAdminDashboard();
        }
      }
    });
  }

  // =========================================================================
  // INICIALIZACIÓN
  // =========================================================================
  window.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    loadLatestReleaseInfo();

    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        state.isRecoveryMode = true;
        showSection('auth');
        document.getElementById('auth-tabs')?.classList.add('hidden');
        document.getElementById('auth-form')?.classList.add('hidden');
        document.getElementById('reset-password-form')?.classList.remove('hidden');
        showAuthAlert('', 'info');
      }
    });

    await loadPortalForCurrentSession();
  });
})();
