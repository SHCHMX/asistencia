<?php
declare(strict_types=1);

/**
 * Configuración de Sesión - PHP 8.1+
 * Con readonly properties y mejoras de tipado
 */

if (session_status() !== PHP_SESSION_NONE) {
    return;
}

/**
 * Configuración de sesión inmutable
 */
final readonly class SessionConfig
{
    public function __construct(
        public int $lifetime = 60 * 30,              // 30 minutos
        public int $regenerateInterval = 300,         // 5 minutos
        public string $path = '/asistencia/',
        public string $domain = 'protegcom.mx',
        public bool $secure = true,
        public bool $httpOnly = true,
        public string $sameSite = 'Strict',
        public string $sessionName = 'EXPAY_USUARIO_SESSION'
    ) {}
}

/**
 * DTO para estado de sesión
 */
final readonly class EstadoSesion
{
    public function __construct(
        public bool $activa,
        public int $tiempoRestante,
        public int $tiempoTotal,
        public ?string $usuario
    ) {}

    public function toArray(): array
    {
        return [
            'activa' => $this->activa,
            'tiempo_restante' => $this->tiempoRestante,
            'tiempo_total' => $this->tiempoTotal,
            'usuario' => $this->usuario
        ];
    }
}

// Inicializar configuración
$config = new SessionConfig();

session_set_cookie_params([
    'lifetime' => $config->lifetime,
    'path' => $config->path,
    'domain' => $config->domain,
    'secure' => $config->secure,
    'httponly' => $config->httpOnly,
    'samesite' => $config->sameSite
]);

ini_set('session.gc_maxlifetime', (string) $config->lifetime);
session_name($config->sessionName);
session_start();

// Inicializar timestamps usando null coalescing assignment
$_SESSION['session_start_time'] ??= time();
$_SESSION['last_activity'] ??= time();
$_SESSION['session_timeout'] ??= $config->lifetime;

// Detectar si es verificación de sesión (no actualizar last_activity)
$esVerificacion = match (true) {
    basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'verificar_sesion.php' => true,
    isset($_SERVER['HTTP_X_SESSION_CHECK']) => true,
    ($_GET['_check'] ?? '') === 'session' => true,
    default => false
};

// Verificar expiración por inactividad
$tiempoInactividad = time() - ($_SESSION['last_activity'] ?? 0);

if ($tiempoInactividad > $config->lifetime) {
    // Sesión expirada
    session_unset();
    session_destroy();
    session_start();
    $_SESSION['session_expired'] = true;
} elseif (!$esVerificacion) {
    // Actualizar actividad si NO es verificación
    $_SESSION['last_activity'] = time();
}

// Regenerar ID periódicamente
$_SESSION['canary'] ??= time();

if (($_SESSION['canary'] ?? 0) < time() - $config->regenerateInterval) {
    session_regenerate_id(true);
    $_SESSION['canary'] = time();
}

/**
 * Obtiene información del estado de la sesión
 */
function obtenerEstadoSesion(): EstadoSesion
{
    $activa = isset($_SESSION['correoUsuario']);
    $tiempoTotal = $_SESSION['session_timeout'] ?? 0;
    $tiempoRestante = 0;
    
    if ($activa && isset($_SESSION['last_activity'])) {
        $tiempoRestante = max(0, $tiempoTotal - (time() - $_SESSION['last_activity']));
    }
    
    return new EstadoSesion(
        activa: $activa,
        tiempoRestante: $tiempoRestante,
        tiempoTotal: $tiempoTotal,
        usuario: $_SESSION['correoUsuario'] ?? null
    );
}

/**
 * Verifica si la sesión está activa
 */
function sesionActiva(): bool
{
    return isset($_SESSION['correoUsuario']);
}

/**
 * Obtiene el correo del usuario actual o null
 */
function obtenerUsuarioActual(): ?string
{
    return $_SESSION['correoUsuario'] ?? null;
}

/**
 * Obtiene el ID del usuario actual o null
 */
function obtenerUsuarioId(): ?int
{
    return isset($_SESSION['usuario_id']) ? (int) $_SESSION['usuario_id'] : null;
}