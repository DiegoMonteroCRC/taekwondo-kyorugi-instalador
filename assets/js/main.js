/**
 * TKD Judge Systems - Script Principal de Interacción y UI
 * tkdjudgesystems.com
 */

// =========================================================================
// 1. BANNER DE CONSENTIMIENTO DE COOKIES (RGPD / LOPDGDD)
// =========================================================================
window.addEventListener('DOMContentLoaded', () => {
  const cookieBanner = document.getElementById('cookie-banner');
  const acceptBtn = document.getElementById('cookie-accept-btn');
  const rejectBtn = document.getElementById('cookie-reject-btn');
  const consent = localStorage.getItem('tkd_cookie_consent');

  if (!consent && cookieBanner) {
    setTimeout(() => {
      cookieBanner.classList.remove('translate-y-full');
    }, 1800);
  }

  if (acceptBtn) {
    acceptBtn.addEventListener('click', () => {
      localStorage.setItem('tkd_cookie_consent', 'accepted');
      if (cookieBanner) cookieBanner.classList.add('translate-y-full');
    });
  }

  if (rejectBtn) {
    rejectBtn.addEventListener('click', () => {
      localStorage.setItem('tkd_cookie_consent', 'rejected_optional');
      if (cookieBanner) cookieBanner.classList.add('translate-y-full');
    });
  }
});

// =========================================================================
// 2. INICIALIZADOR DE SPLASH SCREEN / PRELOADER DE ALTO IMPACTO
// =========================================================================
window.addEventListener('DOMContentLoaded', () => {
  const preloader = document.getElementById('preloader');
  const progressBar = document.getElementById('preloader-progress');
  if (progressBar) {
    setTimeout(() => { progressBar.style.width = '100%'; }, 50);
  }
  setTimeout(() => {
    if (preloader) {
      preloader.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => preloader.remove(), 700);
    }
  }, 1200);
});

// =========================================================================
// 3. NAVEGACIÓN MÓVIL Y SCROLL SUAVE
// =========================================================================
window.addEventListener('DOMContentLoaded', () => {
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');

  if (mobileBtn && mobileMenu) {
    mobileBtn.addEventListener('click', () => {
      mobileMenu.classList.toggle('hidden');
    });

    // Auto-cerrar menú al hacer clic en un enlace de navegación
    const mobileLinks = mobileMenu.querySelectorAll('a');
    mobileLinks.forEach(link => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
      });
    });
  }
});

// Preselección de modalidad en el selector y desplazamiento suave
function prefillContact(tipo) {
  const select = document.getElementById('modalidad_interes');
  if (select) {
    select.value = tipo;
  }
  const contactoSection = document.getElementById('contacto');
  if (contactoSection) {
    contactoSection.scrollIntoView({ behavior: 'smooth' });
  }
}

// =========================================================================
// 4. DETECCIÓN AUTOMÁTICA DEL ÚLTIMO RELEASE EN GITHUB
// =========================================================================
window.addEventListener('DOMContentLoaded', async () => {
  const downloadBtn = document.getElementById('download-demo-btn');
  const downloadLabel = document.getElementById('download-demo-label');
  if (!downloadBtn) return;

  const REPO = 'DiegoMonteroCRC/taekwondo-kyorugi-instalador';
  const API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
  const CACHE_KEY = 'tkd_latest_release_v1';
  const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

  const applyRelease = (info) => {
    if (!info || !info.downloadUrl) return;
    downloadBtn.href = info.downloadUrl;
    if (info.isDirectAsset && info.assetName) {
      downloadBtn.setAttribute('download', info.assetName);
    }
    if (downloadLabel && info.version) {
      downloadLabel.textContent = `Descargar Demo Windows (${info.version})`;
    }
  };

  try {
    const cachedRaw = sessionStorage.getItem(CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (cached && cached.savedAt && Date.now() - cached.savedAt < CACHE_TTL_MS) {
        applyRelease(cached);
        return;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const res = await fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return;
    const data = await res.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];

    const preferredAsset =
      assets.find((a) => /\.zip$/i.test(a.name) && /portable/i.test(a.name)) ||
      assets.find((a) => /\.zip$/i.test(a.name)) ||
      assets.find((a) => /\.exe$/i.test(a.name)) ||
      assets[0] ||
      null;

    const releaseInfo = {
      version: data.tag_name || '',
      downloadUrl: preferredAsset?.browser_download_url || data.html_url || downloadBtn.href,
      assetName: preferredAsset?.name || '',
      isDirectAsset: Boolean(preferredAsset?.browser_download_url),
      savedAt: Date.now(),
    };

    applyRelease(releaseInfo);

    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(releaseInfo));
    } catch {
      // ignore storage errors
    }
  } catch {
    // Si falla la consulta, el enlace mantiene el fallback oficial a /releases/latest
  }
});

