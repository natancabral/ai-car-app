// Descrições dos códigos genéricos SAE J2012 (OBD-II) em português.
// Códigos do fabricante (P1xxx, P3xxx, B1/C1/U1…) variam por marca e não estão aqui.

import { getLang } from '../i18n';
import { translateDtc } from './dtc-text';

export type Severity = 'alta' | 'media' | 'baixa';

export interface DtcInfo {
  desc: string;
  severity: Severity;
  /** o que verificar primeiro */
  hint?: string;
}

type Row = [desc: string, severity: Severity, hint?: string];

const T: Record<string, Row> = {
  // Medição de ar e combustível
  P0100: ['Sensor de fluxo de ar (MAF): defeito no circuito', 'media', 'Conector e chicote do MAF; sensor sujo.'],
  P0101: ['Sensor MAF: leitura fora da faixa / desempenho', 'media', 'Limpar o MAF com spray próprio; procurar entrada falsa de ar após o filtro.'],
  P0102: ['Sensor MAF: sinal baixo', 'media', 'Conector solto, fio partido ou sensor com defeito.'],
  P0103: ['Sensor MAF: sinal alto', 'media', 'Curto no chicote ou sensor com defeito.'],
  P0105: ['Sensor de pressão do coletor (MAP): defeito no circuito', 'media', 'Mangueira de vácuo do MAP e conector.'],
  P0106: ['Sensor MAP: leitura fora da faixa / desempenho', 'media', 'Mangueira de vácuo rachada ou solta; vazamento no coletor.'],
  P0107: ['Sensor MAP: sinal baixo', 'media', 'Alimentação 5 V do sensor e conector.'],
  P0108: ['Sensor MAP: sinal alto', 'media', 'Mangueira de vácuo desconectada; sensor com defeito.'],
  P0110: ['Sensor de temperatura do ar (IAT): defeito no circuito', 'baixa', 'Conector do sensor de temperatura do ar.'],
  P0112: ['Sensor de temperatura do ar: sinal baixo', 'baixa', 'Curto no chicote ou sensor com defeito.'],
  P0113: ['Sensor de temperatura do ar: sinal alto', 'baixa', 'Conector solto ou fio aberto.'],
  P0115: ['Sensor de temperatura do motor (ECT): defeito no circuito', 'media', 'Conector do sensor de temperatura da água.'],
  P0116: ['Sensor de temperatura do motor: leitura fora da faixa', 'media', 'Sensor ou válvula termostática.'],
  P0117: ['Sensor de temperatura do motor: sinal baixo', 'media', 'Curto no chicote ou sensor com defeito.'],
  P0118: ['Sensor de temperatura do motor: sinal alto', 'media', 'Conector solto ou sensor aberto.'],
  P0120: ['Sensor de posição da borboleta (TPS): defeito no circuito', 'alta', 'Conector e trilha do TPS; pode causar falhas de aceleração.'],
  P0121: ['Sensor TPS: leitura fora da faixa / desempenho', 'alta', 'TPS desgastado ou mal ajustado.'],
  P0122: ['Sensor TPS: sinal baixo', 'alta', 'Alimentação 5 V e conector do TPS.'],
  P0123: ['Sensor TPS: sinal alto', 'alta', 'Fio de massa do TPS ou sensor com defeito.'],
  P0125: ['Temperatura do motor insuficiente para controle em malha fechada', 'baixa', 'Válvula termostática presa aberta.'],
  P0128: ['Temperatura do motor abaixo da termostática', 'baixa', 'Válvula termostática presa aberta (motor demora a esquentar).'],
  P0170: ['Correção de combustível com defeito (banco 1)', 'media', 'Entrada falsa de ar, pressão de combustível, bicos.'],
  P0171: ['Mistura pobre (banco 1)', 'media', 'Entrada falsa de ar, MAF sujo, bomba/filtro de combustível fracos.'],
  P0172: ['Mistura rica (banco 1)', 'media', 'Bico vazando, regulador de pressão, sonda lambda, MAF.'],
  P0174: ['Mistura pobre (banco 2)', 'media', 'Entrada falsa de ar, MAF sujo, pressão de combustível baixa.'],
  P0175: ['Mistura rica (banco 2)', 'media', 'Bico vazando, regulador de pressão, sonda lambda.'],
  P0190: ['Sensor de pressão de combustível: defeito no circuito', 'media'],
  P0230: ['Circuito do relé da bomba de combustível', 'alta', 'Relé e fusível da bomba de combustível.'],

  // Ignição e rotação
  P0300: ['Falha de combustão aleatória / em vários cilindros', 'alta', 'Velas, cabos, bobinas, bicos; não acelere forte com a luz piscando.'],
  P0325: ['Sensor de detonação (banco 1): defeito no circuito', 'media', 'Conector do sensor de detonação.'],
  P0327: ['Sensor de detonação (banco 1): sinal baixo', 'media'],
  P0328: ['Sensor de detonação (banco 1): sinal alto', 'media'],
  P0335: ['Sensor de rotação (virabrequim / CKP): defeito no circuito', 'alta', 'Sensor de rotação e roda fônica; o motor pode morrer ou não pegar.'],
  P0336: ['Sensor de rotação (CKP): leitura fora da faixa', 'alta'],
  P0340: ['Sensor de fase (comando / CMP): defeito no circuito', 'alta', 'Sensor de fase e conector; verificar correia/corrente.'],
  P0341: ['Sensor de fase (CMP): leitura fora da faixa', 'alta', 'Sincronismo do comando (correia/corrente pulou um dente?).'],

  // Emissões
  P0400: ['Recirculação de gases (EGR): defeito no fluxo', 'media'],
  P0401: ['EGR: fluxo insuficiente', 'media', 'Válvula EGR ou dutos entupidos de carvão.'],
  P0402: ['EGR: fluxo excessivo', 'media', 'Válvula EGR presa aberta.'],
  P0410: ['Sistema de ar secundário: defeito', 'baixa'],
  P0420: ['Eficiência do catalisador abaixo do limite (banco 1)', 'media', 'Catalisador gasto; antes, descartar sonda traseira e vazamento no escape.'],
  P0430: ['Eficiência do catalisador abaixo do limite (banco 2)', 'media', 'Catalisador gasto; antes, descartar sonda traseira e vazamento no escape.'],
  P0440: ['Sistema de vapor de combustível (EVAP): defeito', 'baixa', 'Tampa do tanque mal fechada ou vedação gasta.'],
  P0441: ['EVAP: fluxo de purga incorreto', 'baixa', 'Válvula de purga do cânister.'],
  P0442: ['EVAP: vazamento pequeno', 'baixa', 'Tampa do tanque; mangueiras do cânister.'],
  P0443: ['EVAP: circuito da válvula de purga', 'baixa', 'Conector da válvula de purga do cânister.'],
  P0446: ['EVAP: circuito da válvula de ventilação', 'baixa'],
  P0455: ['EVAP: vazamento grande', 'baixa', 'Tampa do tanque aberta ou mangueira solta.'],
  P0456: ['EVAP: vazamento muito pequeno', 'baixa', 'Tampa do tanque.'],

  // Velocidade e marcha lenta
  P0500: ['Sensor de velocidade do veículo (VSS): defeito', 'media', 'Sensor de velocidade no câmbio e conector; velocímetro pode parar.'],
  P0501: ['Sensor de velocidade: leitura fora da faixa', 'media'],
  P0505: ['Controle de marcha lenta (IAC): defeito', 'media', 'Limpar a válvula IAC / corpo de borboleta.'],
  P0506: ['Marcha lenta abaixo do esperado', 'baixa', 'Corpo de borboleta sujo; válvula IAC.'],
  P0507: ['Marcha lenta acima do esperado', 'baixa', 'Entrada falsa de ar; corpo de borboleta / IAC.'],

  // Elétrica e módulo
  P0560: ['Tensão do sistema: defeito', 'media', 'Bateria, alternador e cabos de massa.'],
  P0562: ['Tensão do sistema baixa', 'media', 'Bateria fraca ou alternador não carregando.'],
  P0563: ['Tensão do sistema alta', 'media', 'Regulador de tensão do alternador.'],
  P0600: ['Falha de comunicação serial no módulo (ECU)', 'alta'],
  P0601: ['Memória do módulo (ECU): erro de checksum', 'alta'],
  P0602: ['Módulo (ECU) não programado', 'alta'],
  P0605: ['Memória do módulo (ECU): erro', 'alta'],

  // Transmissão automática
  P0700: ['Sistema de controle da transmissão: falha (consulte o módulo do câmbio)', 'media', 'Código geral: o módulo do câmbio tem o código específico.'],
  P0705: ['Sensor de posição da alavanca do câmbio: defeito', 'media'],
  P0715: ['Sensor de rotação de entrada do câmbio: defeito', 'media'],
  P0720: ['Sensor de rotação de saída do câmbio: defeito', 'media'],
  P0730: ['Relação de marcha incorreta', 'alta', 'Nível e estado do óleo do câmbio.'],
  P0740: ['Embreagem do conversor de torque: defeito', 'media'],
  P0750: ['Solenoide de troca A: defeito', 'media'],
  P0755: ['Solenoide de troca B: defeito', 'media'],

  // Comunicação
  U0001: ['Rede CAN de alta velocidade: falha de comunicação', 'alta'],
  U0100: ['Perda de comunicação com o módulo do motor (ECM/PCM)', 'alta'],
  U0101: ['Perda de comunicação com o módulo do câmbio (TCM)', 'alta'],
  U0121: ['Perda de comunicação com o módulo do ABS', 'media'],
  U0140: ['Perda de comunicação com o módulo da carroceria (BCM)', 'media'],
  U0155: ['Perda de comunicação com o painel de instrumentos', 'media'],
};

// Sondas lambda: P0130–P0167 seguem o mesmo padrão por sensor.
const O2_SENSORS: [start: number, bank: number, sensor: number][] = [
  [130, 1, 1], [136, 1, 2], [142, 1, 3], [150, 2, 1], [156, 2, 2], [162, 2, 3],
];
const O2_FAULTS: Row[] = [
  ['defeito no circuito', 'media', 'Conector e chicote da sonda (perto do escapamento, costuma derreter).'],
  ['tensão baixa', 'media', 'Vazamento no escape antes da sonda; mistura pobre; sonda gasta.'],
  ['tensão alta', 'media', 'Mistura rica; curto no chicote da sonda.'],
  ['resposta lenta', 'media', 'Sonda envelhecida; troca costuma resolver.'],
  ['sem atividade', 'media', 'Sonda morta ou fio aberto.'],
  ['circuito do aquecedor', 'media', 'Fusível e resistência do aquecedor da sonda.'],
];
for (const [start, bank, sensor] of O2_SENSORS) {
  O2_FAULTS.forEach(([what, sev, hint], i) => {
    const code = 'P' + String(start + i).padStart(4, '0');
    const pos = sensor === 1 ? ' (antes do catalisador)' : sensor === 2 ? ' (depois do catalisador)' : '';
    T[code] ??= [`Sonda lambda banco ${bank}, sensor ${sensor}${pos}: ${what}`, sev, hint];
  });
}

// Falha de combustão por cilindro (P0301–P0312) e bicos (P0201–P0212).
for (let c = 1; c <= 12; c++) {
  const n = String(c).padStart(2, '0');
  T[`P03${n}`] = [`Falha de combustão no cilindro ${c}`, 'alta', `Trocar vela/bobina do cilindro ${c} com outro cilindro e ver se a falha muda de lugar.`];
  T[`P02${n}`] = [`Bico injetor do cilindro ${c}: defeito no circuito`, 'alta', `Conector e resistência do bico do cilindro ${c}.`];
}

// Bobinas de ignição (P0351–P0362).
for (let c = 1; c <= 12; c++) {
  T['P03' + (50 + c)] = [`Bobina de ignição ${c}: defeito no circuito primário/secundário`, 'alta', `Conector e bobina do cilindro ${c}.`];
}

const SYSTEM: Record<string, string> = { P: 'motor/câmbio', C: 'chassi (ABS, suspensão)', B: 'carroceria (airbag, conforto)', U: 'rede de comunicação' };

export function describeDtc(code: string): DtcInfo {
  const row = T[code];
  const tr = translateDtc(code, getLang(), !!row);
  if (row) return { desc: tr?.[0] ?? row[0], severity: row[1], hint: tr ? tr[1] : row[2] };
  if (tr) return { desc: tr[0], severity: 'media', hint: tr[1] };
  const sys = SYSTEM[code[0]] ?? 'desconhecido';
  // Segundo dígito 1 (e P3xxx parcialmente) = código do fabricante
  if (code[1] === '1' || code[1] === '3') {
    return { desc: `Código específico do fabricante — sistema: ${sys}`, severity: 'media', hint: 'Consulte o manual de serviço do fabricante ou uma oficina com scanner da marca.' };
  }
  return { desc: `Código genérico sem descrição no app — sistema: ${sys}`, severity: 'media', hint: 'Pesquise o código junto com a marca e o modelo do carro.' };
}
