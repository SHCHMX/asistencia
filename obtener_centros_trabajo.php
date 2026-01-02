<?php
declare(strict_types=1);

/**
 * Obtener Centros de Trabajo Asignados al Usuario
 * PHP 8.1+ - Retorna solo los centros que el usuario puede usar
 */

require_once 'session.php';
require_once 'conexion/database.php';

header('Content-Type: application/json; charset=utf-8');

/**
 * DTO para centro de trabajo
 */
final readonly class CentroTrabajo
{
    public function __construct(
        public int $id,
        public string $nombre,
        public ?string $descripcion,
        public ?string $ubicacionReferencia
    ) {}

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'nombre_centro' => $this->nombre,
            'descripcion' => $this->descripcion,
            'ubicacion_referencia' => $this->ubicacionReferencia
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
        'success' => false,
        'error' => $mensaje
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

// Obtener centros de trabajo asignados al usuario
$db->query("
    SELECT 
        ct.id,
        ct.nombre_centro,
        ct.descripcion,
        ct.ubicacion_referencia
    FROM catalogo_centros_trabajo ct
    INNER JOIN usuarios_centros_trabajo uct ON ct.id = uct.centro_trabajo_id
    WHERE uct.usuario_id = ?
      AND uct.activo = 1
      AND ct.activo = 1
    ORDER BY ct.nombre_centro ASC
");
$db->bind(1, $usuario_id);
$centros = $db->resultset();

// Transformar a DTOs
$centrosDTOs = array_map(
    fn(array $centro): array => (new CentroTrabajo(
        id: (int) $centro['id'],
        nombre: $centro['nombre_centro'],
        descripcion: $centro['descripcion'],
        ubicacionReferencia: $centro['ubicacion_referencia']
    ))->toArray(),
    $centros
);

// Último centro usado
$db->query("
    SELECT centro_trabajo
    FROM asistencia 
    WHERE creado_por = ? AND centro_trabajo IS NOT NULL
    ORDER BY hora_entrada DESC
    LIMIT 1
");
$db->bind(1, $usuario_id);
$ultimo = $db->single();

echo json_encode([
    'success' => true,
    'centros_trabajo' => $centrosDTOs,
    'ultimo_usado' => $ultimo['centro_trabajo'] ?? null,
    'total' => count($centrosDTOs)
], JSON_UNESCAPED_UNICODE);