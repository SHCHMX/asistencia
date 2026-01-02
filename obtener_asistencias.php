<?php
declare(strict_types=1);

/**
 * Obtener Asistencias - PHP 8.1+
 * Server-side processing para DataTables
 * Muestra registros con entrada y salida unificados
 */

require_once 'session.php';
require_once 'conexion/database.php';
require_once 'enums.php';

// Configurar zona horaria de México (Monterrey)
date_default_timezone_set('America/Monterrey');

header('Content-Type: application/json; charset=utf-8');

/**
 * DTO para parámetros de DataTables
 */
final readonly class DataTablesParams
{
    public function __construct(
        public int $draw,
        public int $start,
        public int $length,
        public string $searchValue,
        public int $orderColumnIndex,
        public string $orderDir,
        public string $filtroJornada,
        public string $filtroEstado,
        public string $filtroFechaInicio,
        public string $filtroFechaFin
    ) {}

    public static function fromPost(): self
    {
        return new self(
            draw: (int) ($_POST['draw'] ?? 0),
            start: (int) ($_POST['start'] ?? 0),
            length: (int) ($_POST['length'] ?? 10),
            searchValue: trim($_POST['search']['value'] ?? ''),
            orderColumnIndex: (int) ($_POST['order'][0]['column'] ?? 0),
            orderDir: strtoupper($_POST['order'][0]['dir'] ?? 'DESC') === 'ASC' ? 'ASC' : 'DESC',
            filtroJornada: $_POST['filtro_jornada'] ?? '',
            filtroEstado: $_POST['filtro_estado'] ?? '',
            filtroFechaInicio: $_POST['filtro_fecha_inicio'] ?? '',
            filtroFechaFin: $_POST['filtro_fecha_fin'] ?? ''
        );
    }
}

/**
 * Responde con error JSON y termina ejecución
 */
function responderErrorJson(string $mensaje, int $codigo = 401): never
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
    responderErrorJson('Sesión expirada', 401);
}

$db = Database::getInstance();
$correoUsuario = obtenerUsuarioActual();

// Obtener ID del usuario
$db->query("SELECT id FROM usuarios WHERE correoUsuario = ? LIMIT 1");
$db->bind(1, $correoUsuario);
$user = $db->single();

if (!$user) {
    responderErrorJson('Usuario no encontrado', 401);
}

$usuario_id = (int) $user['id'];
$params = DataTablesParams::fromPost();

// Columnas de la tabla
$columns = [
    'numero_fila',
    'clave',
    'nombre_empleado',
    'centro_trabajo',
    'jornada',
    'estado',
    'hora_entrada',
    'hora_salida',
    'foto_entrada',
    'foto_salida',
    'creado_usuario'
];

$orderColumnName = $columns[$params->orderColumnIndex] ?? 'numero_fila';
$orderColumn = $orderColumnName === 'numero_fila' ? 'registro' : $orderColumnName;

// Construir condiciones WHERE
$whereConditions = ["creado_por = ?"];
$bindParams = [$usuario_id];

// Búsqueda global
if ($params->searchValue !== '') {
    $searchFields = [
        'clave',
        'nombre_empleado',
        'centro_trabajo',
        'jornada',
        'comentarios_entrada',
        'comentarios_salida',
        'creado_usuario'
    ];
    
    $searchConditions = array_map(
        fn(string $field): string => "{$field} LIKE ?",
        $searchFields
    );
    
    $whereConditions[] = "(" . implode(" OR ", $searchConditions) . ")";
    
    foreach ($searchFields as $_) {
        $bindParams[] = "%{$params->searchValue}%";
    }
}

// Filtro por jornada
if ($params->filtroJornada !== '' && Jornada::isValid($params->filtroJornada)) {
    $whereConditions[] = "jornada = ?";
    $bindParams[] = $params->filtroJornada;
}

// Filtro por estado
if ($params->filtroEstado !== '' && EstadoAsistencia::isValid($params->filtroEstado)) {
    $whereConditions[] = "estado = ?";
    $bindParams[] = $params->filtroEstado;
}

// Filtro por rango de fechas
if ($params->filtroFechaInicio !== '') {
    $whereConditions[] = "DATE(hora_entrada) >= ?";
    $bindParams[] = $params->filtroFechaInicio;
}

if ($params->filtroFechaFin !== '') {
    $whereConditions[] = "DATE(hora_entrada) <= ?";
    $bindParams[] = $params->filtroFechaFin;
}

$whereClause = implode(" AND ", $whereConditions);

// Contar total de registros
$db->query("SELECT COUNT(*) as total FROM asistencia WHERE creado_por = ?");
$db->bind(1, $usuario_id);
$totalRecords = (int) $db->single()['total'];

// Contar registros filtrados
$countQuery = "SELECT COUNT(*) as total FROM asistencia WHERE {$whereClause}";
$db->query($countQuery);

foreach ($bindParams as $index => $value) {
    $db->bind($index + 1, $value);
}

$filteredRecords = (int) $db->single()['total'];

// Consulta principal con numeración
$query = "SELECT 
    ranked.*
FROM (
    SELECT 
        registro,
        clave,
        fecha,
        nombre_empleado,
        centro_trabajo,
        jornada,
        estado,
        DATE_FORMAT(hora_entrada, '%d/%m/%Y %H:%i:%s') as hora_entrada_formato,
        DATE_FORMAT(hora_salida, '%d/%m/%Y %H:%i:%s') as hora_salida_formato,
        TIME_FORMAT(hora_entrada, '%H:%i') as entrada_hora,
        TIME_FORMAT(hora_salida, '%H:%i') as salida_hora,
        foto_entrada,
        foto_salida,
        comentarios_entrada,
        comentarios_salida,
        ubicacion_entrada_lat,
        ubicacion_entrada_lng,
        ubicacion_salida_lat,
        ubicacion_salida_lng,
        CONCAT(creado_usuario, ' - ', DATE_FORMAT(creado_fecha, '%d/%m/%Y %H:%i')) as creado,
        creado_por,
        CASE 
            WHEN hora_salida IS NOT NULL 
            THEN TIMEDIFF(hora_salida, hora_entrada)
            ELSE NULL 
        END as duracion,
        @row_num := @row_num + 1 as numero_fila
    FROM asistencia, (SELECT @row_num := 0) AS r
    WHERE creado_por = ?
    ORDER BY registro ASC
) AS ranked
WHERE ranked.creado_por = ?";

$outerParams = [$usuario_id, $usuario_id];

// Agregar condiciones de filtro
if ($params->searchValue !== '') {
    $searchFields = [
        'ranked.clave',
        'ranked.nombre_empleado',
        'ranked.centro_trabajo',
        'ranked.jornada',
        'ranked.comentarios_entrada',
        'ranked.comentarios_salida',
        'ranked.creado'
    ];
    
    $searchConditions = array_map(
        fn(string $field): string => "{$field} LIKE ?",
        $searchFields
    );
    
    $query .= " AND (" . implode(" OR ", $searchConditions) . ")";
    
    foreach ($searchFields as $_) {
        $outerParams[] = "%{$params->searchValue}%";
    }
}

if ($params->filtroJornada !== '' && Jornada::isValid($params->filtroJornada)) {
    $query .= " AND ranked.jornada = ?";
    $outerParams[] = $params->filtroJornada;
}

if ($params->filtroEstado !== '' && EstadoAsistencia::isValid($params->filtroEstado)) {
    $query .= " AND ranked.estado = ?";
    $outerParams[] = $params->filtroEstado;
}

if ($params->filtroFechaInicio !== '') {
    $query .= " AND ranked.fecha >= ?";
    $outerParams[] = $params->filtroFechaInicio;
}

if ($params->filtroFechaFin !== '') {
    $query .= " AND ranked.fecha <= ?";
    $outerParams[] = $params->filtroFechaFin;
}

// Ordenamiento seguro
$validOrderColumns = ['registro', 'clave', 'nombre_empleado', 'centro_trabajo', 'jornada', 'estado', 'hora_entrada', 'hora_salida'];
$orderColumnSafe = in_array($orderColumn, $validOrderColumns, true)
    ? ($orderColumn === 'registro' ? 'ranked.numero_fila' : "ranked.{$orderColumn}")
    : 'ranked.numero_fila';

$query .= " ORDER BY {$orderColumnSafe} {$params->orderDir}";
$query .= " LIMIT {$params->start}, {$params->length}";

$db->query($query);

foreach ($outerParams as $index => $value) {
    $db->bind($index + 1, $value);
}

$results = $db->resultset();

if (empty($results)) {
    $filteredRecords = 0;
}

// Formatear datos para DataTables
$data = array_map(function (array $row): array {
    return [
        'numero_fila' => (int) $row['numero_fila'],
        'clave' => $row['clave'] ? htmlspecialchars($row['clave']) : '-',
        'registro' => $row['registro'],
        'fecha' => $row['fecha'],
        'nombre_empleado' => htmlspecialchars($row['nombre_empleado']),
        'centro_trabajo' => $row['centro_trabajo'] ? htmlspecialchars($row['centro_trabajo']) : null,
        'jornada' => $row['jornada'],
        'estado' => $row['estado'],
        
        // Entrada
        'hora_entrada' => $row['hora_entrada_formato'],
        'entrada_hora' => $row['entrada_hora'],
        'foto_entrada' => $row['foto_entrada'] ? htmlspecialchars($row['foto_entrada']) : null,
        'comentarios_entrada' => $row['comentarios_entrada'] ? htmlspecialchars($row['comentarios_entrada']) : null,
        'ubicacion_entrada' => "{$row['ubicacion_entrada_lat']}, {$row['ubicacion_entrada_lng']}",
        
        // Salida
        'hora_salida' => $row['hora_salida_formato'],
        'salida_hora' => $row['salida_hora'],
        'foto_salida' => $row['foto_salida'] ? htmlspecialchars($row['foto_salida']) : null,
        'comentarios_salida' => $row['comentarios_salida'] ? htmlspecialchars($row['comentarios_salida']) : null,
        'ubicacion_salida' => $row['ubicacion_salida_lat'] 
            ? "{$row['ubicacion_salida_lat']}, {$row['ubicacion_salida_lng']}" 
            : null,
        
        // Duración
        'duracion' => $row['duracion'],
        
        'creado' => htmlspecialchars($row['creado'])
    ];
}, $results);

// Respuesta JSON
echo json_encode([
    'draw' => $params->draw,
    'recordsTotal' => $totalRecords,
    'recordsFiltered' => $filteredRecords,
    'data' => $data
], JSON_UNESCAPED_UNICODE);