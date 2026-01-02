<?php
/**
 * Sistema de Asistencia - Página Principal
 * VERSIÓN UNIFICADA: Entrada/Salida en un solo registro
 * Bootstrap 5.3
 */

require_once 'session.php';
require_once 'conexion/database.php';
require_once 'funciones_globales.php';

if(!isset($_SESSION["correoUsuario"])) {
    header("location: login.php");
    exit();
}

$db = Database::getInstance();
$correoUsuario = htmlspecialchars($_SESSION["correoUsuario"]);

$query = "SELECT * FROM usuarios WHERE correoUsuario = :correoUsuario AND acceso = 'activo' AND rol = 'Editor'";
$db->query($query);
$db->bind(':correoUsuario', $correoUsuario);
$user = $db->single();

if(!$user) {
    unset($_SESSION["correoUsuario"]);
    session_destroy();
    header("location: login.php?error=session_invalid");
    exit();
}

$nombredeusuario = $user['nombredeusuario'];
$rol = $user['rol'];
$csrf_token = generarTokenCSRF();
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="theme-color" content="#1a56db">
    <title>Asistencia</title>
    
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
    <link rel="stylesheet" href="https://cdn.datatables.net/2.1.8/css/dataTables.bootstrap5.min.css">
    <link rel="stylesheet" href="https://cdn.datatables.net/responsive/3.0.3/css/responsive.bootstrap5.min.css">
    
    <style>
        :root {
            --color-primary: #1a56db;
            --color-primary-dark: #1e40af;
            --color-success: #047857;
            --color-danger: #b91c1c;
            --color-warning: #b45309;
            --color-info: #0369a1;
            --color-dark: #1f2937;
            --color-muted: #6b7280;
        }
        
        .bottom-nav { padding-bottom: env(safe-area-inset-bottom); }
        main { padding-bottom: 90px; }
        .rounded-4 { border-radius: 1rem !important; }
        
        /* Badges de jornada */
        .badge-diurna { background-color: #ca8a04 !important; color: #fff !important; }
        .badge-nocturna { background-color: #1f2937 !important; color: #fff !important; }
        .badge-vespertina { background-color: #0369a1 !important; color: #fff !important; }
        .badge-24x24 { background-color: #b91c1c !important; color: #fff !important; }
        
        /* Badges de estado */
        .badge-pendiente { background-color: #f59e0b !important; color: #000 !important; }
        .badge-completado { background-color: #10b981 !important; color: #fff !important; }
        
        /* Cards */
        .card-registro { border-left: 4px solid var(--color-primary); }
        .card-registro.pendiente { border-left-color: #f59e0b; }
        .card-registro.completado { border-left-color: #10b981; }
        
        /* Cards de pendientes en modal salida */
        .card-pendiente {
            cursor: pointer;
            transition: all 0.2s ease;
            border-left: 3px solid #ffc107;
        }
        .card-pendiente:hover {
            border-left-color: #dc3545;
            background-color: #fff5f5;
        }
        .card-pendiente.selected {
            border-left-color: #dc3545;
            background-color: #fee2e2;
        }
        
        /* DataTables */
        .dataTables_wrapper .dataTables_info { font-size: 0.75rem; color: var(--color-muted); }
        .dataTables_wrapper .dataTables_paginate .paginate_button { padding: 0.25rem 0.5rem; font-size: 0.75rem; }
        
        #vistaCards {
            max-height: calc(100vh - 240px);
            overflow-y: auto;
            -webkit-overflow-scrolling: touch;
        }
        
        .text-truncate-2 {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        
        /* GPS icon animation */
        @keyframes pulse-white {
            0% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.4); }
            70% { box-shadow: 0 0 0 8px rgba(255, 255, 255, 0); }
            100% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0); }
        }
        #geolocationIcon { animation: pulse-white 2s infinite; }
        #searchInput::placeholder { color: #9ca3af; font-weight: 400; }

        /* ═══════════════════════════════════════════════════════════════════ */
/* ESTILOS PARA SISTEMA DE NOTIFICACIONES */
/* ═══════════════════════════════════════════════════════════════════ */

/* Animación de pulso para el badge de alertas */
@keyframes pulse {
    0%, 100% { 
        transform: translate(-50%, -50%) scale(1); 
        opacity: 1; 
    }
    50% { 
        transform: translate(-50%, -50%) scale(1.1); 
        opacity: 0.8; 
    }
}

/* Estilos para el botón de alertas */
#btnAlertas {
    position: relative;
    transition: all 0.2s ease;
}

#btnAlertas:hover {
    transform: scale(1.05);
    box-shadow: 0 4px 8px rgba(0,0,0,0.15) !important;
}

#badgeAlertas {
    font-size: 0.65rem;
    padding: 0.25em 0.5em;
    min-width: 1.5rem;
}

/* Estilos para cards de alerta */
.card-alerta-critica {
    animation: shake 0.5s;
    animation-iteration-count: 1;
}

@keyframes shake {
    0%, 100% { transform: translateX(0); }
    10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
    20%, 40%, 60%, 80% { transform: translateX(5px); }
}

/* Toast container para notificaciones */
.toast-container {
    z-index: 9999 !important;
}

.toast {
    backdrop-filter: blur(10px);
}

/* Offcanvas personalizado */
.offcanvas {
    max-width: 400px;
}

@media (max-width: 576px) {
    .offcanvas {
        width: 100% !important;
        max-width: 100%;
    }
}

/* Scroll suave para el contenido de alertas */
#panelAlertasContenido {
    scroll-behavior: smooth;
}

#panelAlertasContenido::-webkit-scrollbar {
    width: 6px;
}

#panelAlertasContenido::-webkit-scrollbar-track {
    background: #f1f1f1;
    border-radius: 10px;
}

#panelAlertasContenido::-webkit-scrollbar-thumb {
    background: #888;
    border-radius: 10px;
}

#panelAlertasContenido::-webkit-scrollbar-thumb:hover {
    background: #555;
}
    </style>
</head>
  
<body class="bg-light">
    
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- HEADER PRINCIPAL -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <header class="bg-primary bg-gradient shadow-lg pb-4 pt-3" style="background: linear-gradient(180deg, #1a56db 0%, #1e40af 100%) !important;">
    <div class="container-fluid px-4">
        
        <!-- Usuario y GPS -->
        <div class="d-flex justify-content-between align-items-center mb-4">
            <div class="d-flex align-items-center">
                <div class="position-relative">
                    <div class="rounded-circle bg-white p-1 shadow-sm">
                        <div class="rounded-circle bg-primary d-flex align-items-center justify-content-center text-white fw-bold" style="width: 42px; height: 42px; font-size: 1.2rem;">
                            <?php echo strtoupper(substr($nombredeusuario, 0, 1)); ?>
                        </div>
                    </div>
                    <span class="position-absolute bottom-0 end-0 badge border border-2 border-white rounded-circle bg-success p-1">
                        <span class="visually-hidden">Online</span>
                    </span>
                </div>
                <div class="ms-3">
                    <h2 class="h6 mb-0 fw-bold text-white">Hola, <?php echo explode(' ', trim($nombredeusuario))[0]; ?></h2>
                    <p class="small text-white text-opacity-75 mb-0" id="fechaActual" style="font-size: 0.7rem;"></p>
                </div>
            </div>
            <div id="geolocationIcon" class="bg-white bg-opacity-10 border border-white border-opacity-25 rounded-pill px-3 py-1 text-white d-flex align-items-center gap-2 shadow-sm" data-bs-toggle="tooltip" title="Esperando GPS...">
                <div class="spinner-grow spinner-grow-sm text-info" role="status" style="width: 8px; height: 8px;"></div>
                <span class="fw-bold text-uppercase" style="font-size: 0.65rem; letter-spacing: 0.5px;">Cargando...</span>
            </div>
            <div class="position-relative ms-2">
    <button id="btnAlertas" class="btn btn-light btn-sm rounded-pill shadow-sm" 
            data-bs-toggle="offcanvas" 
            data-bs-target="#offcanvasAlertas"
            title="Ver alertas">
        <i id="iconoAlertas" class="bi bi-bell text-muted"></i>
        <span id="badgeAlertas" class="badge bg-danger position-absolute top-0 start-100 translate-middle rounded-pill d-none">
            0
        </span>
    </button>
</div>
        </div>

        <!-- Estadísticas -->
        <div class="row g-2 mb-4">
            <!-- Registros del Día -->
            <div class="col-4">
                <div class="bg-white bg-opacity-10 border border-white border-opacity-25 rounded-4 p-2 shadow-sm">
                    <div class="text-center">
                        <div class="mb-1">
                            <i class="bi bi-calendar-check text-white" style="font-size: 1.2rem;"></i>
                        </div>
                        <h3 class="h2 mb-0 fw-bold text-white" id="registrosHoy">0</h3>
                        <span class="d-block text-white text-opacity-75 small fw-bold" style="font-size: 0.55rem;">DEL DÍA</span>
                    </div>
                </div>
            </div>
            
            <!-- Pendientes - Clickeable -->
            <div class="col-4">
                <div class="bg-white bg-opacity-10 border border-warning border-opacity-50 rounded-4 p-2 shadow-sm cursor-pointer" 
                     id="cardPendientes" 
                     role="button"
                     style="transition: all 0.2s ease; cursor: pointer;"
                     onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.3)';"
                     onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='';">
                    <div class="text-center">
                        <div class="mb-1">
                            <i class="bi bi-clock-fill text-warning" style="font-size: 1.2rem;"></i>
                        </div>
                        <h3 class="h2 mb-0 fw-bold text-warning" id="pendientesHoy">0</h3>
                        <span class="d-block text-white text-opacity-75 small fw-bold" style="font-size: 0.55rem;">PENDIENTES</span>
                    </div>
                </div>
            </div>
            
            <!-- Completados -->
            <div class="col-4">
                <div class="bg-white bg-opacity-10 border border-success border-opacity-50 rounded-4 p-2 shadow-sm">
                    <div class="text-center">
                        <div class="mb-1">
                            <i class="bi bi-check-circle-fill text-success" style="font-size: 1.2rem;"></i>
                        </div>
                        <h3 class="h2 mb-0 fw-bold text-success" id="completadosHoy">0</h3>
                        <span class="d-block text-white text-opacity-75 small fw-bold" style="font-size: 0.55rem;">COMPLETADOS</span>
                    </div>
                </div>
            </div>
        </div>

        <!-- Barra de búsqueda -->
        <div class="position-relative mb-n5 shadow-lg mx-1" style="z-index: 1000;">
            <div class="input-group input-group-lg overflow-hidden rounded-4 border-0 shadow">
                <span class="input-group-text bg-white border-0 ps-4 pe-0">
                    <i class="bi bi-search text-primary"></i>
                </span>
                <input type="text" id="searchInput" 
                       class="form-control border-0 py-3 ps-3 fs-6 fw-medium" 
                       placeholder="Buscar por empleado o centro trabajo..."
                       style="box-shadow: none;">
            </div>
        </div>
    </div>
    </header>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- FILTROS COLAPSABLES - MODIFICADO CON SELECTOR DE ENTRADAS -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <div class="collapse" id="filtrosCollapse">
        <div class="bg-white border-bottom shadow-sm px-3 py-3">
            <div class="row g-2">
                
                <!-- ⭐ NUEVO: Selector de registros por página -->
                <div class="col-12">
                    <label class="form-label small fw-semibold text-dark mb-1">
                        <i class="bi bi-grid-3x3-gap me-1"></i>Mostrar entradas
                    </label>
                    <select id="registrosPorPagina" class="form-select form-select-sm">
                        <option value="5">5 entradas</option>
                        <option value="10" selected>10 entradas</option>
                        <option value="25">25 entradas</option>
                        <option value="50">50 entradas</option>
                    </select>
                    <small class="text-muted d-block mt-1">
                        <i class="bi bi-info-circle me-1"></i>Se aplica a ambas vistas
                    </small>
                </div>
                
                <!-- Jornada -->
                <div class="col-6">
                    <label class="form-label small fw-semibold text-dark mb-1">Jornada</label>
                    <select id="filtroJornada" class="form-select form-select-sm">
                        <option value="">Todas</option>
                        <option value="diurna">Diurna</option>
                        <option value="nocturna">Nocturna</option>
                        <option value="vespertina">Vespertina</option>
                        <option value="24x24">24x24</option>
                    </select>
                </div>
                
                <!-- Estado -->
                <div class="col-6">
                    <label class="form-label small fw-semibold text-dark mb-1">Estado</label>
                    <select id="filtroEstado" class="form-select form-select-sm">
                        <option value="">Todos</option>
                        <option value="pendiente">Pendientes</option>
                        <option value="completado">Completados</option>
                    </select>
                </div>
                
                <!-- Fecha desde -->
                <div class="col-6">
                    <label class="form-label small fw-semibold text-dark mb-1">Fecha desde</label>
                    <input type="date" id="filtroFechaInicio" class="form-control form-control-sm">
                </div>
                
                <!-- Fecha hasta -->
                <div class="col-6">
                    <label class="form-label small fw-semibold text-dark mb-1">Fecha hasta</label>
                    <input type="date" id="filtroFechaFin" class="form-control form-control-sm">
                </div>
                
                <!-- Botones -->
                <div class="col-12 d-flex gap-2 mt-2">
                    <button type="button" class="btn btn-primary btn-sm flex-grow-1" id="btnFiltrar">
                        <i class="bi bi-check2 me-1"></i>Aplicar filtros
                    </button>
                    <button type="button" class="btn btn-outline-secondary btn-sm px-3" id="btnLimpiar">
                        <i class="bi bi-x-lg"></i>
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- Indicador de Vista -->
    <div class="bg-white border-bottom px-3 py-2 d-flex justify-content-between align-items-center">
        <small class="text-muted fw-medium" id="vistaLabel">
            <i class="bi bi-table me-1"></i>Vista de tabla
        </small>
        <small class="text-muted" id="contadorRegistros"></small>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- CONTENIDO PRINCIPAL -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <main>
        <!-- Vista Tabla -->
        <div class="container-fluid px-2 py-2">
            <div id="vistaTabla">
                <div class="card border-0 shadow-sm">
                    <div class="table-responsive">
                        <table id="asistenciaTable" class="table table-sm table-hover align-middle mb-0" style="font-size: 0.85rem;">
                            <thead class="table-light">
                                <tr>
                                    <th class="all" style="width: 50px;">#</th>
                                    <th class="none">Clave</th>
                                    <th class="all">Empleado</th>
                                    <th class="none">Centro</th>
                                    <th class="desktop">Jornada</th>
                                    <th class="desktop">Estado</th>
                                    <th class="desktop">Entrada</th>
                                    <th class="desktop">Salida</th>
                                    <th class="none">Fotos</th>
                                    <th class="never">Ubicación</th>
                                </tr>
                            </thead>
                            <tbody></tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>

        <!-- Vista Cards -->
        <div id="vistaCards" class="d-none px-2 py-2">
            <div id="cardsContainer" class="d-flex flex-column gap-2"></div>
            <div id="noResultsMessage" class="text-center py-5 d-none">
                <i class="bi bi-inbox text-secondary" style="font-size: 3rem;"></i>
                <p class="text-muted mt-2 mb-0">No hay registros para mostrar</p>
            </div>
            <div id="cardsLoader" class="text-center py-4 d-none">
                <div class="spinner-border spinner-border-sm text-primary"></div>
            </div>
        </div>
    </main>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- BARRA INFERIOR -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <nav class="navbar fixed-bottom bg-white border-top shadow bottom-nav py-2">
        <div class="container-fluid">
            <div class="d-flex justify-content-between align-items-center w-100 px-2">
                
                <!-- Toggle Vista -->
                <button class="btn btn-link text-dark text-decoration-none p-0" type="button" onclick="toggleVista()">
                    <div class="d-flex flex-column align-items-center" style="min-width: 44px;">
                        <i class="bi bi-grid-3x2-gap fs-5" id="iconoVista"></i>
                        <small class="text-muted" style="font-size: 0.6rem;" id="labelVista">Cards</small>
                    </div>
                </button>
                
                <!-- Filtrar -->
                <button class="btn btn-link text-dark text-decoration-none p-0" type="button" data-bs-toggle="collapse" data-bs-target="#filtrosCollapse">
                    <div class="d-flex flex-column align-items-center" style="min-width: 44px;">
                        <i class="bi bi-funnel fs-5"></i>
                        <small class="text-muted" style="font-size: 0.6rem;">Filtrar</small>
                    </div>
                </button>

<div class="dropup position-relative">

    <!-- FAB principal -->
     <button type="button"
            class="btn btn-primary rounded-circle shadow-lg fab-center
                   d-flex align-items-center justify-content-center"
            data-bs-toggle="dropdown"
            aria-expanded="false"
            style="width: 56px; height: 56px;">
        <i class="bi bi-plus fs-3"></i>
    </button>

    <!-- Menú Dropup -->
    <ul class="dropdown-menu shadow-lg border-0 p-2 mb-4
               start-50 translate-middle-x"
        style="min-width: 200px;">

        <li>
            <button class="dropdown-item d-flex align-items-center gap-2 rounded-3 py-2"
                    data-bs-toggle="modal"
                    data-bs-target="#modalEntrada">
                <span class="btn btn-success btn-sm rounded-circle d-flex align-items-center justify-content-center"
                      style="width: 32px; height: 32px;">
                    <i class="bi bi-box-arrow-in-right"></i>
                </span>
                <div class="text-start">
                    <div class="fw-semibold">Entrada</div>
                    <small class="text-muted">Registrar ingreso</small>
                </div>
            </button>
        </li>

        <li>
            <button class="dropdown-item d-flex align-items-center gap-2 rounded-3 py-2"
                    data-bs-toggle="modal"
                    data-bs-target="#modalSalida">
                <span class="btn btn-danger btn-sm rounded-circle d-flex align-items-center justify-content-center"
                      style="width: 32px; height: 32px;">
                    <i class="bi bi-box-arrow-right"></i>
                </span>
                <div class="text-start">
                    <div class="fw-semibold">Salida</div>
                    <small class="text-muted">Registrar egreso</small>
                </div>
            </button>
        </li>

    </ul>
</div>


                
                <!-- Actualizar -->
                <button class="btn btn-link text-dark text-decoration-none p-0" onclick="actualizarDatos()">
                    <div class="d-flex flex-column align-items-center" style="min-width: 44px;">
                        <i class="bi bi-arrow-clockwise fs-5"></i>
                        <small class="text-muted" style="font-size: 0.6rem;">Actualizar</small>
                    </div>
                </button>
                
                <!-- Menú -->
                <div class="dropup">
                    <button class="btn btn-link text-dark text-decoration-none p-0" type="button" data-bs-toggle="dropdown">
                        <div class="d-flex flex-column align-items-center" style="min-width: 44px;">
                            <i class="bi bi-person-circle fs-5"></i>
                            <small class="text-muted" style="font-size: 0.6rem;">Menú</small>
                        </div>
                    </button>
                    <ul class="dropdown-menu dropdown-menu-end shadow border-0 mb-2">
                        <li><span class="dropdown-item-text"><small class="text-muted">Usuario:</small><br><strong><?php echo htmlspecialchars($nombredeusuario); ?></strong></span></li>
                        <li><span class="dropdown-item-text"><small class="text-muted"><?php echo htmlspecialchars($correoUsuario); ?></small></span></li>
                        <li><hr class="dropdown-divider"></li>
                        <li><a class="dropdown-item text-danger" href="cerrar_sesion.php"><i class="bi bi-box-arrow-right me-2"></i>Cerrar Sesión</a></li>
                    </ul>
                </div>
            </div>
        </div>
    </nav>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- MODAL: REGISTRAR ENTRADA -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <div class="modal fade" id="modalEntrada" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-sm-down">
            <div class="modal-content border-0 shadow">
                <div id="gpsStatusBannerEntrada" class="alert alert-warning mb-0 py-2 px-3 text-center border-0 rounded-0 small" style="display: none;">
                    <i class="bi bi-exclamation-triangle me-1"></i>
                    <span>Esperando ubicación GPS...</span>
                </div>

                <div class="modal-header py-2 border-0 bg-success bg-opacity-10">
                    <h6 class="modal-title text-success">
                        <i class="bi bi-box-arrow-in-right me-2"></i>Registrar Entrada
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                </div>
                
                <div class="modal-body">
                    <form id="formEntrada" class="needs-validation" novalidate>
                        <input type="hidden" name="csrf_token" value="<?php echo $csrf_token; ?>">
                        
                        <div class="mb-3">
                            <label for="nombre_empleado_entrada" class="form-label small fw-semibold">
                                <i class="bi bi-person me-1"></i>Nombre Completo *
                            </label>
                            <input type="text" class="form-control" id="nombre_empleado_entrada" name="nombre_empleado" 
                                   minlength="15" maxlength="100" required placeholder="Nombre completo del empleado">
                            <div class="form-text small">Mínimo 15 caracteres</div>
                        </div>

                        <!-- Campo de Centro de Trabajo -->
                        <div class="mb-3">
                            <label for="centro_trabajo_entrada" class="form-label">
                                Centro de Trabajo *
                                <span id="centrosCounter" class="badge bg-secondary ms-2">0</span>
                            </label>
                            
                            <select class="form-select" id="centro_trabajo_entrada" name="centro_trabajo" required>
                                <option value="">Cargando centros asignados...</option>
                            </select>
                            
                            <div id="centroInfo" class="mt-2 text-muted small" style="display: none;">
                                <i class="bi bi-info-circle"></i> 
                                <span id="centroDescripcion"></span>
                            </div>
                            
                            <!-- Alerta si no hay centros asignados -->
                            <div id="sinCentrosAlert" class="alert alert-warning mt-2" style="display: none;">
                                <i class="bi bi-exclamation-triangle"></i>
                                <strong>Sin centros de trabajo asignados.</strong><br>
                                Contacta a tu supervisor para que te asigne centros de trabajo.
                            </div>
                        </div>

                        <div class="mb-3">
                            <label for="jornada_entrada" class="form-label small fw-semibold">
                                <i class="bi bi-clock me-1"></i>Jornada *
                            </label>
                            <select class="form-select" id="jornada_entrada" name="jornada" required>
                                <option value="" disabled selected>Seleccione jornada</option>
                                <option value="diurna">Diurna</option>
                                <option value="nocturna">Nocturna</option>
                                <option value="vespertina">Vespertina</option>
                                <option value="24x24">24x24</option>
                            </select>
                        </div>

                        <div class="mb-3">
                            <label class="form-label small fw-semibold">
                                <i class="bi bi-camera me-1"></i>Fotografía de Entrada *
                            </label>
                            <div class="d-grid">
                                <button type="button" class="btn btn-outline-success" id="btnTomarFotoEntrada" disabled>
                                    <i class="bi bi-camera-fill me-1"></i>Tomar Fotografía
                                </button>
                                <small class="text-danger mt-1" id="avisoFotoEntrada">
                                    <i class="bi bi-exclamation-triangle me-1"></i>Complete nombre y centro trabajo primero
                                </small>
                            </div>
                            <input type="file" id="fotografiaEntrada" accept="image/*" capture="environment" class="d-none">
                            <input type="hidden" id="fotoEntradaConMarcaAgua" name="fotografiaConMarcaAgua">
                            
                            <div id="previewContainerEntrada" class="mt-2 d-none">
                                <div class="text-center">
                                    <img id="imagePreviewEntrada" class="img-fluid rounded shadow-sm" style="max-height: 180px;">
                                    <div class="mt-2">
                                        <button type="button" class="btn btn-sm btn-outline-danger" onclick="limpiarFotoEntrada()">
                                            <i class="bi bi-trash me-1"></i>Eliminar
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="mb-3">
                            <label for="comentarios_entrada" class="form-label small fw-semibold">
                                <i class="bi bi-chat-left-text me-1"></i>Comentarios
                            </label>
                            <textarea class="form-control" id="comentarios_entrada" name="comentarios" rows="2" maxlength="500" placeholder="Observaciones (opcional)"></textarea>
                        </div>

                        <input type="hidden" id="ubicacion_entrada_lat" name="ubicacion_lat">
                        <input type="hidden" id="ubicacion_entrada_lng" name="ubicacion_lng">

                        <div class="d-grid gap-2">
                            <button type="submit" class="btn btn-success">
                                <i class="bi bi-check-circle me-1"></i>Registrar Entrada
                            </button>
                            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- MODAL: REGISTRAR SALIDA -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <div class="modal fade" id="modalSalida" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-sm-down">
            <div class="modal-content border-0 shadow">
                <div id="gpsStatusBannerSalida" class="alert alert-warning mb-0 py-2 px-3 text-center border-0 rounded-0 small" style="display: none;">
                    <i class="bi bi-exclamation-triangle me-1"></i>
                    <span>Esperando ubicación GPS...</span>
                </div>

                <div class="modal-header py-2 border-0 bg-danger bg-opacity-10">
                    <h6 class="modal-title text-danger">
                        <i class="bi bi-box-arrow-right me-2"></i>Registrar Salida
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                </div>
                
                <div class="modal-body">
                    <!-- Lista de pendientes -->
                    <div id="listaPendientes">
                        <label class="form-label small fw-semibold mb-2">
                            <i class="bi bi-people me-1"></i>Seleccionar Empleado Pendiente *
                        </label>
                        
                        <div id="loaderPendientes" class="text-center py-3">
                            <div class="spinner-border spinner-border-sm text-primary"></div>
                            <small class="text-muted ms-2">Cargando pendientes...</small>
                        </div>
                        
                        <div id="contenedorPendientes" class="d-none" style="max-height: 250px; overflow-y: auto;"></div>
                        
                        <div id="sinPendientes" class="alert alert-info small d-none">
                            <i class="bi bi-info-circle me-1"></i>
                            No hay empleados pendientes de salida para hoy.
                        </div>
                    </div>
                    
                    <!-- Formulario de salida (aparece al seleccionar) -->
                    <form id="formSalida" class="needs-validation d-none" novalidate>
                        <input type="hidden" name="csrf_token" value="<?php echo $csrf_token; ?>">
                        <input type="hidden" id="registro_clave" name="registro_clave">
                        
                        <!-- Info del empleado seleccionado -->
                        <div class="alert alert-light border mb-3 py-2">
                            <strong id="nombreEmpleadoSalida" class="d-block"></strong>
                            <small class="text-muted">
                                <span id="centro_trabajoSalida"></span> • 
                                Entrada: <span id="horaEntradaSalida" class="text-success fw-medium"></span>
                            </small>
                        </div>

                        <!-- Fotos lado a lado: Entrada (referencia) y Salida -->
                        <div class="row g-2 mb-3">
                            <!-- Foto de Entrada (referencia) -->
                            <div class="col-6" id="referenciaFotoEntrada">
                                <label class="form-label small fw-semibold text-success mb-1">
                                    <i class="bi bi-box-arrow-in-right me-1"></i>Entrada
                                </label>
                                <div class="text-center border rounded p-2 bg-light h-100">
                                    <img id="fotoEntradaReferencia" 
                                         src="" 
                                         alt="Foto de entrada" 
                                         class="img-fluid rounded shadow-sm"
                                         style="max-height: 150px; cursor: pointer;"
                                         onclick="ampliarFotoFormulario(this.src, 'Entrada')">
                                    <div class="mt-1">
                                        <small class="text-muted" style="font-size: 0.7rem;">
                                            <i class="bi bi-zoom-in me-1"></i>Ampliar
                                        </small>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- Foto de Salida -->
                            <div class="col-6">
                                <label class="form-label small fw-semibold text-danger mb-1">
                                    <i class="bi bi-box-arrow-left me-1"></i>Salida *
                                </label>
                                <div class="text-center border rounded p-2 h-100 d-flex flex-column justify-content-center" id="contenedorFotoSalida">
                                    <!-- Estado: Sin foto -->
                                    <div id="btnTomarFotoSalidaContainer">
                                        <button type="button" class="btn btn-outline-danger btn-sm w-100" id="btnTomarFotoSalida">
                                            <i class="bi bi-camera-fill me-1"></i>Tomar Foto
                                        </button>
                                        <input type="file" id="fotografiaSalida" accept="image/*" capture="environment" class="d-none">
                                        <input type="hidden" id="fotoSalidaConMarcaAgua" name="fotoSalidaConMarcaAgua">
                                    </div>
                                    
                                    <!-- Estado: Con foto -->
                                    <div id="previewContainerSalida" class="d-none">
                                        <img id="imagePreviewSalida" 
                                             class="img-fluid rounded shadow-sm" 
                                             style="max-height: 150px; cursor: pointer;"
                                             onclick="ampliarFotoFormulario(this.src, 'Salida')">
                                        <div class="mt-1">
                                            <button type="button" class="btn btn-link btn-sm text-danger p-0" onclick="limpiarFotoSalida()">
                                                <i class="bi bi-trash me-1"></i>Eliminar
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="mb-3">
                            <label for="comentarios_salida" class="form-label small fw-semibold">
                                <i class="bi bi-chat-left-text me-1"></i>Comentarios de Salida
                            </label>
                            <textarea class="form-control" id="comentarios_salida" name="comentarios_salida" rows="2" maxlength="500" placeholder="Observaciones de salida"></textarea>
                        </div>

                        <input type="hidden" id="ubicacion_salida_lat" name="ubicacion_salida_lat">
                        <input type="hidden" id="ubicacion_salida_lng" name="ubicacion_salida_lng">

                        <div class="d-grid gap-2">
                            <button type="submit" class="btn btn-danger">
                                <i class="bi bi-check-circle me-1"></i>Registrar Salida
                            </button>
                            <button type="button" class="btn btn-outline-secondary" onclick="volverAListaPendientes()">
                                <i class="bi bi-arrow-left me-1"></i>Volver a lista
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <!-- MODAL: ZOOM IMAGEN -->
    <!-- ═══════════════════════════════════════════════════════════════════ -->
    <div class="modal fade" id="zoomModal" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-sm-down">
            <div class="modal-content border-0 shadow">
                <div class="modal-header py-2 border-0 bg-light">
                    <h6 class="modal-title text-dark">
                        <i class="bi bi-image me-2 text-primary"></i>
                        <span id="empleadoZoom"></span>
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                </div>
                <div class="modal-body text-center p-2">
                    <div id="imagenLoader" class="py-5">
                        <div class="spinner-border text-primary"></div>
                        <p class="text-muted small mt-2 mb-0">Cargando imagen...</p>
                    </div>
                    <img id="imagenZoom" class="img-fluid rounded d-none" alt="Fotografía">
                    <div class="mt-2">
                        <small class="text-muted"><i class="bi bi-calendar3 me-1"></i><span id="fechaZoom"></span></small>
                    </div>
                </div>
                <div class="modal-footer py-2 border-0 bg-light">
                    <a id="descargarImagen" href="#" download class="btn btn-primary btn-sm">
                        <i class="bi bi-download me-1"></i>Descargar
                    </a>
                    <button type="button" class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
                </div>
            </div>
        </div>
    </div>

    <!-- Modal Permisos de Ubicación -->
    <div class="modal fade" id="locationModal" data-bs-backdrop="static" data-bs-keyboard="false" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
            <div class="modal-content border-0 shadow">
                <div class="modal-header py-2 border-0">
                    <h6 class="modal-title text-dark">
                        <i class="bi bi-geo-alt-fill text-primary me-2"></i>Permiso de Ubicación
                    </h6>
                </div>
                <div class="modal-body text-center">
                    <i class="bi bi-geo-alt-fill text-primary" style="font-size: 3rem;"></i>
                    <p class="mt-2 mb-0 small text-muted">
                        Necesitamos acceso a tu ubicación GPS para registrar la asistencia correctamente.
                    </p>
                </div>
                <div class="modal-footer py-2 border-0">
                    <button type="button" class="btn btn-primary w-100" id="allowLocation">
                        <i class="bi bi-check-circle me-1"></i>Permitir Acceso
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════ -->
<!-- PANEL DE ALERTAS OFFCANVAS -->
<!-- ═══════════════════════════════════════════════════════════════════ -->

<div class="offcanvas offcanvas-end" tabindex="-1" id="offcanvasAlertas">
    <div class="offcanvas-header bg-primary bg-gradient text-white">
        <h5 class="offcanvas-title">
            <i class="bi bi-exclamation-triangle-fill me-2"></i>
            Alertas de Salida Pendiente
        </h5>
        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="offcanvas"></button>
    </div>
    
    <div class="offcanvas-body p-0">
        <!-- Resumen de alertas -->
        <div class="bg-light border-bottom p-3">
            <div class="row g-2">
                <div class="col-6">
                    <div class="card border-0 shadow-sm">
                        <div class="card-body p-2 text-center">
                            <div class="text-danger fw-bold" style="font-size: 1.5rem;" id="contadorCriticas">0</div>
                            <small class="text-muted">Críticas</small>
                        </div>
                    </div>
                </div>
                <div class="col-6">
                    <div class="card border-0 shadow-sm">
                        <div class="card-body p-2 text-center">
                            <div class="text-warning fw-bold" style="font-size: 1.5rem;" id="contadorAdvertencias">0</div>
                            <small class="text-muted">Advertencias</small>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="mt-2 text-center">
                <small class="text-muted">
                    <i class="bi bi-clock-history me-1"></i>
                    Última actualización: <span id="ultimaActualizacion">--:--</span>
                </small>
            </div>
        </div>
        
        <!-- Contenido de alertas -->
        <div class="p-3" id="panelAlertasContenido" style="max-height: calc(100vh - 250px); overflow-y: auto;">
            <div class="text-center py-4">
                <div class="spinner-border text-primary" role="status">
                    <span class="visually-hidden">Cargando...</span>
                </div>
                <p class="text-muted small mt-2">Verificando registros pendientes...</p>
            </div>
        </div>
        
        <!-- Footer con acciones -->
        <div class="border-top p-3 bg-light">
            <div class="d-grid gap-2">
                <button class="btn btn-outline-primary btn-sm" onclick="verificarRegistrosPendientes()">
                    <i class="bi bi-arrow-clockwise me-1"></i>
                    Actualizar Ahora
                </button>
                <button class="btn btn-outline-secondary btn-sm" id="btnConfigAlertas">
                    <i class="bi bi-gear me-1"></i>
                    Configurar Alertas
                </button>
            </div>
            
            <div class="mt-2 text-center">
                <small class="text-muted">
                    Las alertas se verifican automáticamente cada 15 minutos
                </small>
            </div>
        </div>
    </div>
</div>

<!-- Modal Ampliar Foto del Formulario -->
<div class="modal fade" id="ampliarFotoModal" tabindex="-1">
    <div class="modal-dialog modal-dialog-centered modal-fullscreen-sm-down">
        <div class="modal-content border-0 shadow">
            <div class="modal-header py-2 border-0 bg-light">
                <h6 class="modal-title text-dark">
                    <i class="bi bi-image me-2 text-primary"></i>
                    Foto de <span id="tipoFotoAmpliar"></span>
                </h6>
                <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body text-center p-2">
                <img id="imagenAmpliar" class="img-fluid rounded" alt="Fotografía ampliada">
            </div>
            <div class="modal-footer py-2 border-0 bg-light justify-content-center">
                <button type="button" class="btn btn-primary" data-bs-dismiss="modal">
                    <i class="bi bi-arrow-left me-1"></i>Volver al formulario
                </button>
            </div>
        </div>
    </div>
</div>

    <!-- Canvas oculto para marca de agua -->
    <canvas id="canvas" style="display: none;"></canvas>

    <!-- Scripts -->
    <script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
    <script src="https://cdn.datatables.net/2.1.8/js/dataTables.min.js"></script>
    <script src="https://cdn.datatables.net/2.1.8/js/dataTables.bootstrap5.min.js"></script>
    <script src="https://cdn.datatables.net/responsive/3.0.3/js/dataTables.responsive.min.js"></script>
    <script src="https://cdn.datatables.net/responsive/3.0.3/js/responsive.bootstrap5.min.js"></script>
   <script src="custom-alert.js"></script>
    
    <script>
        // Variable global para marca de agua
        window.nombreUsuarioActual = "<?php echo htmlspecialchars($correoUsuario); ?>";
    </script>
    <script src="compresion_imagenes.js"></script>
    <script src="notificaciones_sistema.js"></script>
    <script src="geolocalizacion.js"></script>
    <script src="app_unificado.js"></script>
    
    <script>
// Inicializar sistema de notificaciones
document.addEventListener('DOMContentLoaded', function() {
    // Esperar a que cargue la página antes de inicializar notificaciones
    setTimeout(() => {
        inicializarSistemaNotificaciones();
    }, 2000);
    
    // ═══════════════════════════════════════════════════════════════════
    // EVENTO: Actualizar panel cuando se abre el offcanvas
    // ═══════════════════════════════════════════════════════════════════
    const offcanvasAlertas = document.getElementById('offcanvasAlertas');
    if (offcanvasAlertas) {
        offcanvasAlertas.addEventListener('show.bs.offcanvas', function() {
            // Llamar a la función que actualiza TODO el panel (no solo contadores)
            if (typeof actualizarPanelAlAbrir === 'function') {
                actualizarPanelAlAbrir();
            } else {
                // Fallback si la función no existe aún
                console.warn('actualizarPanelAlAbrir no está disponible, usando verificación directa');
                if (typeof verificarRegistrosPendientes === 'function') {
                    verificarRegistrosPendientes();
                }
            }
        });
    }
});
</script>
   </body>
</html>