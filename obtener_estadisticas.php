<?php
declare(strict_types=1);

/**
 * Obtener Estadísticas de Asistencia - PHP 8.1+
 * Retorna contadores del día: total, pendientes, completados
 */

require_once 'session.php';
require_once 'conexion/database.php';
require_once 'enums.php';

// Configurar zona horaria de México (Monterrey)
date_default_timezone_set('America/Monterrey');

header('Content-Type: application/json; charset=utf-8');

/**
 * DTO para estadísticas del día
 */
final readonly class EstadisticasDia
{
    public function __construct(
        public int $total,
        public int $pendientes,
        public int $completados
    ) {}

    public function toArray(): array
    {
        return [
            'hoy' => $this->total,
            'hoy_detalle' => [
                'pendientes' => $this->pendientes,
                'completados' => $this->completados
            ]
        ];
    }
}

/**
 * Responde con error JSON
 */
function responderError(string $mensaje, int $codigo = 401): never
{
    http_response_code($codigo);
    echo json_encode([
        'error' => $mensaje,
        'message' => $mensaje
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// Verificar sesión
if (!sesionActiva()) {
    responderError('Sesión expirada');
}

$db = Database::getInstance();
$correoUsuario = obtenerUsuarioActual();

// Obtener ID del usuario
$db->query("SELECT id FROM usuarios WHERE correoUsuario = ? LIMIT 1");
$db->bind(1, $correoUsuario);
$user = $db->single();

if (!$user) {
    responderError('Usuario no encontrado');
}

$usuario_id = (int) $user['id'];

// Registros de hoy
$db->query("SELECT COUNT(*) as total FROM asistencia WHERE creado_por = ? AND DATE(hora_entrada) = CURDATE()");
$db->bind(1, $usuario_id);
$registrosHoy = (int) $db->single()['total'];

// Desglose por estado
$db->query("
    SELECT 
        estado,
        COUNT(*) as cantidad
    FROM asistencia 
    WHERE creado_por = ? AND DATE(hora_entrada) = CURDATE()
    GROUP BY estado
");
$db->bind(1, $usuario_id);
$detalleEstado = $db->resultset();

$pendientesHoy = 0;
$completadosHoy = 0;

foreach ($detalleEstado as $detalle) {
    match ($detalle['estado']) {
        EstadoAsistencia::PENDIENTE->value => $pendientesHoy = (int) $detalle['cantidad'],
        EstadoAsistencia::COMPLETADO->value => $completadosHoy = (int) $detalle['cantidad'],
        default => null
    };
}

$estadisticas = new EstadisticasDia(
    total: $registrosHoy,
    pendientes: $pendientesHoy,
    completados: $completadosHoy
);

echo json_encode([
    'success' => true,
    'estadisticas' => $estadisticas->toArray()
], JSON_UNESCAPED_UNICODE);