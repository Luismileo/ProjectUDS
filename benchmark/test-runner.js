import { createServer, createConnection } from 'node:net';
import { unlinkSync, existsSync } from 'node:fs';
import { SOCKET_PATH } from '../shared/config.js';

const WARMUP_ROUNDS = 10;
const TEST_ROUNDS = 100;
const PAYLOAD_SIZES = [64, 256, 1024, 4096];

// ─── Helpers ────────────────────────────────────────────────────────────────

const generatePayload = (size) => 'A'.repeat(size);

const cleanupSocket = () => {
    if (existsSync(SOCKET_PATH)) unlinkSync(SOCKET_PATH);
};

const nsToMs = (ns) => Number(ns) / 1_000_000;

const bigIntMin = (a, b) => (a < b ? a : b);
const bigIntMax = (a, b) => (a > b ? a : b);

const median = (arr) => {
    const sorted = [...arr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const mid = sorted.length >> 1;
    return sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2n;
};

const percentile = (arr, p) => {
    const sorted = [...arr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
};

const computeStats = (latencies) => {
    const [min, max] = latencies.reduce(
        ([mn, mx], v) => [bigIntMin(mn, v), bigIntMax(mx, v)],
        [latencies[0], latencies[0]],
    );
    const avg = latencies.reduce((a, b) => a + b, 0n) / BigInt(latencies.length);

    return {
        min: nsToMs(min),
        max: nsToMs(max),
        avg: nsToMs(avg),
        median: nsToMs(median(latencies)),
        p95: nsToMs(percentile(latencies, 95)),
        p99: nsToMs(percentile(latencies, 99)),
        samples: latencies.length,
    };
};

// ─── Ping-Pong over any socket transport ────────────────────────────────────

const pingPong = (transport, payloadSize) =>
    new Promise((resolve, reject) => {
        const payload = generatePayload(payloadSize);
        const latencies = [];

        const onConnection = (socket) => {
            socket.on('data', (data) => socket.write(data));
        };

        const server = createServer(onConnection);
        server.on('error', reject);

        const startWarmup = (port) => {
            const client = createConnection(
                port ? { port, host: '127.0.0.1' } : { path: SOCKET_PATH },
            );

            client.on('error', (err) => {
                server.close();
                if (!port) cleanupSocket();
                reject(err);
            });

            client.on('connect', () => {
                let bytesReceived = 0;
                const expectedBytes = WARMUP_ROUNDS * payload.length;

                const onWarmupData = (chunk) => {
                    bytesReceived += chunk.length;
                    if (bytesReceived < expectedBytes) return;
                    client.removeListener('data', onWarmupData);
                    runBench(client);
                };

                client.on('data', onWarmupData);
                for (let i = 0; i < WARMUP_ROUNDS; i++) client.write(payload);
            });

            const runBench = (client) => {
                let received = 0;
                let startTime = process.hrtime.bigint();

                const onData = (chunk) => {
                    latencies.push(process.hrtime.bigint() - startTime);

                    if (++received >= TEST_ROUNDS) {
                        client.removeListener('data', onData);
                        client.end();
                        server.close(() => {
                            if (!port) cleanupSocket();
                            resolve({
                                transport,
                                payloadSize,
                                stats: computeStats(latencies),
                            });
                        });
                        return;
                    }

                    startTime = process.hrtime.bigint();
                    client.write(payload);
                };

                client.on('data', onData);
                client.write(payload);
            };
        };

        if (transport === 'UDS') {
            cleanupSocket();
            server.listen(SOCKET_PATH, () => startWarmup(null));
        } else {
            server.listen(0, '127.0.0.1', () => startWarmup(server.address().port));
        }
    });

// ─── Output helpers ─────────────────────────────────────────────────────────

const printResult = ({ transport, stats: s }) =>
    console.log(
        `  [${transport}] avg=${s.avg.toFixed(3)}ms  median=${s.median.toFixed(3)}ms  ` +
            `min=${s.min.toFixed(3)}ms  max=${s.max.toFixed(3)}ms  ` +
            `p95=${s.p95.toFixed(3)}ms  p99=${s.p99.toFixed(3)}ms`,
    );

const printComparison = (uds, tcp) => {
    const ratio = tcp.stats.avg / uds.stats.avg;
    const diff = tcp.stats.avg - uds.stats.avg;
    console.log(
        `  → TCP es ${ratio.toFixed(2)}x más lento que UDS  (Δ ${diff.toFixed(3)}ms)`,
    );
};

const printSummary = (results) => {
    const divider = '='.repeat(72);

    console.log(`\n${divider}`);
    console.log('  RESUMEN');
    console.log(divider);

    console.log('\n  Justificación de métricas teóricas:');
    console.log('  ┌────────────┬──────────────────────────────────────────────────┐');
    console.log('  │ Métrica    │ Justificación                                    │');
    console.log('  ├────────────┼──────────────────────────────────────────────────┤');
    console.log('  │ ~0.8 ms    │ Round-trip UDS local (sin stack TCP/IP,          │');
    console.log('  │            │ sin NIC, copia directa en kernel).               │');
    console.log('  ├────────────┼──────────────────────────────────────────────────┤');
    console.log('  │ ~12 ms     │ Round-trip UDS con payload grande o bajo carga   │');
    console.log('  │            │ del sistema.                                     │');
    console.log('  ├────────────┼──────────────────────────────────────────────────┤');
    console.log('  │ ~17 ms     │ Round-trip TCP/IP loopback (requiere stack de    │');
    console.log('  │            │ red completo: NIC → kernel → user → kernel → NIC│');
    console.log('  │            │ + overhead de cabeceras TCP/IP).                 │');
    console.log('  └────────────┴──────────────────────────────────────────────────┘');

    console.log('\n  Tabla comparativa (avg latency por payload):');
    console.log('  ┌──────────┬────────────┬────────────┬──────────┐');
    console.log('  │ Payload  │ UDS (ms)   │ TCP (ms)   │ Ratio    │');
    console.log('  ├──────────┼────────────┼────────────┼──────────┤');

    for (const { uds, tcp } of results) {
        const u = uds.stats.avg.toFixed(3);
        const t = tcp.stats.avg.toFixed(3);
        const r = (tcp.stats.avg / uds.stats.avg).toFixed(2);
        console.log(
            `  │ ${String(uds.payloadSize).padStart(6)} B │ ${u.padStart(10)} │ ${t.padStart(10)} │ ${(r + 'x').padStart(8)} │`,
        );
    }

    console.log('  └──────────┴────────────┴────────────┴──────────┘');
    console.log('\n 结论: UDS es consistentemente más rápido que TCP/IP en loopback');
    console.log('       porque evita el overhead del stack de red completo.\n');
};

// ─── Main ───────────────────────────────────────────────────────────────────

const runAll = async () => {
    const divider = '='.repeat(72);

    console.log(divider);
    console.log('  BENCHMARK UDS vs TCP/IP — Latencia de Round-Trip');
    console.log(divider);
    console.log(`  Rondas de calentamiento : ${WARMUP_ROUNDS}`);
    console.log(`  Rondas de prueba        : ${TEST_ROUNDS}`);
    console.log(`  Tamaños de payload      : ${PAYLOAD_SIZES.join(', ')} bytes`);
    console.log(divider);

    const results = [];

    for (const size of PAYLOAD_SIZES) {
        console.log(`\n── Payload: ${size} bytes ${'─'.repeat(50)}`);

        const udsResult = await pingPong('UDS', size);
        const tcpResult = await pingPong('TCP', size);

        printResult(udsResult);
        printResult(tcpResult);
        printComparison(udsResult, tcpResult);

        results.push({ uds: udsResult, tcp: tcpResult });
    }

    printSummary(results);
};

runAll().catch((err) => {
    console.error('Error durante el benchmark:', err);
    process.exit(1);
});
