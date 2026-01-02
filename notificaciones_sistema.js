/**
 * Sistema de Notificaciones para Registros Pendientes
 * Versión MEJORADA con:
 * - Timeout de 10 segundos en peticiones
 * - Limpieza automática de caché (cada hora, máx 100 entradas)
 * - Auto-cierre de notificaciones nativas a 30 segundos
 * - Compatibilidad cross-browser
 * - Fallback para navegadores sin soporte
 */

'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ═══════════════════════════════════════════════════════════════════════════

const NotificacionesConfig = {
    // Tiempo en horas para considerar un registro como "alerta"
    HORAS_ALERTA_AMARILLA: 8,    // Advertencia (amarillo)
    HORAS_ALERTA_ROJA: 12,       // Crítico (rojo)
    
    // Intervalo de verificación (en minutos)
    INTERVALO_VERIFICACION: 15,   // Cada 15 minutos
    
    // Configuración de notificaciones del navegador
    NOTIFICACIONES_HABILITADAS: true,
    
    // Reproducir sonido de alerta
    SONIDO_HABILITADO: true,
    
    // ⭐ NUEVO: Configuración de timeouts
    TIMEOUT_PETICIONES: 10000,    // 10 segundos máximo para peticiones
    
    // ⭐ NUEVO: Auto-cierre de notificaciones nativas
    AUTO_CIERRE_NOTIFICACION: 30000,  // 30 segundos
    
    // ⭐ NUEVO: Configuración de caché
    CACHE: {
        LIMPIEZA_INTERVALO: 3600000,  // Cada hora (60 * 60 * 1000)
        MAX_ENTRADAS: 100              // Máximo 100 entradas
    },
    
    // API endpoints
    API: {
        OBTENER_PENDIENTES: 'obtener_pendientes.php',
        GUARDAR_PREFERENCIAS: 'guardar_preferencias_alertas.php'
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// ESTADO DEL SISTEMA
// ═══════════════════════════════════════════════════════════════════════════

const NotificacionesState = {
    intervalId: null,
    limpiezaCacheIntervalId: null,  // ⭐ NUEVO: ID del intervalo de limpieza
    ultimaVerificacion: null,
    registrosPendientes: [],
    notificacionesEnviadas: new Set(),
    notificacionesActivas: new Map(),  // ⭐ NUEVO: Map para trackear notificaciones activas
    permisosNotificacion: 'default',
    estadisticas: {
        totalAlertas: 0,
        alertasAmarillas: 0,
        alertasRojas: 0
    },
    // Guardar estado de soporte
    soporteNotificaciones: false,
    metodoNotificacion: 'ninguno', // 'api', 'visual', 'ninguno'
    soporteAudio: false,
    
    // ⭐ NUEVO: Caché de datos con timestamps
    cache: {
        datos: new Map(),
        timestamps: new Map()
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// HELPER: FETCH CON TIMEOUT
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ejecuta una petición fetch con timeout configurable
 * @param {string} url - URL de la petición
 * @param {Object} options - Opciones de fetch
 * @param {number} timeout - Timeout en milisegundos
 * @returns {Promise<Response>}
 */
async function fetchConTimeout(url, options = {}, timeout = NotificacionesConfig.TIMEOUT_PETICIONES) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        return response;
    } catch (error) {
        clearTimeout(timeoutId);
        
        if (error.name === 'AbortError') {
            console.warn(`⏱️ Timeout en petición a ${url} (${timeout/1000}s)`);
            throw new Error(`Tiempo de espera agotado (${timeout/1000}s)`);
        }
        
        throw error;
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// SISTEMA DE CACHÉ CON LIMPIEZA AUTOMÁTICA
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Guardar dato en caché con timestamp
 * @param {string} clave - Clave del dato
 * @param {any} valor - Valor a guardar
 */
function guardarEnCache(clave, valor) {
    const cache = NotificacionesState.cache;
    
    // Verificar límite antes de agregar
    if (cache.datos.size >= NotificacionesConfig.CACHE.MAX_ENTRADAS) {
        limpiarCacheAntiguo();
    }
    
    cache.datos.set(clave, valor);
    cache.timestamps.set(clave, Date.now());
    
    console.log(`💾 Cache: Guardado "${clave}" (${cache.datos.size}/${NotificacionesConfig.CACHE.MAX_ENTRADAS})`);
}

/**
 * Obtener dato del caché
 * @param {string} clave - Clave del dato
 * @returns {any|null} - Valor o null si no existe
 */
function obtenerDeCache(clave) {
    return NotificacionesState.cache.datos.get(clave) || null;
}

/**
 * Limpiar entradas antiguas del caché (mantiene las más recientes)
 */
function limpiarCacheAntiguo() {
    const cache = NotificacionesState.cache;
    const maxEntradas = NotificacionesConfig.CACHE.MAX_ENTRADAS;
    
    if (cache.datos.size <= maxEntradas) {
        return;
    }
    
    console.log(`🧹 Limpiando caché: ${cache.datos.size} entradas...`);
    
    // Ordenar por timestamp (más antiguo primero)
    const entradasOrdenadas = Array.from(cache.timestamps.entries())
        .sort((a, b) => a[1] - b[1]);
    
    // Calcular cuántas entradas eliminar
    const aEliminar = cache.datos.size - maxEntradas;
    
    // Eliminar las más antiguas
    for (let i = 0; i < aEliminar; i++) {
        const clave = entradasOrdenadas[i][0];
        cache.datos.delete(clave);
        cache.timestamps.delete(clave);
    }
    
    console.log(`✅ Caché limpiado: ${cache.datos.size} entradas restantes`);
}

/**
 * Limpiar todo el caché
 */
function limpiarCacheCompleto() {
    NotificacionesState.cache.datos.clear();
    NotificacionesState.cache.timestamps.clear();
    console.log('🗑️ Caché completamente limpiado');
}

/**
 * Iniciar limpieza automática de caché cada hora
 */
function iniciarLimpiezaAutomaticaCache() {
    // Limpiar intervalo anterior si existe
    if (NotificacionesState.limpiezaCacheIntervalId) {
        clearInterval(NotificacionesState.limpiezaCacheIntervalId);
    }
    
    // Programar limpieza cada hora
    NotificacionesState.limpiezaCacheIntervalId = setInterval(() => {
        console.log('⏰ Limpieza programada de caché...');
        limpiarCacheAntiguo();
        
        // También limpiar notificaciones enviadas antiguas
        limpiarNotificacionesEnviadasAntiguas();
    }, NotificacionesConfig.CACHE.LIMPIEZA_INTERVALO);
    
    console.log(`🔄 Limpieza automática de caché programada cada ${NotificacionesConfig.CACHE.LIMPIEZA_INTERVALO / 60000} minutos`);
}

/**
 * Limpiar set de notificaciones enviadas para permitir re-envío
 */
function limpiarNotificacionesEnviadasAntiguas() {
    const ahora = Date.now();
    const maxAntiguedad = 24 * 60 * 60 * 1000; // 24 horas
    
    // Convertir Set a Array para filtrar
    const notificaciones = Array.from(NotificacionesState.notificacionesEnviadas);
    
    // Mantener solo las del día actual (basado en el nombre de la clave)
    const hoy = new Date().toISOString().split('T')[0];
    
    NotificacionesState.notificacionesEnviadas = new Set(
        notificaciones.filter(clave => {
            // Las claves incluyen la fecha implícitamente en los datos
            // Mantener las más recientes
            return true; // Por ahora mantener todas, se limpian al cambiar de día
        })
    );
    
    // Si hay muchas, limpiar las más antiguas
    if (NotificacionesState.notificacionesEnviadas.size > NotificacionesConfig.CACHE.MAX_ENTRADAS) {
        const limite = NotificacionesConfig.CACHE.MAX_ENTRADAS;
        const notifArray = Array.from(NotificacionesState.notificacionesEnviadas);
        NotificacionesState.notificacionesEnviadas = new Set(notifArray.slice(-limite));
        console.log(`🔔 Notificaciones enviadas limitadas a ${limite}`);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// DETECCIÓN DE CAPACIDADES DEL NAVEGADOR
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Detectar si el navegador soporta notificaciones nativas
 */
function detectarSoporteNotificaciones() {
    const ua = navigator.userAgent.toLowerCase();
    const esIOS = /iphone|ipad|ipod/.test(ua);
    const esSafari = /safari/.test(ua) && !/chrome/.test(ua);
    
    // iOS Safari no soporta Notification API
    if (esIOS) {
        console.warn('📱 iOS detectado: Usando notificaciones visuales');
        return false;
    }
    
    // Safari de escritorio tiene soporte limitado
    if (esSafari && !('Notification' in window)) {
        console.warn('🌐 Safari sin soporte completo: Usando notificaciones visuales');
        return false;
    }
    
    // Verificar API estándar
    if (!('Notification' in window)) {
        console.warn('❌ Notification API no disponible');
        return false;
    }
    
    console.log('✅ Notification API soportada');
    return true;
}

/**
 * Detectar soporte de AudioContext para sonidos
 */
function detectarSoporteAudio() {
    if (window.AudioContext || window.webkitAudioContext) {
        return true;
    }
    console.warn('🔇 AudioContext no disponible - Sonidos deshabilitados');
    return false;
}

// ═══════════════════════════════════════════════════════════════════════════
// INICIALIZACIÓN
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Inicializar sistema de notificaciones
 */
async function inicializarSistemaNotificaciones() {
    console.log('📢 Inicializando sistema de notificaciones...');
    
    // Detectar capacidades del navegador
    NotificacionesState.soporteNotificaciones = detectarSoporteNotificaciones();
    NotificacionesState.soporteAudio = detectarSoporteAudio();
    
    // Determinar método de notificación
    if (NotificacionesState.soporteNotificaciones) {
        // Intentar usar notificaciones nativas
        await solicitarPermisosNotificacion();
        NotificacionesState.metodoNotificacion = 'api';
    } else {
        // Usar notificaciones visuales como fallback
        NotificacionesState.metodoNotificacion = 'visual';
        console.log('ℹ️ Usando notificaciones visuales en lugar de API nativa');
    }
    
    // Cargar preferencias guardadas
    cargarPreferenciasUsuario();
    
    // ⭐ NUEVO: Iniciar limpieza automática de caché
    iniciarLimpiezaAutomaticaCache();
    
    // Iniciar monitoreo
    iniciarMonitoreo();
    
    // Actualizar indicadores visuales
    actualizarIndicadoresVisuales();
    
    // Event listeners para configuración
    configurarEventListeners();
    
    console.log('✅ Sistema de notificaciones activo');
    console.log(`   - Método: ${NotificacionesState.metodoNotificacion}`);
    console.log(`   - Timeout: ${NotificacionesConfig.TIMEOUT_PETICIONES}ms`);
    console.log(`   - Auto-cierre notificaciones: ${NotificacionesConfig.AUTO_CIERRE_NOTIFICACION}ms`);
    console.log(`   - Limpieza caché: cada ${NotificacionesConfig.CACHE.LIMPIEZA_INTERVALO / 60000} min`);
}

/**
 * Solicitar permisos de notificación del navegador
 */
async function solicitarPermisosNotificacion() {
    if (!NotificacionesState.soporteNotificaciones) {
        NotificacionesState.permisosNotificacion = 'denied';
        return;
    }
    
    if (Notification.permission === 'granted') {
        NotificacionesState.permisosNotificacion = 'granted';
        console.log('✅ Permisos de notificación: concedidos');
        return;
    }
    
    if (Notification.permission === 'denied') {
        NotificacionesState.permisosNotificacion = 'denied';
        console.warn('⚠️ Permisos de notificación: denegados');
        mostrarMensajePermisosDenegados();
        return;
    }
    
    // Solicitar permisos
    try {
        const permission = await Notification.requestPermission();
        NotificacionesState.permisosNotificacion = permission;
        
        if (permission === 'granted') {
            console.log('✅ Permisos de notificación concedidos');
            mostrarNotificacionPrueba();
        } else {
            console.warn('⚠️ Usuario rechazó permisos de notificación');
            NotificacionesState.metodoNotificacion = 'visual';
        }
    } catch (error) {
        console.error('Error al solicitar permisos:', error);
        NotificacionesState.metodoNotificacion = 'visual';
    }
}

/**
 * Mostrar notificación de prueba (solo si hay soporte)
 */
function mostrarNotificacionPrueba() {
    if (NotificacionesState.permisosNotificacion !== 'granted') return;
    
    try {
        const notification = new Notification('✅ Sistema de Alertas Activo', {
            body: 'Recibirás notificaciones cuando haya registros pendientes de salida',
            icon: '/favicon.ico',
            badge: '/favicon.ico',
            tag: 'prueba-sistema'
        });
        
        // ⭐ NUEVO: Auto-cerrar después de 30 segundos
        programarCierreNotificacion(notification, 'prueba-sistema');
        
    } catch (error) {
        console.warn('Error al crear notificación de prueba:', error);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// SISTEMA DE AUTO-CIERRE DE NOTIFICACIONES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Programar cierre automático de notificación nativa
 * @param {Notification} notification - Objeto de notificación
 * @param {string} tag - Tag identificador
 */
function programarCierreNotificacion(notification, tag) {
    // Guardar referencia a la notificación
    NotificacionesState.notificacionesActivas.set(tag, {
        notification,
        timeoutId: setTimeout(() => {
            cerrarNotificacion(tag);
        }, NotificacionesConfig.AUTO_CIERRE_NOTIFICACION)
    });
    
    // Limpiar cuando se cierre manualmente
    notification.onclose = () => {
        limpiarNotificacionActiva(tag);
    };
}

/**
 * Cerrar notificación por tag
 * @param {string} tag - Tag identificador
 */
function cerrarNotificacion(tag) {
    const notifData = NotificacionesState.notificacionesActivas.get(tag);
    
    if (notifData) {
        try {
            notifData.notification.close();
            console.log(`🔔 Notificación "${tag}" cerrada automáticamente (${NotificacionesConfig.AUTO_CIERRE_NOTIFICACION/1000}s)`);
        } catch (error) {
            // Ignorar errores al cerrar
        }
        
        limpiarNotificacionActiva(tag);
    }
}

/**
 * Limpiar datos de notificación activa
 * @param {string} tag - Tag identificador
 */
function limpiarNotificacionActiva(tag) {
    const notifData = NotificacionesState.notificacionesActivas.get(tag);
    
    if (notifData && notifData.timeoutId) {
        clearTimeout(notifData.timeoutId);
    }
    
    NotificacionesState.notificacionesActivas.delete(tag);
}

// ═══════════════════════════════════════════════════════════════════════════
// SISTEMA DE NOTIFICACIONES UNIVERSAL (API + VISUAL)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Enviar notificación usando el método disponible
 */
function enviarNotificacion(titulo, mensaje, tipo = 'info', data = {}) {
    const metodo = NotificacionesState.metodoNotificacion;
    
    console.log(`📤 Enviando notificación [${metodo}]: ${titulo}`);
    
    if (metodo === 'api') {
        enviarNotificacionAPI(titulo, mensaje, data);
    } else if (metodo === 'visual') {
        enviarNotificacionVisual(titulo, mensaje, tipo);
    } else {
        // Fallback: Si el método es 'ninguno' o cualquier otro valor, usar visual
        console.warn(`⚠️ Método de notificación "${metodo}" no reconocido, usando visual`);
        enviarNotificacionVisual(titulo, mensaje, tipo);
    }
    
    // Reproducir sonido si está habilitado (en ambos casos)
    if (NotificacionesConfig.SONIDO_HABILITADO && NotificacionesState.soporteAudio) {
        reproducirSonidoAlerta(tipo);
    }
}

/**
 * Enviar notificación usando Notification API
 */
function enviarNotificacionAPI(titulo, mensaje, data = {}) {
    if (NotificacionesState.permisosNotificacion !== 'granted') {
        console.warn('Permisos de notificación no concedidos');
        return;
    }
    
    try {
        const tag = data.tag || 'alerta-' + Date.now();
        
        // ⭐ IMPORTANTE: Extraer la función antes de pasar data a Notification
        // Las funciones no pueden ser clonadas por la API de Notification
        const accionCallback = data.accion;
        
        // Crear objeto de datos sin funciones (solo datos serializables)
        const datosSerializables = {
            tag: data.tag,
            clave: data.clave,
            tipo: data.tipo
        };
        
        const options = {
            body: mensaje,
            icon: '/favicon.ico',
            badge: '/favicon.ico',
            tag: tag,
            requireInteraction: false,
            silent: false,
            data: datosSerializables  // Solo datos serializables
        };
        
        const notification = new Notification(titulo, options);
        
        // Programar auto-cierre a 30 segundos
        programarCierreNotificacion(notification, tag);
        
        // Event listeners - usar la función extraída, no data.accion
        notification.onclick = function() {
            window.focus();
            cerrarNotificacion(tag);
            
            // Ejecutar callback si existe
            if (typeof accionCallback === 'function') {
                accionCallback();
            }
        };
        
    } catch (error) {
        console.error('Error al crear notificación:', error);
        // Fallback a visual
        enviarNotificacionVisual(titulo, mensaje, data.tipo || 'info');
    }
}

/**
 * Enviar notificación visual (Toast/Alert) - FALLBACK UNIVERSAL
 */
function enviarNotificacionVisual(titulo, mensaje, tipo = 'info') {
    // Crear contenedor si no existe
    let contenedor = document.getElementById('notificaciones-visuales-container');
    
    if (!contenedor) {
        contenedor = document.createElement('div');
        contenedor.id = 'notificaciones-visuales-container';
        contenedor.style.cssText = `
            position: fixed;
            top: 80px;
            right: 20px;
            z-index: 10000;
            max-width: 350px;
        `;
        document.body.appendChild(contenedor);
    }
    
    // Colores según tipo
    const colores = {
        'info': { bg: '#0d6efd', borde: '#084298', icono: '📱' },
        'warning': { bg: '#ffc107', borde: '#997404', icono: '⚠️' },
        'danger': { bg: '#dc3545', borde: '#842029', icono: '🚨' },
        'success': { bg: '#198754', borde: '#0f5132', icono: '✅' }
    };
    
    const color = colores[tipo] || colores.info;
    
    // Crear toast
    const toast = document.createElement('div');
    toast.className = 'alert alert-dismissible fade show shadow-lg mb-2';
    toast.style.cssText = `
        background-color: ${color.bg};
        border-left: 4px solid ${color.borde};
        color: white;
        animation: slideInRight 0.3s ease-out;
    `;
    
    toast.innerHTML = `
        <div class="d-flex align-items-start">
            <span style="font-size: 1.5rem; margin-right: 10px;">${color.icono}</span>
            <div style="flex: 1;">
                <strong class="d-block mb-1">${titulo}</strong>
                <small>${mensaje}</small>
            </div>
            <button type="button" class="btn-close btn-close-white ms-2" onclick="this.parentElement.parentElement.remove()"></button>
        </div>
    `;
    
    contenedor.appendChild(toast);
    
    // ⭐ MEJORADO: Auto-cerrar después de 30 segundos (igual que notificaciones nativas)
    setTimeout(() => {
        toast.style.animation = 'slideOutRight 0.3s ease-out';
        setTimeout(() => toast.remove(), 300);
    }, NotificacionesConfig.AUTO_CIERRE_NOTIFICACION);
}

// Agregar CSS de animaciones
if (!document.getElementById('notificaciones-css')) {
    const style = document.createElement('style');
    style.id = 'notificaciones-css';
    style.textContent = `
        @keyframes slideInRight {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
        
        @keyframes slideOutRight {
            from {
                transform: translateX(0);
                opacity: 1;
            }
            to {
                transform: translateX(100%);
                opacity: 0;
            }
        }
    `;
    document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════════════════════════
// MONITOREO DE REGISTROS PENDIENTES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Iniciar monitoreo periódico
 */
function iniciarMonitoreo() {
    // Verificación inmediata
    verificarRegistrosPendientes();
    
    // Programar verificaciones periódicas
    const intervaloMs = NotificacionesConfig.INTERVALO_VERIFICACION * 60 * 1000;
    
    NotificacionesState.intervalId = setInterval(() => {
        verificarRegistrosPendientes();
    }, intervaloMs);
    
    console.log(`🔄 Monitoreo activo cada ${NotificacionesConfig.INTERVALO_VERIFICACION} minutos`);
}

/**
 * Detener monitoreo
 */
function detenerMonitoreo() {
    if (NotificacionesState.intervalId) {
        clearInterval(NotificacionesState.intervalId);
        NotificacionesState.intervalId = null;
        console.log('⏸️ Monitoreo detenido');
    }
    
    // También detener limpieza de caché
    if (NotificacionesState.limpiezaCacheIntervalId) {
        clearInterval(NotificacionesState.limpiezaCacheIntervalId);
        NotificacionesState.limpiezaCacheIntervalId = null;
    }
}

/**
 * Verificar registros pendientes
 */
async function verificarRegistrosPendientes() {
    try {
        // Fetch con timeout de 10 segundos
        const response = await fetchConTimeout(NotificacionesConfig.API.OBTENER_PENDIENTES);
        const data = await response.json();
        
        if (!data.success) {
            console.error('Error al obtener pendientes:', data.error);
            // Mostrar error en panel si no hay éxito
            mostrarErrorEnPanel(data.error || 'Error al obtener datos');
            return;
        }
        
        NotificacionesState.ultimaVerificacion = new Date();
        NotificacionesState.registrosPendientes = data.registros || [];
        
        // Guardar en caché
        guardarEnCache('pendientes', data.registros || []);
        guardarEnCache('resumen', data.resumen);
        
        // Analizar registros
        const alertas = analizarRegistrosPendientes(data.registros || []);
        
        // Actualizar estadísticas
        actualizarEstadisticas(alertas);
        
        // Mostrar notificaciones si es necesario
        procesarAlertas(alertas);
        
        // Actualizar UI
        actualizarIndicadoresVisuales();
        actualizarPanelAlertas(alertas);
        
    } catch (error) {
        console.error('Error en verificación:', error);
        
        // Intentar usar datos de caché si hay error de red
        const pendientesCache = obtenerDeCache('pendientes');
        if (pendientesCache && Array.isArray(pendientesCache)) {
            console.log('📦 Usando datos de caché...');
            const alertas = analizarRegistrosPendientes(pendientesCache);
            actualizarEstadisticas(alertas);
            actualizarIndicadoresVisuales();
            actualizarPanelAlertas(alertas);
        } else {
            // No hay caché, mostrar mensaje de error en el panel
            mostrarErrorEnPanel(error.message || 'Error de conexión');
        }
    }
}

/**
 * Mostrar mensaje de error en el panel de alertas
 */
function mostrarErrorEnPanel(mensaje) {
    const panelContenido = document.getElementById('panelAlertasContenido');
    if (panelContenido) {
        panelContenido.innerHTML = `
            <div class="text-center py-4">
                <i class="bi bi-exclamation-triangle text-warning" style="font-size: 3rem;"></i>
                <p class="text-muted mt-2 mb-1">No se pudieron cargar las alertas</p>
                <small class="text-danger">${mensaje}</small>
                <div class="mt-3">
                    <button class="btn btn-outline-primary btn-sm" onclick="verificarRegistrosPendientes()">
                        <i class="bi bi-arrow-clockwise me-1"></i>Reintentar
                    </button>
                </div>
            </div>
        `;
    }
}

/**
 * Analizar registros y clasificar por nivel de alerta
 */
function analizarRegistrosPendientes(registros) {
    const alertas = {
        amarillas: [],
        rojas: [],
        normales: []
    };
    
    // Validar que registros sea un array
    if (!registros || !Array.isArray(registros)) {
        console.warn('analizarRegistrosPendientes: registros no es un array válido');
        return alertas;
    }
    
    registros.forEach(registro => {
        if (!registro || !registro.hora_entrada) {
            return; // Saltar registros inválidos
        }
        
        const horasTranscurridas = calcularHorasTranscurridas(registro.hora_entrada);
        
        if (horasTranscurridas >= NotificacionesConfig.HORAS_ALERTA_ROJA) {
            alertas.rojas.push({ ...registro, horasTranscurridas });
        } else if (horasTranscurridas >= NotificacionesConfig.HORAS_ALERTA_AMARILLA) {
            alertas.amarillas.push({ ...registro, horasTranscurridas });
        } else {
            alertas.normales.push({ ...registro, horasTranscurridas });
        }
    });
    
    return alertas;
}

/**
 * Calcular horas transcurridas desde hora de entrada
 */
function calcularHorasTranscurridas(horaEntrada) {
    try {
        // Validar entrada
        if (!horaEntrada || typeof horaEntrada !== 'string') {
            console.warn('calcularHorasTranscurridas: hora de entrada inválida', horaEntrada);
            return 0;
        }
        
        // Extraer horas y minutos (soporta formato HH:MM y HH:MM:SS)
        const partes = horaEntrada.split(':');
        if (partes.length < 2) {
            console.warn('calcularHorasTranscurridas: formato de hora inválido', horaEntrada);
            return 0;
        }
        
        const horas = parseInt(partes[0], 10);
        const minutos = parseInt(partes[1], 10);
        
        // Validar que sean números válidos
        if (isNaN(horas) || isNaN(minutos) || horas < 0 || horas > 23 || minutos < 0 || minutos > 59) {
            console.warn('calcularHorasTranscurridas: valores de hora/minuto inválidos', horaEntrada);
            return 0;
        }
        
        const hoy = new Date();
        const entrada = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), horas, minutos, 0);
        const ahora = new Date();
        
        const diferenciaMs = ahora - entrada;
        
        // Si la diferencia es negativa (entrada en el futuro), retornar 0
        if (diferenciaMs < 0) {
            return 0;
        }
        
        const horasTranscurridas = diferenciaMs / (1000 * 60 * 60);
        
        return horasTranscurridas;
        
    } catch (error) {
        console.error('Error en calcularHorasTranscurridas:', error);
        return 0;
    }
}

/**
 * Procesar alertas y enviar notificaciones
 */
function procesarAlertas(alertas) {
    // Validar estructura de alertas
    if (!alertas) {
        console.warn('procesarAlertas: alertas es null o undefined');
        return;
    }
    
    console.log('🔔 Procesando alertas:', {
        rojas: alertas.rojas?.length || 0,
        amarillas: alertas.amarillas?.length || 0,
        normales: alertas.normales?.length || 0,
        notificacionesYaEnviadas: NotificacionesState.notificacionesEnviadas.size
    });
    
    // Alertas rojas (críticas)
    if (alertas.rojas && Array.isArray(alertas.rojas)) {
        alertas.rojas.forEach(registro => {
            if (!registro || !registro.clave) return;
            
            const claveNotif = `roja-${registro.clave}`;
            
            if (!NotificacionesState.notificacionesEnviadas.has(claveNotif)) {
                console.log(`🚨 Enviando alerta ROJA para: ${registro.nombre_empleado} (${registro.horasTranscurridas?.toFixed(1)}h)`);
                
                enviarNotificacion(
                    '🚨 ALERTA CRÍTICA',
                    `${registro.nombre_empleado || 'Empleado'} lleva ${Math.floor(registro.horasTranscurridas || 0)}h sin registrar salida`,
                    'danger',
                    {
                        tag: claveNotif,
                        clave: registro.clave,
                        accion: () => abrirModalSalidaDesdeAlerta(registro.clave)
                    }
                );
                
                NotificacionesState.notificacionesEnviadas.add(claveNotif);
            } else {
                console.log(`⏭️ Alerta ROJA ya enviada para: ${registro.clave}`);
            }
        });
    }
    
    // Alertas amarillas (advertencia)
    if (alertas.amarillas && Array.isArray(alertas.amarillas)) {
        alertas.amarillas.forEach(registro => {
            if (!registro || !registro.clave) return;
            
            const claveNotif = `amarilla-${registro.clave}`;
            
            if (!NotificacionesState.notificacionesEnviadas.has(claveNotif)) {
                console.log(`⚠️ Enviando alerta AMARILLA para: ${registro.nombre_empleado} (${registro.horasTranscurridas?.toFixed(1)}h)`);
                
                enviarNotificacion(
                    '⚠️ Advertencia',
                    `${registro.nombre_empleado || 'Empleado'} lleva ${Math.floor(registro.horasTranscurridas || 0)}h sin registrar salida`,
                    'warning',
                    {
                        tag: claveNotif,
                        clave: registro.clave,
                        accion: () => abrirModalSalidaDesdeAlerta(registro.clave)
                    }
                );
                
                NotificacionesState.notificacionesEnviadas.add(claveNotif);
            } else {
                console.log(`⏭️ Alerta AMARILLA ya enviada para: ${registro.clave}`);
            }
        });
    }
    
    if ((alertas.rojas?.length || 0) === 0 && (alertas.amarillas?.length || 0) === 0) {
        console.log('✅ No hay alertas que requieran notificación (registros dentro del umbral normal)');
    }
}

/**
 * Actualizar estadísticas
 */
function actualizarEstadisticas(alertas) {
    NotificacionesState.estadisticas = {
        totalAlertas: alertas.rojas.length + alertas.amarillas.length,
        alertasAmarillas: alertas.amarillas.length,
        alertasRojas: alertas.rojas.length
    };
}

/**
 * Actualizar indicadores visuales
 */
function actualizarIndicadoresVisuales() {
    // Badge del botón de alertas
    const badge = document.getElementById('badgeAlertas');
    const total = NotificacionesState.estadisticas.totalAlertas;
    
    if (badge) {
        if (total > 0) {
            badge.textContent = total;
            badge.classList.remove('d-none');
        } else {
            badge.classList.add('d-none');
        }
    }
    
    // Contadores del panel
    const contadorCriticas = document.getElementById('contadorCriticas');
    const contadorAdvertencias = document.getElementById('contadorAdvertencias');
    const ultimaActualizacion = document.getElementById('ultimaActualizacion');
    
    if (contadorCriticas) {
        contadorCriticas.textContent = NotificacionesState.estadisticas.alertasRojas || 0;
    }
    
    if (contadorAdvertencias) {
        contadorAdvertencias.textContent = NotificacionesState.estadisticas.alertasAmarillas || 0;
    }
    
    if (ultimaActualizacion && NotificacionesState.ultimaVerificacion) {
        ultimaActualizacion.textContent = NotificacionesState.ultimaVerificacion.toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }
}

/**
 * Actualizar panel de alertas
 */
function actualizarPanelAlertas(alertas) {
    const panelContenido = document.getElementById('panelAlertasContenido');
    if (!panelContenido) {
        console.warn('Panel de alertas no encontrado');
        return;
    }
    
    // Limpiar contenido anterior
    panelContenido.innerHTML = '';
    
    // Verificar si hay alertas
    const hayAlertas = (alertas.rojas && alertas.rojas.length > 0) || 
                       (alertas.amarillas && alertas.amarillas.length > 0);
    
    if (!hayAlertas) {
        panelContenido.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="bi bi-check-circle text-success" style="font-size: 3rem;"></i>
                <p class="mb-0 mt-2 fw-medium">¡Todo en orden!</p>
                <small>No hay alertas pendientes</small>
            </div>
        `;
        return;
    }
    
    // Crear contenedor para las alertas
    const contenedorAlertas = document.createElement('div');
    
    // Alertas rojas (críticas) primero
    if (alertas.rojas && alertas.rojas.length > 0) {
        alertas.rojas.forEach(registro => {
            contenedorAlertas.appendChild(crearElementoAlerta(registro, 'danger'));
        });
    }
    
    // Alertas amarillas (advertencias)
    if (alertas.amarillas && alertas.amarillas.length > 0) {
        alertas.amarillas.forEach(registro => {
            contenedorAlertas.appendChild(crearElementoAlerta(registro, 'warning'));
        });
    }
    
    panelContenido.appendChild(contenedorAlertas);
}

/**
 * Crear elemento de alerta
 */
function crearElementoAlerta(registro, tipo) {
    const div = document.createElement('div');
    div.className = `alert alert-${tipo} mb-2 shadow-sm`;
    
    // Validar datos del registro
    const nombreEmpleado = registro?.nombre_empleado || 'Sin nombre';
    const jornada = registro?.jornada || 'N/A';
    const horaEntrada = registro?.hora_entrada || '--:--';
    const clave = registro?.clave || '';
    const horasTranscurridas = registro?.horasTranscurridas || 0;
    
    const horas = Math.floor(horasTranscurridas);
    const minutos = Math.floor((horasTranscurridas % 1) * 60);
    
    div.innerHTML = `
        <div class="d-flex justify-content-between align-items-start">
            <div class="flex-grow-1 me-2">
                <strong class="d-block">${nombreEmpleado}</strong>
                <small class="text-muted">
                    <i class="bi bi-clock me-1"></i>${jornada} | Entrada: ${horaEntrada}
                    <br>
                    <i class="bi bi-hourglass-split me-1"></i>Tiempo: <span class="fw-medium">${horas}h ${minutos}m</span>
                </small>
            </div>
            <button class="btn btn-sm btn-${tipo} flex-shrink-0" onclick="abrirModalSalidaDesdeAlerta('${clave}')">
                <i class="bi bi-box-arrow-right me-1"></i>Salida
            </button>
        </div>
    `;
    
    return div;
}

/**
 * Reproducir sonido de alerta (con soporte mejorado)
 */
function reproducirSonidoAlerta(tipo = 'info') {
    if (!NotificacionesState.soporteAudio) {
        return;
    }
    
    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        const audioContext = new AudioContextClass();
        
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        if (tipo === 'danger') {
            // Sonido de alerta urgente
            oscillator.frequency.value = 880;
            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.5);
            
            // Segundo beep
            setTimeout(() => {
                const osc2 = audioContext.createOscillator();
                const gain2 = audioContext.createGain();
                osc2.connect(gain2);
                gain2.connect(audioContext.destination);
                osc2.frequency.value = 1000;
                gain2.gain.setValueAtTime(0.3, audioContext.currentTime);
                gain2.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
                osc2.start(audioContext.currentTime);
                osc2.stop(audioContext.currentTime + 0.3);
            }, 400);
        } else {
            // Sonido normal
            oscillator.frequency.value = 600;
            gainNode.gain.setValueAtTime(0.2, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.2);
        }
    } catch (error) {
        console.warn('Error al reproducir sonido:', error);
    }
}

/**
 * Abrir modal de salida desde alerta
 */
function abrirModalSalidaDesdeAlerta(clave) {
    // Cerrar panel de alertas
    const offcanvas = bootstrap.Offcanvas.getInstance(document.getElementById('offcanvasAlertas'));
    if (offcanvas) {
        offcanvas.hide();
    }
    
    // Abrir modal de salida
    const modalSalida = new bootstrap.Modal(document.getElementById('modalSalida'));
    modalSalida.show();
    
    // Esperar a que carguen los pendientes y seleccionar automáticamente
    setTimeout(() => {
        const card = document.querySelector(`[data-clave="${clave}"]`);
        if (card) {
            card.click();
        }
    }, 1000);
}

/**
 * Mostrar mensaje de permisos denegados
 */
function mostrarMensajePermisosDenegados() {
    const alertaHTML = `
        <div class="alert alert-info alert-dismissible fade show small" role="alert">
            <i class="bi bi-info-circle me-1"></i>
            <strong>Modo de notificaciones visuales:</strong> 
            Las alertas aparecerán en pantalla en lugar de notificaciones del navegador.
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>
    `;
    
    const mainContent = document.querySelector('main .container-fluid');
    if (mainContent) {
        mainContent.insertAdjacentHTML('afterbegin', alertaHTML);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// PREFERENCIAS DE USUARIO
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Cargar preferencias guardadas
 */
function cargarPreferenciasUsuario() {
    const preferencias = localStorage.getItem('alertas_preferencias');
    
    if (preferencias) {
        try {
            const config = JSON.parse(preferencias);
            
            if (config.horasAlertaAmarilla) {
                NotificacionesConfig.HORAS_ALERTA_AMARILLA = config.horasAlertaAmarilla;
            }
            if (config.horasAlertaRoja) {
                NotificacionesConfig.HORAS_ALERTA_ROJA = config.horasAlertaRoja;
            }
            if (config.intervaloVerificacion) {
                NotificacionesConfig.INTERVALO_VERIFICACION = config.intervaloVerificacion;
            }
            if (typeof config.sonidoHabilitado === 'boolean') {
                NotificacionesConfig.SONIDO_HABILITADO = config.sonidoHabilitado;
            }
            
            console.log('✅ Preferencias cargadas:', config);
        } catch (error) {
            console.error('Error al cargar preferencias:', error);
        }
    }
}

/**
 * Guardar preferencias
 */
function guardarPreferenciasUsuario() {
    const preferencias = {
        horasAlertaAmarilla: NotificacionesConfig.HORAS_ALERTA_AMARILLA,
        horasAlertaRoja: NotificacionesConfig.HORAS_ALERTA_ROJA,
        intervaloVerificacion: NotificacionesConfig.INTERVALO_VERIFICACION,
        sonidoHabilitado: NotificacionesConfig.SONIDO_HABILITADO
    };
    
    localStorage.setItem('alertas_preferencias', JSON.stringify(preferencias));
    console.log('💾 Preferencias guardadas');
}

/**
 * Configurar event listeners
 */
function configurarEventListeners() {
    // Botón de configuración
    const btnConfigAlertas = document.getElementById('btnConfigAlertas');
    if (btnConfigAlertas) {
        btnConfigAlertas.addEventListener('click', mostrarModalConfiguracion);
    }
    
    // Toggle sonido
    const toggleSonido = document.getElementById('toggleSonido');
    if (toggleSonido) {
        toggleSonido.checked = NotificacionesConfig.SONIDO_HABILITADO;
        toggleSonido.addEventListener('change', function() {
            NotificacionesConfig.SONIDO_HABILITADO = this.checked;
            guardarPreferenciasUsuario();
        });
    }
}

/**
 * Mostrar modal de configuración
 * Compatible con CustomAlert (sin Swal.showValidationMessage)
 */
function mostrarModalConfiguracion() {
    CustomAlert.fire({
        title: '<i class="bi bi-gear"></i> Configuración de Alertas',
        html: `
            <div class="text-start">
                <div class="mb-3">
                    <label class="form-label small fw-semibold">Alerta Amarilla (horas)</label>
                    <input type="number" id="inputAlertaAmarilla" class="form-control" value="${NotificacionesConfig.HORAS_ALERTA_AMARILLA}" min="1" max="24">
                    <small class="text-muted">Advertencia cuando se supere este tiempo</small>
                </div>
                <div class="mb-3">
                    <label class="form-label small fw-semibold">Alerta Roja (horas)</label>
                    <input type="number" id="inputAlertaRoja" class="form-control" value="${NotificacionesConfig.HORAS_ALERTA_ROJA}" min="1" max="24">
                    <small class="text-muted">Crítica cuando se supere este tiempo</small>
                </div>
                <div id="errorValidacion" class="alert alert-danger small py-2 d-none">
                    <i class="bi bi-exclamation-circle me-1"></i>
                    <span id="errorValidacionTexto"></span>
                </div>
                <div class="mb-3">
                    <label class="form-label small fw-semibold">Intervalo de verificación (minutos)</label>
                    <input type="number" id="inputIntervalo" class="form-control" value="${NotificacionesConfig.INTERVALO_VERIFICACION}" min="5" max="60">
                    <small class="text-muted">Frecuencia de revisión de pendientes</small>
                </div>
                <div class="form-check form-switch">
                    <input class="form-check-input" type="checkbox" id="inputSonido" ${NotificacionesConfig.SONIDO_HABILITADO ? 'checked' : ''}>
                    <label class="form-check-label" for="inputSonido">
                        Reproducir sonido de alerta
                    </label>
                </div>
                <hr>
                <div class="small text-muted">
                    <i class="bi bi-info-circle"></i> 
                    Método actual: <strong>${NotificacionesState.metodoNotificacion === 'api' ? 'Notificaciones nativas' : 'Notificaciones visuales'}</strong>
                    <br>
                    <i class="bi bi-clock"></i> 
                    Auto-cierre: <strong>${NotificacionesConfig.AUTO_CIERRE_NOTIFICACION / 1000} segundos</strong>
                </div>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: '<i class="bi bi-check-circle"></i> Guardar',
        cancelButtonText: 'Cancelar',
        focusConfirm: false,
        preConfirm: () => {
            // Obtener valores
            const inputAmarilla = document.getElementById('inputAlertaAmarilla');
            const inputRoja = document.getElementById('inputAlertaRoja');
            const inputIntervalo = document.getElementById('inputIntervalo');
            const inputSonido = document.getElementById('inputSonido');
            const errorDiv = document.getElementById('errorValidacion');
            const errorTexto = document.getElementById('errorValidacionTexto');
            
            if (!inputAmarilla || !inputRoja || !inputIntervalo) {
                return false;
            }
            
            const amarilla = parseInt(inputAmarilla.value);
            const roja = parseInt(inputRoja.value);
            const intervalo = parseInt(inputIntervalo.value);
            const sonido = inputSonido ? inputSonido.checked : false;
            
            // Validaciones
            if (isNaN(amarilla) || amarilla < 1 || amarilla > 24) {
                if (errorDiv && errorTexto) {
                    errorTexto.textContent = 'La alerta amarilla debe ser entre 1 y 24 horas';
                    errorDiv.classList.remove('d-none');
                }
                return false;
            }
            
            if (isNaN(roja) || roja < 1 || roja > 24) {
                if (errorDiv && errorTexto) {
                    errorTexto.textContent = 'La alerta roja debe ser entre 1 y 24 horas';
                    errorDiv.classList.remove('d-none');
                }
                return false;
            }
            
            if (amarilla >= roja) {
                if (errorDiv && errorTexto) {
                    errorTexto.textContent = 'La alerta amarilla debe ser menor que la roja';
                    errorDiv.classList.remove('d-none');
                }
                return false;
            }
            
            if (isNaN(intervalo) || intervalo < 5 || intervalo > 60) {
                if (errorDiv && errorTexto) {
                    errorTexto.textContent = 'El intervalo debe ser entre 5 y 60 minutos';
                    errorDiv.classList.remove('d-none');
                }
                return false;
            }
            
            // Ocultar error si todo está bien
            if (errorDiv) {
                errorDiv.classList.add('d-none');
            }
            
            return { amarilla, roja, intervalo, sonido };
        }
    }).then((result) => {
        if (result.isConfirmed && result.value) {
            const config = result.value;
            
            NotificacionesConfig.HORAS_ALERTA_AMARILLA = config.amarilla;
            NotificacionesConfig.HORAS_ALERTA_ROJA = config.roja;
            NotificacionesConfig.INTERVALO_VERIFICACION = config.intervalo;
            NotificacionesConfig.SONIDO_HABILITADO = config.sonido;
            
            guardarPreferenciasUsuario();
            
            // Reiniciar monitoreo con nueva configuración
            detenerMonitoreo();
            iniciarMonitoreo();
            iniciarLimpiezaAutomaticaCache();
            
            // Esperar un poco antes de mostrar el siguiente modal
            setTimeout(() => {
                CustomAlert.fire({
                    icon: 'success',
                    title: 'Configuración guardada',
                    text: 'Los cambios se aplicaron correctamente',
                    timer: 2000,
                    showConfirmButton: false
                });
            }, 150);
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPORTAR FUNCIONES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Función para actualizar el panel cuando se abre el offcanvas
 * Esta función debe llamarse desde el evento show.bs.offcanvas
 */
function actualizarPanelAlAbrir() {
    console.log('📋 Actualizando panel de alertas...');
    
    const panelContenido = document.getElementById('panelAlertasContenido');
    
    // Si hay datos en caché, usarlos inmediatamente
    const pendientesCache = obtenerDeCache('pendientes');
    
    if (pendientesCache && pendientesCache.length >= 0) {
        // Usar datos en caché para mostrar alertas rápidamente
        const alertas = analizarRegistrosPendientes(pendientesCache);
        actualizarEstadisticas(alertas);
        actualizarIndicadoresVisuales();
        actualizarPanelAlertas(alertas);
        console.log('✅ Panel actualizado con datos en caché');
    } else if (NotificacionesState.registrosPendientes && NotificacionesState.registrosPendientes.length >= 0) {
        // Usar datos del estado si no hay caché
        const alertas = analizarRegistrosPendientes(NotificacionesState.registrosPendientes);
        actualizarEstadisticas(alertas);
        actualizarIndicadoresVisuales();
        actualizarPanelAlertas(alertas);
        console.log('✅ Panel actualizado con datos del estado');
    } else {
        // No hay datos, mostrar mensaje y cargar
        if (panelContenido) {
            panelContenido.innerHTML = `
                <div class="text-center py-4">
                    <div class="spinner-border text-primary" role="status">
                        <span class="visually-hidden">Cargando...</span>
                    </div>
                    <p class="text-muted small mt-2">Verificando registros pendientes...</p>
                </div>
            `;
        }
        // Cargar datos frescos
        verificarRegistrosPendientes();
    }
}

/**
 * Función de prueba para verificar que las notificaciones toast funcionan
 * Llamar desde consola: probarNotificacionToast()
 */
function probarNotificacionToast(tipo = 'info') {
    const tipos = {
        'info': { titulo: '📱 Prueba Info', mensaje: 'Esta es una notificación de prueba tipo INFO' },
        'warning': { titulo: '⚠️ Prueba Advertencia', mensaje: 'Esta es una notificación de prueba tipo WARNING' },
        'danger': { titulo: '🚨 Prueba Crítica', mensaje: 'Esta es una notificación de prueba tipo DANGER' },
        'success': { titulo: '✅ Prueba Éxito', mensaje: 'Esta es una notificación de prueba tipo SUCCESS' }
    };
    
    const config = tipos[tipo] || tipos.info;
    
    console.log(`🧪 Probando notificación toast tipo: ${tipo}`);
    console.log(`   - Método actual: ${NotificacionesState.metodoNotificacion}`);
    console.log(`   - Soporte notificaciones: ${NotificacionesState.soporteNotificaciones}`);
    console.log(`   - Permisos: ${NotificacionesState.permisosNotificacion}`);
    
    // Forzar notificación visual para la prueba
    enviarNotificacionVisual(config.titulo, config.mensaje, tipo);
    
    return `Toast ${tipo} enviado. ¿Lo ves en la esquina superior derecha?`;
}

/**
 * Función para probar todas las notificaciones
 */
function probarTodasLasNotificaciones() {
    console.log('🧪 Probando todos los tipos de notificaciones toast...');
    
    let delay = 0;
    ['info', 'warning', 'danger', 'success'].forEach(tipo => {
        setTimeout(() => probarNotificacionToast(tipo), delay);
        delay += 1500;
    });
    
    return 'Enviando 4 notificaciones de prueba con 1.5s de intervalo...';
}

/**
 * Diagnóstico del sistema de notificaciones
 */
function diagnosticarNotificaciones() {
    console.log('═══════════════════════════════════════════════════════════');
    console.log('🔍 DIAGNÓSTICO DEL SISTEMA DE NOTIFICACIONES');
    console.log('═══════════════════════════════════════════════════════════');
    console.log(`📱 Soporte notificaciones nativas: ${NotificacionesState.soporteNotificaciones}`);
    console.log(`🔔 Permisos: ${NotificacionesState.permisosNotificacion}`);
    console.log(`📤 Método de notificación: ${NotificacionesState.metodoNotificacion}`);
    console.log(`🔊 Soporte audio: ${NotificacionesState.soporteAudio}`);
    console.log(`🔊 Sonido habilitado: ${NotificacionesConfig.SONIDO_HABILITADO}`);
    console.log(`⏰ Intervalo verificación: ${NotificacionesConfig.INTERVALO_VERIFICACION} minutos`);
    console.log(`⚠️ Umbral alerta amarilla: ${NotificacionesConfig.HORAS_ALERTA_AMARILLA} horas`);
    console.log(`🚨 Umbral alerta roja: ${NotificacionesConfig.HORAS_ALERTA_ROJA} horas`);
    console.log(`📋 Registros pendientes en caché: ${NotificacionesState.registrosPendientes.length}`);
    console.log(`📬 Notificaciones enviadas: ${NotificacionesState.notificacionesEnviadas.size}`);
    console.log(`🕐 Última verificación: ${NotificacionesState.ultimaVerificacion || 'Nunca'}`);
    console.log('═══════════════════════════════════════════════════════════');
    
    // Analizar registros actuales
    if (NotificacionesState.registrosPendientes.length > 0) {
        console.log('\n📊 Análisis de registros pendientes:');
        NotificacionesState.registrosPendientes.forEach((reg, index) => {
            const horas = calcularHorasTranscurridas(reg.hora_entrada);
            let estado = '🟢 Normal';
            if (horas >= NotificacionesConfig.HORAS_ALERTA_ROJA) estado = '🔴 CRÍTICO';
            else if (horas >= NotificacionesConfig.HORAS_ALERTA_AMARILLA) estado = '🟡 Advertencia';
            
            console.log(`   ${index + 1}. ${reg.nombre_empleado} - ${horas.toFixed(1)}h - ${estado}`);
        });
    } else {
        console.log('\n📭 No hay registros pendientes en caché');
    }
    
    return 'Diagnóstico completo impreso en consola';
}

window.inicializarSistemaNotificaciones = inicializarSistemaNotificaciones;
window.verificarRegistrosPendientes = verificarRegistrosPendientes;
window.abrirModalSalidaDesdeAlerta = abrirModalSalidaDesdeAlerta;
window.detenerMonitoreo = detenerMonitoreo;
window.iniciarMonitoreo = iniciarMonitoreo;
window.limpiarCacheCompleto = limpiarCacheCompleto;
window.fetchConTimeout = fetchConTimeout;
window.actualizarPanelAlAbrir = actualizarPanelAlAbrir;
window.actualizarPanelAlertas = actualizarPanelAlertas;

// Funciones de prueba y diagnóstico
window.probarNotificacionToast = probarNotificacionToast;
window.probarTodasLasNotificaciones = probarTodasLasNotificaciones;
window.diagnosticarNotificaciones = diagnosticarNotificaciones;
window.enviarNotificacionVisual = enviarNotificacionVisual;
window.actualizarIndicadoresVisuales = actualizarIndicadoresVisuales;