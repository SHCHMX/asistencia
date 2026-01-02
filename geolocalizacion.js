/**
 * Sistema de Geolocalizacion
 * Manejo de ubicacion GPS y conectividad
 * Version CORREGIDA: Sincroniza banners de modal con estado GPS
 */

'use strict';

// Estados y variables globales
let geolocationState = 'waiting'; // 'waiting', 'granted', 'error'
let geolocationError = null;
let connectivityState = navigator.onLine ? 'online' : 'offline';
let updateInterval = null;

// Variables globales para coordenadas
window.latitudActual = null;
window.longitudActual = null;

// Elementos UI
const geolocationIcon = document.getElementById('geolocationIcon');
const tooltip = new bootstrap.Tooltip(geolocationIcon, { placement: 'bottom' });

/**
 * Actualiza el icono y tooltip segun los estados
 */
function updateStatusDisplay() {
    let containerClass, tooltipText, spanText, showSpinner;

    // Determinar estado prioritario
    if (connectivityState === 'offline') {
        containerClass = 'bg-danger text-white border-danger'; // Rojo
        tooltipText = 'Sin conexion a internet';
        spanText = 'OFFLINE';
        showSpinner = false;
    } else {
        switch (geolocationState) {
            case 'waiting':
                containerClass = 'bg-white bg-opacity-10 text-white'; // Transparente
                tooltipText = 'Esperando acceso a ubicacion...';
                spanText = 'ESPERANDO...';
                showSpinner = true;
                break;
            case 'granted':
                containerClass = 'bg-success text-white border-success'; // Verde solido
                tooltipText = 'Ubicacion activa y precisa';
                spanText = 'GPS ACTIVO';
                showSpinner = false;
                break;
            case 'error':
                containerClass = 'bg-danger text-white border-danger'; // Rojo
                tooltipText = geolocationError || 'Error en la geolocalizacion';
                spanText = 'ERROR GPS';
                showSpinner = false;
                break;
            default:
                containerClass = 'bg-secondary text-white';
                tooltipText = 'Estado desconocido';
                spanText = 'DESCONOCIDO';
                showSpinner = false;
        }
    }

    // 1. Actualizar contenedor principal
    geolocationIcon.className = `badge rounded-pill px-3 py-2 d-flex align-items-center gap-2 shadow-sm border ${containerClass}`;
    
    // 2. Controlar el Spinner
    let spinner = geolocationIcon.querySelector('.spinner-grow');
    if (!spinner && showSpinner) {
        spinner = document.createElement('div');
        spinner.className = 'spinner-grow spinner-grow-sm text-white';
        geolocationIcon.prepend(spinner);
    } else if (spinner) {
        spinner.style.display = showSpinner ? 'block' : 'none';
        if(geolocationState === 'granted' && !showSpinner) {
             if(!geolocationIcon.querySelector('.bi-geo-alt-fill')){
                 const iconCheck = document.createElement('i');
                 iconCheck.className = 'bi bi-geo-alt-fill';
                 spinner.replaceWith(iconCheck);
             }
        }
    }

    // 3. Actualizar Texto
    const textSpan = geolocationIcon.querySelector('span:not(.visually-hidden)');
    if (textSpan) {
        textSpan.innerText = spanText;
        textSpan.style.fontSize = '0.65rem';
    }

    // 4. Actualizar Tooltip
    geolocationIcon.setAttribute('data-bs-title', tooltipText);
    const tooltipInstance = bootstrap.Tooltip.getInstance(geolocationIcon);
    if (tooltipInstance) {
        tooltipInstance.dispose();
    }
    new bootstrap.Tooltip(geolocationIcon, { placement: 'bottom' });
    
    // ========================================================================
    // 5. NUEVO: Actualizar banners de GPS en los modales
    // ========================================================================
    updateModalBanners();
}

/**
 * Actualiza los banners de GPS en los modales de Entrada y Salida
 */
function updateModalBanners() {
    const bannerEntrada = document.getElementById('gpsStatusBannerEntrada');
    const bannerSalida = document.getElementById('gpsStatusBannerSalida');
    
    // Actualizar banner de entrada
    if (bannerEntrada) {
        updateBanner(bannerEntrada);
    }
    
    // Actualizar banner de salida (si existe)
    if (bannerSalida) {
        updateBanner(bannerSalida);
    }
}

/**
 * Actualiza un banner individual con el estado del GPS
 */
function updateBanner(banner) {
    const iconElement = banner.querySelector('i');
    const textElement = banner.querySelector('span');
    
    if (connectivityState === 'offline') {
        // Sin conexión a internet
        banner.className = 'alert alert-danger mb-0 py-2 px-3 text-center border-0 rounded-0 small';
        banner.style.display = 'block';
        if (iconElement) iconElement.className = 'bi bi-wifi-off me-1';
        if (textElement) textElement.textContent = 'Sin conexión a internet';
    } else {
        switch (geolocationState) {
            case 'waiting':
                // Esperando GPS
                banner.className = 'alert alert-warning mb-0 py-2 px-3 text-center border-0 rounded-0 small';
                banner.style.display = 'block';
                if (iconElement) iconElement.className = 'bi bi-exclamation-triangle me-1';
                if (textElement) textElement.textContent = 'Esperando ubicación GPS...';
                break;
                
            case 'granted':
                // GPS activo - Mostrar éxito brevemente
                banner.className = 'alert alert-success mb-0 py-2 px-3 text-center border-0 rounded-0 small';
                banner.style.display = 'block';
                if (iconElement) iconElement.className = 'bi bi-check-circle-fill me-1';
                if (textElement) textElement.textContent = '✓ Ubicación GPS activa';
                
                // Ocultar automáticamente después de 2 segundos
                setTimeout(() => {
                    banner.style.display = 'none';
                }, 2000);
                break;
                
            case 'error':
                // Error de GPS
                banner.className = 'alert alert-danger mb-0 py-2 px-3 text-center border-0 rounded-0 small';
                banner.style.display = 'block';
                if (iconElement) iconElement.className = 'bi bi-x-circle-fill me-1';
                if (textElement) textElement.textContent = geolocationError || 'Error al obtener ubicación GPS';
                break;
                
            default:
                // Estado desconocido - ocultar banner
                banner.style.display = 'none';
        }
    }
}

/**
 * Mapea codigos de error a mensajes legibles
 */
function getErrorMessage(errorCode) {
    const errors = {
        1: 'Permiso denegado por el usuario',
        2: 'La posicion no esta disponible',
        3: 'Tiempo de espera agotado, buscando...'
    };
    return errors[errorCode] || 'Error desconocido';
}

/**
 * Funcion principal para obtener la ubicacion
 */
function obtenerUbicacion() {
    if (!navigator.geolocation) {
        geolocationState = 'error';
        geolocationError = 'Geolocalizacion no soportada';
        updateStatusDisplay();
        return;
    }

    navigator.geolocation.getCurrentPosition(
        (position) => {
            // Actualizar datos de ubicacion
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;
            
            // Guardar en variables globales para uso en marca de agua
            window.latitudActual = latitude;
            window.longitudActual = longitude;
            
            const EnlaceUbicacion = `https://www.google.com/maps/search/${latitude},${longitude}`;
            
            localStorage.setItem('generatedLink', EnlaceUbicacion);
            document.dispatchEvent(new CustomEvent('ubicacionActualizada', { detail: EnlaceUbicacion }));
            
            const locationInput = document.getElementById('locationLink');
            if (locationInput) locationInput.value = EnlaceUbicacion;

            // Actualizar estado
            geolocationState = 'granted';
            geolocationError = null;
            updateStatusDisplay();
        },
        (error) => {
            // Manejar errores
            geolocationState = 'error';
            geolocationError = getErrorMessage(error.code);
            updateStatusDisplay();
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
}

/**
 * Control de conectividad de red
 */
function updateConnectivityStatus() {
    connectivityState = navigator.onLine ? 'online' : 'offline';
    updateStatusDisplay();
    
    if (connectivityState === 'online' && localStorage.getItem('locationGranted')) {
        obtenerUbicacion();
    }
}

// Eventos globales
window.addEventListener('online', updateConnectivityStatus);
window.addEventListener('offline', updateConnectivityStatus);

/**
 * Inicializacion
 */
document.addEventListener('DOMContentLoaded', () => {
    const locationModal = new bootstrap.Modal(document.getElementById('locationModal'));
    const allowLocationButton = document.getElementById('allowLocation');

    // Estado inicial
    updateConnectivityStatus();
    updateStatusDisplay();

    if (localStorage.getItem('locationGranted')) {
        iniciarActualizacionUbicacion();
    } else {
        locationModal.show();
    }

    // Manejador del boton de permiso
    allowLocationButton.addEventListener('click', () => {
        locationModal.hide();
        localStorage.setItem('locationGranted', 'true');
        iniciarActualizacionUbicacion();
    });
});

/**
 * Control de actualizaciones periodicas
 */
function iniciarActualizacionUbicacion() {
    if (updateInterval) {
        clearInterval(updateInterval);
    }
    obtenerUbicacion();
    updateInterval = setInterval(obtenerUbicacion, 5000);
}