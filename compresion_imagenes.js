/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SISTEMA DE COMPRESIÓN DE IMÁGENES
 * ═══════════════════════════════════════════════════════════════════════════
 * Comprime imágenes antes de procesarlas para reducir datos móviles
 * Integración con sistema de marca de agua existente
 */

'use strict';

/**
 * Configuración de compresión
 */
const COMPRESION_CONFIG = {
    // Ancho máximo de imagen (altura se ajusta proporcionalmente)
    MAX_WIDTH: 1200,
    
    // Calidad JPEG (0.0 - 1.0)
    // 0.8 = ~70-80% reducción con buena calidad
    QUALITY: 0.80,
    
    // Tamaño máximo del archivo ANTES de comprimir (bytes)
    MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
    
    // Mostrar logs de debug
    DEBUG: true
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FUNCIÓN PRINCIPAL DE COMPRESIÓN
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * @param {File} file - Archivo de imagen original
 * @param {Number} maxWidth - Ancho máximo (opcional, usa config por defecto)
 * @param {Number} quality - Calidad JPEG (opcional, usa config por defecto)
 * @returns {Promise<Blob>} - Imagen comprimida como Blob
 */
function comprimirImagen(file, maxWidth = COMPRESION_CONFIG.MAX_WIDTH, quality = COMPRESION_CONFIG.QUALITY) {
    return new Promise((resolve, reject) => {
        // Validar que sea una imagen
        if (!file.type.startsWith('image/')) {
            reject(new Error('El archivo no es una imagen'));
            return;
        }
        
        // Validar tamaño máximo
        if (file.size > COMPRESION_CONFIG.MAX_FILE_SIZE) {
            reject(new Error(`Archivo muy grande (máx ${COMPRESION_CONFIG.MAX_FILE_SIZE / 1024 / 1024}MB)`));
            return;
        }
        
        const tamañoOriginalKB = (file.size / 1024).toFixed(2);
        
        if (COMPRESION_CONFIG.DEBUG) {
            console.group('📸 Comprimiendo Imagen');
            console.log('Tamaño original:', tamañoOriginalKB, 'KB');
            console.log('Tipo:', file.type);
        }
        
        const reader = new FileReader();
        
        reader.onerror = () => {
            reject(new Error('Error al leer el archivo'));
        };
        
        reader.onload = (e) => {
            const img = new Image();
            
            img.onerror = () => {
                reject(new Error('Error al cargar la imagen'));
            };
            
            img.onload = () => {
                try {
                    // Calcular nuevas dimensiones manteniendo proporción
                    let width = img.width;
                    let height = img.height;
                    
                    if (COMPRESION_CONFIG.DEBUG) {
                        console.log('Dimensiones originales:', `${width}x${height}`);
                    }
                    
                    // Solo redimensionar si excede el máximo
                    if (width > maxWidth) {
                        const ratio = maxWidth / width;
                        width = maxWidth;
                        height = Math.round(height * ratio);
                        
                        if (COMPRESION_CONFIG.DEBUG) {
                            console.log('Redimensionando a:', `${width}x${height}`);
                        }
                    }
                    
                    // Crear canvas para compresión
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    
                    const ctx = canvas.getContext('2d');
                    
                    // Configurar suavizado de imagen para mejor calidad
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    
                    // Dibujar imagen redimensionada
                    ctx.drawImage(img, 0, 0, width, height);
                    
                    // Convertir a Blob con compresión
                    canvas.toBlob(
                        (blob) => {
                            if (!blob) {
                                reject(new Error('Error al generar blob'));
                                return;
                            }
                            
                            const tamañoComprimidoKB = (blob.size / 1024).toFixed(2);
                            const reduccion = (((file.size - blob.size) / file.size) * 100).toFixed(1);
                            
                            if (COMPRESION_CONFIG.DEBUG) {
                                console.log('Tamaño comprimido:', tamañoComprimidoKB, 'KB');
                                console.log('Reducción:', `${reduccion}%`);
                                console.log('✅ Compresión exitosa');
                                console.groupEnd();
                            }
                            
                            resolve(blob);
                        },
                        'image/jpeg',
                        quality
                    );
                    
                } catch (error) {
                    console.error('Error en compresión:', error);
                    reject(error);
                }
            };
            
            img.src = e.target.result;
        };
        
        reader.readAsDataURL(file);
    });
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CONVERSIÓN DE BLOB A BASE64
 * ═══════════════════════════════════════════════════════════════════════════
 * Convierte un Blob a string base64 para usar con canvas
 * 
 * @param {Blob} blob - Blob de imagen
 * @returns {Promise<String>} - String base64 con prefijo data:image/jpeg;base64,
 */
function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onerror = () => reject(new Error('Error al convertir blob a base64'));
        
        reader.onload = () => {
            resolve(reader.result);
        };
        
        reader.readAsDataURL(blob);
    });
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FUNCIÓN INTEGRADA: COMPRIMIR + MARCA DE AGUA
 * ═══════════════════════════════════════════════════════════════════════════
 * Versión mejorada de procesarFotoConMarcaAgua con compresión previa
 * 
 * @param {File} file - Archivo de imagen original
 * @param {String} tipo - 'ENTRADA' o 'SALIDA'
 * @param {String} hiddenInputId - ID del input hidden para base64
 * @param {String} previewImgId - ID de la imagen de preview
 * @param {String} previewContainerId - ID del contenedor del preview
 * @param {String} nombreEmpleado - Nombre del empleado
 */
async function procesarFotoConMarcaAguaComprimida(file, tipo, hiddenInputId, previewImgId, previewContainerId, nombreEmpleado) {
    // Validaciones básicas
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
    
    if (!allowedTypes.includes(file.type)) {
        CustomAlert.fire('Error', 'Solo se permiten imágenes JPG, PNG o GIF', 'error');
        return;
    }
    
    if (file.size > COMPRESION_CONFIG.MAX_FILE_SIZE) {
        CustomAlert.fire('Error', `La imagen no debe superar ${COMPRESION_CONFIG.MAX_FILE_SIZE / 1024 / 1024}MB`, 'error');
        return;
    }
    
    // Mostrar progreso
    CustomAlert.fire({
        title: 'Procesando imagen...',
        html: `
            <div class="spinner-border text-primary mb-2"></div>
            <br>
            <div id="progresoCompresion">
                <small class="text-muted">⏳ Comprimiendo imagen...</small>
            </div>
        `,
        allowOutsideClick: false,
        showConfirmButton: false
    });
    
    try {
        // PASO 1: Comprimir imagen
        const imagenComprimida = await comprimirImagen(file);
        
        // Actualizar progreso
        document.getElementById('progresoCompresion').innerHTML = 
            '<small class="text-success">✓ Imagen comprimida</small><br><small class="text-muted">⏳ Agregando marca de agua...</small>';
        
        // PASO 2: Convertir blob a base64
        const imagenBase64 = await blobToBase64(imagenComprimida);
        
        // PASO 3: Agregar marca de agua
        agregarMarcaDeAgua(imagenBase64, tipo, nombreEmpleado, function(dataURL) {
            if (!dataURL) {
                CustomAlert.fire('Error', 'No se pudo procesar la imagen', 'error');
                return;
            }
            
            // Guardar resultado
            document.getElementById(hiddenInputId).value = dataURL;
            document.getElementById(previewImgId).src = dataURL;
            document.getElementById(previewContainerId).classList.remove('d-none');
            
            // Calcular tamaño final
            const base64Length = dataURL.length;
            const tamañoFinalKB = ((base64Length * 3) / 4 / 1024).toFixed(2);
            
            // Mostrar éxito
            CustomAlert.fire({
                icon: 'success',
                title: 'Foto procesada',
                html: `
                    <small>Marca de agua: <strong class="${tipo === 'ENTRADA' ? 'text-success' : 'text-danger'}">${tipo}</strong></small>
                    <br>
                    <small class="text-muted">Tamaño final: ~${tamañoFinalKB} KB</small>
                `,
                timer: 1500,
                showConfirmButton: false
            });
        });
        
    } catch (error) {
        console.error('Error en procesamiento:', error);
        CustomAlert.fire('Error', 'No se pudo procesar la imagen: ' + error.message, 'error');
    }
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FUNCIÓN AUXILIAR: FORMATEAR TAMAÑO DE ARCHIVO
 * ═══════════════════════════════════════════════════════════════════════════
 */
function formatearTamañoArchivo(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * EXPORTAR FUNCIONES
 * ═══════════════════════════════════════════════════════════════════════════
 */
window.comprimirImagen = comprimirImagen;
window.blobToBase64 = blobToBase64;
window.procesarFotoConMarcaAguaComprimida = procesarFotoConMarcaAguaComprimida;
window.formatearTamañoArchivo = formatearTamañoArchivo;
