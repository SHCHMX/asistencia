<?php
declare(strict_types=1);

/**
 * Login - PHP 8.1+
 * Con bloqueo por usuario y readonly classes
 */

require_once 'session.php';

// Redirigir si ya hay sesión activa
if (sesionActiva()) {
    header('Location: index.php');
    exit;
}

require_once 'conexion/database.php';
require_once 'funciones_globales.php';

/**
 * DTO para credenciales de usuario validadas
 */
final readonly class CredencialesUsuario
{
    public function __construct(
        public int $id,
        public string $correo,
        public string $rol
    ) {}
}

/**
 * Clase para manejo de autenticación
 */
final class Autenticador
{
    public function __construct(
        private readonly PDO $conexion
    ) {}

    /**
     * Conecta a la base de datos
     */
    public static function crearConexion(): PDO
    {
        $dsn = sprintf(
            'mysql:host=%s;dbname=%s;charset=utf8mb4',
            DB_HOST,
            DB_NAME
        );
        
        return new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false
        ]);
    }

    /**
     * Valida credenciales de usuario
     */
    public function validarCredenciales(string $correo, string $password): ?CredencialesUsuario
    {
        $stmt = $this->conexion->prepare(
            "SELECT id, correoUsuario, contrasenaUsuario, acceso, rol 
             FROM usuarios 
             WHERE correoUsuario = :correo AND acceso = 'activo' AND rol = 'Editor'
             LIMIT 1"
        );
        $stmt->execute(['correo' => $correo]);
        $usuario = $stmt->fetch();
        
        if ($usuario && password_verify($password, $usuario['contrasenaUsuario'])) {
            return new CredencialesUsuario(
                id: (int) $usuario['id'],
                correo: $usuario['correoUsuario'],
                rol: $usuario['rol']
            );
        }
        
        return null;
    }
}

/**
 * Genera mensajes HTML según parámetro GET
 */
function obtenerMensajeEstado(): string
{
    return match ($_GET['msg'] ?? '') {
        'timeout' => '<div class="alert alert-warning text-center p-2 mb-3" role="alert">
            <i class="bi bi-clock-history me-1"></i>
            <span style="font-size: 14px;">Tu sesión expiró por inactividad.</span>
        </div>',
        'logout' => '<div class="alert alert-success text-center p-2 mb-3" role="alert">
            <i class="bi bi-check-circle me-1"></i>
            <span style="font-size: 14px;">Sesión cerrada correctamente.</span>
        </div>',
        default => ''
    };
}

/**
 * Genera mensaje de error HTML
 */
function mensajeError(string $texto, string $tipo = 'danger'): string
{
    return sprintf(
        '<div class="alert alert-%s text-center p-1" role="alert"><span style="font-size: 14px;">%s</span></div>',
        $tipo,
        $texto
    );
}

// Generar token CSRF
$csrf_token = generarTokenCSRF();
$csrf_token_expiration = obtenerTiempoRestanteCSRF();

// ===============================================
// PROCESAMIENTO DEL FORMULARIO
// ===============================================

$message = obtenerMensajeEstado();

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['login'])) {
    $correo = trim($_POST['correoUsuario'] ?? '');
    $password = $_POST['contrasenaUsuario'] ?? '';
    
    try {
        // Validar CSRF
        if (!validarTokenCSRF($_POST['csrf_token'] ?? null)) {
            $message = mensajeError('Token de seguridad inválido. Recargando...')
                . '<script>setTimeout(() => window.location.href = "login.php", 2000);</script>';
        }
        // Validar campos vacíos
        elseif ($correo === '' || $password === '') {
            $message = mensajeError('TODOS LOS CAMPOS SON REQUERIDOS.');
        }
        // Validar formato de correo
        elseif (!validarCorreo($correo)) {
            $message = mensajeError('INGRESA UN CORREO VÁLIDO.', 'warning');
        }
        else {
            // Verificar si el usuario está bloqueado
            $bloqueo = verificarBloqueoUsuario($correo);
            
            if ($bloqueo?->bloqueado) {
                mostrarPaginaBloqueo($bloqueo->tiempoRestante, $correo);
            }
            
            // Intentar login
            $autenticador = new Autenticador(Autenticador::crearConexion());
            $usuario = $autenticador->validarCredenciales($correo, $password);
            
            if ($usuario !== null) {
                // LOGIN EXITOSO
                session_regenerate_id(true);
                
                $_SESSION['correoUsuario'] = $usuario->correo;
                $_SESSION['usuario_id'] = $usuario->id;
                $_SESSION['session_start_time'] = time();
                
                // Resetear intentos fallidos
                resetearIntentosFallidos($correo);
                
                // Regenerar CSRF
                regenerarTokenCSRF();

                header('Location: index.php');
                exit;
            }
            
            // LOGIN FALLIDO
            incrementarIntentosFallidos($correo);
            
            // Verificar si acaba de ser bloqueado
            $bloqueo = verificarBloqueoUsuario($correo);
            if ($bloqueo?->bloqueado) {
                mostrarPaginaBloqueo($bloqueo->tiempoRestante, $correo);
            }
            
            $message = mensajeError('USUARIO O CONTRASEÑA INCORRECTOS.');
        }
    } catch (PDOException $e) {
        error_log("[LOGIN] Error: {$e->getMessage()}");
        $message = mensajeError('Error al procesar la solicitud.');
    }
}
?>
<!DOCTYPE html>
<html lang="es-MX">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=0">
    <title>EXPAY - Login</title>
    <meta name="description" content="Login - Registro de Pagos">
    <meta name="author" content="SCH - Sergio Cedillo Herrera">
    <link rel="icon" href="activos/img/favicon.png" type="image/png">
    <link rel="stylesheet" href="librerias/bootstrap/5.3.3/css/bootstrap.min.css">
    <link rel="stylesheet" href="activos/icons/font/bootstrap-icons.min.css">
    <link rel="stylesheet" href="librerias/adicional.css">
    <link rel="stylesheet" href="librerias/fonts.css">
</head>

<body class="bg-light text-khand-regular" style="overflow: hidden;" disableImageDrag>
    <div id="modalesExternos"></div>

    <div class="container d-flex justify-content-center align-items-center vh-100">
        <div class="card shadow p-4 rounded-4 mb-2" style="min-width: 250px; max-width: 350px; width: 100%; border: none;">
            <form method="post">
                <input type="hidden" name="csrf_token" id="csrf_token" value="<?= htmlspecialchars($csrf_token) ?>">
                <input type="hidden" id="csrf_token_expiration" value="<?= $csrf_token_expiration ?>">

                <div class="text-center mb-3">
                    <img src="activos/img/logotipomenu.png" alt="Logo" class="mb-2" style="max-width: 130px;">
                    <h5 class="fw-bold text-primary">Registro de Pagos</h5>
                </div>

                <?= $message ?>

                <div class="form-floating mb-3">
                    <input type="email" name="correoUsuario" id="correoUsuario" 
                           maxlength="100" class="form-control" 
                           placeholder="Correo electrónico" required autofocus>
                    <label for="correoUsuario">Correo electrónico</label>
                </div>

                <div class="form-floating mb-3">
                    <input type="password" name="contrasenaUsuario" id="contrasenaUsuario" 
                           maxlength="20" class="form-control" 
                           placeholder="Contraseña" required>
                    <label for="contrasenaUsuario">Contraseña</label>
                </div>

                <button type="submit" name="login" class="btn btn-primary w-100 py-2">
                    <i class="bi bi-box-arrow-in-right me-1"></i> Iniciar sesión
                </button>
            </form>

            <div class="text-center mt-4 small text-muted">
                <div>EXPAY</div>
                <div>&copy; Derechos Reservados 2025</div>
            </div>
            
            <div class="col-sm mt-3">
                <div class="bg-warning-subtle border border-warning rounded-3 shadow-sm p-3">
                    <div class="text-center mb-2">
                        <span class="fw-semibold text-dark">
                            <i class="bi bi-exclamation-triangle"></i> Al hacer clic en <strong>'Iniciar sesión'</strong> aceptas:
                        </span>
                    </div>
                    <div class="row text-center">
                        <div class="col">
                            <button type="button" class="btn btn-link text-dark p-0" data-bs-toggle="modal" data-bs-target="#PoliticaDePrivacidadModal">
                                Política de privacidad
                            </button>
                        </div>
                        <div class="col">
                            <button type="button" class="btn btn-link text-dark p-0" data-bs-toggle="modal" data-bs-target="#TerminosDeServicioModal">
                                Términos de servicio
                            </button>
                        </div>
                        <div class="col">
                            <button type="button" class="btn btn-link text-dark p-0" data-bs-toggle="modal" data-bs-target="#AvisoLegalModal">
                                Aviso Legal
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <script src="librerias/jquery/jquery-3.7.1.js"></script>
    <script src="librerias/bootstrap/5.3.3/js/bootstrap.bundle.min.js"></script>
    <script src="librerias/adicional.js"></script>

    <script>
        document.addEventListener('DOMContentLoaded', () => {
            let remaining = parseInt(document.getElementById('csrf_token_expiration').value, 10);
            
            setInterval(() => {
                if (--remaining <= 0) {
                    window.location.reload();
                }
            }, 1000);
        });
    </script>
</body>
</html>