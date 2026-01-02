<?php
declare(strict_types=1);

/**
 * Enumeraciones del Sistema de Asistencia
 * PHP 8.1+
 */

/**
 * Tipos de jornada laboral
 */
enum Jornada: string
{
    case DIURNA = 'diurna';
    case NOCTURNA = 'nocturna';
    case VESPERTINA = 'vespertina';
    case TURNO_24X24 = '24x24';

    /**
     * Obtiene todas las jornadas como array
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }

    /**
     * Verifica si un valor es una jornada válida
     */
    public static function isValid(string $value): bool
    {
        return in_array($value, self::values(), true);
    }

    /**
     * Obtiene la jornada desde un string o null si no es válida
     */
    public static function tryFromString(string $value): ?self
    {
        return self::tryFrom($value);
    }

    /**
     * Etiqueta para mostrar en UI
     */
    public function label(): string
    {
        return match($this) {
            self::DIURNA => 'Diurna',
            self::NOCTURNA => 'Nocturna',
            self::VESPERTINA => 'Vespertina',
            self::TURNO_24X24 => '24x24',
        };
    }

    /**
     * Clase CSS para badge
     */
    public function badgeClass(): string
    {
        return match($this) {
            self::DIURNA => 'badge-diurna',
            self::NOCTURNA => 'badge-nocturna',
            self::VESPERTINA => 'badge-vespertina',
            self::TURNO_24X24 => 'badge-24x24',
        };
    }
}

/**
 * Estados de registro de asistencia
 */
enum EstadoAsistencia: string
{
    case PENDIENTE = 'pendiente';
    case COMPLETADO = 'completado';

    /**
     * Obtiene todos los estados como array
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }

    /**
     * Verifica si un valor es un estado válido
     */
    public static function isValid(string $value): bool
    {
        return in_array($value, self::values(), true);
    }

    /**
     * Etiqueta para mostrar en UI
     */
    public function label(): string
    {
        return match($this) {
            self::PENDIENTE => 'Pendiente',
            self::COMPLETADO => 'Completado',
        };
    }

    /**
     * Clase CSS para badge
     */
    public function badgeClass(): string
    {
        return match($this) {
            self::PENDIENTE => 'badge-pendiente',
            self::COMPLETADO => 'badge-completado',
        };
    }
}

/**
 * Tipos de registro
 */
enum TipoRegistro: string
{
    case ENTRADA = 'entrada';
    case SALIDA = 'salida';
    case COMPLETADO = 'completado';
}

/**
 * Roles de usuario
 */
enum RolUsuario: string
{
    case ADMIN = 'Administrador';
    case EDITOR = 'Editor';
    case VIEWER = 'Visor';
}

/**
 * Estados de acceso de usuario
 */
enum AccesoUsuario: string
{
    case ACTIVO = 'activo';
    case INACTIVO = 'inactivo';
    case SUSPENDIDO = 'suspendido';
}
