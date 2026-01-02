<?php
/**
 * Obtener Registros Pendientes de Salida
 * Lista empleados con entrada pero sin salida del día
 * VERSIÓN CON MANEJO ROBUSTO DE ERRORES
 */

require_once 'session.php';
require_once 'conexion/database.php';

// Configurar zona horaria de México (Monterrey)
date_default_timezone_set('America/Monterrey');

// IMPORTANTE: Siempre devolver JSON
header('Content-Type: application/json; charset=utf-8');

// Modo de depuración (cambiar a false en producción)
define('DEBUG_MODE', false);

// Función para respuesta de error
function responderError($mensaje, $codigo = 500, $debug = null) {
    http_response_code($codigo);
    $response = [
        'success' => false,
        'error' => $mensaje,
        'registros' => [],
        'resumen' => [
            'total_dia' => 0,
            'pendientes' => 0,
            'completados' => 0
        ]
    ];
    
    if (DEBUG_MODE && $debug !== null) {
        $response['debug'] = $debug;
    }
    
    echo json_encode($response, JSON_UNESCAPED_UNICODE);
    exit();
}

// Envolver todo en try-catch global
try {
    
    // Verificar sesión
    if (!isset($_SESSION["correoUsuario"])) {
        responderError('Sesion expirada', 401);
    }
    
    $db = Database::getInstance();
    
    // Obtener ID del usuario
    $correoUsuario = $_SESSION['correoUsuario'];
    
    $db->query("SELECT id FROM usuarios WHERE correoUsuario = ? LIMIT 1");
    $db->bind(1, $correoUsuario);
    $user = $db->single();
    
    if (!$user) {
        responderError('Usuario no encontrado', 401);
    }
    
    $usuario_id = $user['id'];
    
    // Filtros opcionales
    $filtro_fecha = isset($_GET['fecha']) ? $_GET['fecha'] : date('Y-m-d');
    $filtro_jornada = isset($_GET['jornada']) ? $_GET['jornada'] : '';
    
    // Validar formato de fecha
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $filtro_fecha)) {
        $filtro_fecha = date('Y-m-d');
    }
    
    // Construir consulta
    $whereConditions = [
        "creado_por = ?",
        "estado = 'pendiente'",
        "DATE(hora_entrada) = ?"
    ];
    $params = [$usuario_id, $filtro_fecha];
    
    if (!empty($filtro_jornada)) {
        $whereConditions[] = "jornada = ?";
        $params[] = $filtro_jornada;
    }
    
    $whereClause = implode(" AND ", $whereConditions);
    
    $query = "SELECT 
        clave,
        nombre_empleado,
        centro_trabajo,
        jornada,
        estado,
        TIME_FORMAT(hora_entrada, '%H:%i') as hora_entrada,
        foto_entrada,
        comentarios_entrada,
        ubicacion_entrada_lat,
        ubicacion_entrada_lng,
        DATE_FORMAT(hora_entrada, '%d/%m/%Y') as fecha_formato,
        DATE_FORMAT(hora_entrada, '%Y-%m-%d %H:%i:%s') as hora_entrada_completa
    FROM asistencia 
    WHERE {$whereClause}
    ORDER BY hora_entrada DESC";
    
    $db->query($query);
    
    foreach ($params as $index => $value) {
        $db->bind($index + 1, $value);
    }
    
    $resultados = $db->resultset();
    
    // Contar totales del día
    $db->query("
        SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
            SUM(CASE WHEN estado = 'completado' THEN 1 ELSE 0 END) as completados
        FROM asistencia 
        WHERE creado_por = ? AND DATE(hora_entrada) = ?
    ");
    $db->bind(1, $usuario_id);
    $db->bind(2, $filtro_fecha);
    $conteos = $db->single();
    
    // Formatear datos
    $data = [];
    foreach ($resultados as $row) {
        $data[] = [
            'clave' => $row['clave'],
            'nombre_empleado' => htmlspecialchars($row['nombre_empleado']),
            'centro_trabajo' => htmlspecialchars($row['centro_trabajo'] ?? ''),
            'jornada' => $row['jornada'],
            'hora_entrada' => $row['hora_entrada'],
            'foto_entrada' => $row['foto_entrada'],
            'comentarios' => $row['comentarios_entrada'] ? htmlspecialchars($row['comentarios_entrada']) : null,
            'ubicacion' => $row['ubicacion_entrada_lat'] . ', ' . $row['ubicacion_entrada_lng'],
            'fecha' => $row['fecha_formato'],
            'tiempo_transcurrido' => calcularTiempoTranscurrido($row['hora_entrada_completa'])
        ];
    }
    
    // Respuesta exitosa
    $response = [
        'success' => true,
        'fecha' => $filtro_fecha,
        'resumen' => [
            'total_dia' => intval($conteos['total'] ?? 0),
            'pendientes' => intval($conteos['pendientes'] ?? 0),
            'completados' => intval($conteos['completados'] ?? 0)
        ],
        'registros' => $data
    ];
    
    echo json_encode($response, JSON_UNESCAPED_UNICODE);
    
} catch (PDOException $e) {
    // Error de base de datos
    if (DEBUG_MODE) {
        responderError('Error de base de datos: ' . $e->getMessage(), 500, ['exception' => $e->getMessage()]);
    } else {
        responderError('Error al consultar datos', 500);
    }
} catch (Exception $e) {
    // Cualquier otro error
    if (DEBUG_MODE) {
        responderError('Error: ' . $e->getMessage(), 500, ['exception' => $e->getMessage()]);
    } else {
        responderError('Error interno del servidor', 500);
    }
}

/**
 * Calcula tiempo transcurrido desde la hora de entrada
 */
function calcularTiempoTranscurrido($horaEntradaCompleta) {
    try {
        if (empty($horaEntradaCompleta)) {
            return 'N/A';
        }
        
        $entrada = strtotime($horaEntradaCompleta);
        if ($entrada === false) {
            return 'N/A';
        }
        
        $ahora = time();
        $diferencia = $ahora - $entrada;
        
        if ($diferencia < 0) return '0h 0m';
        
        $horas = floor($diferencia / 3600);
        $minutos = floor(($diferencia % 3600) / 60);
        
        return "{$horas}h {$minutos}m";
    } catch (Exception $e) {
        return 'N/A';
    }
}
?>