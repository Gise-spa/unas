// ============================================================
//  admin/script.js — Panel de administración
//  Requiere ../script.js cargado antes
// ============================================================

// ── Identidad (shared/js/identity.js, cargado antes) ───────
// Reemplaza el texto fijo de logo por IDENTITY — así el admin deja
// de tener el nombre del comercio hardcodeado en 2 lugares propios.
(function aplicarIdentidad() {
  if (typeof IDENTITY === 'undefined') return;
  // El admin vive un nivel debajo de la raíz del repo (admin/index.html),
  // por eso a IDENTITY.logoUrl ('assets/logo.png', relativo a la raíz)
  // se le antepone '../' acá — en el sitio público (shared/js/nav.js)
  // se usa tal cual porque esas páginas SÍ están en la raíz.
  const logoSrc = IDENTITY.logoUrl ? '../' + IDENTITY.logoUrl : null;
  // Logo + nombre a la derecha, en topbar y login — ya no hace falta
  // el logo solo: con el topbar liberado (tema/sync/caché/salir se
  // movieron al drawer) hay lugar de sobra para el texto sin que se apile.
  document.querySelectorAll('.topbar-logo, .login-logo').forEach(el => {
    if (!logoSrc) { el.innerHTML = `${IDENTITY.simbolo} <span>${IDENTITY.nombre}</span>`; return; }
    // Si el archivo todavía no existe en assets/, el <img> dispara
    // onerror UNA vez y recién ahí se cae al símbolo de texto — así
    // no queda un ícono roto del navegador mientras tanto.
    el.innerHTML = `<img src="${logoSrc}" alt="${IDENTITY.nombre}" class="identity-logo-img"> <span>${IDENTITY.nombre}</span>`;
    const img = el.querySelector('img');
    img.onerror = () => { img.remove(); el.insertAdjacentHTML('afterbegin', `${IDENTITY.simbolo} `); };
  });
  if (IDENTITY.favicon) {
    let link = document.querySelector("link[rel~='icon']");
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = '../' + IDENTITY.favicon;
  }
})();

// ── Tema claro/oscuro (movido del topbar al drawer, ver Etapa "pulido"
//    del usuario) — misma clave de localStorage que ../script.js, para
//    que ambos queden sincronizados si algún día vuelve a haber un
//    control de tema en más de un lugar.
function _iconoTemaSol() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4.5"/><line x1="12" y1="19.5" x2="12" y2="22"/><line x1="4.2" y1="4.2" x2="6" y2="6"/><line x1="18" y1="18" x2="19.8" y2="19.8"/><line x1="2" y1="12" x2="4.5" y2="12"/><line x1="19.5" y1="12" x2="22" y2="12"/><line x1="4.2" y1="19.8" x2="6" y2="18"/><line x1="18" y1="6" x2="19.8" y2="4.2"/></svg>';
}
function _iconoTemaLuna() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>';
}
function _actualizarIconoTema() {
  const esOscuro = document.documentElement.getAttribute('data-theme') === 'dark';
  // Convención: el ícono muestra el modo AL QUE SE PASA al tocarlo (no
  // el actual) — en oscuro se ve el sol (te lleva a claro), en claro
  // se ve la luna (te lleva a oscuro).
  const iconoHtml = esOscuro ? _iconoTemaSol() : _iconoTemaLuna();
  const labelTxt = esOscuro ? 'Modo claro' : 'Modo oscuro';
  const drawerIcon = document.getElementById('drawerThemeIcon');
  const drawerLabel = document.getElementById('drawerThemeLabel');
  const topbarIcon = document.getElementById('topbarThemeIcon');
  if (drawerIcon) drawerIcon.innerHTML = iconoHtml;
  if (drawerLabel) drawerLabel.textContent = labelTxt;
  if (topbarIcon) topbarIcon.innerHTML = iconoHtml;
}
function toggleTheme() {
  const html = document.documentElement;
  const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  _actualizarIconoTema();
}
_actualizarIconoTema();

// API_URL heredada de ../script.js

// ── API helpers ───────────────────────────────────────────
async function apiPost(data) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ ...data, token: getAuthToken() }),
    });
    const json = await res.json();
    if (json && json.error === 'No autorizado' && data.action !== 'logout') sesionVencida();
    return json;
  } catch(e) {
    console.warn('apiPost error:', e);
    return { error: e.message };
  }
}

async function apiGet(action, params = {}) {
  try {
    const qs = new URLSearchParams({ action, token: getAuthToken(), ...params }).toString();
    const res  = await fetch(API_URL + '?' + qs);
    const json = await res.json();
    if (json && json.error === 'No autorizado') sesionVencida();
    return json.data || [];
  } catch(e) {
    console.warn('apiGet error:', e);
    return [];
  }
}

// ── Sesión: vencimiento ───────────────────────────────────
// El servidor mantiene la sesión 6 horas desde el ingreso. Si venció, antes se seguía viendo el panel
// y los datos cargados se perdían sin aviso. Ahora: se avisa 10 minutos antes y, al vencer (o apenas el
// servidor responde "No autorizado"), se vuelve a la pantalla de ingreso con un mensaje claro.
const SESION_AVISO_MS = 10 * 60 * 1000;
let _sesionTimer = null, _sesionAvisoMostrado = false, _sesionVencidaMostrada = false;

function _cerrarTodosLosModales() {
  document.querySelectorAll('.modal-overlay.open, .sheet-overlay.open').forEach(el => el.classList.remove('open'));
  if (typeof cerrarDrawer === 'function') { try { cerrarDrawer(); } catch (e) {} }
}

function sesionVencida() {
  if (_sesionVencidaMostrada) return;
  _sesionVencidaMostrada = true;
  limpiarSesionLocal();
  if (_sesionTimer) { clearInterval(_sesionTimer); _sesionTimer = null; }
  _cerrarTodosLosModales();
  const admin = document.getElementById('adminPage'), login = document.getElementById('loginPage');
  if (admin) admin.style.display = 'none';
  if (login) login.style.display = '';
  const err = document.getElementById('loginError');
  if (err) {
    err.textContent = 'Tu sesión venció. Ingresá de nuevo para seguir trabajando.';
    err.style.display = 'block';
  }
}

function _revisarSesion() {
  const exp = sesionVencimientoMs();
  if (!exp || Date.now() >= exp) { sesionVencida(); return; }
  const falta = exp - Date.now();
  if (falta <= SESION_AVISO_MS && !_sesionAvisoMostrado) {
    _sesionAvisoMostrado = true;
    const min = Math.max(1, Math.round(falta / 60000));
    showToast(`⏳ Tu sesión vence en ${min} minuto${min === 1 ? '' : 's'}. Terminá lo que estés cargando.`, 9000);
  }
}

function iniciarVigilanciaSesion() {
  _sesionAvisoMostrado = false;
  _sesionVencidaMostrada = false;
  if (_sesionTimer) clearInterval(_sesionTimer);
  _sesionTimer = setInterval(_revisarSesion, 20000);
  _revisarSesion();
}
// Si el celular estuvo bloqueado o la pestaña dormida, el reloj no corrió: se revisa apenas se vuelve.
document.addEventListener('visibilitychange', () => { if (!document.hidden && _sesionTimer) _revisarSesion(); });

// ── Sync ─────────────────────────────────────────────────
async function syncTurnos() {
  const data = await apiGet('getTurnos');
  if (data.length) saveTurnos(data);
}

async function sincronizarTurnos() {
  const btn = document.getElementById('btnSincronizarTurnos');
  const original = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="btn-spinner btn-spinner-light"></span> Buscando…'; }
  try {
    const res = await apiPost({ action: 'sincronizarCalendly' });
    if (res && res.error) {
      showToast('⚠ ' + res.error);
    } else if (res && typeof res.nuevos === 'number') {
      await syncTurnos();
      renderTurnos();
      actualizarBadges();
      const huboErrores = res.errores && res.errores.length;
      if (huboErrores) {
        showToast(`⚠ ${res.nuevos} nuevo${res.nuevos === 1 ? '' : 's'}, ${res.errores.length} con error`);
      } else {
        showToast(res.nuevos > 0
          ? `✓ ${res.nuevos} turno${res.nuevos === 1 ? '' : 's'} nuevo${res.nuevos === 1 ? '' : 's'}`
          : '✓ Ya estabas al día');
      }
    } else {
      // Respuesta inesperada del backend — igual refresca desde la
      // hoja, por si el problema fue solo en la respuesta, no en el guardado.
      await syncTurnos();
      renderTurnos();
      actualizarBadges();
      showToast('✓ Turnos actualizados');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; }
  }
}

async function forzarSync() {
  showToast('↻ Sincronizando...');
  try {
    const [t, i, cats, cfg, clientes, movs, sesiones] = await Promise.all([
      apiGet('getTurnos'),
      apiGet('getInventario'),
      apiGet('getCategorias'),
      apiGet('getConfiguracion'),
      apiGet('getClientes'),
      apiGet('getTodosLosMovimientosCaja'),
      apiGet('getTodasSesionesCaja'),
    ]);
    if (t.length) saveTurnos(t);
    if (i.length) {
      const deleted = JSON.parse(localStorage.getItem('deleted_ids') || '[]');
      saveInventario(i.filter(p => !deleted.includes(String(p.id))));
    }
    if (cats.length) saveCategorias(cats);
    // getConfiguracion devuelve un objeto (no un array); apiGet solo hace
    // fallback a [] cuando json.data es falsy (todavía no hay nada guardado).
    if (cfg && !Array.isArray(cfg)) DB.set('agenda_config', cfg);
    if (clientes.length) saveClientes(clientes);
    if (movs.length) saveTodosMovimientos(movs);
    if (sesiones.length) saveTodasSesiones(sesiones);
    if (typeof syncCaja === 'function') await syncCaja();
    renderSeccionActiva();
    actualizarBadges();
    showToast('✓ Sincronizado');
  } catch(e) {
    showToast('Sin conexión — datos locales');
  }
}

// ── Drawer / navegación ──────────────────────────────────
let seccionActiva = 'inicio';

let _drawerIniciado = false;
function initDrawer() {
  if (_drawerIniciado) return;       // al volver a ingresar sin recargar, no se vuelven a duplicar los eventos
  _drawerIniciado = true;
  const btn     = document.getElementById('menuBtn');
  const drawer  = document.getElementById('adminDrawer');
  const overlay = document.getElementById('drawerOverlay');
  const bnMas   = document.getElementById('bnMas');
  const toggleDrawer = () => {
    const isOpen = drawer.classList.contains('open');
    drawer.classList.toggle('open', !isOpen);
    overlay.classList.toggle('open', !isOpen);
    btn.classList.toggle('open', !isOpen);
  };
  btn.addEventListener('click', toggleDrawer);
  bnMas?.addEventListener('click', toggleDrawer);
  overlay.addEventListener('click', cerrarDrawer);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      cerrarDrawer();
      cerrarModal('modalProducto');
      cerrarModal('modalConfirmar');
      cerrarModal('modalInput');
    }
  });
}

function cerrarDrawer() {
  document.getElementById('adminDrawer').classList.remove('open');
  document.getElementById('drawerOverlay').classList.remove('open');
  document.getElementById('menuBtn').classList.remove('open');
}

// ── "+" central de la barra inferior — action sheet ─────────
function abrirActionSheet() {
  document.getElementById('actionSheet').classList.add('open');
}
function cerrarActionSheet() {
  document.getElementById('actionSheet').classList.remove('open');
}
function accionRapida(tipo) {
  cerrarActionSheet();
  if (tipo === 'cobrar') {
    irA('caja');
    if (getCajaSesion()) {
      setTimeout(() => abrirModalMovimiento(), 150);
    } else {
      showToast('Primero tenés que abrir la caja');
    }
  } else if (tipo === 'turno') {
    // Paso 5c: carga manual de turno (sin seña) — js/turnos-nuevo.js.
    irA('turnos');
    setTimeout(() => abrirModalNuevoTurno(), 150);
  } else if (tipo === 'producto') {
    irA('inventario');
    setTimeout(() => abrirModalProducto(), 150);
  } else if (tipo === 'cliente') {
    // Etapa "Nuevo cliente desde el +": mismo formulario de alta que
    // ya usa la sección Clientes (Clientes.js) — no crea ningún turno,
    // no toca Calendly.
    irA('clientes');
    setTimeout(() => abrirModalNuevoCliente(null, 'mas'), 150);
  }
}

function irA(seccion) {
  seccionActiva = seccion;
  document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
  document.getElementById('sec-' + seccion)?.classList.add('active');
  document.querySelectorAll('.drawer-item').forEach(i => i.classList.remove('active'));
  document.querySelectorAll(`.drawer-item[data-sec="${seccion}"]`).forEach(i => i.classList.add('active'));
  // Barra inferior: resalta el ítem si tiene lugar propio (Inicio/Caja/Turnos);
  // si la sección se ve solo desde el drawer (Agenda/Inventario/Categorías),
  // resalta "Más", que es por donde se llegó.
  document.querySelectorAll('.bn-item').forEach(b => b.classList.remove('active'));
  const bnMatch = document.querySelector(`.bn-item[data-sec="${seccion}"]`);
  (bnMatch || document.getElementById('bnMas'))?.classList.add('active');
  cerrarDrawer();
  renderSeccionActiva();
}

function renderSeccionActiva() {
  if (seccionActiva === 'inicio')     renderInicio();
  if (seccionActiva === 'turnos')     renderTurnos();
  if (seccionActiva === 'clientes')   renderClientes();
  if (seccionActiva === 'agenda')     renderAgenda();
  if (seccionActiva === 'inventario') renderInventario();
  if (seccionActiva === 'caja')       renderCaja();
}

function actualizarBadges() {
  const pendientes = getTurnos().filter(t => t.estado === 'pendiente').length;
  const badge = document.getElementById('turnosBadge');
  if (badge) {
    badge.textContent = pendientes || '';
    badge.style.display = pendientes ? 'flex' : 'none';
  }
}

// ════════════════════════════════════════════════════════
//  INICIO
// ════════════════════════════════════════════════════════
// Formato de moneda propio del dashboard: sin decimales, aunque el
// Sheets guarde el importe con centavos — solo redondea la vista,
// no toca el dato guardado. fmtMoneda() (caja.js) sigue mostrando
// centavos en el resto de Caja, sin cambios.
function fmtMonedaDashboard(n) {
  return '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
}

// Tarjeta "Caja hoy": si la caja está cerrada, abre el modal de
// apertura sin salir de Inicio; si está abierta, lleva a la sección Caja.
function cajaHoyTileClick() {
  const sesion = typeof getCajaSesion === 'function' ? getCajaSesion() : null;
  if (!sesion) {
    if (typeof abrirModalAbrirCajaInicio === 'function') abrirModalAbrirCajaInicio();
  } else {
    irA('caja');
  }
}

function renderInicio() {
  const turnos = getTurnos(), inv = getInventario();
  const hoy = todayStr(), ahora = new Date().toTimeString().slice(0,5), hoyDt = new Date();

  // Saludo + fecha
  const h = hoyDt.getHours();
  const saludo = h < 12 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
  document.getElementById('inicioSaludo').textContent = `¡${saludo}, Gise! 👋`;
  document.getElementById('inicioFechaHoy').textContent = fmtDateHuman(hoyDt);

  // Turnos hoy
  const hoyTurnos = turnos.filter(t => t.fecha === hoy && !esTurnoAnulado(t));
  const hoyConfirmados = hoyTurnos.filter(t => t.estado === 'confirmado').length;
  document.getElementById('stTurnosHoy').textContent = hoyTurnos.length;
  document.getElementById('stTurnosHoySub').textContent = `${hoyConfirmados} confirmado${hoyConfirmados===1?'':'s'}`;

  // Caja hoy — mismos datos que el Resumen diario de Caja (getTodosMovimientos), acá para hoy nomás.
  // Si la caja está cerrada, la tarjeta no muestra importe: invita a abrirla (ver cajaHoyTileClick).
  const cajaHoyCard = document.getElementById('inicioCajaHoyCard');
  const sesionActual = typeof getCajaSesion === 'function' ? getCajaSesion() : null;
  if (!sesionActual) {
    document.getElementById('stCajaHoy').textContent = 'Abrir caja';
    document.getElementById('stCajaHoySub').textContent = 'Caja cerrada — tocá para abrirla';
    if (cajaHoyCard) cajaHoyCard.classList.add('inicio-stat-card-accion');
  } else {
    const movsHoy = getTodosMovimientos().filter(m => {
      if (!m.fecha) return false;
      const d = new Date(m.fecha);
      return !isNaN(d.getTime()) && fmtDate(d) === hoy;
    });
    const ingresosHoy = movsHoy.filter(m => String(m.tipo).toLowerCase() === 'ingreso');
    const totalCajaHoy = ingresosHoy.reduce((s,m) => s + (Number(m.importe)||0), 0);
    document.getElementById('stCajaHoy').textContent = fmtMonedaDashboard(totalCajaHoy);
    document.getElementById('stCajaHoySub').textContent = `${ingresosHoy.length} pago${ingresosHoy.length===1?'':'s'} registrado${ingresosHoy.length===1?'':'s'}`;
    if (cajaHoyCard) cajaHoyCard.classList.remove('inicio-stat-card-accion');
  }

  // Resultado del mes (ingresos - egresos). El desglose completo por
  // método, con ingresos y egresos separados (no neteados), se ve al
  // tocar la tarjeta — abrirResumenMes(), en js/caja.js.
  const mesActual = hoy.slice(0,7);
  const movsMes = getTodosMovimientos().filter(m => {
    if (!m.fecha) return false;
    const d = new Date(m.fecha);
    return !isNaN(d.getTime()) && fmtDate(d).startsWith(mesActual);
  });
  const ingresosMes = movsMes.filter(m => String(m.tipo).toLowerCase() === 'ingreso').reduce((s,m) => s + (Number(m.importe)||0), 0);
  const egresosMes  = movsMes.filter(m => String(m.tipo).toLowerCase() === 'egreso').reduce((s,m) => s + (Number(m.importe)||0), 0);
  document.getElementById('stIngresosMes').textContent = fmtMonedaDashboard(ingresosMes - egresosMes);
  document.getElementById('stIngresosMesSub').textContent = `${MESES[hoyDt.getMonth()]} ${hoyDt.getFullYear()}`;

  // Stock bajo
  const lowCount = inv.filter(p => Number(p.stock) <= 2).length;
  document.getElementById('stStockBajo').textContent = lowCount;

  // Próximos turnos (hasta 3, desde ahora en adelante, nunca cancelados)
  const activos = turnos.filter(t => !esTurnoAnulado(t));
  const proximos = activos
    .filter(t => (t.fecha + t.horario) >= (hoy + ahora))
    .sort((a,b) => (a.fecha+a.horario).localeCompare(b.fecha+b.horario))
    .slice(0, 3);
  document.getElementById('listProximos').innerHTML = proximos.length
    ? proximos.map(t => `
        <li class="today-item">
          <span class="today-time">${t.horario}</span>
          <div style="flex:1;min-width:0">
            <div style="font-weight:500">${t.nombre}</div>
            <div style="font-size:.76rem;color:var(--text-muted)">${t.servicio}</div>
          </div>
          <span class="inicio-badge inicio-badge-${t.estado === 'confirmado' ? 'confirmado' : 'pendiente'}">${t.estado === 'confirmado' ? 'Confirmado' : 'Pendiente'}</span>
        </li>`).join('')
    : '<p class="today-empty">Sin turnos próximos</p>';

  // Control de facturación (monotributo) — ver FacturaControl.gs y
  // js/caja.js. Guardado detrás de typeof por si alguna vez se
  // despliega este script.js sin el caja.js correspondiente.
  if (typeof renderControlFacturacion === 'function') renderControlFacturacion();
}

// ════════════════════════════════════════════════════════
//  TURNOS
// ════════════════════════════════════════════════════════
let turnoTabActiva    = 'activos';   // activos | historial | cancelados
let turnoFiltroActivo = '';          // solo en Activos: '' | porcobrar | proximos | en_revision
let turnoAlcance      = 'dia';       // dia | todas
let turnoOrdenAsc     = true;        // true = primero los más tempranos

let turnoFechaActiva = todayStr();

// Un turno pasado sin cobro sigue en "Activos" durante estos días; después queda
// en Historial como "Sin cobro registrado" (hay turnos viejos, anteriores a Caja).
const TURNOS_DIAS_POR_COBRAR = 14;

// Cancelado, o reserva web que venció sin pagar la seña: nunca fue un turno atendido.
function esTurnoAnulado(t) {
  return t.estado === 'cancelado' || t.estado === 'vencida';
}
function esTurnoPasado(t, hoy, ahora) {
  return !esTurnoAnulado(t) && t.estado !== 'reservada' && (t.fecha + t.horario) < (hoy + ahora);
}

// IDs de turnos con un ingreso en Caja, de CUALQUIER sesión (no solo la abierta hoy).
function idsTurnosCobrados() {
  const movs = [
    ...(typeof getTodosMovimientos === 'function' ? getTodosMovimientos() : []),
    ...(typeof getCajaMovimientos === 'function' ? getCajaMovimientos() : [])
  ];
  return new Set(movs
    .filter(m => m.turnoId && String(m.tipo).toLowerCase() === 'ingreso')
    .map(m => String(m.turnoId)));
}

function _limitePorCobrar(hoy) {
  const d = new Date(hoy + 'T00:00:00');
  d.setDate(d.getDate() - TURNOS_DIAS_POR_COBRAR);
  return fmtDate(d);
}

// Estado del TURNO y estado del PAGO se calculan por separado.
function clasificarTurno(t, hoy, ahora, cobrados) {
  const cobrado = cobrados.has(String(t.id));
  const pasado  = esTurnoPasado(t, hoy, ahora);
  if (esTurnoAnulado(t)) return { tab: 'cancelados', pasado, cobrado, pago: cobrado ? 'cobrado' : '' };
  let pago;
  if (cobrado)                   pago = 'cobrado';
  else if (t.estado === 'reservada') pago = 'esperando';
  else if (!pasado)              pago = 'sincobrar';
  else                           pago = t.fecha >= _limitePorCobrar(hoy) ? 'porcobrar' : 'sinregistro';
  const abierto = t.estado === 'en_revision' || t.estado === 'pendiente';
  const tab = !abierto && pasado && (pago === 'cobrado' || pago === 'sinregistro') ? 'historial' : 'activos';
  return { tab, pasado, cobrado, pago };
}

function ordenarTurnos(lista, asc) {
  return [...lista].sort((a, b) =>
    (asc ? 1 : -1) * (String(a.fecha) + String(a.horario)).localeCompare(String(b.fecha) + String(b.horario)));
}

function _chips(id, opciones, activo, fn) {
  document.getElementById(id).innerHTML = opciones.map(o =>
    `<button type="button" class="chip ${activo===o.v?'on-gold':''}" onclick="${fn}('${o.v}')">${o.label}</button>`
  ).join('');
}
function setTurnoTab(v)     { turnoTabActiva = v; turnoFiltroActivo = ''; renderTurnos(); }
function setTurnoFiltro(v)  { turnoFiltroActivo = v; renderTurnos(); }
function setTurnoAlcance(v) { turnoAlcance = v; renderTurnos(); }
function toggleOrdenTurnos(){ turnoOrdenAsc = !turnoOrdenAsc; renderTurnos(); }

function renderTurnosDateNav() {
  const hoy = todayStr();
  const dt  = new Date(turnoFechaActiva + 'T00:00:00');
  const label = turnoFechaActiva === hoy ? 'Hoy' : fmtDateHuman(dt);
  document.getElementById('tdnFecha').innerHTML =
    `${label}${turnoFechaActiva !== hoy ? `<small>${fmtDateHuman(dt)}</small>` : ''}`;
}
function moverFechaTurnos(delta) {
  const dt = new Date(turnoFechaActiva + 'T00:00:00');
  dt.setDate(dt.getDate() + delta);
  turnoFechaActiva = fmtDate(dt);
  renderTurnos();
}
function irAHoyTurnos() {
  turnoFechaActiva = todayStr();
  renderTurnos();
}

const PAGO_BADGES = {
  cobrado:     ['pago-ok',   'Cobrado'],
  porcobrar:   ['pago-debe', 'Por cobrar'],
  sincobrar:   ['pago-neutro', 'Sin cobrar'],
  esperando:   ['pago-neutro', 'Esperando seña'],
  sinregistro: ['pago-neutro', 'Sin cobro registrado']
};

function renderTurnos() {
  renderTurnosDateNav();
  const hoy = todayStr(), ahora = new Date().toTimeString().slice(0,5);
  const cobrados = idsTurnosCobrados();
  const delAlcance = getTurnos()
    .filter(t => turnoAlcance === 'todas' || t.fecha === turnoFechaActiva)
    .map(t => ({ ...t, _c: clasificarTurno(t, hoy, ahora, cobrados) }));
  const cuenta = tab => delAlcance.filter(t => t._c.tab === tab).length;

  document.getElementById('turnosDateNav').style.display = turnoAlcance === 'dia' ? '' : 'none';
  _chips('turnosAlcance', [{ v:'dia', label:'Un día' }, { v:'todas', label:'Todas las fechas' }], turnoAlcance, 'setTurnoAlcance');
  _chips('turnosTabs', [
    { v:'activos',    label:`Activos (${cuenta('activos')})` },
    { v:'historial',  label:`Historial (${cuenta('historial')})` },
    { v:'cancelados', label:`Cancelados (${cuenta('cancelados')})` }
  ], turnoTabActiva, 'setTurnoTab');
  _chips('turnosChips', turnoTabActiva !== 'activos' ? [] : [
    { v:'', label:'Todos' }, { v:'porcobrar', label:'Por cobrar' },
    { v:'proximos', label:'Próximos' }, { v:'en_revision', label:'En revisión' }
  ], turnoFiltroActivo, 'setTurnoFiltro');
  document.getElementById('turnosOrden').textContent = turnoOrdenAsc ? '↑ Más temprano primero' : '↓ Más tarde primero';

  const f = turnoFiltroActivo;
  const lista = delAlcance.filter(t => t._c.tab === turnoTabActiva && (
    !f || (f === 'porcobrar' && t._c.pago === 'porcobrar') ||
    (f === 'proximos' && !t._c.pasado) || (f === 'en_revision' && t.estado === 'en_revision')));
  const sorted = ordenarTurnos(lista, turnoOrdenAsc);
  const cont = document.getElementById('turnosBody');
  if (!sorted.length) {
    cont.innerHTML = `<div class="turnos-empty">No hay turnos en esta vista${turnoAlcance === 'dia' ? ' para este día' : ''}.</div>`;
    return;
  }
  cont.innerHTML = sorted.map(t => {
    const { pasado, cobrado, pago } = t._c;
    const anulado = esTurnoAnulado(t);
    const dotC  = pasado ? 'dot-fin' : ({ pendiente:'dot-pend', reservada:'dot-pend', en_revision:'dot-pend', confirmado:'dot-conf', cancelado:'dot-canc', vencida:'dot-canc' }[t.estado] || '');
    const estadoTexto = ({ en_revision:'en revisión', vencida:'vencida · no pagó la seña', reservada:'reservando' }[t.estado]) || (pasado && t.estado === 'confirmado' ? 'finalizado' : t.estado);
    const esWebSena = t.origen === 'web' && !!t.pagoId;              // reservado desde el sitio con Mercado Pago
    const tieneSena = t.sena === 'si' || !!t.pagoId;                 // tiene un pago asociado (decide qué botones hay)
    const senaPagada = t.sena === 'si' || (!!t.pagoId && (!!t.confirmadoEn || t.estado === 'en_revision'));
    const cuando = turnoAlcance === 'todas' ? `${String(t.fecha).split('-').reverse().slice(0,2).join('/')} · ` : '';
    const badge = PAGO_BADGES[pago];
    const motivoRev = { PAGO_TARDIO_HORARIO_TOMADO:'pagó tarde y el horario ya lo ocupó otra persona', HORARIO_TOMADO:'el horario se ocupó mientras pagaba', MONTO_DISTINTO:'el monto pagado no coincide con la seña' }[t.motivoRevision] || 'hay que revisarlo';
    return `<div class="turno-card">
      <div class="turno-card-top">
        <span class="turno-estado"><span class="dot ${dotC}"></span>${estadoTexto}${senaPagada ? ' <span class="badge-sena">seña</span>' : ''}</span>
        <span class="turno-fecha">${cuando}${t.horario} · ${t.duracion}min</span>
      </div>
      <div class="turno-cliente">${t.nombre}</div>
      <div class="turno-servicio">${t.servicio}</div>
      ${t.mail ? `<div class="turno-mail">${t.mail}</div>` : ''}
      ${t.estado==='en_revision' ? `<div class="turno-mail" style="color:#b45309">⚠ Pagó la seña, pero ${motivoRev}.</div>` : ''}
      <div class="turno-actions">
        ${t.estado==='pendiente'&&!pasado?`
          <button onclick="cambiarEstadoTurno('${t.id}','confirmado')" class="btn btn-sm" style="background:rgba(34,197,94,.12);color:#16a34a;border:none;padding:.28rem .7rem">✓ Confirmar</button>
          <button onclick="cambiarEstadoTurno('${t.id}','cancelado')"  class="btn btn-sm" style="background:rgba(239,68,68,.1);color:#dc2626;border:none;padding:.28rem .7rem">✗ Cancelar</button>`:''}
        ${!anulado&&!tieneSena&&!pasado&&t.origen==='calendly'?`
          <button onclick="abrirCambiarTurno('${t.id}')" class="btn btn-sm" style="background:none;border:1px solid var(--border);color:var(--text-muted);padding:.28rem .7rem">↺ Cambiar</button>`:''}
        ${t.origen==='admin'&&t.estado==='confirmado'&&!tieneSena&&!pasado?`
          <button onclick="pedirCancelarTurnoAdmin('${t.id}')" class="btn btn-sm" style="background:rgba(239,68,68,.1);color:#dc2626;border:none;padding:.28rem .7rem">✗ Cancelar</button>`:''}
        ${esWebSena&&!pasado&&t.estado==='confirmado'?`
          <button onclick="abrirMoverTurnoSena('${t.id}')" class="btn btn-sm" style="background:none;border:1px solid var(--border);color:var(--text-muted);padding:.28rem .7rem">↺ Mover</button>`:''}
        ${esWebSena&&!pasado&&(t.estado==='confirmado'||t.estado==='en_revision')?`
          <button onclick="pedirCancelarTurnoSena('${t.id}')" class="btn btn-sm" style="background:rgba(239,68,68,.1);color:#dc2626;border:none;padding:.28rem .7rem">✗ Cancelar</button>`:''}
        ${badge ? `<span class="pago-badge ${badge[0]}">${badge[1]}</span>` : ''}
        ${!cobrado && (t.fecha===hoy || pago==='porcobrar') && typeof botonCobrarHTML === 'function' ? botonCobrarHTML(t) : ''}
        ${t.origen==='calendly'?`<button onclick="pedirEliminarTurno('${t.id}')" class="btn btn-sm" style="background:rgba(239,68,68,.08);color:#dc2626;border:none;padding:.28rem .7rem">🗑</button>`:''}
      </div>
    </div>`;
  }).join('');
}

function cambiarEstadoTurno(id, estado) {
  const arr = getTurnos(), idx = arr.findIndex(t => String(t.id) === String(id));
  if (idx < 0) return;
  if (estado === 'cancelado') {
    // Si tiene eventId, borrarlo del Calendar
    if (arr[idx].calEventId) {
      apiPost({ action: 'eliminarEventoCalendario', eventId: arr[idx].calEventId });
      arr[idx].calEventId = '';
      apiPost({ action: 'updateEstado', id, estado, calEventId: '' });
    }
  }
  if (estado === 'confirmado') {
    // Agendar en Google Calendar
    const t = arr[idx];
    apiPost({
      action: 'agregarEventoCalendario',
      turno: { id: t.id, nombre: t.nombre, servicio: t.servicio, fecha: t.fecha, horario: t.horario, duracion: t.duracion, mail: t.mail }
    }).then(r => {
      if (r.ok && r.eventId) {
        const arr2 = getTurnos();
        const i2 = arr2.findIndex(x => String(x.id) === String(id));
        if (i2 >= 0) { arr2[i2].calEventId = r.eventId; saveTurnos(arr2); }
        apiPost({ action: 'updateCalEventId', id, calEventId: r.eventId });
      }
      showToast(r.ok ? '📅 Agendado en Calendar' : '✓ Confirmado (Calendar: ' + (r.error||'error') + ')');
    });
  }
  arr[idx].estado = estado;
  saveTurnos(arr);
  apiPost({ action: 'updateEstado', id, estado });
  renderTurnos(); actualizarBadges();
  if (estado !== 'confirmado') showToast(estado === 'cancelado' ? '✗ Turno cancelado' : '✓ Turno confirmado');
}

// ── Cancelar un turno cargado desde el panel (Paso 5c-bis) ──
// No es optimista como el flujo de Calendly: espera la respuesta del servidor,
// que cancela la fila y borra el evento del calendario "Spa Sosiego - Turnos".
let _cancelandoTurnoAdmin = false;
function pedirCancelarTurnoAdmin(id) {
  const t = getTurnos().find(x => String(x.id) === String(id));
  if (!t) return;
  mostrarConfirm({
    icon: '✗', titulo: 'Cancelar turno',
    msg: `¿Cancelás el turno de ${t.nombre} el ${t.fecha} a las ${t.horario}? El horario queda libre y el turno queda en el historial.`,
    btnTxt: 'Sí, cancelar', btnColor: 'rgba(239,68,68,.85)',
    onOk: () => cancelarTurnoAdminUI(id)
  });
}
async function cancelarTurnoAdminUI(id) {
  if (_cancelandoTurnoAdmin) return;
  _cancelandoTurnoAdmin = true;
  try {
    const r = await apiPost({ action: 'cancelarTurnoAdmin', id });
    if (!r || r.ok !== true) { showToast('⚠ ' + ((r && r.error) || 'No se pudo cancelar el turno')); return; }
    await syncTurnos();
    renderTurnos(); actualizarBadges();
    showToast(r.calendar ? '✗ Turno cancelado y horario liberado'
                         : '✗ Turno cancelado — ⚠ no se pudo borrar del calendario, borralo a mano', r.calendar ? 3000 : 7000);
  } finally {
    _cancelandoTurnoAdmin = false;
  }
}

// ── Eliminar turno ────────────────────────────────────────
function pedirEliminarTurno(id) {
  const t = getTurnos().find(x => String(x.id) === String(id));
  if (!t) return;
  mostrarConfirm({
    icon: '🗑', titulo: 'Eliminar turno',
    msg: `¿Eliminás el turno de ${t.nombre} el ${t.fecha} a las ${t.horario}?`,
    btnTxt: 'Sí, eliminar', btnColor: 'rgba(239,68,68,.85)',
    onOk: () => eliminarTurno(id)
  });
}

function eliminarTurno(id) {
  const arr = getTurnos();
  const t   = arr.find(x => String(x.id) === String(id));
  if (!t) return;
  if (t.calEventId) apiPost({ action: 'eliminarEventoCalendario', eventId: t.calEventId });
  saveTurnos(arr.filter(x => String(x.id) !== String(id)));
  apiPost({ action: 'deleteRow', sheet: 'turnos', id });
  renderTurnos(); actualizarBadges();
  showToast('✓ Turno eliminado');
}

// ── Cambiar fecha/horario ─────────────────────────────────
function abrirCambiarTurno(id) {
  const t = getTurnos().find(x => String(x.id) === String(id));
  if (!t) return;
  if (t.sena === 'si') { showToast('⚠ No se puede cambiar un turno con seña abonada'); return; }
  document.getElementById('ctId').value = id;
  document.getElementById('ctInfo').textContent = `${t.nombre} · ${t.servicio} · ${t.fecha} ${t.horario}`;
  document.getElementById('ctFecha').value = t.fecha;
  // Poblar horarios
  const slots = getAgenda().slots || [];
  document.getElementById('ctHorario').innerHTML = slots.map(s =>
    `<option value="${s}" ${s === t.horario ? 'selected' : ''}>${s}</option>`
  ).join('');
  abrirModal('modalCambiarTurno');
}

function confirmarCambioTurno() {
  const id      = document.getElementById('ctId').value;
  const fecha   = document.getElementById('ctFecha').value;
  const horario = document.getElementById('ctHorario').value;
  if (!fecha || !horario) { showToast('⚠ Completá fecha y horario'); return; }
  const arr = getTurnos(), idx = arr.findIndex(x => String(x.id) === String(id));
  if (idx < 0) return;
  const t = arr[idx];
  arr[idx].fecha   = fecha;
  arr[idx].horario = horario;
  saveTurnos(arr);
  // Actualizar en Sheet
  apiPost({ action: 'updateFechaTurno', id, fecha, horario });
  // Actualizar en Calendar si tiene evento
  if (t.calEventId) {
    apiPost({ action: 'actualizarEventoCalendario', eventId: t.calEventId, fecha, horario, duracion: t.duracion });
  }
  cerrarModal('modalCambiarTurno');
  renderTurnos();
  showToast('✓ Turno cambiado');
}

// ════════════════════════════════════════════════════════
//  AGENDA
// ════════════════════════════════════════════════════════
const DIAS_N = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
let agTemp = null;

function renderAgenda() {
  agTemp = JSON.parse(JSON.stringify(getAgenda()));
  renderDuraciones(); renderBloqueadas();
  actualizarResumenesAgenda();
  cargarSena().then(actualizarResumenSena); // Paso 5a: viene del servidor, no de la copia local
}
function actualizarResumenesAgenda() {
  const ag = getAgenda();
  document.getElementById('resumenHorarios').textContent = _hrResumen(_hrEfectivos(ag));
  document.getElementById('resumenPeriodo').textContent  = _periodoResumen(ag.periodo);
  const svcs = ag.servicios || getDefaultServicios();
  document.getElementById('resumenDuraciones').textContent = `${svcs.length} servicios`;
  const elPrecios = document.getElementById('resumenPrecios');
  if (elPrecios) {
    const conPrecio = svcs.filter(s => Number(s.precio) > 0).length;
    let txt = conPrecio ? `${conPrecio} de ${svcs.length} con precio` : 'Sin precios cargados';
    if (_extras) txt += ` · ${_extras.length} adicional${_extras.length === 1 ? '' : 'es'}`;
    elPrecios.textContent = txt;
  }
  document.getElementById('resumenBloqueos').textContent = ag.diasBloqueados.length ? `${ag.diasBloqueados.length} fecha${ag.diasBloqueados.length>1?'s':''} bloqueada${ag.diasBloqueados.length>1?'s':''}` : 'Sin fechas bloqueadas';
}
function abrirModalAgendaDias()       { agTemp = JSON.parse(JSON.stringify(getAgenda())); renderDias(); abrirModal('modalAgendaDias'); }
function abrirModalAgendaSlots()      { agTemp = JSON.parse(JSON.stringify(getAgenda())); renderSlots(); abrirModal('modalAgendaSlots'); }
function abrirModalAgendaDuraciones() { agTemp = JSON.parse(JSON.stringify(getAgenda())); renderDuraciones(); abrirModal('modalAgendaDuraciones'); }
function abrirModalAgendaPrecios()    { renderPrecios(); abrirModal('modalAgendaPrecios'); cargarExtras(); }
function abrirModalAgendaBloqueos()   { renderBloqueadas(); abrirModal('modalAgendaBloqueos'); }
function renderDias() {
  document.getElementById('diasChips').innerHTML = DIAS_N.map((d,i) =>
    `<div class="chip ${agTemp.diasHabilitados.includes(i)?'on':''}" onclick="toggleDia(${i})">${d}</div>`
  ).join('');
}
function toggleDia(i) {
  const arr = agTemp.diasHabilitados, idx = arr.indexOf(i);
  if (idx >= 0) arr.splice(idx,1); else arr.push(i); renderDias();
}
function guardarDias() {
  const ag = getAgenda(); ag.diasHabilitados = agTemp.diasHabilitados;
  DB.set('agenda_config', ag);
  apiPost({ action: 'saveConfiguracion', config: ag });
  actualizarResumenesAgenda();
  showToast('✓ Días guardados');
}
function renderSlots() {
  document.getElementById('slotsChips').innerHTML = agTemp.slots.map(s =>
    `<div class="chip on-gold" style="display:flex;align-items:center;gap:.3rem">
      ${s}<span onclick="quitarSlot('${s}')" style="cursor:pointer;color:var(--text-muted);font-size:.9rem;line-height:1">×</span>
    </div>`).join('');
}
function agregarSlot() {
  const v = document.getElementById('nuevoSlot').value;
  if (!v || agTemp.slots.includes(v)) return;
  agTemp.slots.push(v); agTemp.slots.sort(); renderSlots();
}
function quitarSlot(s) { agTemp.slots = agTemp.slots.filter(x => x !== s); renderSlots(); }
function guardarSlots() {
  const ag = getAgenda(); ag.slots = agTemp.slots;
  DB.set('agenda_config', ag);
  apiPost({ action: 'saveConfiguracion', config: ag });
  actualizarResumenesAgenda();
  showToast('✓ Horarios guardados');
}
function renderDuraciones() {
  const svcs = agTemp.servicios || getDefaultServicios();
  const grupos = {};
  svcs.forEach(s => { if (!grupos[s.grupo]) grupos[s.grupo]=[]; grupos[s.grupo].push(s); });
  document.getElementById('duracionesWrap').innerHTML = Object.entries(grupos).map(([g, items]) => `
    <div style="margin-bottom:1.25rem">
      <div style="font-size:.68rem;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);margin-bottom:.6rem">${g}</div>
      ${items.map(s => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:.55rem .75rem;background:var(--bg);border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:.4rem">
          <span style="font-size:.85rem">${s.nombre}</span>
          <div style="display:flex;align-items:center;gap:.4rem">
            <input type="number" class="input-sm" id="dur_${s.id}" value="${s.duracion}" min="5" step="5" style="width:65px;text-align:center">
            <span style="font-size:.75rem;color:var(--text-muted)">min</span>
          </div>
        </div>`).join('')}
    </div>`).join('');
}
function guardarDuraciones() {
  const ag = getAgenda(), svcs = ag.servicios || getDefaultServicios();
  svcs.forEach(s => { const el = document.getElementById('dur_'+s.id); if (el) s.duracion = parseInt(el.value)||s.duracion; });
  ag.servicios = svcs;
  DB.set('agenda_config', ag);
  apiPost({ action: 'saveConfiguracion', config: ag });
  actualizarResumenesAgenda();
  showToast('✓ Duraciones guardadas');
}
// ── Precios de servicios ─────────────────────────────────
// El precio es un campo más de cada servicio (agenda.servicios[].precio), los mismos que usa la reserva.
// Se guarda con una acción propia (savePreciosServicios) que solo toca precios; el servidor devuelve lo
// que quedó guardado y recién ahí se actualiza la copia local. Es solo informativo: no cambia turnos ni señas.
function _prcEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function renderPrecios() {
  const svcs = getAgenda().servicios || getDefaultServicios();
  const grupos = {};
  svcs.forEach(s => { const g = s.grupo || 'Servicios'; (grupos[g] = grupos[g] || []).push(s); });
  document.getElementById('preciosError').textContent = '';
  document.getElementById('preciosWrap').innerHTML = Object.entries(grupos).map(([g, items]) => `
    <div style="margin-bottom:1.25rem">
      <div style="font-size:.68rem;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);margin-bottom:.6rem">${_prcEsc(g)}</div>
      ${items.map(s => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:.6rem;padding:.55rem .75rem;background:var(--bg);border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:.4rem">
          <span style="font-size:.85rem">${_prcEsc(s.nombre)}</span>
          <div style="display:flex;align-items:center;gap:.3rem;flex-shrink:0">
            <span style="font-size:.85rem;color:var(--text-muted)">$</span>
            <input type="text" inputmode="numeric" class="input-sm" data-precio-id="${_prcEsc(s.id)}" data-precio-nombre="${_prcEsc(s.nombre)}"
                   value="${Number(s.precio) > 0 ? Number(s.precio) : ''}" placeholder="Consultar" style="width:96px;text-align:right">
          </div>
        </div>`).join('')}
    </div>`).join('');
}
async function guardarPrecios() {
  const err = document.getElementById('preciosError');
  const btn = document.getElementById('btnGuardarPrecios');
  err.textContent = '';

  // Se aceptan "12000", "12.000" o "$ 12.000". Vacío = sin precio ("Consultar").
  const precios = {};
  let problema = '';
  document.querySelectorAll('#preciosWrap [data-precio-id]').forEach(el => {
    const limpio = el.value.replace(/[\s$.]/g, '');
    if (!/^\d*$/.test(limpio)) { if (!problema) problema = `${el.dataset.precioNombre}: usá solo números, sin comas ni decimales`; return; }
    precios[el.dataset.precioId] = limpio === '' ? null : Number(limpio);
  });
  if (problema) { err.textContent = problema; return; }

  const textoOriginal = btn.textContent;
  btn.disabled = true; btn.textContent = 'Guardando…';
  const r = await apiPost({ action: 'savePreciosServicios', precios });
  btn.disabled = false; btn.textContent = textoOriginal;

  if (!r || r.ok !== true || !r.data || !r.data.precios) {
    err.textContent = (r && r.error) || 'No se pudo guardar. Revisá la conexión e intentá de nuevo.';
    return;
  }
  // Lo que quedó guardado de verdad: se refleja en la copia local de la agenda.
  const ag = getAgenda();
  (ag.servicios || []).forEach(s => {
    const p = r.data.precios[String(s.id)];
    if (p === null || p === undefined) delete s.precio; else s.precio = p;
  });
  ag.preciosActualizadoEn = r.data.actualizadoEn;
  DB.set('agenda_config', ag);
  actualizarResumenesAgenda();
  cerrarModal('modalAgendaPrecios');
  showToast('✓ Precios guardados');
}
// ── Servicios adicionales de la lista de precios ─────────
// Ítems que solo figuran en la lista pública (ej. "Corte de uñas"); no se reservan y no son agenda.servicios.
// Viven en el servidor (acción propia). Cada alta, edición, baja o activar/desactivar manda la lista completa
// y el servidor devuelve lo que quedó guardado. Mientras no se haya podido cargar la lista, no se permite
// guardar nada (así nunca se pisa lo existente con una lista vacía).
let _extras = null;        // null = todavía no cargada
let _extraEditId = null;   // null = alta nueva
let _extrasGuardando = false;

function _fmtPesos(n) { return '$' + Number(n).toLocaleString('es-AR'); }

async function cargarExtras() {
  const wrap = document.getElementById('extrasWrap');
  const btnNuevo = document.getElementById('btnNuevoExtra');
  wrap.innerHTML = '<p style="font-size:.8rem;color:var(--text-muted)">Cargando…</p>';
  btnNuevo.disabled = true;
  const r = await apiGet('getPreciosAdicionalesAdmin');
  if (r && !Array.isArray(r) && Array.isArray(r.items)) {
    _extras = r.items;
    btnNuevo.disabled = false;
    renderExtras();
    actualizarResumenesAgenda();
  } else {
    _extras = null;
    wrap.innerHTML = '<p style="font-size:.8rem;color:var(--danger,#C0392B)">No se pudieron cargar los servicios adicionales. ' +
      '<a href="#" onclick="cargarExtras();return false">Reintentar</a></p>';
  }
}

function renderExtras() {
  const wrap = document.getElementById('extrasWrap');
  if (!_extras || !_extras.length) {
    wrap.innerHTML = '<p style="font-size:.8rem;color:var(--text-muted);margin-bottom:.5rem">Todavía no cargaste servicios adicionales.</p>';
    return;
  }
  wrap.innerHTML = _extras.map(it => `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:.6rem;padding:.55rem .75rem;background:var(--bg);border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:.4rem;${it.activo === false ? 'opacity:.55' : ''}">
      <div style="min-width:0;flex:1">
        <div style="font-size:.85rem">${_prcEsc(it.nombre)}${it.activo === false ? ' <span style="font-size:.7rem;color:var(--text-muted)">(oculto)</span>' : ''}</div>
        ${it.descripcion ? `<div style="font-size:.74rem;color:var(--text-muted)">${_prcEsc(it.descripcion)}</div>` : ''}
      </div>
      <span style="font-size:.85rem;white-space:nowrap">${Number(it.precio) > 0 ? _fmtPesos(it.precio) : 'Consultar'}</span>
      <button class="btn btn-outline btn-sm" onclick="abrirExtra('${_prcEsc(it.id)}')">Editar</button>
    </div>`).join('');
}

function abrirExtra(id) {
  if (!_extras) return;
  const it = id ? _extras.find(x => String(x.id) === String(id)) : null;
  _extraEditId = it ? it.id : null;
  document.getElementById('extraTitulo').textContent = it ? 'Editar servicio adicional' : 'Nuevo servicio adicional';
  document.getElementById('extraNombre').value = it ? it.nombre : '';
  document.getElementById('extraDesc').value   = it ? (it.descripcion || '') : '';
  document.getElementById('extraPrecio').value = it && Number(it.precio) > 0 ? Number(it.precio) : '';
  document.getElementById('extraActivo').checked = it ? it.activo !== false : true;
  document.getElementById('extraError').textContent = '';
  document.getElementById('btnEliminarExtra').style.display = it ? '' : 'none';
  abrirModal('modalExtra');
}

// Manda la lista completa; devuelve true si el servidor confirmó y la copia local ya es la guardada.
async function _guardarListaExtras(lista) {
  if (_extrasGuardando) return false;
  _extrasGuardando = true;
  try {
    const r = await apiPost({ action: 'savePreciosAdicionales', items: lista });
    if (!r || r.ok !== true || !r.data || !Array.isArray(r.data.items)) {
      document.getElementById('extraError').textContent = (r && r.error) || 'No se pudo guardar. Revisá la conexión e intentá de nuevo.';
      return false;
    }
    _extras = r.data.items;
    renderExtras();
    actualizarResumenesAgenda();
    return true;
  } finally { _extrasGuardando = false; }
}

async function guardarExtra() {
  const err = document.getElementById('extraError');
  const btn = document.getElementById('btnGuardarExtra');
  err.textContent = '';
  if (!_extras) { err.textContent = 'Los servicios adicionales no están cargados. Cerrá y volvé a abrir.'; return; }

  const nombre = document.getElementById('extraNombre').value.replace(/\s+/g, ' ').trim();
  if (!nombre) { err.textContent = 'Escribí el nombre del servicio'; return; }
  const limpio = document.getElementById('extraPrecio').value.replace(/[\s$.]/g, '');
  if (!/^\d*$/.test(limpio)) { err.textContent = 'El precio: usá solo números, sin comas ni decimales'; return; }

  const item = {
    id: _extraEditId || undefined,
    nombre,
    descripcion: document.getElementById('extraDesc').value.replace(/\s+/g, ' ').trim(),
    precio: limpio === '' ? null : Number(limpio),
    activo: document.getElementById('extraActivo').checked,
  };
  const lista = _extraEditId
    ? _extras.map(x => String(x.id) === String(_extraEditId) ? item : x)
    : [..._extras, item];

  const txt = btn.textContent;
  btn.disabled = true; btn.textContent = 'Guardando…';
  const ok = await _guardarListaExtras(lista);
  btn.disabled = false; btn.textContent = txt;
  if (ok) { cerrarModal('modalExtra'); showToast('✓ Servicio guardado'); }
}

function pedirEliminarExtra() {
  const it = _extras && _extras.find(x => String(x.id) === String(_extraEditId));
  if (!it) return;
  // El diálogo de confirmación está antes en el HTML que este modal: se lo sube para que no quede tapado.
  document.getElementById('modalConfirmar').style.zIndex = 400;
  mostrarConfirm({
    icon: '🗑️', titulo: 'Eliminar servicio',
    msg: `¿Eliminás «${it.nombre}» de la lista de precios? Si solo querés que no se vea, editalo y desmarcá «Mostrar en la lista de precios».`,
    btnTxt: 'Sí, eliminar', btnColor: 'rgba(239,68,68,.85)',
    onOk: async () => {
      const ok = await _guardarListaExtras(_extras.filter(x => String(x.id) !== String(_extraEditId)));
      if (ok) { cerrarModal('modalExtra'); showToast('✓ Servicio eliminado'); }
      else showToast('⚠ ' + (document.getElementById('extraError').textContent || 'No se pudo eliminar'), 5000);
    }
  });
}
// ── Horarios por día y período de reservas ───────────────
// Se guardan dentro del mismo bloque "agenda" (saveConfiguracion):
//   horarios: { 0..6: { activo, rangos:[{desde,hasta}] } }  (0 = domingo; hasta 2 tramos por día)
//   periodo:  { desde, hasta }  ('YYYY-MM-DD' o '')
// Además se mantienen diasHabilitados y slots al guardar, para no romper lo que
// todavía los lee (sitio público viejo, "Cambiar turno").
// A diferencia de otros guardados de agenda, acá solo se actualiza la copia local
// DESPUÉS de que el servidor confirma.
const HR_ORDEN   = [1, 2, 3, 4, 5, 6, 0];
const HR_NOMBRES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
let hrTemp = null;

function _hrPaso() { return (typeof senaDatos !== 'undefined' && senaDatos && senaDatos.duracionTurnoMin) || 60; }
function _hrMin(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).trim());
  if (!m) return NaN;
  const h = +m[1], mi = +m[2];
  return (h > 23 || mi > 59) ? NaN : h * 60 + mi;
}
function _hrTxt(min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }

// Mismo cálculo que el backend (Reservas.gs): paso = duración del turno; el turno tiene que terminar a la hora de cierre o antes.
function _hrSlotsDeRangos(rangos, paso) {
  const vistos = {}, out = [];
  (rangos || []).forEach(r => {
    const ini = _hrMin(r.desde), fin = _hrMin(r.hasta);
    if (isNaN(ini) || isNaN(fin) || fin <= ini) return;
    for (let m = ini; m + paso <= fin; m += paso) {
      const t = _hrTxt(m);
      if (!vistos[t]) { vistos[t] = true; out.push(t); }
    }
  });
  return out.sort();
}

function _hrNormalizar(hs) {
  const out = {};
  for (let d = 0; d <= 6; d++) {
    const h = hs && hs[d];
    out[d] = {
      activo: !!(h && h.activo === true),
      rangos: (h && Array.isArray(h.rangos) ? h.rangos : []).map(r => ({ desde: r.desde || '', hasta: r.hasta || '' })),
    };
  }
  return out;
}

// Primera vez (todavía no hay "horarios"): se arma desde lo que ya había (días + lista de horarios),
// agrupando horarios consecutivos en tramos. Así lo que se ve es exactamente lo que ya se ofrecía.
function _hrDesdeLegacy(ag, paso) {
  const mins = [...new Set((ag.slots || []).map(_hrMin).filter(n => !isNaN(n)))].sort((a, b) => a - b);
  const tramos = [];
  mins.forEach(m => {
    const ult = tramos[tramos.length - 1];
    if (ult && m === ult.fin) ult.fin = m + paso; else tramos.push({ ini: m, fin: m + paso });
  });
  const hs = {};
  for (let d = 0; d <= 6; d++) {
    const activo = (ag.diasHabilitados || []).includes(d);
    hs[d] = {
      activo: activo && tramos.length > 0,
      rangos: tramos.slice(0, 2).map(t => ({ desde: _hrTxt(t.ini), hasta: _hrTxt(Math.min(t.fin, 23 * 60 + 59)) })),
    };
  }
  return { horarios: hs, excede: tramos.length > 2 };
}

function _hrEfectivos(ag) {
  return ag.horarios ? _hrNormalizar(ag.horarios) : _hrDesdeLegacy(ag, _hrPaso()).horarios;
}
function _hrResumen(hs) {
  const act = HR_ORDEN.filter(d => hs[d].activo);
  if (!act.length) return 'Sin días configurados';
  return act.map(d => {
    const tr = hs[d].rangos.filter(r => r.desde && r.hasta).map(r => `${r.desde}–${r.hasta}`).join(' y ');
    return `${DIAS_N[d]} ${tr}`;
  }).join(' · ');
}

function abrirModalAgendaHorarios() {
  const ag = getAgenda();
  const aviso = document.getElementById('hrAviso');
  aviso.style.display = 'none';
  if (ag.horarios) {
    hrTemp = _hrNormalizar(ag.horarios);
  } else {
    const pre = _hrDesdeLegacy(ag, _hrPaso());
    hrTemp = pre.horarios;
    if (pre.excede) {
      aviso.textContent = 'Los horarios que tenías cargados tenían más de dos tramos por día. Se muestran los dos primeros: revisalos antes de guardar.';
      aviso.style.display = '';
    }
  }
  document.getElementById('hrError').textContent = '';
  document.getElementById('hrDuracion').textContent =
    `Cada turno dura ${_hrPaso()} minutos: el último turno del tramo tiene que terminar a la hora de cierre o antes.`;
  renderHorarios();
  abrirModal('modalAgendaHorarios');
}

function _hrDetalle(h) {
  const slots = _hrSlotsDeRangos(h.rangos, _hrPaso());
  return slots.length ? `${slots.length} turno${slots.length > 1 ? 's' : ''}: ${slots.join(' · ')}` : 'Completá las horas para ver los turnos';
}

function renderHorarios() {
  document.getElementById('hrLista').innerHTML = HR_ORDEN.map(d => {
    const h = hrTemp[d];
    const tramos = h.rangos.map((r, i) => `
      <div style="display:flex;align-items:center;gap:.4rem;margin-top:.45rem;flex-wrap:wrap">
        <input type="time" class="input-sm" value="${r.desde}" onchange="hrCambiar(${d},${i},'desde',this.value)">
        <span style="font-size:.78rem;color:var(--text-muted)">a</span>
        <input type="time" class="input-sm" value="${r.hasta}" onchange="hrCambiar(${d},${i},'hasta',this.value)">
        <span onclick="hrQuitarTramo(${d},${i})" style="cursor:pointer;color:var(--text-muted);font-size:1.1rem;line-height:1;padding:0 .3rem" title="Quitar tramo">×</span>
      </div>`).join('');
    const agregar = h.rangos.length < 2
      ? `<div style="margin-top:.5rem"><span class="chip" onclick="hrAgregarTramo(${d})">+ Agregar tramo</span></div>` : '';
    const detalle = `<div id="hrDet${d}" style="font-size:.75rem;color:var(--text-muted);margin-top:.45rem">${_hrDetalle(h)}</div>`;
    return `
      <div style="padding:.7rem .8rem;border:1px solid var(--border);border-radius:var(--radius-sm);margin-bottom:.5rem;background:var(--bg)">
        <label style="display:flex;align-items:center;gap:.55rem;font-size:.9rem;font-weight:500;cursor:pointer">
          <input type="checkbox" ${h.activo ? 'checked' : ''} onchange="hrToggle(${d},this.checked)"> ${HR_NOMBRES[d]}
        </label>
        ${h.activo ? tramos + agregar + detalle : ''}
      </div>`;
  }).join('');
}

function hrToggle(d, activo) {
  hrTemp[d].activo = activo;
  if (activo && !hrTemp[d].rangos.length) hrTemp[d].rangos.push({ desde: '', hasta: '' });
  renderHorarios();
}
function hrAgregarTramo(d) {
  if (hrTemp[d].rangos.length >= 2) return;
  hrTemp[d].rangos.push({ desde: '', hasta: '' });
  renderHorarios();
}
function hrQuitarTramo(d, i) {
  hrTemp[d].rangos.splice(i, 1);
  renderHorarios();
}
function hrCambiar(d, i, campo, valor) {
  hrTemp[d].rangos[i][campo] = valor;
  const el = document.getElementById('hrDet' + d);
  if (el) el.textContent = _hrDetalle(hrTemp[d]);
}

// Devuelve '' si está todo bien o el texto del problema (el servidor vuelve a validar igual).
function _hrValidar() {
  for (const d of HR_ORDEN) {
    const h = hrTemp[d];
    if (!h.activo) continue;
    const nombre = HR_NOMBRES[d];
    if (!h.rangos.length) return `El ${nombre} está activo pero no tiene horario.`;
    const tr = [];
    for (const r of h.rangos) {
      const ini = _hrMin(r.desde), fin = _hrMin(r.hasta);
      if (isNaN(ini) || isNaN(fin)) return `Completá la hora de apertura y de cierre del ${nombre}.`;
      if (fin <= ini) return `En el ${nombre}, el cierre tiene que ser después de la apertura.`;
      tr.push([ini, fin]);
    }
    tr.sort((a, b) => a[0] - b[0]);
    if (tr.length === 2 && tr[1][0] < tr[0][1]) return `Los dos tramos del ${nombre} se pisan entre sí.`;
    if (!_hrSlotsDeRangos(h.rangos, _hrPaso()).length) return `Los tramos del ${nombre} son más cortos que un turno de ${_hrPaso()} minutos.`;
  }
  return '';
}

async function guardarHorarios() {
  const err = document.getElementById('hrError');
  const btn = document.getElementById('btnGuardarHorarios');
  err.textContent = '';
  const problema = _hrValidar();
  if (problema) { err.textContent = problema; return; }

  const nuevo = JSON.parse(JSON.stringify(getAgenda()));
  nuevo.horarios = {};
  const dias = [], todos = new Set();
  for (let d = 0; d <= 6; d++) {
    const h = hrTemp[d];
    const rangos = h.rangos.filter(r => r.desde && r.hasta).map(r => ({ desde: r.desde, hasta: r.hasta }));
    nuevo.horarios[d] = { activo: h.activo, rangos };
    if (h.activo) { dias.push(d); _hrSlotsDeRangos(rangos, _hrPaso()).forEach(t => todos.add(t)); }
  }
  nuevo.diasHabilitados = dias;
  nuevo.slots = [...todos].sort();

  const textoOriginal = btn.textContent;
  btn.disabled = true; btn.textContent = 'Guardando…';
  const r = await apiPost({ action: 'saveConfiguracion', config: nuevo });
  btn.disabled = false; btn.textContent = textoOriginal;

  if (!r || r.ok !== true) { err.textContent = (r && r.error) || 'No se pudo guardar. Intentá de nuevo.'; return; }
  DB.set('agenda_config', nuevo);
  actualizarResumenesAgenda();
  cerrarModal('modalAgendaHorarios');
  showToast('✓ Horarios guardados');
}

function _fechaCorta(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
function _periodoResumen(p) {
  const d = p && p.desde, h = p && p.hasta;
  if (d && h) return `Del ${_fechaCorta(d)} al ${_fechaCorta(h)}`;
  if (h) return `Hasta el ${_fechaCorta(h)}`;
  if (d) return `Desde el ${_fechaCorta(d)} (con el límite de anticipación de siempre)`;
  return 'Sin período: rige el límite de anticipación de siempre';
}
function abrirModalAgendaPeriodo() {
  const p = getAgenda().periodo || {};
  document.getElementById('periodoDesde').value = p.desde || '';
  document.getElementById('periodoHasta').value = p.hasta || '';
  document.getElementById('periodoError').textContent = '';
  abrirModal('modalAgendaPeriodo');
}
async function guardarPeriodo(quitar) {
  const err = document.getElementById('periodoError');
  const btn = document.getElementById('btnGuardarPeriodo');
  err.textContent = '';
  const desde = quitar ? '' : document.getElementById('periodoDesde').value;
  const hasta = quitar ? '' : document.getElementById('periodoHasta').value;

  if (!quitar) {
    if (!desde && !hasta) { err.textContent = 'Elegí al menos una fecha, o usá "Quitar período".'; return; }
    if (desde && hasta && hasta < desde) { err.textContent = 'La fecha "Hasta" no puede ser anterior a "Desde".'; return; }
    const t = new Date();
    const hoy = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    if (hasta && hasta < hoy) { err.textContent = 'La fecha "Hasta" ya pasó.'; return; }
  }

  const nuevo = JSON.parse(JSON.stringify(getAgenda()));
  nuevo.periodo = { desde, hasta };

  const textoOriginal = btn.textContent;
  btn.disabled = true; btn.textContent = 'Guardando…';
  const r = await apiPost({ action: 'saveConfiguracion', config: nuevo });
  btn.disabled = false; btn.textContent = textoOriginal;

  if (!r || r.ok !== true) { err.textContent = (r && r.error) || 'No se pudo guardar. Intentá de nuevo.'; return; }
  DB.set('agenda_config', nuevo);
  actualizarResumenesAgenda();
  cerrarModal('modalAgendaPeriodo');
  showToast(quitar ? '✓ Período quitado' : '✓ Período guardado');
}

// ── Seña y reservas (Paso 5a) ────────────────────────────
// A diferencia del resto de la agenda, esto NO usa la copia local (DB):
// la fuente de verdad es el servidor, y lo que se muestra después de
// guardar es siempre lo que el servidor devolvió.
let senaDatos = null;

function _senaEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function _senaFmt(n) { return '$' + Number(n).toLocaleString('es-AR'); }

// apiGet devuelve [] si algo falla; un objeto válido nunca es un array.
async function cargarSena() {
  const data = await apiGet('getReservasConfigAdmin');
  if (!data || Array.isArray(data)) return null;
  senaDatos = data;
  return data;
}
function actualizarResumenSena() {
  const el = document.getElementById('resumenSena');
  if (!el) return;
  if (!senaDatos) { el.textContent = '—'; return; }
  el.textContent = senaDatos.senaMonto > 0
    ? `Seña ${_senaFmt(senaDatos.senaMonto)} · reserva ${senaDatos.retencionMin} min` +
      (senaDatos.horasPerderSena > 0 ? ` · cambios hasta ${senaDatos.horasPerderSena} h antes` : ' · plazo de cambios sin definir')
    : 'Seña sin definir';
}

// Texto previsto para el aviso al público (se muestra en el sitio cuando la reserva online esté lista).
function _senaTextoAviso(horas) {
  return `Podés cambiar el horario de tu turno hasta ${horas} horas antes, sin perder la seña: pasa al nuevo horario y no pagás de nuevo. Si cancelás el turno, o no te presentás, la seña no se devuelve.`;
}
function actualizarAvisoSena() {
  const el = document.getElementById('senaAvisoTexto');
  if (!el) return;
  const n = Number(document.getElementById('senaHoras').value);
  el.textContent = (Number.isInteger(n) && n >= 1)
    ? 'Texto previsto para el sitio: “' + _senaTextoAviso(n) + '”'
    : 'Cargá las horas para ver el texto previsto para el sitio.';
}
async function abrirModalSena() {
  const cargando = document.getElementById('senaCargando');
  const form     = document.getElementById('senaForm');
  form.style.display = 'none';
  cargando.style.display = '';
  cargando.textContent = 'Cargando…';
  abrirModal('modalSena');
  const data = await cargarSena();
  if (!data) {
    cargando.textContent = 'No se pudo cargar la configuración. Revisá la conexión e intentá de nuevo.';
    return;
  }
  renderSena();
  actualizarResumenSena();
  cargando.style.display = 'none';
  form.style.display = '';
}
function renderSena() {
  const d = senaDatos;
  document.getElementById('senaMonto').value     = d.senaMonto > 0 ? d.senaMonto : '';
  document.getElementById('senaRetencion').value = d.retencionMin;
  document.getElementById('senaProrroga').value  = d.prorrogaEnProcesoMin;
  document.getElementById('senaHoras').value     = d.horasPerderSena > 0 ? d.horasPerderSena : '';
  document.getElementById('senaAnticipacion').value = d.anticipacionMinHoras != null ? d.anticipacionMinHoras : '';
  actualizarAvisoSena();
  document.getElementById('senaError').textContent = '';
  document.getElementById('senaEstadoReservas').textContent = d.habilitadas
    ? 'Reservas online: encendidas.'
    : 'Reservas online: todavía apagadas. Se encienden desde la hoja de configuración cuando todo esté probado.';

  document.getElementById('senaDuracion').textContent =
    `Cada turno dura ${d.duracionTurnoMin} minutos, sin importar los servicios que elija la clienta (ya incluye el descanso).`;
}
async function guardarSena() {
  const btn = document.getElementById('btnGuardarSena');
  const err = document.getElementById('senaError');
  err.textContent = '';

  const config = {
    senaMonto:            document.getElementById('senaMonto').value.trim(),
    retencionMin:         document.getElementById('senaRetencion').value.trim(),
    prorrogaEnProcesoMin: document.getElementById('senaProrroga').value.trim(),
  };
  // Si el campo está vacío (todavía sin definir) no se manda: el servidor deja lo que había.
  const horas = document.getElementById('senaHoras').value.trim();
  if (horas !== '') config.horasPerderSena = horas;
  // La anticipación mínima puede ser 0; si el campo está vacío no se manda (el servidor deja lo que había).
  const anticipacion = document.getElementById('senaAnticipacion').value.trim();
  if (anticipacion !== '') config.anticipacionMinHoras = anticipacion;

  const textoOriginal = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  const r = await apiPost({ action: 'saveReservasConfig', config });
  btn.disabled = false;
  btn.textContent = textoOriginal;

  if (!r || r.ok !== true || !r.data) {
    err.textContent = (r && r.error) || 'No se pudo guardar. Intentá de nuevo.';
    return;
  }
  senaDatos = r.data;      // lo que quedó guardado de verdad
  renderSena();
  actualizarResumenSena();
  showToast('✓ Seña y reservas guardadas');
}
function bloquearFecha() {
  const v = document.getElementById('fechaBloqueo').value; if (!v) return;
  const ag = getAgenda();
  if (!ag.diasBloqueados.includes(v)) ag.diasBloqueados.push(v);
  DB.set('agenda_config', ag);
  apiPost({ action: 'saveConfiguracion', config: ag });
  agTemp = JSON.parse(JSON.stringify(ag)); renderBloqueadas(); actualizarResumenesAgenda(); showToast('✓ Fecha bloqueada');
}
function desbloquearFecha(v) {
  const ag = getAgenda(); ag.diasBloqueados = ag.diasBloqueados.filter(d => d !== v);
  DB.set('agenda_config', ag);
  apiPost({ action: 'saveConfiguracion', config: ag });
  agTemp = JSON.parse(JSON.stringify(ag)); renderBloqueadas(); actualizarResumenesAgenda();
}
function renderBloqueadas() {
  const ag = getAgenda();
  document.getElementById('fechasBloqueadas').innerHTML = ag.diasBloqueados.length
    ? ag.diasBloqueados.sort().map(d =>
        `<div class="chip danger" style="display:flex;align-items:center;gap:.3rem">${d}
          <span onclick="desbloquearFecha('${d}')" style="cursor:pointer;font-size:.9rem">×</span>
        </div>`).join('')
    : '<span style="font-size:.82rem;color:var(--text-muted)">Sin fechas bloqueadas.</span>';
}

// ════════════════════════════════════════════════════════
//  INVENTARIO
// ════════════════════════════════════════════════════════
let invCatActiva  = '';
let invVisFiltro  = ''; // '' = todos, 'publico', 'privado'

function setVisFiltro(vis) {
  invVisFiltro = vis;
  document.querySelectorAll('.vis-filtro-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.vis === vis);
  });
  window._filtroStockBajo = false;
  renderInventario();
}

function renderInvTabs() {
  const cats = ['Todos', ...getCategorias()];
  document.getElementById('invTabs').innerHTML = cats.map(c =>
    `<div class="chip ${(invCatActiva===c||(!invCatActiva&&c==='Todos'))?'on-gold':''} scrollable" onclick="setInvCat('${c}')">${c}</div>`
  ).join('');
}
function setInvCat(c) {
  invCatActiva = c === 'Todos' ? '' : c;
  window._filtroStockBajo = false;
  renderInvTabs(); renderInventario();
}
function filtrarStockBajo() {
  invCatActiva = '';
  window._filtroStockBajo = true;
  renderInvTabs(); renderInventario();
}

function actualizarAlertaStock() {
  const todos    = getInventario();
  const bajo     = todos.filter(p => Number(p.stock) > 0 && Number(p.stock) <= 2);
  const sinStock = todos.filter(p => Number(p.stock) <= 0);
  const alertEl  = document.getElementById('stockAlerta');
  if (!alertEl) return;
  const total = bajo.length + sinStock.length;
  if (total > 0) {
    alertEl.style.display = 'block';
    const partes = [];
    if (bajo.length)     partes.push(`<strong>${bajo.length}</strong> con stock bajo`);
    if (sinStock.length) partes.push(`<strong>${sinStock.length}</strong> sin stock`);
    document.getElementById('stockAlertaLista').innerHTML =
      `<span style="font-size:.84rem">${partes.join(' · ')} &nbsp;·&nbsp;
        <a href="#" onclick="filtrarStockBajo();return false;"
          style="color:var(--accent);font-weight:500;text-decoration:underline">Ver detalle →</a>
      </span>`;
  } else {
    alertEl.style.display = 'none';
  }
}

function renderInventario() {
  renderInvTabs();
  const todos = getInventario();
  const q     = (document.getElementById('invBuscar')?.value || '').toLowerCase();
  if (invCatActiva || q) window._filtroStockBajo = false;
  const lista = todos.filter(p => {
    const matchCat = !invCatActiva || p.categoria === invCatActiva;
    const matchQ   = !q || String(p.nombre||'').toLowerCase().includes(q) || String(p.marca||'').toLowerCase().includes(q) || String(p.notas||'').toLowerCase().includes(q);
    const matchLow = !window._filtroStockBajo || Number(p.stock) <= 2;
    const matchVis = !invVisFiltro || (p.visibilidad || 'privado') === invVisFiltro;
    return matchCat && matchQ && matchLow && matchVis;
  });

  actualizarAlertaStock();

  const wrap = document.getElementById('invGrid');
  if (!wrap) return;

  if (!lista.length) {
    wrap.innerHTML = `<div class="inv-empty">
      <span style="font-size:2.5rem;opacity:.3">💅</span>
      <p>${todos.length === 0 ? 'Todavía no cargaste productos.' : 'Sin resultados.'}</p>
    </div>`;
    return;
  }

  wrap.innerHTML = lista.map(p => {
    const stock = Number(p.stock) || 0;
    const src   = p.fotoUrl || p.foto || '';
    const color = p.color || '#FBCFE8';
    let stockClass = 'inv-stock-ok';
    if (stock <= 0)      stockClass = 'inv-stock-out';
    else if (stock <= 2) stockClass = 'inv-stock-low';

    const fotoHtml = (src && src !== '⏳')
      ? `<img class="inv-card-img" src="${src}" alt="${p.nombre}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`
      : '';
    const placeholder = `<div class="inv-card-img inv-card-placeholder" style="background:${color};${(src&&src!=='⏳')?'display:none':''}">
        <span style="font-size:2rem;opacity:.35">💅</span>
      </div>`;

    return `<div class="inv-card">
      <div class="inv-card-foto">
        ${fotoHtml}${placeholder}
        <div class="inv-color-dot" style="background:${color}" title="${color}"></div>
        <span class="inv-vis-badge ${p.visibilidad==='publico'?'pub':''}" onclick="toggleVis('${p.id}')">
          ${p.visibilidad==='publico'?'👁':'🔒'}
        </span>
      </div>
      <div class="inv-card-body">
        <div class="inv-card-cat">${p.categoria||''}</div>
        <div class="inv-card-nombre">${p.nombre}</div>
        <div class="inv-card-marca">${p.marca||''}</div>
        ${p.notas ? `<div class="inv-card-notas">Cód: ${p.notas}</div>` : ''}
        ${(p.precioVenta && p.precioVisible === 'si') ? `<div class="inv-card-precio">$${Number(p.precioVenta).toLocaleString('es-AR')}</div>` : ''}
        <div class="inv-card-footer">
          <div class="qty-control">
            <button class="qty-btn" onclick="ajustarStock('${p.id}',-1)">−</button>
            <span class="qty-num ${stockClass}" data-qty-id="${p.id}">${stock}</span>
            <button class="qty-btn" onclick="ajustarStock('${p.id}',+1)">+</button>
          </div>
          <div class="inv-card-actions">
            <button onclick="abrirModalProducto('${p.id}')" class="btn btn-sm inv-btn-editar">Editar</button>
            <button onclick="confirmarEliminar('${p.id}')" class="btn btn-sm inv-btn-eliminar">✕</button>
          </div>
        </div>
      </div>
    </div>`;
  }).join('');
}

function ajustarStock(id, delta) {
  const arr = getInventario(), idx = arr.findIndex(p => String(p.id) === String(id));
  if (idx < 0) { showToast('⚠ Hacé Sync primero'); return; }
  arr[idx].stock = Math.max(0, (Number(arr[idx].stock)||0) + delta);
  saveInventario(arr);
  apiPost({ action: 'updateStock', id, stock: arr[idx].stock });
  const el = document.querySelector(`[data-qty-id="${id}"]`);
  if (el) {
    el.textContent = arr[idx].stock;
    el.className = 'qty-num ' + (arr[idx].stock <= 0 ? 'inv-stock-out' : arr[idx].stock <= 2 ? 'inv-stock-low' : 'inv-stock-ok');
  }
  actualizarAlertaStock();
}

function toggleVis(id) {
  const arr = getInventario(), idx = arr.findIndex(p => String(p.id) === String(id));
  if (idx < 0) { showToast('⚠ Hacé Sync primero'); return; }
  arr[idx].visibilidad = arr[idx].visibilidad === 'publico' ? 'privado' : 'publico';
  saveInventario(arr);
  apiPost({ action: 'updateVis', id, vis: arr[idx].visibilidad });
  renderInventario();
  showToast(arr[idx].visibilidad === 'publico' ? '👁 Ahora es público' : '🔒 Ahora es privado');
}

function confirmarEliminar(id) {
  const p = getInventario().find(x => String(x.id) === String(id));
  if (!p) return;
  const tieneFoto = !!(p.fotoUrl && p.fotoUrl.includes('lh3.googleusercontent.com'));
  mostrarConfirm({
    icon: '🗑', titulo: 'Eliminar producto',
    msg: `¿Eliminás "${p.nombre||'este producto'}"?`,
    btnTxt: tieneFoto ? 'Eliminar + foto Drive' : 'Sí, eliminar',
    btnColor: 'rgba(239,68,68,.85)',
    onOk: () => eliminarProducto(id, tieneFoto),
    btnSecTxt: tieneFoto ? 'Solo el registro' : null,
    onSec: tieneFoto ? () => eliminarProducto(id, false) : null,
  });
}

function eliminarProducto(id, borrarFoto) {
  const p = getInventario().find(x => String(x.id) === String(id));
  const deleted = JSON.parse(localStorage.getItem('deleted_ids') || '[]');
  if (!deleted.includes(String(id))) deleted.push(String(id));
  localStorage.setItem('deleted_ids', JSON.stringify(deleted));
  saveInventario(getInventario().filter(x => String(x.id) !== String(id)));
  if (borrarFoto && p?.fotoUrl) {
    apiPost({ action: 'eliminarConFoto', sheet: 'inventario', id, fotoUrl: p.fotoUrl });
  } else {
    apiPost({ action: 'deleteRow', sheet: 'inventario', id });
  }
  renderInventario(); showToast('✓ Producto eliminado');
}

// ════════════════════════════════════════════════════════
//  PDF
// ════════════════════════════════════════════════════════
function abrirModalPDF() {
  // Poblar selector de categorías
  const sel = document.getElementById('pdfCategoria');
  sel.innerHTML = getCategorias().map(c => `<option value="${c}">${c}</option>`).join('');
  // Reset radio
  document.querySelector('input[name="pdfFiltro"][value=""]').checked = true;
  abrirModal('modalPDF');
}

async function generarPDF() {
  const btn     = document.getElementById('btnGenerarPDF');
  const filtro  = document.querySelector('input[name="pdfFiltro"]:checked')?.value || '';
  const cat     = document.getElementById('pdfCategoria').value;
  const filtroFinal = filtro === 'categoria' ? cat : filtro;

  // Filtrar productos
  const todos = getInventario();
  let items;
  if (filtroFinal === 'bajo') {
    items = todos.filter(p => Number(p.stock) <= 2);
  } else if (filtroFinal && filtroFinal !== 'bajo') {
    items = todos.filter(p => p.categoria === filtroFinal);
  } else {
    items = todos;
  }

  if (!items.length) { showToast('⚠ No hay productos con ese filtro'); return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="btn-spinner"></span> Generando...';

  const r = await apiPost({ action: 'exportarPDF', items, filtro: filtroFinal });

  btn.disabled = false;
  btn.innerHTML = '📄 Generar PDF';

  if (r.ok && r.url) {
    cerrarModal('modalPDF');
    showToast('✓ PDF generado — abriendo...');
    window.open(r.url, '_blank');
  } else {
    showToast('⚠ ' + (r.error || 'Error al generar el PDF'));
  }
}



// ── Modal producto ────────────────────────────────────────
window._fotoB64 = '';
window._fotoUrlActual = '';

function abrirModalProducto(id) {
  poblarCatSelect();
  document.getElementById('mIdx').value = id || '';
  document.getElementById('modalProdTitulo').textContent = id ? 'Editar producto' : 'Agregar producto';
  document.getElementById('fotoEmptyArea').style.display   = 'flex';
  document.getElementById('fotoPreviewArea').style.display = 'none';
  document.getElementById('mFotoPreview').src = '';
  document.getElementById('btnDetectarColor').style.display = 'none';
  window._fotoB64 = '';
  window._fotoUrlActual = '';

  if (id) {
    const p = getInventario().find(x => String(x.id) === String(id));
    if (!p) { showToast('⚠ Hacé Sync primero'); return; }
    document.getElementById('mNombre').value      = p.nombre    || '';
    document.getElementById('mMarca').value       = p.marca     || '';
    document.getElementById('mCategoria').value   = p.categoria || getCategorias()[0];
    document.getElementById('mColor').value       = p.color     || '';
    document.getElementById('mColorPicker').value = p.color     || '#FBCFE8';
    const dot = document.getElementById('colorPreviewDot');
    if (dot) dot.style.background = p.color || '#FBCFE8';
    document.getElementById('mStock').value       = p.stock     ?? 1;
    document.getElementById('mNotas').value             = p.notas        || '';
    document.getElementById('mPrecioCosto').value        = p.precioCosto  || '';
    document.getElementById('mPrecioVenta').value        = p.precioVenta  || '';
    setPrecioVis(p.precioVisible === 'si' ? 'si' : 'no');
    setVis(p.visibilidad || 'privado');
    const src = p.fotoUrl || p.foto || '';
    window._fotoUrlActual = src;
    if (src && src !== '⏳') {
      document.getElementById('mFotoPreview').src = src;
      document.getElementById('fotoEmptyArea').style.display   = 'none';
      document.getElementById('fotoPreviewArea').style.display = 'block';
      document.getElementById('btnDetectarColor').style.display = 'inline-flex';
    }
  } else {
    document.getElementById('mNombre').value      = '';
    document.getElementById('mMarca').value       = '';
    document.getElementById('mColor').value       = '';
    document.getElementById('mColorPicker').value = '#FBCFE8';
    const dot = document.getElementById('colorPreviewDot');
    if (dot) dot.style.background = '#FBCFE8';
    document.getElementById('mStock').value = 1;
    document.getElementById('mNotas').value          = '';
    document.getElementById('mPrecioCosto').value    = '';
    document.getElementById('mPrecioVenta').value    = '';
    setPrecioVis('no');
    setVis('privado');
  }
  abrirModal('modalProducto');
}

function setVis(val) {
  document.getElementById('mVis').value = val;
  const bp  = document.getElementById('visPrivado');
  const bpu = document.getElementById('visPublico');
  if (!bp || !bpu) return;
  bp.classList.toggle('active-vis',  val === 'privado');
  bpu.classList.toggle('active-vis', val === 'publico');
}

function setPrecioVis(val) {
  document.getElementById('mPrecioVisible').value = val;
  const boculto  = document.getElementById('precioOculto');
  const bpublico = document.getElementById('precioPublico');
  if (!boculto || !bpublico) return;
  boculto.classList.toggle('active-vis',  val === 'no');
  bpublico.classList.toggle('active-vis', val === 'si');
}

function poblarCatSelect() {
  document.getElementById('mCategoria').innerHTML =
    getCategorias().map(c => `<option value="${c}">${c}</option>`).join('');
}

function previewFoto(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const max = 400; let w = img.width, h = img.height;
      if (w > h && w > max) { h = Math.round(h*max/w); w = max; }
      else if (h > max)     { w = Math.round(w*max/h); h = max; }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img,0,0,w,h);
      window._fotoB64 = canvas.toDataURL('image/jpeg', .75);
      document.getElementById('mFotoPreview').src = window._fotoB64;
      document.getElementById('fotoEmptyArea').style.display   = 'none';
      document.getElementById('fotoPreviewArea').style.display = 'block';
      document.getElementById('btnDetectarColor').style.display = 'inline-flex';
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

async function detectarColorGemini() {
  const btn = document.getElementById('btnDetectarColor');
  const orig = btn.innerHTML;
  btn.innerHTML = '<span class="btn-spinner"></span> Detectando...';
  btn.disabled = true;
  try {
    let b64;
    if (window._fotoB64 && window._fotoB64.startsWith('data:')) {
      // Foto nueva — ya tenemos el b64
      b64 = window._fotoB64;
    } else if (window._fotoUrlActual) {
      // Foto existente en Drive — la convertimos a b64 desde el canvas
      const img = document.getElementById('mFotoPreview');
      if (!img || !img.src) {
        showToast('⚠ No hay foto para analizar');
        btn.innerHTML = orig; btn.disabled = false; return;
      }
      // Dibujar en canvas para obtener b64 (evita CORS usando la img ya cargada)
      try {
        const canvas = document.createElement('canvas');
        canvas.width  = img.naturalWidth  || img.width  || 400;
        canvas.height = img.naturalHeight || img.height || 400;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        b64 = canvas.toDataURL('image/jpeg', .85);
      } catch(corsErr) {
        // Si hay CORS, mandamos la URL igual y dejamos que Gemini intente
        b64 = null;
      }
    } else {
      showToast('⚠ No hay foto para analizar');
      btn.innerHTML = orig; btn.disabled = false; return;
    }

    const payload = b64
      ? { action: 'detectarColor', b64: b64 }
      : { action: 'detectarColor', url: window._fotoUrlActual };

    const r = await apiPost(payload);
    if (r.ok && r.color) {
      document.getElementById('mColor').value = r.color;
      document.getElementById('mColorPicker').value = r.color;
      const dot = document.getElementById('colorPreviewDot');
      if (dot) dot.style.background = r.color;
      showToast('🎨 Color detectado: ' + r.color);
    } else {
      showToast('⚠ ' + (r.error || 'No se pudo detectar el color'));
    }
  } catch(e) { showToast('⚠ Error al detectar color'); }
  btn.innerHTML = orig; btn.disabled = false;
}

function guardarProducto() {
  const nombre = document.getElementById('mNombre').value.trim();
  if (!nombre) { showToast('⚠ El nombre es obligatorio'); return; }
  const idActual  = document.getElementById('mIdx').value;
  const existente = idActual ? getInventario().find(p => String(p.id) === String(idActual)) : null;
  const producto = {
    id:            idActual || Date.now().toString(),
    nombre,
    marca:         document.getElementById('mMarca').value.trim(),
    categoria:     document.getElementById('mCategoria').value,
    color:         document.getElementById('mColor').value.trim() || document.getElementById('mColorPicker').value,
    stock:         Math.max(0, parseInt(document.getElementById('mStock').value)||0),
    notas:         document.getElementById('mNotas').value.trim(),
    visibilidad:   document.getElementById('mVis').value,
    precioCosto:   document.getElementById('mPrecioCosto').value.trim(),
    precioVenta:   document.getElementById('mPrecioVenta').value.trim(),
    precioVisible: document.getElementById('mPrecioVisible').value,
    fotoUrl:       existente?.fotoUrl || '',
  };
  const arr = getInventario();
  const idx = arr.findIndex(p => String(p.id) === String(producto.id));
  if (idx >= 0) arr[idx] = { ...arr[idx], ...producto };
  else arr.push(producto);
  saveInventario(arr);
  cerrarModal('modalProducto');
  renderInventario();
  apiPost({ action: 'saveInventario', row: producto });
  if (window._fotoB64 && window._fotoB64.startsWith('data:')) {
    showToast('⏳ Subiendo foto...');
    apiPost({ action: 'uploadFoto', id: producto.id, b64: window._fotoB64, nombre: producto.id, categoria: producto.categoria })
      .then(r => {
        if (r.url) {
          const arr2 = getInventario();
          const i2 = arr2.findIndex(p => String(p.id) === String(producto.id));
          if (i2 >= 0) { arr2[i2].fotoUrl = r.url; saveInventario(arr2); renderInventario(); }
        }
        showToast(r.ok ? '✓ Foto guardada en Drive' : '⚠ Error subiendo foto');
      });
  } else {
    showToast(idx >= 0 ? '✓ Producto actualizado' : '✓ Producto agregado');
  }
}

// ════════════════════════════════════════════════════════
//  CATEGORÍAS
// ════════════════════════════════════════════════════════
function abrirModalCategorias() {
  renderCategorias();
  abrirModal('modalCategorias');
}
function renderCategorias() {
  const cats = getCategorias();
  document.getElementById('catLista').innerHTML = cats.length
    ? cats.map((c,i) => `
        <div style="display:flex;align-items:center;gap:.5rem;padding:.6rem .75rem;background:var(--bg);border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:.4rem">
          <span style="flex:1;font-size:.88rem">${c}</span>
          <button onclick="editarCat(${i})" class="btn btn-sm" style="background:var(--bg-yellow);border:none;padding:.25rem .65rem;font-size:.76rem">Renombrar</button>
          <button onclick="pedirEliminarCat(${i})" class="btn btn-sm" style="background:rgba(239,68,68,.1);color:#dc2626;border:none;padding:.25rem .65rem;font-size:.76rem">Eliminar</button>
        </div>`).join('')
    : '<p style="color:var(--text-muted);font-size:.84rem">Sin categorías.</p>';
}
function agregarCategoria() {
  const v = document.getElementById('nuevaCat').value.trim(); if (!v) return;
  const cats = getCategorias();
  if (cats.includes(v)) { showToast('Ya existe esa categoría'); return; }
  cats.push(v); saveCategorias(cats);
  apiPost({ action: 'saveCategorias', categorias: cats });
  document.getElementById('nuevaCat').value = '';
  renderCategorias(); showToast('✓ Categoría agregada');
}
function editarCat(i) {
  const cats = getCategorias();
  mostrarInput({ titulo: 'Renombrar categoría', label: 'Nuevo nombre', valorActual: cats[i],
    onOk: nuevo => {
      if (nuevo === cats[i]) return;
      saveInventario(getInventario().map(p => p.categoria===cats[i]?{...p,categoria:nuevo}:p));
      cats[i] = nuevo; saveCategorias(cats);
      apiPost({ action: 'saveCategorias', categorias: cats });
      renderCategorias(); renderInvTabs(); showToast('✓ Categoría renombrada');
    }
  });
}
function pedirEliminarCat(i) {
  const cats = getCategorias();
  mostrarConfirm({ icon:'🏷', titulo:'Eliminar categoría',
    msg:`¿Eliminás "${cats[i]}"? Los productos quedarán sin categoría.`,
    btnTxt:'Sí, eliminar', btnColor:'rgba(239,68,68,.85)',
    onOk: () => { cats.splice(i,1); saveCategorias(cats);
      apiPost({ action: 'saveCategorias', categorias: cats });
      renderCategorias(); renderInvTabs(); showToast('Categoría eliminada'); }
  });
}

// ════════════════════════════════════════════════════════
//  MODALES GENÉRICOS
// ════════════════════════════════════════════════════════
function abrirModal(id)  { document.getElementById(id)?.classList.add('open'); }
function cerrarModal(id) { document.getElementById(id)?.classList.remove('open'); }

let _confirmOk = null, _confirmSec = null;
function _asegurarEstiloConfirm() {
  if (document.getElementById('estiloConfirmApilado')) return;
  const st = document.createElement('style');
  st.id = 'estiloConfirmApilado';
  st.textContent =
    '.confirm-btns.apilado{flex-direction:column}' +
    '.confirm-btns.apilado .btn{width:100%;flex:none!important;justify-content:center;white-space:normal;text-align:center}' +
    '.confirm-btns.apilado #cfBtn{order:1}' +
    '.confirm-btns.apilado #cfBtnSec{order:2}' +
    '.confirm-btns.apilado .btn:first-child{order:3}';
  document.head.appendChild(st);
}
function mostrarConfirm({ icon='⚠️', titulo, msg, btnTxt='Confirmar', btnColor='var(--accent)', onOk, btnSecTxt=null, onSec=null, btnCancelTxt='Cancelar' }) {
  document.getElementById('cfIcon').textContent   = icon;
  document.getElementById('cfTitulo').textContent = titulo;
  document.getElementById('cfMsg').textContent    = msg;
  document.getElementById('cfBtn').textContent    = btnTxt;
  document.getElementById('cfBtn').style.background = btnColor;
  const cancelBtn = document.querySelector('#modalConfirmar .confirm-btns .btn');
  if (cancelBtn) cancelBtn.textContent = btnCancelTxt;
  _confirmOk = onOk; _confirmSec = onSec;
  // Con tres botones no entran en una fila (sobre todo en el celu): se apilan, uno abajo del otro.
  _asegurarEstiloConfirm();
  const btnsBox = document.querySelector('#modalConfirmar .confirm-btns');
  if (btnsBox) btnsBox.classList.toggle('apilado', !!btnSecTxt);
  const secBtn = document.getElementById('cfBtnSec');
  if (secBtn) {
    secBtn.textContent    = btnSecTxt || '';
    secBtn.style.display  = btnSecTxt ? 'flex' : 'none';
  }
  abrirModal('modalConfirmar');
}
function confirmarOk()   { cerrarModal('modalConfirmar'); _confirmOk?.(); }
function confirmarSec()  { cerrarModal('modalConfirmar'); _confirmSec?.(); }
function cerrarConfirm() { cerrarModal('modalConfirmar'); }

let _inputOk = null;
function mostrarInput({ titulo, label, valorActual='', onOk }) {
  document.getElementById('inpTitulo').textContent = titulo;
  document.getElementById('inpLabel').textContent  = label;
  document.getElementById('inpVal').value          = valorActual;
  _inputOk = onOk; abrirModal('modalInput');
  setTimeout(() => document.getElementById('inpVal').focus(), 120);
}
function confirmarInput() {
  const v = document.getElementById('inpVal').value.trim(); if (!v) return;
  cerrarModal('modalInput'); _inputOk?.(v);
}

function limpiarCache() {
  mostrarConfirm({ icon:'🗑', titulo:'Limpiar caché',
    msg:'Se borra el inventario local y se recarga desde Google Sheet.',
    btnTxt:'Limpiar', btnColor:'var(--gold)',
    onOk: () => { localStorage.removeItem('inventario'); localStorage.removeItem('deleted_ids'); forzarSync(); }
  });
}

// ════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('loginForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const u   = document.getElementById('loginUser').value.trim();
    const p   = document.getElementById('loginPass').value;
    const btn = e.target.querySelector('button[type="submit"]');
    const err = document.getElementById('loginError');
    btn.disabled = true; btn.textContent = 'Verificando...';
    err.style.display = 'none';
    const result = await doLogin(u, p);
    btn.disabled = false; btn.textContent = 'Ingresar →';
    if (result.ok) {
      document.getElementById('loginPage').style.display = 'none';
      document.getElementById('adminPage').style.display = 'block';
      iniciarAdmin();
    } else {
      err.textContent = result.error || 'Usuario o contraseña incorrectos';
      err.style.display = 'block';
    }
  });

  if (isLoggedIn()) {
    document.getElementById('loginPage').style.display = 'none';
    document.getElementById('adminPage').style.display = 'block';
    iniciarAdmin();
  }

  // Modales solo cierran con ×, NO al clickear afuera
  document.getElementById('inpVal')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') confirmarInput();
  });
});

function iniciarAdmin() {
  iniciarVigilanciaSesion();   // primero: si algo falla al dibujar la pantalla, la sesión igual queda vigilada
  initDrawer(); irA('inicio'); actualizarBadges(); forzarSync();
}

function doLogout() {
  // apiPost toma el token de localStorage — hay que avisar al servidor
  // ANTES de limpiarlo, o el logout le llegaría con el token ya vacío.
  if (getAuthToken()) apiPost({ action: 'logout' });
  limpiarSesionLocal();
  location.href = '../index.html';
}
