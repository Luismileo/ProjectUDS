import { createServer } from 'node:net';
import { unlinkSync, existsSync } from 'node:fs';
import process from 'node:process';

import { SOCKET_PATH } from '../shared/config.js';

let server;

const cleanupSocketFile = () => {
    if (existsSync(SOCKET_PATH)) {
        console.log(`[server] Eliminando archivo de socket residual: ${SOCKET_PATH}`);
        unlinkSync(SOCKET_PATH);
    }
}

const shutdown = (signal) => {
    console.log(`\n[server] Senal recibida: ${signal}. Iniciando apagado graceful...`);

    server.close(() => {
        cleanupSocketFile();
        console.log('[server] Servidor cerrado correctamente.');
        process.exit(0);
    });

    setTimeout(() => {
        cleanupSocketFile();
        console.log('[server] Forzando cierre del proceso.');
        process.exit(1);
    }, 3000);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

cleanupSocketFile();

server = createServer((socket) => {
    const clientId = Date.now();

    console.log(`[server] Conexion entrante establecida (cliente #${clientId}).`);

    socket.on('data', (buffer) => {
        const mensaje = buffer.toString('utf-8').trim();
        console.log(`[server] Mensaje del cliente #${clientId}: ${mensaje}`);
    });

    socket.on('end', () => {
        console.log(`[server] Cliente #${clientId} cerro la conexion.`);
    });

    socket.on('error', (error) => {
        console.error(`[server] Error en la conexion del cliente #${clientId}: ${error.message}`);
    });
});

server.listen(SOCKET_PATH, () => {
    console.log(`[server] Servidor UDS escuchando en: ${SOCKET_PATH}`);
    console.log('[server] Esperando conexiones del cliente...');
    console.log('[server] Presiona Ctrl+C para detener el servidor.');
});

server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.error(`[server] Error: La ruta ${SOCKET_PATH} ya esta en uso.`);
        console.error('[server] Intenta eliminar el archivo manualmente o reiniciar.');
    } else {
        console.error(`[server] Error critico del servidor: ${error.message}`);
    }
    process.exit(1);
});
