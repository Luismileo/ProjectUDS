import { createConnection } from 'node:net';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import process from 'node:process';

import { SOCKET_PATH } from '../shared/config.js';

const consoleInterface = createInterface({ input, output });

console.log('[i] Intentando conectar al servidor...');

const client = createConnection({ path: SOCKET_PATH });

client.on('connect', async () => {
    console.log('[+] Conexión establecida con el servidor UDS.');

    try {
        while (true) {
            const message = await consoleInterface.question('Mensaje: ');

            if (message.trim().toLowerCase() === 'exit') {
                break;
            }

            client.write(`${message}\n`);
        }
    } catch (error) {
        console.error('[-] Error leyendo la entrada de la consola:', error);
    } finally {
        disconnect();
    }
});

client.on('error', (error) => {
    if (error.code === 'ENOENT') {
        console.error('[-] Error: No se encontró el archivo del socket. ¿Está el servidor encendido?');
    } else {
        console.error(`[-] Error en el socket: ${error.message}`);
    }
    disconnect();
});

client.on('end', () => {
    console.log('\n[-] El servidor cerró la conexión inesperadamente.');
    disconnect();
});

const disconnect = () => {
    console.log('[i] Cerrando el cliente y liberando recursos...');
    client.end();
    consoleInterface.close();
    process.exit(0);
}