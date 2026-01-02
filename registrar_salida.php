<?php
declare(strict_types=1);

/**
 * Registrar Salida - PHP 8.1+
 * Actualiza un registro existente con los datos de salida
 */

require_once 'session.php';
require_once 'conexion/database.php';
require_once 'funciones_globales.php';
require_once 'enums.php';

// Configurar zona horaria de México (Monterrey)
date_default_timezone_set('America/Monterrey');

header('Content-Type: application/json; charset=utf-8');

const DEBUG_MODE = false;

/**
 * DTO para datos de salida validados
 */
final readonly class DatosSalida
{
    public function __construct(
        public string $registroClave,
        public ?string $comentarios,
        public float $ubicacionLat,
        public float $ubicacionLng
    ) {}
}

/**
 * DTO para registro existente
 */
final readonly class RegistroExistente
{
    public function __construct(
        public int $id,
        public EstadoAsistencia $estado,
        public string $nombreEmpleado
    ) {}
}

/**
 * Resultado del procesamiento de imagen
 */
final readonly class ResultadoImagen
{
    public function __construct(
        public bool $success,
        public ?string $filename = null,
        public ?string $message = null
    ) {}
}

/**
 * Responde con JSON y termina ejecución
 */
function responderJson(bool $success, string $message, array $data = []): never
{
    echo json_encode(array_merge([
        'success' => $success,
        'message' => $message
    ], $data), JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Procesar fotografía de salida en base64
 */
function procesarFotografiaSalida(string $base64_data, int $registro_id): ResultadoImagen
{
    if ($base64_data === '') {
        return new ResultadoImagen(success: false, message: 'No se recibió imagen');
    }
    
    if (!preg_match('/^data:image\/(\w+);base64,/', $base64_data, $type)) {
        return new ResultadoImagen(success: false, message: 'Formato base64 inválido');
    }
    
    $extension = strtolower($type[1]);
    $extension = $extension === 'jpeg' ? 'jpg' : $extension;
    
    $extensiones_permitidas = ['jpg', 'png', 'gif'];
    if (!in_array($extension, $extensiones_permitidas, true)) {
        return new ResultadoImagen(success: false, message: 'Formato no permitido');
    }
    
    $base64_data = substr($base64_data, strpos($base64_data, ',') + 1);
    $imagen_decodificada = base64_decode($base64_data, true);
    
    if ($imagen_decodificada === false) {
        return new ResultadoImagen(success: false, message: 'Error al decodificar');
    }
    
    if (strlen($imagen_decodificada) > 5 * 1024 * 1024) {
        return new ResultadoImagen(success: false, message: 'Imagen muy grande (máx 5MB)');
    }
    
    $nombre_archivo = 'salida_' . time() . ".{$extension}";
    $directorio_registro = __DIR__ . "/uploads/{$registro_id}/";
    
    if (!is_dir($directorio_registro) && !mkdir($directorio_registro, 0755, true)) {
        return new ResultadoImagen(success: false, message: 'Error al crear carpeta');
    }
    
    if (file_put_contents($directorio_registro . $nombre_archivo, $imagen_decodificada)) {
        return new ResultadoImagen(
            success: true,
            filename: "uploads/{$registro_id}/{$nombre_archivo}"
        );
    }
    
    return new ResultadoImagen(success: false, message: 'Error al guardar');
}

// ═══════════════════════════════════════════════════════════════════════════
// PROCESAMIENTO PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════

// Verificar autenticación
if (!sesionActiva()) {
    responderJson(false, 'Usuario no autenticado');
}

// Verificar método POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJson(false, 'Método no permitido');
}

// Verificar token CSRF
if (!validarTokenCSRF($_POST['csrf_token'] ?? null)) {
    responderJson(false, 'Token de seguridad inválido');
}

try {
    // Obtener y validar datos
    $registro_clave = trim($_POST['registro_clave'] ?? '');
    $comentarios_salida = sanitizarTexto($_POST['comentarios_salida'] ?? '', 500);
    $ubicacion_lat = filter_var($_POST['ubicacion_salida_lat'] ?? '', FILTER_VALIDATE_FLOAT);
    $ubicacion_lng = filter_var($_POST['ubicacion_salida_lng'] ?? '', FILTER_VALIDATE_FLOAT);
    
    // Validaciones
    $errores = [];
    
    if ($registro_clave === '') {
        $errores[] = 'No se especificó el registro a actualizar';
    }
    
    if ($ubicacion_lat === false || $ubicacion_lng === false) {
        $errores[] = 'Ubicación GPS inválida';
    } elseif (!validarCoordenadas($ubicacion_lat, $ubicacion_lng)) {
        $errores[] = 'Coordenadas fuera de rango válido';
    }
    
    // Verificar fotografía de salida
    $datos_imagen = $_POST['fotoSalidaConMarcaAgua'] ?? '';
    
    if ($datos_imagen === '') {
        $errores[] = 'La fotografía de salida es requerida';
    }
    
    if (!empty($errores)) {
        responderJson(false, implode('. ', $errores));
    }
    
    // Crear DTO de datos validados
    $datos = new DatosSalida(
        registroClave: $registro_clave,
        comentarios: $comentarios_salida !== '' ? $comentarios_salida : null,
        ubicacionLat: $ubicacion_lat,
        ubicacionLng: $ubicacion_lng
    );
    
    // Conectar a BD
    $database = Database::getInstance();
    $conn = $database->getConnection();
    
    // Obtener ID del usuario
    $correoUsuario = obtenerUsuarioActual();
    $stmt = $conn->prepare("SELECT id FROM usuarios WHERE correoUsuario = :correo LIMIT 1");
    $stmt->execute(['correo' => $correoUsuario]);
    $user = $stmt->fetch();
    
    if (!$user) {
        throw new Exception('Usuario no encontrado');
    }
    
    $usuario_id = (int) $user['id'];
    
    // Verificar que el registro existe y pertenece al usuario
    $stmt = $conn->prepare("
        SELECT registro, estado, nombre_empleado 
        FROM asistencia 
        WHERE clave = :clave AND creado_por = :usuario_id
        LIMIT 1
    ");
    $stmt->execute([
        'clave' => $datos->registroClave,
        'usuario_id' => $usuario_id
    ]);
    $registroData = $stmt->fetch();
    
    if (!$registroData) {
        responderJson(false, 'Registro no encontrado');
    }
    
    $registro = new RegistroExistente(
        id: (int) $registroData['registro'],
        estado: EstadoAsistencia::from($registroData['estado']),
        nombreEmpleado: $registroData['nombre_empleado']
    );
    
    if ($registro->estado === EstadoAsistencia::COMPLETADO) {
        responderJson(false, 'Este registro ya tiene salida registrada');
    }
    
    // Procesar fotografía de salida
    $resultado_upload = procesarFotografiaSalida($datos_imagen, $registro->id);
    
    if (!$resultado_upload->success) {
        responderJson(false, "Error al procesar la fotografía: {$resultado_upload->message}");
    }
    
    // Actualizar registro con datos de salida
    $sql = "UPDATE asistencia SET 
                hora_salida = NOW(),
                foto_salida = :foto_salida,
                ubicacion_salida_lat = :ubicacion_lat,
                ubicacion_salida_lng = :ubicacion_lng,
                comentarios_salida = :comentarios,
                estado = :estado,
                tipo_registro = :tipo_registro
            WHERE registro = :registro_id AND creado_por = :usuario_id";
    
    $stmt = $conn->prepare($sql);
    $stmt->execute([
        'foto_salida' => $resultado_upload->filename,
        'ubicacion_lat' => $datos->ubicacionLat,
        'ubicacion_lng' => $datos->ubicacionLng,
        'comentarios' => $datos->comentarios,
        'estado' => EstadoAsistencia::COMPLETADO->value,
        'tipo_registro' => TipoRegistro::COMPLETADO->value,
        'registro_id' => $registro->id,
        'usuario_id' => $usuario_id
    ]);
    
    responderJson(true, 'Salida registrada correctamente', [
        'data' => [
            'clave' => $datos->registroClave,
            'empleado' => $registro->nombreEmpleado,
            'hora_salida' => date('H:i:s')
        ]
    ]);
    
} catch (Exception $e) {
    if (DEBUG_MODE) {
        error_log('[SALIDA] Error: ' . $e->getMessage());
    }
    responderJson(false, 'Error interno del servidor');
}