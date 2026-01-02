<?php
declare(strict_types=1);

/**
 * Cerrar Sesión - PHP 8.1+
 */

require_once 'session.php';

// Limpiar variables de sesión
$_SESSION = [];

// Destruir cookie de sesión
if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    
    setcookie(
        name: session_name(),
        value: '',
        expires_or_options: [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'] ?? 'Strict'
        ]
    );
}

// Destruir sesión
if (session_status() === PHP_SESSION_ACTIVE) {
    session_destroy();
}

// Limpiar buffers
while (ob_get_level()) {
    ob_end_clean();
}

// Redireccionar usando match
$redirect = match ($_GET['reason'] ?? '') {
    'timeout' => 'login.php?msg=timeout',
    default => 'login.php?msg=logout'
};

header("Location: {$redirect}");
exit;