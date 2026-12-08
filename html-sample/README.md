# html-sample — Painel OBD-II (Grand Vitara + Vgate BLE)

| Arquivo | O que é |
|---|---|
| `index.html` | **Painel com gráficos**: velocidade, RPM, aceleração, consumo (L/h e L/100 km), acelerador, temperatura, marchas (velocidade × RPM), 0–60/0–100, distância e consumo médio, exportar CSV |
| `scanner.html` | Scanner original: conecta por BLE, lê/apaga códigos de falha |
| `js/` | `pids.js` (PIDs + consumo), `ble.js` (Web Bluetooth), `sim.js` (simulador), `charts.js` (canvas, sem libs) |
| `node/server.js` | Servidor sem dependências: lê o ELM327 por Wi-Fi (TCP) ou simula, serve o painel, grava CSV |

## Usar
Web Bluetooth exige `localhost` ou HTTPS:

```bash
cd node && node server.js --sim          # testa sem carro → http://localhost:3000
node server.js --host 192.168.0.10 --port 35000   # adaptador Wi-Fi
```

No painel, a fonte **Bluetooth BLE** conecta direto do Chrome (não precisa do Node); **Servidor Node** lê o stream do servidor.

## Consumo
Com sensor MAF: `L/h = MAF(g/s) / AFR / densidade * 3600`. Sem MAF (comum em Vitara antigo), estima por MAP + temperatura do ar + rendimento volumétrico. Calibre o rendimento no painel até o consumo médio bater com o do abastecimento.
