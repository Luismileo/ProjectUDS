import { createConnection } from 'node:net';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import process from 'node:process';

// Importar la configuración compartida
import { SOCKET_PATH } from '../shared/config.js';

// Interfaz para leer datos de la consola
const consoleInterface = createInterface({ input, output });

console.log('[i] Intentando conectar al servidor...');

// Iniciar la conexión al archivo del socket del dominio Unix
const client = createConnection({ path: SOCKET_PATH });

// Evento que se dispara al establecer conexión exitosamente
client.on('connect', async () => {
    console.log('[+] Conexión establecida con el servidor UDS.');

    try {
        // Bucle infinito para la entrada de datos usando "Top-level await"
        while (true) {
            const message = await consoleInterface.question('Mensaje: ');

            // Validar la condición de salida
            if (message.trim().toLowerCase() === 'exit') {
                break;
            }

            // Enviar el mensaje a través del socket con un salto de línea
            client.write(`${message}\n`);
        }
    } catch (error) {
        console.error('[-] Error leyendo la entrada de la consola:', error);
    } finally {
        // Liberar recursos al salir del bucle
        disconnect();
    }
});

// Manejo de errores de conexión (ej. el servidor de Laura no está activo)
client.on('error', (error) => {
    if (error.code === 'ENOENT') {
        console.error('[-] Error: No se encontró el archivo del socket. ¿Está el servidor encendido?');
    } else {
        console.error(`[-] Error en el socket: ${error.message}`);
    }
    disconnect();
});

// Evento que se dispara si el servidor cierra la conexión abruptamente
client.on('end', () => {
    console.log('\n[-] El servidor cerró la conexión inesperadamente.');
    disconnect();
});

// Función centralizada para un cierre limpio (Gestión de Cierre de Conexión)
const disconnect = () => {
    console.log('[i] Cerrando el cliente y liberando recursos...');
    client.end();
    consoleInterface.close();
    process.exit(0);
}