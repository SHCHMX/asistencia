<?php
declare(strict_types=1);

/**
 * Funciones Globales - PHP 8.1+
 * CSRF + Bloqueo por usuario con readonly classes
 */

/**
 * Configuración de seguridad inmutable
 */
final readonly class SecurityConfig
{
    public function __construct(
        public int $csrfTokenLifetime = 600,        // 10 minutos
        public int $csrfRenewalThreshold = 120,     // Renovar si quedan < 2 min
        public int $maxIntentosFallidos = 5,        // Intentos antes de bloquear
        public int $tiempoBloqueoSegundos = 300     // 5 minutos de bloqueo
    ) {}
}

/**
 * DTO para información de bloqueo
 */
final readonly class BloqueoInfo
{
    public function __construct(
        public bool $bloqueado,
        public int $tiempoRestante,
        public int $intentos
    ) {}

    public function toArray(): array
    {
        return [
            'bloqueado' => $this->bloqueado,
            'tiempo_restante' => $this->tiempoRestante,
            'intentos' => $this->intentos
        ];
    }
}

// Configuración global
$securityConfig = new SecurityConfig();

// ===============================================
// FUNCIONES CSRF
// ===============================================

/**
 * Genera o renueva token CSRF con auto-renovación
 */
function generarTokenCSRF(): string
{
    global $securityConfig;
    
    $tokenVacio = empty($_SESSION['csrf_token']) || !isset($_SESSION['csrf_token_time']);
    $tokenExpirado = !$tokenVacio && (time() - $_SESSION['csrf_token_time']) > $securityConfig->csrfTokenLifetime;
    $tokenPorExpirar = !$tokenVacio && !$tokenExpirado && obtenerTiempoRestanteCSRF() < $securityConfig->csrfRenewalThreshold;
    
    if ($tokenVacio || $tokenExpirado || $tokenPorExpirar) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        $_SESSION['csrf_token_time'] = time();
    }
    
    return $_SESSION['csrf_token'];
}

/**
 * Alias para obtener/crear token CSRF
 */
function obtenerOCrearTokenCSRF(): string
{
    return generarTokenCSRF();
}

/**
 * Valida un token CSRF
 */
function validarTokenCSRF(?string $token): bool
{
    global $securityConfig;
    
    if ($token === null || !isset($_SESSION['csrf_token'], $_SESSION['csrf_token_time'])) {
        return false;
    }

    $tokenValido = hash_equals($_SESSION['csrf_token'], $token);
    $tokenNoExpirado = (time() - $_SESSION['csrf_token_time']) <= $securityConfig->csrfTokenLifetime;

    if (!$tokenValido || !$tokenNoExpirado) {
        unset($_SESSION['csrf_token'], $_SESSION['csrf_token_time']);
        return false;
    }
    
    return true;
}

/**
 * Tiempo restante del token CSRF
 */
function obtenerTiempoRestanteCSRF(): int
{
    global $securityConfig;
    
    if (!isset($_SESSION['csrf_token_time'])) {
        return 0;
    }
    return max(0, $_SESSION['csrf_token_time'] + $securityConfig->csrfTokenLifetime - time());
}

/**
 * Fuerza regeneración del token CSRF
 */
function regenerarTokenCSRF(): string
{
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $_SESSION['csrf_token_time'] = time();
    return $_SESSION['csrf_token'];
}

// ===============================================
// BLOQUEO POR USUARIO
// ===============================================

/**
 * Verifica si un usuario está bloqueado
 */
function verificarBloqueoUsuario(string $correo): ?BloqueoInfo
{
    if (empty($correo)) {
        return null;
    }

    try {
        $db = Database::getInstance();
        
        $db->query("SELECT intentos_fallidos, bloqueado_hasta FROM bloqueo_usuarios WHERE correo_usuario = ? LIMIT 1");
        $db->bind(1, $correo);
        $result = $db->single();

        if (!$result) {
            return null;
        }

        // Verificar si está bloqueado
        if ($result['bloqueado_hasta'] !== null) {
            $bloqueadoHasta = strtotime($result['bloqueado_hasta']);
            $ahora = time();
            
            if ($ahora < $bloqueadoHasta) {
                return new BloqueoInfo(
                    bloqueado: true,
                    tiempoRestante: $bloqueadoHasta - $ahora,
                    intentos: (int) $result['intentos_fallidos']
                );
            }
            
            // Bloqueo expirado, resetear
            $db->query("UPDATE bloqueo_usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE correo_usuario = ?");
            $db->bind(1, $correo);
            $db->execute();
        }

        return null;
        
    } catch (Exception $e) {
        error_log("[SEGURIDAD] Error verificarBloqueoUsuario: {$e->getMessage()}");
        return null;
    }
}

/**
 * Incrementa intentos fallidos de un usuario
 */
function incrementarIntentosFallidos(string $correo): void
{
    global $securityConfig;
    
    if (empty($correo)) {
        return;
    }

    try {
        $db = Database::getInstance();
        
        // Buscar registro existente
        $db->query("SELECT intentos_fallidos FROM bloqueo_usuarios WHERE correo_usuario = ? LIMIT 1");
        $db->bind(1, $correo);
        $result = $db->single();

        if ($result) {
            $intentos = $result['intentos_fallidos'] + 1;
            
            if ($intentos >= $securityConfig->maxIntentosFallidos) {
                // Bloquear usuario
                $bloqueadoHasta = date('Y-m-d H:i:s', time() + $securityConfig->tiempoBloqueoSegundos);
                $db->query("UPDATE bloqueo_usuarios SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE correo_usuario = ?");
                $db->bind(1, $intentos);
                $db->bind(2, $bloqueadoHasta);
                $db->bind(3, $correo);
            } else {
                $db->query("UPDATE bloqueo_usuarios SET intentos_fallidos = ? WHERE correo_usuario = ?");
                $db->bind(1, $intentos);
                $db->bind(2, $correo);
            }
            $db->execute();
        } else {
            // Crear nuevo registro
            $db->query("INSERT INTO bloqueo_usuarios (correo_usuario, intentos_fallidos) VALUES (?, 1)");
            $db->bind(1, $correo);
            $db->execute();
        }
        
    } catch (Exception $e) {
        error_log("[SEGURIDAD] Error incrementarIntentosFallidos: {$e->getMessage()}");
    }
}

/**
 * Resetea intentos fallidos (llamar después de login exitoso)
 */
function resetearIntentosFallidos(string $correo): void
{
    if (empty($correo)) {
        return;
    }

    try {
        $db = Database::getInstance();
        $db->query("UPDATE bloqueo_usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE correo_usuario = ?");
        $db->bind(1, $correo);
        $db->execute();
    } catch (Exception $e) {
        error_log("[SEGURIDAD] Error resetearIntentosFallidos: {$e->getMessage()}");
    }
}

/**
 * Muestra página de bloqueo
 */
function mostrarPaginaBloqueo(int $tiempoRestante, string $correo = ''): never
{
    ?>
    <!DOCTYPE html>
    <html lang="es-MX">
    <head>
        <meta charset="UTF-8">             
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=0">
        <title>Cuenta Bloqueada</title>
        <link rel="icon" href="activos/img/favicon.png" type="image/png">
        <link rel="stylesheet" href="librerias/bootstrap/5.3.3/css/bootstrap.min.css">
        <link rel="stylesheet" href="activos/icons/font/bootstrap-icons.min.css">
    </head>
    <body class="bg-body-tertiary">
        <div class="container d-flex justify-content-center align-items-center vh-100">
            <div class="border rounded-4 shadow p-4 text-center bg-white" style="max-width: 400px; width: 100%;">
                <div class="mb-3">
                    <img src="activos/img/logotipomenu.png" alt="Logo" class="img-fluid" style="max-height: 60px;">
                </div>
                <div class="mb-3">
                    <i class="bi bi-shield-lock text-danger" style="font-size: 3rem;"></i>
                </div>
                <h5 class="fw-bold text-danger mb-2">Cuenta temporalmente bloqueada</h5>
                <p class="mb-1">Demasiados intentos fallidos de inicio de sesión.</p>
                <p class="mb-3">
                    Espera <span id="countdown" class="fw-bold text-primary"><?= $tiempoRestante ?></span> segundos para volver a intentarlo.
                </p>
                <div class="text-muted small">
                    Sistema de Asistencia - Protección activa
                </div>
            </div>
        </div>
        
        <script>
            let remaining = <?= $tiempoRestante ?>;
            const el = document.getElementById("countdown");
            
            const interval = setInterval(() => {
                if (--remaining <= 0) {
                    clearInterval(interval);
                    window.location.href = 'login.php';
                }
                el.textContent = remaining;
            }, 1000);
        </script>
    </body>
    </html>
    <?php
    exit;
}

// ===============================================
// UTILIDADES DE VALIDACIÓN
// ===============================================

/**
 * Sanitiza una cadena de texto
 */
function sanitizarTexto(string $texto, int $maxLength = 500): string
{
    $texto = trim($texto);
    $texto = htmlspecialchars($texto, ENT_QUOTES, 'UTF-8');
    return mb_substr($texto, 0, $maxLength);
}

/**
 * Valida coordenadas GPS
 */
function validarCoordenadas(?float $lat, ?float $lng): bool
{
    if ($lat === null || $lng === null) {
        return false;
    }
    
    return $lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180;
}

/**
 * Valida formato de correo electrónico
 */
function validarCorreo(string $correo): bool
{
    return filter_var($correo, FILTER_VALIDATE_EMAIL) !== false;
}