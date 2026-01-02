/**
 * Custom Alert System - Reemplazo de SweetAlert2
 * Utiliza solo Bootstrap 5.3.3 y JavaScript vanilla
 * VERSION SIMPLIFICADA Y ROBUSTA
 */

'use strict';

const CustomAlert = (function() {
    
    const MODAL_ID = 'customAlertModal';
    let modalInstance = null;
    let currentResolve = null;
    let autoCloseTimer = null;
    
    // Iconos
    const icons = {
        success: { class: 'text-success', icon: 'bi-check-circle-fill' },
        error: { class: 'text-danger', icon: 'bi-x-circle-fill' },
        warning: { class: 'text-warning', icon: 'bi-exclamation-triangle-fill' },
        info: { class: 'text-info', icon: 'bi-info-circle-fill' },
        question: { class: 'text-primary', icon: 'bi-question-circle-fill' }
    };
    
    /**
     * Crear el modal en el DOM (solo una vez)
     */
    function createModal() {
        if (document.getElementById(MODAL_ID)) return;
        
        const html = `
            <div class="modal fade" id="${MODAL_ID}" tabindex="-1" style="z-index: 1060;">
                <div class="modal-dialog modal-dialog-centered">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header border-0 pb-0" id="${MODAL_ID}-header"></div>
                        <div class="modal-body text-center py-4" id="${MODAL_ID}-body"></div>
                        <div class="modal-footer border-0 pt-0 justify-content-center" id="${MODAL_ID}-footer"></div>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', html);
        
        const modalEl = document.getElementById(MODAL_ID);
        
        // Evento al cerrar
        modalEl.addEventListener('hidden.bs.modal', function() {
            clearTimer();
            if (currentResolve) {
                currentResolve({ isConfirmed: false, isDismissed: true });
                currentResolve = null;
            }
        });
    }
    
    /**
     * Obtener o crear instancia del modal
     */
    function getModalInstance(options = {}) {
        const modalEl = document.getElementById(MODAL_ID);
        if (!modalEl) return null;
        
        if (!modalInstance) {
            modalInstance = new bootstrap.Modal(modalEl, {
                backdrop: options.backdrop || true,
                keyboard: options.keyboard !== false
            });
        }
        
        return modalInstance;
    }
    
    /**
     * Limpiar timer
     */
    function clearTimer() {
        if (autoCloseTimer) {
            clearTimeout(autoCloseTimer);
            autoCloseTimer = null;
        }
    }
    
    /**
     * FunciÃ³n principal
     */
    function fire(options) {
        // Normalizar argumentos
        if (typeof options === 'string') {
            options = {
                title: arguments[0] || '',
                html: arguments[1] || '',
                icon: arguments[2] || 'info'
            };
        }
        
        const {
            title = '',
            html = '',
            text = '',
            icon = null,
            showConfirmButton = true,
            showCancelButton = false,
            confirmButtonText = 'Aceptar',
            cancelButtonText = 'Cancelar',
            timer = null,
            allowOutsideClick = true,
            focusConfirm = true,
            preConfirm = null,
            didOpen = null,
            customClass = {}
        } = options;
        
        return new Promise((resolve) => {
            // Limpiar estado anterior
            clearTimer();
            currentResolve = resolve;
            
            // Asegurar que existe el modal
            createModal();
            
            const headerEl = document.getElementById(`${MODAL_ID}-header`);
            const bodyEl = document.getElementById(`${MODAL_ID}-body`);
            const footerEl = document.getElementById(`${MODAL_ID}-footer`);
            const modalEl = document.getElementById(MODAL_ID);
            
            if (!headerEl || !bodyEl || !footerEl || !modalEl) {
                console.error('CustomAlert: Elementos del modal no encontrados');
                resolve({ isConfirmed: false, isDismissed: true });
                return;
            }
            
            // Header
            headerEl.innerHTML = title 
                ? `<h5 class="modal-title w-100 text-center fw-bold">${title}</h5>` 
                : '';
            headerEl.style.display = title ? '' : 'none';
            
            // Body
            let bodyContent = '';
            if (icon && icons[icon]) {
                bodyContent += `<div class="mb-3"><i class="bi ${icons[icon].icon} ${icons[icon].class}" style="font-size: 4rem;"></i></div>`;
            }
            bodyContent += html || (text ? `<p class="mb-0">${text}</p>` : '');
            bodyEl.innerHTML = bodyContent;
            
            // Footer
            let footerContent = '';
            if (showCancelButton) {
                footerContent += `<button type="button" class="btn btn-outline-secondary" data-action="cancel">${cancelButtonText}</button>`;
            }
            if (showConfirmButton) {
                const btnClass = customClass.confirmButton || 'btn-primary';
                footerContent += `<button type="button" class="btn ${btnClass}" data-action="confirm">${confirmButtonText}</button>`;
            }
            
            if (footerContent) {
                footerEl.innerHTML = `<div class="d-flex gap-2">${footerContent}</div>`;
                footerEl.style.display = '';
            } else {
                footerEl.innerHTML = '';
                footerEl.style.display = 'none';
            }
            
            // Configurar backdrop
            modalEl.setAttribute('data-bs-backdrop', allowOutsideClick ? 'true' : 'static');
            modalEl.setAttribute('data-bs-keyboard', allowOutsideClick ? 'true' : 'false');
            
            // Event handlers para botones
            footerEl.onclick = async function(e) {
                const action = e.target.getAttribute('data-action');
                if (!action) return;
                
                if (action === 'confirm') {
                    let result = true;
                    if (preConfirm) {
                        result = await preConfirm();
                        if (result === false) return;
                    }
                    currentResolve = null;
                    hideModal();
                    resolve({ isConfirmed: true, value: result });
                } else if (action === 'cancel') {
                    currentResolve = null;
                    hideModal();
                    resolve({ isConfirmed: false, isDismissed: true });
                }
            };
            
            // Mostrar modal
            showModal(allowOutsideClick);
            
            // Callback didOpen
            if (didOpen) {
                setTimeout(didOpen, 150);
            }
            
            // Focus
            if (focusConfirm && showConfirmButton) {
                setTimeout(() => {
                    const btn = footerEl.querySelector('[data-action="confirm"]');
                    if (btn) btn.focus();
                }, 150);
            }
            
            // Timer
            if (timer && timer > 0) {
                autoCloseTimer = setTimeout(() => {
                    if (currentResolve) {
                        currentResolve = null;
                        hideModal();
                        resolve({ isConfirmed: false, isDismissed: true });
                    }
                }, timer);
            }
        });
    }
    
    /**
     * Mostrar modal
     */
    function showModal(allowOutsideClick = true) {
        const modalEl = document.getElementById(MODAL_ID);
        if (!modalEl) return;
        
        // Obtener instancia existente o crear nueva
        let instance = bootstrap.Modal.getInstance(modalEl);
        
        if (!instance) {
            instance = new bootstrap.Modal(modalEl, {
                backdrop: allowOutsideClick ? true : 'static',
                keyboard: allowOutsideClick
            });
            modalInstance = instance;
        }
        
        // Si no estÃ¡ visible, mostrar
        if (!modalEl.classList.contains('show')) {
            instance.show();
        }
    }
    
    /**
     * Ocultar modal
     */
    function hideModal() {
        const modalEl = document.getElementById(MODAL_ID);
        if (!modalEl) return;
        
        const instance = bootstrap.Modal.getInstance(modalEl);
        if (instance) {
            try {
                instance.hide();
            } catch (e) {
                // Ignorar errores
            }
        }
    }
    
    /**
     * Mostrar loading
     */
    function showLoading() {
        const bodyEl = document.getElementById(`${MODAL_ID}-body`);
        const footerEl = document.getElementById(`${MODAL_ID}-footer`);
        
        if (bodyEl) {
            bodyEl.innerHTML = `
                <div class="py-4">
                    <div class="spinner-border text-primary mb-3" style="width: 3rem; height: 3rem;"></div>
                    <p class="text-muted mb-0">Procesando...</p>
                </div>
            `;
        }
        if (footerEl) {
            footerEl.style.display = 'none';
        }
    }
    
    /**
     * Cerrar modal
     */
    function close() {
        clearTimer();
        hideModal();
    }
    
    /**
     * Verificar si estÃ¡ visible
     */
    function isVisible() {
        const modalEl = document.getElementById(MODAL_ID);
        return modalEl && modalEl.classList.contains('show');
    }
    
    // API PÃºblica
    return {
        fire,
        showLoading,
        close,
        isVisible
    };
    
})();

// Compatibilidad con SweetAlert2
window.Swal = CustomAlert;
window.CustomAlert = CustomAlert;