<?php
declare(strict_types=1);

/**
 * Procesar Asistencia - PHP 8.1+
 * Solo crea registros de ENTRADA (estado = pendiente)
 * La salida se registra con registrar_salida.php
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
 * DTO para datos de entrada validados
 */
final readonly class DatosEntrada
{
    public function __construct(
        public string $nombreEmpleado,
        public string $centroTrabajo,
        public Jornada $jornada,
        public ?string $comentarios,
        public float $ubicacionLat,
        public float $ubicacionLng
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
 * Genera una clave alfanumérica única
 */
function generarClaveUnica(PDO $conn, int $longitud = 6): string
{
    $caracteres = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $caracteresLength = strlen($caracteres);
    
    for ($intento = 0; $intento < 10; $intento++) {
        $clave = '';
        
        for ($i = 0; $i < $longitud; $i++) {
            $clave .= $caracteres[random_int(0, $caracteresLength - 1)];
        }
        
        $stmt = $conn->prepare("SELECT COUNT(*) FROM asistencia WHERE clave = :clave");
        $stmt->bindParam(':clave', $clave);
        $stmt->execute();
        
        if ($stmt->fetchColumn() === 0) {
            return $clave;
        }
    }
    
    return strtoupper(substr(md5(uniqid((string) mt_rand(), true)), 0, $longitud));
}

/**
 * Valida y crea DTO de datos de entrada
 */
function validarDatosEntrada(): DatosEntrada|array
{
    $errores = [];
    
    $nombreEmpleado = sanitizarTexto($_POST['nombre_empleado'] ?? '', 100);
    $centroTrabajo = sanitizarTexto($_POST['centro_trabajo'] ?? '', 100);
    $jornadaStr = trim($_POST['jornada'] ?? '');
    $comentarios = sanitizarTexto($_POST['comentarios'] ?? '', 500);
    $ubicacionLat = filter_var($_POST['ubicacion_lat'] ?? '', FILTER_VALIDATE_FLOAT);
    $ubicacionLng = filter_var($_POST['ubicacion_lng'] ?? '', FILTER_VALIDATE_FLOAT);
    
    // Validar nombre
    if ($nombreEmpleado === '') {
        $errores[] = 'El nombre del empleado es requerido';
    } elseif (strlen($nombreEmpleado) < 15) {
        $errores[] = 'El nombre debe tener al menos 15 caracteres';
    }
    
    // Validar centro de trabajo
    if ($centroTrabajo === '') {
        $errores[] = 'El centro de trabajo es requerido';
    } elseif (strlen($centroTrabajo) < 3) {
        $errores[] = 'El centro de trabajo debe tener al menos 3 caracteres';
    }
    
    // Validar jornada
    $jornada = Jornada::tryFrom($jornadaStr);
    if ($jornada === null) {
        $errores[] = 'Jornada inválida';
    }
    
    // Validar coordenadas
    if ($ubicacionLat === false || $ubicacionLng === false) {
        $errores[] = 'Ubicación GPS inválida';
    } elseif (!validarCoordenadas($ubicacionLat, $ubicacionLng)) {
        $errores[] = 'Coordenadas fuera de rango válido';
    }
    
    if (!empty($errores)) {
        return $errores;
    }
    
    return new DatosEntrada(
        nombreEmpleado: $nombreEmpleado,
        centroTrabajo: $centroTrabajo,
        jornada: $jornada,
        comentarios: $comentarios !== '' ? $comentarios : null,
        ubicacionLat: $ubicacionLat,
        ubicacionLng: $ubicacionLng
    );
}

/**
 * Procesar fotografía en formato base64
 */
function procesarFotografiaBase64(string $base64_data, int $registro_id, string $tipo = 'entrada'): ResultadoImagen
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
    
    $nombre_archivo = "{$tipo}_" . time() . ".{$extension}";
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

/**
 * Procesar fotografía desde archivo
 */
function procesarFotografiaArchivo(array $file, int $registro_id, string $tipo = 'entrada'): ResultadoImagen
{
    if ($file['error'] !== UPLOAD_ERR_OK) {
        return new ResultadoImagen(success: false, message: "Error en upload: {$file['error']}");
    }
    
    $tipos_permitidos = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mime_type = finfo_file($finfo, $file['tmp_name']);
    finfo_close($finfo);
    
    if (!in_array($mime_type, $tipos_permitidos, true)) {
        return new ResultadoImagen(success: false, message: 'Formato no permitido');
    }
    
    if ($file['size'] > 5 * 1024 * 1024) {
        return new ResultadoImagen(success: false, message: 'Imagen muy grande (máx 5MB)');
    }
    
    $extension = pathinfo($file['name'], PATHINFO_EXTENSION);
    $nombre_archivo = "{$tipo}_" . time() . ".{$extension}";
    $directorio_registro = __DIR__ . "/uploads/{$registro_id}/";
    
    if (!is_dir($directorio_registro) && !mkdir($directorio_registro, 0755, true)) {
        return new ResultadoImagen(success: false, message: 'Error al crear carpeta');
    }
    
    if (move_uploaded_file($file['tmp_name'], $directorio_registro . $nombre_archivo)) {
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
    $response = ['success' => false, 'message' => 'Token de seguridad inválido'];
    
    if (DEBUG_MODE) {
        $response['debug'] = [
            'csrf_enviado' => isset($_POST['csrf_token']),
            'csrf_sesion' => isset($_SESSION['csrf_token'])
        ];
    }
    
    echo json_encode($response);
    exit;
}

try {
    // Validar datos de entrada
    $datosValidados = validarDatosEntrada();
    
    if (is_array($datosValidados)) {
        responderJson(false, implode('. ', $datosValidados));
    }
    
    // Verificar fotografía
    $datos_imagen = null;
    $tipo_imagen = null;
    
    if (!empty($_POST['fotografiaConMarcaAgua'])) {
        $datos_imagen = $_POST['fotografiaConMarcaAgua'];
        $tipo_imagen = 'base64';
    } elseif (isset($_FILES['fotografia']) && $_FILES['fotografia']['error'] !== UPLOAD_ERR_NO_FILE) {
        $datos_imagen = $_FILES['fotografia'];
        $tipo_imagen = 'file';
    }
    
    if ($datos_imagen === null) {
        responderJson(false, 'La fotografía es requerida');
    }
    
    // Conectar a BD
    $correoUsuario = obtenerUsuarioActual();
    $database = Database::getInstance();
    $conn = $database->getConnection();
    
    // Obtener ID del usuario
    $stmt = $conn->prepare("SELECT id FROM usuarios WHERE correoUsuario = :correo LIMIT 1");
    $stmt->execute(['correo' => $correoUsuario]);
    $user = $stmt->fetch();
    
    if (!$user) {
        throw new Exception('Usuario no encontrado');
    }
    
    $usuario_id = (int) $user['id'];
    
    // Generar clave única
    $clave = generarClaveUnica($conn);
    
    // Insertar registro de entrada
    $sql = "INSERT INTO asistencia 
            (clave, nombre_empleado, tipo_registro, centro_trabajo, jornada, estado,
             foto_entrada, comentarios_entrada, 
             ubicacion_entrada_lat, ubicacion_entrada_lng, 
             creado_por, creado_usuario) 
            VALUES 
            (:clave, :nombre_empleado, :tipo_registro, :centro_trabajo, :jornada, :estado,
             NULL, :comentarios, 
             :ubicacion_lat, :ubicacion_lng, 
             :creado_por, :creado_usuario)";
    
    $stmt = $conn->prepare($sql);
    $stmt->execute([
        'clave' => $clave,
        'nombre_empleado' => $datosValidados->nombreEmpleado,
        'tipo_registro' => TipoRegistro::ENTRADA->value,
        'centro_trabajo' => $datosValidados->centroTrabajo,
        'jornada' => $datosValidados->jornada->value,
        'estado' => EstadoAsistencia::PENDIENTE->value,
        'comentarios' => $datosValidados->comentarios,
        'ubicacion_lat' => $datosValidados->ubicacionLat,
        'ubicacion_lng' => $datosValidados->ubicacionLng,
        'creado_por' => $usuario_id,
        'creado_usuario' => $correoUsuario
    ]);
    
    $registro_id = (int) $conn->lastInsertId();
    
    if (DEBUG_MODE) {
        error_log("[ENTRADA] Registro creado ID: {$registro_id}, Clave: {$clave}");
    }
    
    // Procesar fotografía de entrada
    $ruta_fotografia = null;
    
    $resultado_upload = match ($tipo_imagen) {
        'base64' => procesarFotografiaBase64($datos_imagen, $registro_id, 'entrada'),
        'file' => procesarFotografiaArchivo($datos_imagen, $registro_id, 'entrada'),
        default => new ResultadoImagen(success: false, message: 'Tipo de imagen desconocido')
    };
    
    if ($resultado_upload->success) {
        $ruta_fotografia = $resultado_upload->filename;
        
        // Actualizar registro con ruta de foto
        $stmt = $conn->prepare("UPDATE asistencia SET foto_entrada = :foto WHERE registro = :id");
        $stmt->execute([
            'foto' => $ruta_fotografia,
            'id' => $registro_id
        ]);
    } elseif (DEBUG_MODE) {
        error_log("[ENTRADA] Error foto: {$resultado_upload->message}");
    }
    
    // Respuesta exitosa
    responderJson(true, 'Entrada registrada correctamente', [
        'clave' => $clave,
        'data' => [
            'registro' => $registro_id,
            'clave' => $clave,
            'empleado' => $datosValidados->nombreEmpleado,
            'centro_trabajo' => $datosValidados->centroTrabajo,
            'hora' => date('H:i:s'),
            'foto' => $ruta_fotografia
        ]
    ]);
    
} catch (Exception $e) {
    if (DEBUG_MODE) {
        error_log('[ENTRADA] Error: ' . $e->getMessage());
    }
    responderJson(false, 'Error al procesar la solicitud');
}