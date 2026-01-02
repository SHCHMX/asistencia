<?php
declare(strict_types=1);

/**
 * Verificar Sesión - PHP 8.1+
 * Endpoint AJAX para verificar estado de sesión
 */

require_once 'session.php';

header('Content-Type: application/json; charset=utf-8');

$estado = obtenerEstadoSesion();

if (!$estado->activa) {
    http_response_code(401);
}

echo json_encode([
    'sesionActiva' => $estado->activa,
    'tiempoRestante' => $estado->tiempoRestante,
    'tiempoTotal' => $estado->tiempoTotal
], JSON_THROW_ON_ERROR);