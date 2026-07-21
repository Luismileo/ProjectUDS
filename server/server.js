/**
 * Archivo: server.js
 * Responsable: Laura
 * 
 * Descripción de tareas a implementar:
 * 1. Importar los módulos nativos de red y del sistema de archivos.
 * 2. Importar la ruta del archivo de conexión desde '../shared/config.js'.
 * 3. Crear la lógica del servidor que escuche conexiones en la ruta compartida.
 * 4. Gestionar el ciclo de vida del archivo de conexión: 
 *    - Es obligatorio eliminar el archivo del sistema antes de iniciar el servidor 
 *      y al recibir una señal de cierre, para evitar el error de "Dirección ya en uso".
 * 5. Recibir el flujo de datos del cliente, procesarlo e imprimir los mensajes en la consola.
 */