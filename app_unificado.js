/**
 * Sistema de Asistencia Unificado - VERSIÓN FINAL MEJORADA
 * 
 * Mejoras implementadas:
 * 1. Timeout de 10 segundos en todas las peticiones fetch
 * 2. Manejo robusto de errores de red
 * 3. Helper centralizado para peticiones con timeout
 */

'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ═══════════════════════════════════════════════════════════════════════════

const CONFIG = {
    API: {
        PROCESAR_ENTRADA: 'procesar_asistencia.php',
        REGISTRAR_SALIDA: 'registrar_salida.php',
        OBTENER_PENDIENTES: 'obtener_pendientes.php',
        ASISTENCIAS: 'obtener_asistencias.php',
        ESTADISTICAS: 'obtener_estadisticas.php'
    },
    BADGE_CLASSES: {
        'diurna': 'badge-diurna',
        'nocturna': 'badge-nocturna', 
        'vespertina': 'badge-vespertina',
        '24x24': 'badge-24x24'
    },
    // ⭐ NUEVO: Configuración de timeouts
    TIMEOUTS: {
        DEFAULT: 10000,      // 10 segundos para peticiones normales
        UPLOAD: 30000,       // 30 segundos para subida de fotos
        STATS: 5000          // 5 segundos para estadísticas
    }
};

// Estado de la aplicación
const AppState = {
    dataTable: null,
    vistaActual: 'tabla',
    pendientesCache: [],
    registroSeleccionado: null,
    // Estado unificado de paginación (compartido entre vistas)
    paginacion: {
        paginaActual: 1,
        registrosPorPagina: 10
    },
    // Datos actuales de cards para paginación
    cardsData: {
        registros: [],
        totalRegistros: 0,
        totalPaginas: 0
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// HELPER: FETCH CON TIMEOUT
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ejecuta una petición fetch con timeout configurable
 * @param {string} url - URL de la petición
 * @param {Object} options - Opciones de fetch
 * @param {number} timeout - Timeout en milisegundos (default: 10000)
 * @returns {Promise<Response>}
 * @throws {Error} Si excede el timeout o hay error de red
 */
async function fetchWithTimeout(url, options = {}, timeout = CONFIG.TIMEOUTS.DEFAULT) {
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
            throw new Error(`Tiempo de espera agotado (${timeout/1000}s). Verifica tu conexión.`);
        }
        
        throw error;
    }
}

/**
 * Wrapper para peticiones JSON con timeout
 * @param {string} url - URL de la petición
 * @param {Object} options - Opciones de fetch
 * @param {number} timeout - Timeout en milisegundos
 * @returns {Promise<Object>} - Datos JSON parseados
 */
async function fetchJSON(url, options = {}, timeout = CONFIG.TIMEOUTS.DEFAULT) {
    const response = await fetchWithTimeout(url, options, timeout);
    return response.json();
}

// ═══════════════════════════════════════════════════════════════════════════
// INICIALIZACIÓN
// ═══════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', function() {
    // Fecha actual en header
    actualizarFechaHeader();
    
    // Inicializar DataTable
    initializeDataTable();
    
    // Cargar estadísticas
    cargarEstadisticas();
    
    // Inicializar filtros
    initializeFilters();
    
    // Inicializar modales
    initializeModalEntrada();
    initializeModalSalida();
    
    // Búsqueda global
    initializeSearch();
    
    // Inicializar click en card de pendientes
    initializeCardPendientes();
    
    // Inicializar selector de entradas por página
    initializeSelectorEntradas();
    
    // Tooltips
    document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el));
});

function actualizarFechaHeader() {
    const fechaEl = document.getElementById('fechaActual');
    if (fechaEl) {
        const ahora = new Date();
        const opciones = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
        fechaEl.textContent = ahora.toLocaleDateString('es-MX', opciones);
    }
}

function initializeCardPendientes() {
    const cardPendientes = document.getElementById('cardPendientes');
    if (cardPendientes) {
        cardPendientes.addEventListener('click', function() {
            const modalSalida = document.getElementById('modalSalida');
            if (modalSalida) {
                const modal = new bootstrap.Modal(modalSalida);
                modal.show();
            }
        });
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// SELECTOR DE ENTRADAS POR PÁGINA (UNIFICADO)
// ═══════════════════════════════════════════════════════════════════════════

function initializeSelectorEntradas() {
    const selector = document.getElementById('registrosPorPagina');
    if (!selector) return;
    
    selector.addEventListener('change', function() {
        const nuevoValor = parseInt(this.value);
        if (!isNaN(nuevoValor) && nuevoValor > 0) {
            AppState.paginacion.registrosPorPagina = nuevoValor;
            AppState.paginacion.paginaActual = 1; // Reset a página 1
            
            // Actualizar según vista activa
            if (AppState.vistaActual === 'tabla') {
                if (AppState.dataTable) {
                    AppState.dataTable.page.len(nuevoValor).draw();
                }
            } else {
                cargarCards();
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// MODAL ENTRADA
// ═══════════════════════════════════════════════════════════════════════════

function initializeModalEntrada() {
    const modal = document.getElementById('modalEntrada');
    if (!modal) return;
    
    const form = document.getElementById('formEntrada');
    const btnFoto = document.getElementById('btnTomarFotoEntrada');
    const inputFoto = document.getElementById('fotografiaEntrada');
    const nombreInput = document.getElementById('nombre_empleado_entrada');
    const centro_trabajoInput = document.getElementById('centro_trabajo_entrada');
    const avisoFoto = document.getElementById('avisoFotoEntrada');
    
    modal.addEventListener('show.bs.modal', () => {
        syncGPSToModal('entrada');
        cargarCentrosTrabajo();
    });
    
    modal.addEventListener('hidden.bs.modal', () => {
        form.reset();
        form.classList.remove('was-validated');
        limpiarFotoEntrada();
        btnFoto.disabled = true;
        btnFoto.classList.remove('btn-success');
        btnFoto.classList.add('btn-outline-success');
        if (avisoFoto) avisoFoto.style.display = 'block';
    });
    
    function validarCamposEntrada() {
        const nombreOk = nombreInput.value.trim().length >= 15;
        const centro_trabajoOk = centro_trabajoInput.value.trim().length >= 3;
        
        if (nombreOk && centro_trabajoOk) {
            btnFoto.disabled = false;
            btnFoto.classList.remove('btn-outline-success');
            btnFoto.classList.add('btn-success');
            if (avisoFoto) avisoFoto.style.display = 'none';
        } else {
            btnFoto.disabled = true;
            btnFoto.classList.remove('btn-success');
            btnFoto.classList.add('btn-outline-success');
            if (avisoFoto) avisoFoto.style.display = 'block';
        }
    }
    
    nombreInput.addEventListener('input', validarCamposEntrada);
    centro_trabajoInput.addEventListener('input', validarCamposEntrada);
    
    btnFoto.addEventListener('click', () => {
        inputFoto.value = '';
        inputFoto.click();
    });
    
    inputFoto.addEventListener('change', function() {
        if (this.files[0]) {
            procesarFotoConMarcaAguaComprimida(
                this.files[0], 
                'ENTRADA', 
                'fotoEntradaConMarcaAgua', 
                'imagePreviewEntrada', 
                'previewContainerEntrada',
                nombreInput.value.trim()
            );
        }
    });
    
    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            CustomAlert.fire('Error', 'Complete todos los campos requeridos', 'warning');
            return;
        }
        
        const fotoBase64 = document.getElementById('fotoEntradaConMarcaAgua').value;
        if (!fotoBase64) {
            CustomAlert.fire('Error', 'Debe tomar la fotografía de entrada', 'warning');
            return;
        }
        
        if (!window.latitudActual || !window.longitudActual) {
            CustomAlert.fire('Error', 'Esperando ubicación GPS...', 'warning');
            return;
        }
        
        document.getElementById('ubicacion_entrada_lat').value = window.latitudActual;
        document.getElementById('ubicacion_entrada_lng').value = window.longitudActual;
        
        const formData = new FormData(form);
        
        CustomAlert.fire({ 
            title: 'Registrando entrada...', 
            allowOutsideClick: false, 
            didOpen: () => Swal.showLoading() 
        });
        
        try {
            // ⭐ MEJORADO: Fetch con timeout de 30s para uploads
            const data = await fetchJSON(
                CONFIG.API.PROCESAR_ENTRADA, 
                { method: 'POST', body: formData },
                CONFIG.TIMEOUTS.UPLOAD
            );
            
            if (data.success) {
                CustomAlert.fire({
                    icon: 'success',
                    title: '¡Entrada registrada!',
                    html: `<strong>${data.data?.empleado || ''}</strong><br><small>Clave: ${data.clave}</small>`,
                    timer: 2000,
                    showConfirmButton: false
                });
                bootstrap.Modal.getInstance(modal).hide();
                actualizarDatos();
            } else {
                CustomAlert.fire('Error', data.message || 'No se pudo registrar', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            CustomAlert.fire('Error', error.message || 'Error de conexión', 'error');
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// MODAL SALIDA
// ═══════════════════════════════════════════════════════════════════════════

function initializeModalSalida() {
    const modal = document.getElementById('modalSalida');
    if (!modal) return;
    
    const form = document.getElementById('formSalida');
    const btnFoto = document.getElementById('btnTomarFotoSalida');
    const inputFoto = document.getElementById('fotografiaSalida');
    
    modal.addEventListener('show.bs.modal', () => {
        syncGPSToModal('salida');
        cargarPendientes();
    });
    
    modal.addEventListener('hidden.bs.modal', () => {
        form.reset();
        form.classList.remove('was-validated');
        limpiarFotoSalida();
        volverAListaPendientes();
    });
    
    btnFoto.addEventListener('click', () => {
        inputFoto.value = '';
        inputFoto.click();
    });
    
    inputFoto.addEventListener('change', function() {
        if (this.files[0] && AppState.registroSeleccionado) {
            procesarFotoConMarcaAguaComprimida(
                this.files[0], 
                'SALIDA', 
                'fotoSalidaConMarcaAgua', 
                'imagePreviewSalida', 
                'previewContainerSalida',
                AppState.registroSeleccionado.nombre_empleado
            );
        }
    });
    
    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            CustomAlert.fire('Error', 'Complete todos los campos requeridos', 'warning');
            return;
        }
        
        const fotoBase64 = document.getElementById('fotoSalidaConMarcaAgua').value;
        if (!fotoBase64) {
            CustomAlert.fire('Error', 'Debe tomar la fotografía de salida', 'warning');
            return;
        }
        
        if (!window.latitudActual || !window.longitudActual) {
            CustomAlert.fire('Error', 'Esperando ubicación GPS...', 'warning');
            return;
        }
        
        document.getElementById('ubicacion_salida_lat').value = window.latitudActual;
        document.getElementById('ubicacion_salida_lng').value = window.longitudActual;
        
        const formData = new FormData(form);
        
        CustomAlert.fire({ 
            title: 'Registrando salida...', 
            allowOutsideClick: false, 
            didOpen: () => Swal.showLoading() 
        });
        
        try {
            // ⭐ MEJORADO: Fetch con timeout de 30s para uploads
            const data = await fetchJSON(
                CONFIG.API.REGISTRAR_SALIDA, 
                { method: 'POST', body: formData },
                CONFIG.TIMEOUTS.UPLOAD
            );
            
            if (data.success) {
                CustomAlert.fire({
                    icon: 'success',
                    title: '¡Salida registrada!',
                    html: `<strong>${AppState.registroSeleccionado?.nombre_empleado || ''}</strong><br><small>Duración: ${data.data?.duracion || 'N/A'}</small>`,
                    timer: 2000,
                    showConfirmButton: false
                });
                bootstrap.Modal.getInstance(modal).hide();
                actualizarDatos();
            } else {
                CustomAlert.fire('Error', data.message || 'No se pudo registrar', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            CustomAlert.fire('Error', error.message || 'Error de conexión', 'error');
        }
    });
}

async function cargarPendientes() {
    const loader = document.getElementById('loaderPendientes');
    const sinPendientes = document.getElementById('sinPendientes');
    const contenedor = document.getElementById('contenedorPendientes');
    
    // Mostrar loader, ocultar otros
    if (loader) loader.classList.remove('d-none');
    if (sinPendientes) sinPendientes.classList.add('d-none');
    if (contenedor) contenedor.classList.add('d-none');
    
    try {
        // Fetch con timeout de 10s
        const data = await fetchJSON(CONFIG.API.OBTENER_PENDIENTES);
        
        // Ocultar loader
        if (loader) loader.classList.add('d-none');
        
        if (data && data.success && data.registros && data.registros.length > 0) {
            AppState.pendientesCache = data.registros;
            renderizarPendientes(data.registros, data.resumen);
            if (contenedor) contenedor.classList.remove('d-none');
        } else {
            AppState.pendientesCache = [];
            if (sinPendientes) {
                sinPendientes.innerHTML = '<i class="bi bi-info-circle me-1"></i>No hay registros pendientes de salida';
                sinPendientes.className = 'alert alert-info text-center';
                sinPendientes.classList.remove('d-none');
            }
        }
    } catch (error) {
        console.error('Error cargando pendientes:', error);
        
        // IMPORTANTE: Siempre ocultar loader en caso de error
        if (loader) loader.classList.add('d-none');
        
        // Mostrar mensaje de error
        if (sinPendientes) {
            sinPendientes.innerHTML = `<i class="bi bi-exclamation-circle me-1"></i>${error.message || 'Error al cargar pendientes'}`;
            sinPendientes.className = 'alert alert-danger text-center';
            sinPendientes.classList.remove('d-none');
        }
        
        // Limpiar cache en caso de error
        AppState.pendientesCache = [];
    }
}

function renderizarPendientes(registros, resumen) {
    const contenedor = document.getElementById('contenedorPendientes');
    
    let html = `
        <div class="d-flex justify-content-between mb-2 small">
            <span class="text-warning"><i class="bi bi-clock-history me-1"></i>${resumen?.pendientes || 0} pendiente(s)</span>
            <span class="text-success"><i class="bi bi-check-circle me-1"></i>${resumen?.completados || 0} completado(s)</span>
        </div>
        <div class="list-group list-group-flush">
    `;
    
    registros.forEach(reg => {
        html += `
            <div class="list-group-item list-group-item-action card-pendiente p-2" 
                 onclick="seleccionarEmpleado('${reg.clave}')" 
                 data-clave="${reg.clave}">
                <div class="d-flex justify-content-between align-items-start">
                    <div class="flex-grow-1 overflow-hidden">
                        <strong class="d-block small text-truncate">${reg.nombre_empleado}</strong>
                        <small class="text-muted">${reg.centro_trabajo || '-'} • ${reg.jornada}</small>
                    </div>
                    <div class="text-end flex-shrink-0 ms-2">
                        <span class="badge bg-success small">${reg.hora_entrada}</span>
                        <br><small class="text-warning fw-medium">${reg.tiempo_transcurrido}</small>
                    </div>
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    contenedor.innerHTML = html;
}

function seleccionarEmpleado(clave) {
    const registro = AppState.pendientesCache.find(r => r.clave === clave);
    if (!registro) return;
    
    AppState.registroSeleccionado = registro;
    
    document.getElementById('registro_clave').value = clave;
    document.getElementById('nombreEmpleadoSalida').textContent = registro.nombre_empleado;
    document.getElementById('centro_trabajoSalida').textContent = registro.centro_trabajo || '-';
    document.getElementById('horaEntradaSalida').textContent = registro.hora_entrada;
    
    // Mostrar foto de entrada como referencia
    const referenciaContainer = document.getElementById('referenciaFotoEntrada');
    const fotoReferencia = document.getElementById('fotoEntradaReferencia');
    
    if (registro.foto_entrada) {
        fotoReferencia.src = registro.foto_entrada;
        referenciaContainer.classList.remove('d-none');
    } else {
        referenciaContainer.classList.add('d-none');
    }
    
    document.querySelectorAll('.card-pendiente').forEach(c => c.classList.remove('selected'));
    const cardSeleccionada = document.querySelector(`[data-clave="${clave}"]`);
    if (cardSeleccionada) cardSeleccionada.classList.add('selected');
    
    document.getElementById('listaPendientes').classList.add('d-none');
    document.getElementById('formSalida').classList.remove('d-none');
    
    limpiarFotoSalida();
}

/**
 * Volver a la lista de pendientes desde el formulario de salida
 */
function volverAListaPendientes() {
    // Limpiar selección actual
    AppState.registroSeleccionado = null;
    
    // Ocultar formulario de salida
    const formSalida = document.getElementById('formSalida');
    if (formSalida) {
        formSalida.classList.add('d-none');
        formSalida.reset();
        formSalida.classList.remove('was-validated');
    }
    
    // Mostrar lista de pendientes
    const listaPendientes = document.getElementById('listaPendientes');
    if (listaPendientes) {
        listaPendientes.classList.remove('d-none');
    }
    
    // Quitar selección visual de las cards
    document.querySelectorAll('.card-pendiente').forEach(c => c.classList.remove('selected'));
    
    // Limpiar campos del formulario
    const claveInput = document.getElementById('registro_clave');
    if (claveInput) claveInput.value = '';
    
    // Ocultar referencia de foto de entrada
    const referenciaContainer = document.getElementById('referenciaFotoEntrada');
    if (referenciaContainer) referenciaContainer.classList.add('d-none');
    
    // Limpiar foto de salida
    limpiarFotoSalida();
}

/**
 * Ampliar foto desde el formulario de salida
 */
function ampliarFotoFormulario(src, tipo) {
    document.getElementById('imagenAmpliar').src = src;
    document.getElementById('tipoFotoAmpliar').textContent = tipo;
    
    const modal = new bootstrap.Modal(document.getElementById('ampliarFotoModal'));
    modal.show();
}

// ═══════════════════════════════════════════════════════════════════════════
// MARCA DE AGUA
// ═══════════════════════════════════════════════════════════════════════════

function procesarFotoConMarcaAguaComprimida(file, tipo, hiddenInputId, previewImgId, previewContainerId, nombreEmpleado) {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
    
    if (!allowedTypes.includes(file.type)) {
        CustomAlert.fire('Error', 'Solo se permiten imágenes JPG, PNG o GIF', 'error');
        return;
    }
    
    if (file.size > 5 * 1024 * 1024) {
        CustomAlert.fire('Error', 'La imagen no debe superar 5MB', 'error');
        return;
    }
    
    CustomAlert.fire({
        title: 'Procesando imagen...',
        html: '<div class="spinner-border text-primary"></div><br><small class="text-muted mt-2">Agregando marca de agua...</small>',
        allowOutsideClick: false,
        showConfirmButton: false
    });
    
    const reader = new FileReader();
    reader.onerror = () => CustomAlert.fire('Error', 'No se pudo leer la imagen', 'error');
    
    reader.onload = function(e) {
        agregarMarcaDeAgua(e.target.result, tipo, nombreEmpleado, function(dataURL) {
            if (!dataURL) {
                CustomAlert.fire('Error', 'No se pudo procesar la imagen', 'error');
                return;
            }
            
            document.getElementById(hiddenInputId).value = dataURL;
            document.getElementById(previewImgId).src = dataURL;
            document.getElementById(previewContainerId).classList.remove('d-none');
            
            CustomAlert.fire({
                icon: 'success',
                title: 'Foto procesada',
                html: `<small>Marca de agua: <strong class="${tipo === 'ENTRADA' ? 'text-success' : 'text-danger'}">${tipo}</strong></small>`,
                timer: 1500,
                showConfirmButton: false
            });
        });
    };
    
    reader.readAsDataURL(file);
}

/**
 * Comprime un canvas redimensionando si es necesario
 * @param {HTMLCanvasElement} canvas - Canvas con la imagen procesada
 * @param {Function} callback - Callback con el dataURL resultante
 */
function comprimirCanvas(canvas, callback) {
    const MAX_WIDTH = 1200;
    const QUALITY = 0.80;
    
    try {
        let width = canvas.width;
        let height = canvas.height;
        
        // Solo redimensionar si excede el máximo
        if (width > MAX_WIDTH) {
            const ratio = MAX_WIDTH / width;
            width = MAX_WIDTH;
            height = Math.round(height * ratio);
            
            // Crear canvas temporal para redimensionar
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = width;
            tempCanvas.height = height;
            
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.imageSmoothingEnabled = true;
            tempCtx.imageSmoothingQuality = 'high';
            tempCtx.drawImage(canvas, 0, 0, width, height);
            
            callback(tempCanvas.toDataURL('image/jpeg', QUALITY));
        } else {
            // No necesita redimensionar, solo comprimir
            callback(canvas.toDataURL('image/jpeg', QUALITY));
        }
    } catch (error) {
        console.error('Error al comprimir canvas:', error);
        // Fallback sin compresión
        callback(canvas.toDataURL('image/jpeg', 0.85));
    }
}

function agregarMarcaDeAgua(imagenBase64, tipo, nombreEmpleado, callback) {
    const canvas = document.getElementById('canvas');
    if (!canvas) { 
        callback(null); 
        return; 
    }
    
    const ctx = canvas.getContext('2d');
    if (!ctx) { 
        callback(null); 
        return; 
    }
    
    const img = new Image();
    img.onerror = () => callback(null);
    
    img.onload = function() {
        try {
            canvas.width = img.width;
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);
            
            const dimensionRef = Math.min(img.width, img.height);
            const factorEscala = dimensionRef / 800;
            const fontSize = Math.max(14, Math.round(16 * factorEscala));
            const lineHeight = Math.round(fontSize * 1.4);
            const padding = Math.round(10 * factorEscala);
            const backgroundHeight = lineHeight * 8 + padding * 2;
            
            const ahora = new Date();
            const fecha = ahora.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const hora = ahora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            
            const latitud = window.latitudActual || 'N/A';
            const longitud = window.longitudActual || 'N/A';
            const coordenadas = (latitud !== 'N/A' && longitud !== 'N/A') 
                ? `${parseFloat(latitud).toFixed(6)}, ${parseFloat(longitud).toFixed(6)}` 
                : 'GPS no disponible';
            
            const tipoColor = tipo === 'ENTRADA' ? '#00ff00' : '#ff6666';
            
            ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
            ctx.fillRect(0, canvas.height - backgroundHeight, canvas.width, backgroundHeight);
            
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            let yPos = canvas.height - backgroundHeight + padding;
            
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${fontSize + 2}px Arial, sans-serif`;
            ctx.fillText(`Empleado: ${nombreEmpleado}`, padding, yPos);
            yPos += lineHeight;
            
            ctx.fillStyle = tipoColor;
            ctx.font = `bold ${fontSize + 4}px Arial, sans-serif`;
            ctx.fillText(`TIPO: ${tipo}`, padding, yPos);
            yPos += lineHeight;
            
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${fontSize}px Arial, sans-serif`;
            
            ctx.fillText(`Fecha: ${fecha}`, padding, yPos);
            yPos += lineHeight;
            
            ctx.fillText(`Hora: ${hora}`, padding, yPos);
            yPos += lineHeight;
            
            ctx.font = `${fontSize}px monospace`;
            ctx.fillText(`GPS: ${coordenadas}`, padding, yPos);
            yPos += lineHeight;
            
            ctx.fillText(`Usuario: ${window.nombreUsuarioActual || 'N/A'}`, padding, yPos);
            
            // Comprimir canvas aplicando redimensionamiento si es necesario
            comprimirCanvas(canvas, function(dataURL) {
                callback(dataURL);
            });
        } catch (error) {
            callback(null);
        }
    };
    
    img.src = imagenBase64;
}

function limpiarFotoEntrada() {
    const hidden = document.getElementById('fotoEntradaConMarcaAgua');
    const preview = document.getElementById('imagePreviewEntrada');
    const container = document.getElementById('previewContainerEntrada');
    const input = document.getElementById('fotografiaEntrada');
    
    if (hidden) hidden.value = '';
    if (preview) preview.src = '';
    if (container) container.classList.add('d-none');
    if (input) input.value = '';
}

function limpiarFotoSalida() {
    const hidden = document.getElementById('fotoSalidaConMarcaAgua');
    const preview = document.getElementById('imagePreviewSalida');
    const container = document.getElementById('previewContainerSalida');
    const input = document.getElementById('fotografiaSalida');
    
    if (hidden) hidden.value = '';
    if (preview) preview.src = '';
    if (container) container.classList.add('d-none');
    if (input) input.value = '';
}

function syncGPSToModal(tipo) {
    const bannerId = tipo === 'entrada' ? 'gpsStatusBannerEntrada' : 'gpsStatusBannerSalida';
    const banner = document.getElementById(bannerId);
    
    if (banner) {
        if (window.latitudActual && window.longitudActual) {
            banner.style.display = 'none';
        } else {
            banner.style.display = 'block';
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// DATATABLE - SIN BUSCADOR NI SELECTOR (Controlados externamente)
// ═══════════════════════════════════════════════════════════════════════════

function initializeDataTable() {
    AppState.dataTable = $('#asistenciaTable').DataTable({
        processing: true,
        serverSide: true,
        ajax: {
            url: CONFIG.API.ASISTENCIAS,
            type: 'POST',
            data: function(d) {
                d.filtro_jornada = $('#filtroJornada').val() || '';
                d.filtro_estado = $('#filtroEstado').val() || '';
                d.filtro_fecha_inicio = $('#filtroFechaInicio').val() || '';
                d.filtro_fecha_fin = $('#filtroFechaFin').val() || '';
            },
            // ⭐ MEJORADO: Timeout de 10 segundos para DataTables
            timeout: CONFIG.TIMEOUTS.DEFAULT,
            error: function(xhr, error, thrown) {
                console.error('Error DataTables:', error);
                if (error === 'timeout') {
                    CustomAlert.fire('Error', 'Tiempo de espera agotado al cargar datos', 'warning');
                }
            }
        },
        columns: [
            { 
                data: 'numero_fila', 
                render: d => `<span class="badge bg-light text-dark border">#${d}</span>` 
            },
            { 
                data: 'clave', 
                render: d => d && d !== '-' ? `<code class="small">${d}</code>` : '-' 
            },
            { 
                data: 'nombre_empleado', 
                render: d => `<span class="fw-medium">${d}</span>` 
            },
            { 
                data: 'centro_trabajo', 
                render: d => d || '<span class="text-muted">-</span>' 
            },
            { 
                data: 'jornada', 
                render: d => `<span class="badge ${CONFIG.BADGE_CLASSES[d] || 'bg-secondary'}">${d}</span>` 
            },
            { 
                data: 'estado', 
                render: d => `<span class="badge ${d === 'completado' ? 'badge-completado' : 'badge-pendiente'}">${d}</span>` 
            },
            { 
                data: 'entrada_hora', 
                render: d => d ? `<span class="text-success fw-medium">${d}</span>` : '-' 
            },
            { 
                data: 'salida_hora', 
                render: d => d ? `<span class="text-danger fw-medium">${d}</span>` : '<span class="text-muted">---</span>' 
            },
            { 
                data: null, 
                orderable: false,
                render: function(data, type, row) {
                    let html = '';
                    if (row.foto_entrada) {
                        html += `<button class="btn btn-link btn-sm p-0 text-success me-1" onclick="verFoto('${row.foto_entrada}', '${row.nombre_empleado}', 'Entrada')" data-bs-toggle="modal" data-bs-target="#zoomModal" title="Ver entrada"><i class="bi bi-image"></i></button>`;
                    }
                    if (row.foto_salida) {
                        html += `<button class="btn btn-link btn-sm p-0 text-danger" onclick="verFoto('${row.foto_salida}', '${row.nombre_empleado}', 'Salida')" data-bs-toggle="modal" data-bs-target="#zoomModal" title="Ver salida"><i class="bi bi-image-fill"></i></button>`;
                    }
                    return html || '<span class="text-muted">-</span>';
                }
            },
            { 
                data: null, 
                orderable: false,
                render: function(data, type, row) {
                    let html = '';
                    if (row.ubicacion_entrada) {
                        html += `<a href="https://www.google.com/maps/search/${row.ubicacion_entrada}" target="_blank" class="text-success me-1" title="Ubicación entrada"><i class="bi bi-geo-alt-fill"></i></a>`;
                    }
                    if (row.ubicacion_salida) {
                        html += `<a href="https://www.google.com/maps/search/${row.ubicacion_salida}" target="_blank" class="text-danger" title="Ubicación salida"><i class="bi bi-geo-alt-fill"></i></a>`;
                    }
                    return html || '<span class="text-muted">-</span>';
                }
            }
        ],
        order: [[0, 'desc']],
        pageLength: AppState.paginacion.registrosPorPagina,
        language: { url: '//cdn.datatables.net/plug-ins/1.13.7/i18n/es-MX.json' },
        responsive: true,
        scrollY: '40vh',
        scrollCollapse: true,
        // ⭐ DOM SIN BUSCADOR NI SELECTOR (controlados externamente)
        dom: '<"row"<"col-12"tr>><"row mt-2"<"col-sm-6"i><"col-sm-6"p>>',
        drawCallback: function() {
            cargarEstadisticas();
        }
    });
    
    window.dataTable = AppState.dataTable;
}

// ═══════════════════════════════════════════════════════════════════════════
// BÚSQUEDA (del input principal de arriba)
// ═══════════════════════════════════════════════════════════════════════════

function initializeSearch() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;
    
    let searchTimeout;
    searchInput.addEventListener('input', function() {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            if (AppState.vistaActual === 'tabla' && AppState.dataTable) {
                AppState.dataTable.search(this.value).draw();
            } else if (AppState.vistaActual === 'cards') {
                // Para cards, filtrar en cliente
                filtrarCardsLocalmente(this.value);
            }
        }, 300);
    });
}

function filtrarCardsLocalmente(busqueda) {
    const cards = document.querySelectorAll('#cardsContainer .card-registro');
    const termino = busqueda.toLowerCase().trim();
    
    if (!termino) {
        cards.forEach(card => card.style.display = '');
        return;
    }
    
    cards.forEach(card => {
        const texto = card.textContent.toLowerCase();
        card.style.display = texto.includes(termino) ? '' : 'none';
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// ESTADÍSTICAS
// ═══════════════════════════════════════════════════════════════════════════

async function cargarEstadisticas() {
    try {
        // ⭐ MEJORADO: Fetch con timeout de 5s para estadísticas
        const data = await fetchJSON(
            CONFIG.API.ESTADISTICAS, 
            {}, 
            CONFIG.TIMEOUTS.STATS
        );
        
        if (data.success && data.estadisticas) {
            const stats = data.estadisticas;
            
            const registrosHoy = document.getElementById('registrosHoy');
            const pendientesHoy = document.getElementById('pendientesHoy');
            const completadosHoy = document.getElementById('completadosHoy');
            
            if (registrosHoy) registrosHoy.textContent = stats.hoy || 0;
            if (pendientesHoy) pendientesHoy.textContent = stats.hoy_detalle?.pendientes || 0;
            if (completadosHoy) completadosHoy.textContent = stats.hoy_detalle?.completados || 0;
        }
    } catch (error) {
        console.error('Error cargando estadísticas:', error);
        // No mostrar alerta para estadísticas - fallo silencioso
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// FILTROS
// ═══════════════════════════════════════════════════════════════════════════

function initializeFilters() {
    const btnFiltrar = document.getElementById('btnFiltrar');
    const btnLimpiar = document.getElementById('btnLimpiar');
    
    if (btnFiltrar) {
        btnFiltrar.addEventListener('click', () => {
            AppState.paginacion.paginaActual = 1;
            
            if (AppState.dataTable) {
                AppState.dataTable.ajax.reload();
            }
            if (AppState.vistaActual === 'cards') {
                cargarCards();
            }
        });
    }
    
    if (btnLimpiar) {
        btnLimpiar.addEventListener('click', () => {
            document.getElementById('filtroJornada').value = '';
            document.getElementById('filtroEstado').value = '';
            document.getElementById('filtroFechaInicio').value = '';
            document.getElementById('filtroFechaFin').value = '';
            
            AppState.paginacion.paginaActual = 1;
            
            if (AppState.dataTable) {
                AppState.dataTable.ajax.reload();
            }
            if (AppState.vistaActual === 'cards') {
                cargarCards();
            }
        });
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// TOGGLE VISTA
// ═══════════════════════════════════════════════════════════════════════════

function toggleVista() {
    const vistaTabla = document.getElementById('vistaTabla');
    const vistaCards = document.getElementById('vistaCards');
    const icono = document.getElementById('iconoVista');
    const label = document.getElementById('labelVista');
    const vistaLabel = document.getElementById('vistaLabel');
    
    if (AppState.vistaActual === 'tabla') {
        if (vistaTabla) vistaTabla.classList.add('d-none');
        if (vistaCards) vistaCards.classList.remove('d-none');
        if (icono) icono.className = 'bi bi-table fs-5';
        if (label) label.textContent = 'Tabla';
        if (vistaLabel) vistaLabel.innerHTML = '<i class="bi bi-grid-3x2-gap me-1"></i>Vista de cards';
        AppState.vistaActual = 'cards';
        cargarCards();
    } else {
        if (vistaCards) vistaCards.classList.add('d-none');
        if (vistaTabla) vistaTabla.classList.remove('d-none');
        if (icono) icono.className = 'bi bi-grid-3x2-gap fs-5';
        if (label) label.textContent = 'Cards';
        if (vistaLabel) vistaLabel.innerHTML = '<i class="bi bi-table me-1"></i>Vista de tabla';
        AppState.vistaActual = 'tabla';
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// VISTA DE CARDS CON PAGINACIÓN ESTILO DATATABLES
// ═══════════════════════════════════════════════════════════════════════════

async function cargarCards() {
    const loader = document.getElementById('cardsLoader');
    const container = document.getElementById('cardsContainer');
    const noResults = document.getElementById('noResultsMessage');
    
    if (loader) loader.classList.remove('d-none');
    if (container) container.innerHTML = '';
    if (noResults) noResults.classList.add('d-none');
    
    try {
        const paginacion = AppState.paginacion;
        const start = (paginacion.paginaActual - 1) * paginacion.registrosPorPagina;
        
        const formData = new FormData();
        formData.append('draw', paginacion.paginaActual);
        formData.append('start', start);
        formData.append('length', paginacion.registrosPorPagina);
        formData.append('filtro_jornada', document.getElementById('filtroJornada')?.value || '');
        formData.append('filtro_estado', document.getElementById('filtroEstado')?.value || '');
        formData.append('filtro_fecha_inicio', document.getElementById('filtroFechaInicio')?.value || '');
        formData.append('filtro_fecha_fin', document.getElementById('filtroFechaFin')?.value || '');
        
        // ⭐ MEJORADO: Fetch con timeout de 10s
        const data = await fetchJSON(
            CONFIG.API.ASISTENCIAS, 
            { method: 'POST', body: formData }
        );
        
        if (loader) loader.classList.add('d-none');
        
        if (data.data && data.data.length > 0) {
            AppState.cardsData.registros = data.data;
            AppState.cardsData.totalRegistros = data.recordsFiltered;
            AppState.cardsData.totalPaginas = Math.ceil(data.recordsFiltered / paginacion.registrosPorPagina);
            
            if (container) {
                container.innerHTML = data.data.map(item => crearCardHTML(item)).join('');
            }
            
            renderizarPaginacionCards();
        } else {
            AppState.cardsData.totalRegistros = 0;
            AppState.cardsData.totalPaginas = 0;
            if (noResults) noResults.classList.remove('d-none');
            ocultarPaginacionCards();
        }
    } catch (error) {
        console.error('Error cargando cards:', error);
        if (loader) loader.classList.add('d-none');
        
        if (noResults) {
            noResults.innerHTML = `<i class="bi bi-exclamation-circle me-1"></i>${error.message || 'Error al cargar'}`;
            noResults.classList.remove('d-none');
        }
        ocultarPaginacionCards();
    }
}

function crearCardHTML(item) {
    const estadoBadge = item.estado === 'completado' ? 'badge-completado' : 'badge-pendiente';
    const jornadaBadge = CONFIG.BADGE_CLASSES[item.jornada] || 'bg-secondary';
    
    let fotosHTML = '';
    if (item.foto_entrada) {
        fotosHTML += `<button class="btn btn-link btn-sm p-0 text-success me-1" onclick="verFoto('${item.foto_entrada}', '${item.nombre_empleado}', 'Entrada')" data-bs-toggle="modal" data-bs-target="#zoomModal" title="Ver entrada"><i class="bi bi-image"></i></button>`;
    }
    if (item.foto_salida) {
        fotosHTML += `<button class="btn btn-link btn-sm p-0 text-danger" onclick="verFoto('${item.foto_salida}', '${item.nombre_empleado}', 'Salida')" data-bs-toggle="modal" data-bs-target="#zoomModal" title="Ver salida"><i class="bi bi-image-fill"></i></button>`;
    }
    
    let ubicacionHTML = '';
    if (item.ubicacion_entrada) {
        ubicacionHTML += `<a href="https://www.google.com/maps/search/${item.ubicacion_entrada}" target="_blank" class="text-success me-1" title="Ubicación entrada"><i class="bi bi-geo-alt-fill"></i></a>`;
    }
    if (item.ubicacion_salida) {
        ubicacionHTML += `<a href="https://www.google.com/maps/search/${item.ubicacion_salida}" target="_blank" class="text-danger" title="Ubicación salida"><i class="bi bi-geo-alt-fill"></i></a>`;
    }
    
    return `
        <div class="col-12 col-md-6 col-xl-4 mb-3">
            <div class="card card-registro h-100 shadow-sm">
                <div class="card-header d-flex justify-content-between align-items-center py-2 bg-light">
                    <span class="badge bg-light text-dark border">#${item.numero_fila}</span>
                    <span class="badge ${estadoBadge}">${item.estado}</span>
                </div>
                <div class="card-body py-2">
                    <h6 class="card-title mb-1 fw-bold text-truncate">${item.nombre_empleado}</h6>
                    <p class="card-text mb-1 small text-muted">
                        <code class="me-2">${item.clave || '-'}</code>
                        <span class="badge ${jornadaBadge}">${item.jornada}</span>
                    </p>
                    <p class="card-text mb-1 small">${item.centro_trabajo || '<span class="text-muted">Sin centro</span>'}</p>
                    <div class="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
                        <div>
                            <span class="text-success fw-medium me-2">${item.entrada_hora || '-'}</span>
                            <span class="text-danger fw-medium">${item.salida_hora || '---'}</span>
                        </div>
                        <div>
                            ${fotosHTML || '<span class="text-muted small">-</span>'}
                            ${ubicacionHTML || ''}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function renderizarPaginacionCards() {
    const paginacionDiv = document.getElementById('paginacionCardsContainer');
    if (!paginacionDiv) return;
    
    const { paginaActual, registrosPorPagina } = AppState.paginacion;
    const { totalRegistros, totalPaginas } = AppState.cardsData;
    
    if (totalPaginas <= 1) {
        paginacionDiv.style.display = 'none';
        return;
    }
    
    paginacionDiv.style.display = 'block';
    
    const inicio = (paginaActual - 1) * registrosPorPagina + 1;
    const fin = Math.min(paginaActual * registrosPorPagina, totalRegistros);
    
    // Calcular rango de páginas a mostrar
    let paginaInicio = Math.max(1, paginaActual - 2);
    let paginaFin = Math.min(totalPaginas, paginaActual + 2);
    
    // Ajustar para mostrar siempre 5 páginas si hay suficientes
    if (paginaFin - paginaInicio < 4) {
        if (paginaInicio === 1) {
            paginaFin = Math.min(totalPaginas, 5);
        } else if (paginaFin === totalPaginas) {
            paginaInicio = Math.max(1, totalPaginas - 4);
        }
    }
    
    let paginasHTML = '';
    
    // Primera página
    if (paginaInicio > 1) {
        paginasHTML += `<li class="page-item"><a class="page-link" href="#" onclick="irAPaginaCards(1); return false;">1</a></li>`;
        if (paginaInicio > 2) {
            paginasHTML += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
        }
    }
    
    // Páginas en rango
    for (let i = paginaInicio; i <= paginaFin; i++) {
        if (i === paginaActual) {
            paginasHTML += `<li class="page-item active"><span class="page-link">${i}</span></li>`;
        } else {
            paginasHTML += `<li class="page-item"><a class="page-link" href="#" onclick="irAPaginaCards(${i}); return false;">${i}</a></li>`;
        }
    }
    
    // Última página
    if (paginaFin < totalPaginas) {
        if (paginaFin < totalPaginas - 1) {
            paginasHTML += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
        }
        paginasHTML += `<li class="page-item"><a class="page-link" href="#" onclick="irAPaginaCards(${totalPaginas}); return false;">${totalPaginas}</a></li>`;
    }
    
    let html = `
        <div class="row mt-2 align-items-center">
            <div class="col-sm-6">
                <small class="text-muted">Mostrando ${inicio} a ${fin} de ${totalRegistros} registros</small>
            </div>
            <div class="col-sm-6">
                <nav>
                    <ul class="pagination pagination-sm justify-content-end mb-0">
                        <li class="page-item ${paginaActual === 1 ? 'disabled' : ''}">
                            <a class="page-link" href="#" onclick="irAPaginaCards(${paginaActual - 1}); return false;" ${paginaActual === 1 ? 'tabindex="-1"' : ''}>Anterior</a>
                        </li>
                        ${paginasHTML}
                        <li class="page-item ${paginaActual === totalPaginas ? 'disabled' : ''}">
                            <a class="page-link" href="#" onclick="irAPaginaCards(${paginaActual + 1}); return false;" ${paginaActual === totalPaginas ? 'tabindex="-1"' : ''}>Siguiente</a>
                        </li>
                    </ul>
                </nav>
            </div>
        </div>
    `;
    
    paginacionDiv.innerHTML = html;
}

function irAPaginaCards(numeroPagina) {
    if (numeroPagina >= 1 && numeroPagina <= AppState.cardsData.totalPaginas) {
        AppState.paginacion.paginaActual = numeroPagina;
        cargarCards();
        
        // Scroll suave hacia arriba
        const vistaCards = document.getElementById('vistaCards');
        if (vistaCards) {
            vistaCards.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
}

function ocultarPaginacionCards() {
    const paginacionDiv = document.getElementById('paginacionCardsContainer');
    if (paginacionDiv) {
        paginacionDiv.style.display = 'none';
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// FUNCIONES GLOBALES
// ═══════════════════════════════════════════════════════════════════════════

function actualizarDatos() {
    if (AppState.dataTable) {
        AppState.dataTable.ajax.reload(null, false);
    }
    if (AppState.vistaActual === 'cards') {
        cargarCards();
    }
    cargarEstadisticas();
}

function verFoto(url, empleado, tipo) {
    const $imagen = $('#imagenZoom');
    const $loader = $('#imagenLoader');
    
    $loader.removeClass('d-none').html(`
        <div class="spinner-border text-primary"></div>
        <p class="text-muted small mt-2 mb-0">Cargando imagen...</p>
    `);
    $imagen.addClass('d-none').attr('src', '');
    
    $('#empleadoZoom').text(`${empleado} - ${tipo}`);
    $('#fechaZoom').text('');
    $('#descargarImagen').attr('href', url);
    
    const tempImg = new Image();
    tempImg.onload = () => {
        $imagen.attr('src', url);
        $loader.addClass('d-none');
        $imagen.removeClass('d-none');
    };
    tempImg.onerror = () => {
        $loader.html('<i class="bi bi-exclamation-triangle text-warning" style="font-size: 2rem;"></i><p class="text-muted small mt-2">No se pudo cargar la imagen</p>');
    };
    tempImg.src = url;
}

$('#zoomModal').on('hidden.bs.modal', function() {
    const $loader = $('#imagenLoader');
    const $imagen = $('#imagenZoom');
    
    $imagen.attr('src', '').addClass('d-none');
    $loader.html(`
        <div class="spinner-border text-primary"></div>
        <p class="text-muted small mt-2 mb-0">Cargando imagen...</p>
    `).removeClass('d-none');
});

// ═══════════════════════════════════════════════════════════════════════════
// EXPONER FUNCIONES GLOBALMENTE
// ═══════════════════════════════════════════════════════════════════════════

window.toggleVista = toggleVista;
window.actualizarDatos = actualizarDatos;
window.verFoto = verFoto;
window.limpiarFotoEntrada = limpiarFotoEntrada;
window.limpiarFotoSalida = limpiarFotoSalida;
window.seleccionarEmpleado = seleccionarEmpleado;
window.volverAListaPendientes = volverAListaPendientes;
window.cargarEstadisticas = cargarEstadisticas;
window.irAPaginaCards = irAPaginaCards;
window.fetchWithTimeout = fetchWithTimeout;
window.fetchJSON = fetchJSON;

// ═══════════════════════════════════════════════════════════════════════════
// CENTROS DE TRABAJO
// ═══════════════════════════════════════════════════════════════════════════

async function cargarCentrosTrabajo() {
    try {
        // ⭐ MEJORADO: Fetch con timeout de 10s
        const data = await fetchJSON('obtener_centros_trabajo.php');
        
        if (!data.success) {
            console.error('Error cargando centros:', data.error);
            mostrarAlertaSinCentros();
            return;
        }
        
        llenarSelectCentros(data);
        
    } catch (error) {
        console.error('Error de red:', error);
        mostrarAlertaSinCentros();
    }
}

function llenarSelectCentros(data) {
    const selectCentro = document.getElementById('centro_trabajo_entrada');
    const counter = document.getElementById('centrosCounter');
    const alertSinCentros = document.getElementById('sinCentrosAlert');
    
    selectCentro.innerHTML = '';
    
    if (!data.centros_trabajo || data.centros_trabajo.length === 0) {
        selectCentro.innerHTML = '<option value="">Sin centros asignados</option>';
        selectCentro.disabled = true;
        counter.textContent = '0';
        counter.className = 'badge bg-danger ms-2';
        alertSinCentros.style.display = 'block';
        return;
    }
    
    selectCentro.innerHTML = '<option value="">Selecciona un centro de trabajo</option>';
    selectCentro.disabled = false;
    alertSinCentros.style.display = 'none';
    
    counter.textContent = data.centros_trabajo.length;
    counter.className = 'badge bg-success ms-2';
    
    data.centros_trabajo.forEach(centro => {
        const option = document.createElement('option');
        option.value = centro.nombre_centro;
        
        let textoOpcion = centro.nombre_centro;
        
        if (centro.veces_usado > 0) {
            textoOpcion += ` (usado ${centro.veces_usado} veces)`;
        }
        
        option.textContent = textoOpcion;
        option.dataset.descripcion = centro.descripcion || '';
        option.dataset.referencia = centro.ubicacion_referencia || '';
        option.dataset.vecesUsado = centro.veces_usado || 0;
        
        selectCentro.appendChild(option);
    });
    
    if (data.ultimo_usado) {
        const opcionExistente = Array.from(selectCentro.options).find(
            opt => opt.value === data.ultimo_usado
        );
        
        if (opcionExistente) {
            selectCentro.value = data.ultimo_usado;
            mostrarInfoCentro(opcionExistente);
        }
    }
}

function mostrarInfoCentro(option) {
    const infoDiv = document.getElementById('centroInfo');
    const descripcionSpan = document.getElementById('centroDescripcion');
    
    if (!option || !option.value) {
        infoDiv.style.display = 'none';
        return;
    }
    
    const descripcion = option.dataset.descripcion;
    const referencia = option.dataset.referencia;
    
    if (descripcion || referencia) {
        let infoTexto = '';
        
        if (descripcion) {
            infoTexto += descripcion;
        }
        
        if (referencia) {
            infoTexto += (descripcion ? ' - ' : '') + '📍 ' + referencia;
        }
        
        descripcionSpan.textContent = infoTexto;
        infoDiv.style.display = 'block';
    } else {
        infoDiv.style.display = 'none';
    }
}

function mostrarAlertaSinCentros() {
    const selectCentro = document.getElementById('centro_trabajo_entrada');
    const alertSinCentros = document.getElementById('sinCentrosAlert');
    const counter = document.getElementById('centrosCounter');
    
    selectCentro.innerHTML = '<option value="">Sin centros asignados</option>';
    selectCentro.disabled = true;
    alertSinCentros.style.display = 'block';
    counter.textContent = '0';
    counter.className = 'badge bg-danger ms-2';
}

document.addEventListener('DOMContentLoaded', function() {
    const selectCentro = document.getElementById('centro_trabajo_entrada');
    
    if (selectCentro) {
        selectCentro.addEventListener('change', function() {
            const selectedOption = this.options[this.selectedIndex];
            mostrarInfoCentro(selectedOption);
        });
    }
});

// ═══════════════════════════════════════════════════════════════════════════
// INTEGRACIÓN CON SISTEMA DE NOTIFICACIONES
// ═══════════════════════════════════════════════════════════════════════════

const originalActualizarDatos = window.actualizarDatos;
window.actualizarDatos = function() {
    if (originalActualizarDatos) {
        originalActualizarDatos();
    }
    
    if (window.verificarRegistrosPendientes) {
        setTimeout(() => {
            window.verificarRegistrosPendientes();
        }, 1000);
    }
};